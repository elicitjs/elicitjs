// runtime.js — run a spec headlessly in jsdom and report what happened.
//
// A spec arrives as JSON (`spec`, run through `compile`) or as code in the
// docs-example dialect (`code`). JSON becomes a two-line program, so both take
// the same path.
//
// One jsdom window is installed as the process's DOM globals the first time a
// spec runs (the library touches `document`/`window` at render time). Runs are
// serialised through a queue because that DOM is shared.
//
// Code runs in a `vm` context whose globals are the docs-example scope. `vm` is
// used for its TIMEOUT, not as a security boundary: code runs with your
// privileges, as a local script would. That is why `code` is local-only.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { LIB_DIR } from './config.js';
import { createScope } from './scope.js';
import { warningLine } from './report.js';
import { keyFields } from '../ui/src/readback.js';

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');

/** @type {Promise<any> | null} */
let runtimePromise = null;
const jsdomErrors = [];

function installDom() {
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => {
        const msg = String(e && (e.message || e));
        // jsdom has no canvas backend; the library falls back to estimated text widths.
        if (/Not implemented: HTMLCanvasElement/.test(msg)) return;
        jsdomErrors.push(e && e.detail && e.detail.stack ? String(e.detail.stack) : msg);
    });
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
        pretendToBeVisual: true,
        virtualConsole: vc,
        url: 'http://localhost/',
    });
    const w = dom.window;
    for (const key of Object.getOwnPropertyNames(w)) {
        if (key.startsWith('_') || key in globalThis) continue;
        try {
            Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: w[key] });
        } catch { /* read-only global — leave Node's */ }
    }
    for (const key of ['window', 'document', 'navigator', 'self', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']) {
        try {
            const v = w[key];
            Object.defineProperty(globalThis, key, {
                configurable: true, writable: true,
                value: typeof v === 'function' ? v.bind(w) : v,
            });
        } catch { /* ignore */ }
    }
    stubCanvas(w);
    if (typeof globalThis.ResizeObserver === 'undefined') {
        globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    }
    return w;
}

/**
 * jsdom has no canvas backend. A stub 2D context lets the CanvasRenderer run
 * (drawing nothing) and gives text measurement the library's own fallback
 * estimate: 0.52 x font size per glyph.
 */
function stubCanvas(w) {
    const noop = () => stub;
    const stub = new Proxy({ font: '10px sans-serif' }, {
        get(t, k) {
            if (k in t) return t[k];
            if (k === 'measureText') {
                return (text) => {
                    const m = /(\d+(?:\.\d+)?)px/.exec(t.font || '');
                    const px = m ? Number(m[1]) : 10;
                    return { width: String(text).length * px * 0.52, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2 };
                };
            }
            if (k === 'getImageData' || k === 'createImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
            if (k === 'isPointInPath' || k === 'isPointInStroke') return () => false;
            if (k === 'getLineDash') return () => [];
            if (k === 'canvas') return null;
            if (typeof k === 'symbol') return undefined;
            return noop;
        },
        set(t, k, v) { t[k] = v; return true; },
    });
    w.HTMLCanvasElement.prototype.getContext = function () { return stub; };
    if (typeof globalThis.Path2D === 'undefined') {
        globalThis.Path2D = w.Path2D = class Path2D {
            addPath() {} closePath() {} moveTo() {} lineTo() {} bezierCurveTo() {} quadraticCurveTo() {}
            arc() {} arcTo() {} ellipse() {} rect() {} roundRect() {}
        };
    }
}

async function loadRuntime() {
    const win = installDom();
    // The scope's `d3` must be the instance the library imports, so resolve it
    // from the library's folder. Fall back to this server's own copy.
    let d3;
    try {
        const req = createRequire(path.join(LIB_DIR, 'package.json'));
        d3 = await import(pathToFileURL(req.resolve('d3')).href);
    } catch {
        d3 = await import('d3');
    }
    const E = await import('elicitjs');
    return { E, d3, win };
}

/** The library module, imported once the DOM globals exist. */
export function getRuntime() {
    if (!runtimePromise) runtimePromise = loadRuntime().catch((e) => { runtimePromise = null; throw e; });
    return runtimePromise;
}

// The library schedules renders on timers. An error thrown there would crash the
// server, so it is recorded against the current run instead.
const asyncErrors = [];
const recordAsync = (e) => {
    const s = e && e.stack ? e.stack : String(e);
    asyncErrors.push(s);
    process.stderr.write(`[elicitjs-mcp] async error: ${s.split('\n')[0]}\n`);
};
process.on('uncaughtException', recordAsync);
process.on('unhandledRejection', recordAsync);

let queue = Promise.resolve();
function serial(fn) {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
}

// ── Input ────────────────────────────────────────────────────────────────────
/** The program that draws the JSON spec in `name`. A widget with a UI preset
 *  (`widgets.kanban.ui`) gets its controls, as the card attaches them. */
function drawSpec(name) {
    return `const { charts } = Elicit.charts(compile(${name}));\n` +
        `const list = Object.values(charts);\n` +
        `for (const chart of list) mount(chart.dom());\n` +
        `const preset = ${name}.widget && widgets[${name}.widget.type] && widgets[${name}.widget.type].ui;\n` +
        'if (preset && list[0]) ui.attach(list[0], preset(list[0]), { motion: true });\n';
}

/** A JSON spec as a program that draws it. For a page; the headless runtime
 *  passes the spec in as `__spec` instead. */
export function specCode(spec) {
    return `const __spec = ${JSON.stringify(spec)};\n${drawSpec('__spec')}`;
}

/** The program for a tool input: `{ spec }` or `{ code }`. */
export function programOf(input) {
    if (input.spec != null) return drawSpec('__spec');
    return input.code;
}

/**
 * Copy the plain objects and arrays a value holds into this realm. Literals
 * written in the `vm` context have that context's `Object.prototype`, and the
 * library's plain-object checks (`compile`, the recorder) reject them.
 * Functions, class instances and symbol keys are kept as they are.
 */
export function toThisRealm(v, seen = new Map()) {
    if (v == null || typeof v !== 'object') return v;
    if (seen.has(v)) return seen.get(v);
    if (Array.isArray(v)) {
        const out = [];
        seen.set(v, out);
        for (const x of v) out.push(toThisRealm(x, seen));
        return out;
    }
    const proto = Object.getPrototypeOf(v);
    const plain = proto === null || (Object.getPrototypeOf(proto) === null && proto.constructor && proto.constructor.name === 'Object');
    if (!plain) return v;
    const out = proto === null ? Object.create(null) : {};
    seen.set(v, out);
    for (const k of Reflect.ownKeys(v)) {
        const d = Object.getOwnPropertyDescriptor(v, k);
        if ('value' in d) d.value = toThisRealm(d.value, seen);
        Object.defineProperty(out, k, d);
    }
    return out;
}

// ── Extras: names the docs examples use beyond the library ────────────────────
let vancouverCache;
async function loadVancouver() {
    if (vancouverCache !== undefined) return vancouverCache;
    vancouverCache = null;
    const f = path.join(ASSETS, 'vancouver.js');
    if (fs.existsSync(f)) {
        try { vancouverCache = (await import(pathToFileURL(f).href)).default; } catch { /* ignore */ }
    }
    return vancouverCache;
}

/** Extra scope names the code references and we can supply. */
export async function extrasFor(code) {
    const extra = {};
    if (/\bvancouver\b/.test(code)) {
        const v = await loadVancouver();
        if (v) extra.vancouver = v;
    }
    return extra;
}

// ── Spec introspection ───────────────────────────────────────────────────────
const fnName = (v) => (typeof v === 'function' ? `fn ${v.name || ''}`.trim() : undefined);

function describeEdit(e) {
    if (!e || typeof e !== 'object') return null;
    const out = { type: e.type, name: e.name || null };
    if (e.gesture) out.gesture = e.gesture;
    if (e.pick && e.pick !== 'direct') out.pick = e.pick;
    if (e.mode) out.mode = e.mode;
    if (e.stage != null) out.stage = e.stage;
    if (e.table) out.table = e.table;
    if (e.cardinality) out.cardinality = e.cardinality;
    return out;
}

function describeChannel(c) {
    if (c == null) return null;
    if (typeof c !== 'object') return { value: c };
    const out = {};
    if (c.field != null) out.field = c.field;
    if ('value' in c) out.value = fnName(c.value) || c.value;
    if ('datum' in c) out.datum = c.datum;
    if (c.fn) out.fn = true;
    if (c.scale != null) out.scale = typeof c.scale === 'string' ? c.scale : (typeof c.scale === 'function' ? 'd3 scale' : c.scale);
    if (c.legend) out.legend = true;
    if (c.edit) out.edit = describeEdit(c.edit);
    return out;
}

/** Flatten `marks` the way the engine does: nested arrays, composite parts. */
function flattenMarks(list, out = []) {
    for (const m of list || []) {
        if (Array.isArray(m)) flattenMarks(m, out);
        else if (m && typeof m === 'object') out.push(m);
    }
    return out;
}

/**
 * Give every unnamed edit a stable name so `simulate` can address it through
 * `chart.control(name)`. Names read `m<i>.<channel>.<type>` for a channel edit
 * and `m<i>.<type>` for a mark-level one (`e<i>…` on chart elements). A
 * descriptor shared by several parts keeps the first name it gets.
 */
export function autoNameEdits(spec) {
    const seen = new Set();
    const taken = new Set();
    const name = (e, base) => {
        if (!e || typeof e !== 'object' || seen.has(e)) return;
        seen.add(e);
        if (e.name) return;
        let n = base, k = 2;
        while (taken.has(n)) n = `${base}#${k++}`;
        e.name = n;
        e.__autoNamed = true;
        taken.add(n);
    };
    const walkMark = (m, label) => {
        for (const [ch, c] of Object.entries(m.channels || {})) {
            if (c && typeof c === 'object' && c.edit) name(c.edit, `${label}.${ch}.${c.edit.type}`);
        }
        for (const e of m.edits || []) name(e, `${label}.${e.type}`);
        for (const [j, p] of (m.parts || []).entries()) walkMark(p, `${label}.p${j}`);
    };
    flattenMarks(spec.marks).forEach((m, i) => walkMark(m, `m${i}`));
    (spec.elements || []).forEach((el, i) => {
        for (const e of [el.edit, ...(el.edits || [])].filter(Boolean)) name(e, `e${i}.${e.type}`);
    });
}

function describeMark(m, i) {
    const out = { index: i, type: m.type || '(unknown)' };
    if (m.id && !/^feature-\d+$/.test(String(m.id))) out.id = m.id;
    if (m.table) out.table = m.table;
    const channels = {};
    for (const [ch, c] of Object.entries(m.channels || {})) channels[ch] = describeChannel(c);
    if (Object.keys(channels).length) out.channels = channels;
    if (m.edits && m.edits.length) out.edits = m.edits.map(describeEdit);
    if (m.parts && m.parts.length) out.parts = m.parts.map((p, j) => describeMark(p, j));
    return out;
}

export function describeSpec(spec) {
    if (!spec) return null;
    const out = {
        size: { width: spec.width, height: spec.height },
        marks: flattenMarks(spec.marks).map(describeMark),
    };
    if (spec.title) out.title = spec.title;
    if (spec.elements && spec.elements.length) {
        out.elements = spec.elements.map((e) => {
            const o = { type: e.type };
            const edits = [e.edit, ...(e.edits || [])].filter(Boolean).map(describeEdit);
            if (edits.length) o.edits = edits;
            return o;
        });
    }
    if (spec.guides && spec.guides.length) out.guides = spec.guides.map((g) => (g && g.type) || 'guide');
    if (spec.constraints && spec.constraints.length) {
        out.constraints = spec.constraints.map((c) =>
            typeof c === 'function' ? { type: 'function' } : { type: c.type, ...(c.field ? { field: c.field } : {}) },
        );
    }
    if (spec.stageLabels) out.stageLabels = spec.stageLabels;
    return out;
}

/** Call `fn(edit, where)` for every edit on the spec's marks (channels, edits, parts) and elements. */
function eachEdit(spec, fn) {
    const walk = (m, label) => {
        for (const [ch, c] of Object.entries(m.channels || {})) {
            if (c && typeof c === 'object' && c.edit) fn(c.edit, { mark: label, channel: ch, field: c.field });
        }
        for (const e of m.edits || []) fn(e, { mark: label });
        for (const [j, p] of (m.parts || []).entries()) walk(p, `${label}.p${j}:${p.type}`);
    };
    flattenMarks(spec && spec.marks).forEach((m, i) => walk(m, `m${i}:${m.type}`));
    ((spec && spec.elements) || []).forEach((el, i) => {
        for (const e of [el.edit, ...(el.edits || [])].filter(Boolean)) fn(e, { element: `e${i}:${el.type}` });
    });
}

/**
 * Record in `fired` the name of each named edit whose `apply` returns a result,
 * whatever drove it: a control, a stroke or a click. `apply` is wrapped on the edit
 * object itself, so the copies the engine makes of an edit carry the wrapper too.
 * @param {any} spec
 * @param {Set<string>} fired
 */
const WATCHED = Symbol('elicitjs-mcp.watched');
function watchEdits(spec, fired) {
    eachEdit(spec, (e) => {
        if (!e || !e.name || typeof e.apply !== 'function' || e.apply[WATCHED]) return;
        const apply = e.apply;
        const name = e.name;
        const watched = function (...args) {
            const result = apply.apply(this, args);
            if (result !== undefined && result !== null) fired.add(name);
            return result;
        };
        watched[WATCHED] = true;
        try { e.apply = watched; } catch { /* a frozen edit stays unwatched */ }
    });
}

/** Every edit name in the spec, with where it sits: the handles `simulate` can drive. */
export function listControls(spec) {
    const out = [];
    eachEdit(spec, (e, where) => e && e.name && out.push({ name: e.name, type: e.type, gesture: e.gesture, ...(e.pick && e.pick !== 'direct' ? { pick: e.pick } : {}), ...where, ...(e.__autoNamed ? { autoNamed: true } : {}) }));
    const dedup = new Map();
    for (const c of out) if (!dedup.has(c.name)) dedup.set(c.name, c);
    return [...dedup.values()];
}

// ── SVG ──────────────────────────────────────────────────────────────────────
export function svgOf(chart) {
    const svg = chart.dom().querySelector('svg');
    if (!svg) return null;
    const copy = svg.cloneNode(true);
    if (!copy.getAttribute('xmlns')) copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return copy.outerHTML;
}

function tagCounts(chart) {
    const svg = chart.dom().querySelector('svg');
    if (!svg) return null;
    const counts = {};
    for (const n of svg.querySelectorAll('*')) counts[n.tagName.toLowerCase()] = (counts[n.tagName.toLowerCase()] || 0) + 1;
    return counts;
}

// ── Running ──────────────────────────────────────────────────────────────────
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
export const clone = (v) => {
    try { return structuredClone(v); } catch { return JSON.parse(JSON.stringify(v ?? null)); }
};

function formatArg(a) {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.stack || a.message;
    try { return JSON.stringify(a); } catch { return String(a); }
}

const isChart = (c) => c && typeof c === 'object' && typeof c.dom === 'function' && typeof c.control === 'function';

/** The message the recorder throws for a value with no JSON form. */
const NO_JSON_FORM = '[elicit] recorder: ';

/**
 * Run a tool input and hand the charts it mounted to `during` before tearing down.
 *
 * `{ spec }` is a JSON spec. `{ code }` is the docs-example dialect:
 *   const chart = Elicit({ ... }); mount(chart.dom());
 *   Elicit({ ... })            — the last expression is a chart
 *   ({ schema, marks, ... })   — the last expression is a spec object
 *   widgets.likert({ ... })    — a widget returns a spec
 *
 * With `record`, code runs through the recorder's namespaces, as the docs' JSON
 * view does: every spec it builds is written as JSON and compiled back, so the
 * chart checked is the one the JSON describes. `json` lists those specs. Code with
 * no JSON form runs again as written, and `noJson` says why.
 *
 * @param {{ spec?: any, code?: string }} input
 * @param {{ timeoutMs?: number, settleMs?: number, record?: boolean }} opts
 * @param {(ctx: any) => Promise<any> | any} [during]
 */
export function runSpec(input, opts = {}, during) {
    return serial(async () => {
        const record = !!opts.record && input.spec == null;
        if (!record) return runOnce(input, opts, during, false);
        const r = await runOnce(input, opts, during, true);
        const reason = r.errors.find((e) => e.includes(NO_JSON_FORM));
        if (!reason) return r;
        const again = await runOnce(input, opts, during, false);
        const line = reason.split('\n').find((l) => l.includes(NO_JSON_FORM));
        again.noJson = line.slice(line.indexOf(NO_JSON_FORM) + NO_JSON_FORM.length);
        return again;
    });
}

async function runOnce(input, opts, during, asJson) {
    const { timeoutMs = 5000, settleMs = 30 } = opts;
    const { E, d3, win } = await getRuntime();
    const code = programOf(input);
    const extra = await extrasFor(code);
    const warnings = [];
    const logs = [];
    const errors = [];
    const json = [];
    jsdomErrors.length = 0;
    asyncErrors.length = 0;

    const origWarn = console.warn, origError = console.error, origLog = console.log, origInfo = console.info;
    // The library's warnings arrive as records; anything else on console.warn is a log.
    const offWarning = E.onWarning((w) => { warnings.push(warningLine(w)); return false; });
    const onWarn = (...a) => { logs.push(a.map(formatArg).join(' ')); };
    console.warn = onWarn;
    console.error = (...a) => logs.push('error: ' + a.map(formatArg).join(' '));
    console.log = console.info = (...a) => logs.push(a.map(formatArg).join(' '));

    win.document.body.innerHTML = '';
    E.setWarnings(true); // also clears the once-per-key dedup store

    const rec = asJson ? E.recorder() : null;
    const building = (fn) => (rec ? rec.live(fn) : fn());
    /** Specs the code compiled itself, with the JSON they came from. */
    const compiledHere = new WeakMap();

    /** Record a spec as JSON without pushing to `json` yet. */
    const recordSpec = (written) => {
        if (compiledHere.has(written)) {
            const own = compiledHere.get(written);
            return { compiled: written, json: own.json, functions: own.functions };
        }
        const spec = toThisRealm(written);
        if (!rec) return { compiled: spec, json: null, functions: [] };
        const recorded = rec.toJSON(spec);
        const asText = JSON.parse(JSON.stringify(recorded.json));
        return {
            compiled: E.compile(asText, { functions: recorded.functions }),
            json: asText,
            functions: Object.keys(recorded.functions),
        };
    };

    /** The spec the library is given: as written, or compiled from its JSON. */
    const specOf = (written, call) => {
        const { compiled, json: asText, functions: fns } = recordSpec(written);
        if (rec) json.push({ call, json: asText, functions: fns });
        return compiled;
    };

    /** Name the edits and capture the scales the renderer gets each frame. */
    const prepare = (spec) => {
        const view = {};
        // The names of the edits a step ran, so check_spec can say which no step answered.
        const fired = new Set();
        if (spec && typeof spec === 'object') {
            autoNameEdits(spec);
            watchEdits(spec, fired);
            // `stroke`/`click` steps need the scales and plot size to turn data
            // units into the inner pixels a gesture carries.
            // A renderer is a name ('svg' | 'canvas') or an instance, as in the library.
            const named = { svg: E.D3Renderer, canvas: E.CanvasRenderer };
            const asked = spec.renderer;
            const inner = asked == null ? new E.D3Renderer()
                : typeof asked === 'string' && Object.hasOwn(named, asked) ? new named[asked]()
                : asked;
            // An unknown name stays as written, so the library warns about it.
            if (inner && typeof inner === 'object') spec.renderer = new Proxy(inner, {
                get(t, k) {
                    if (k === 'render') return (ctx) => { Object.assign(view, { scales: ctx.scales, width: ctx.width, height: ctx.height, margins: ctx.margins }); return t.render(ctx); };
                    const v = t[k];
                    return typeof v === 'function' ? v.bind(t) : v;
                },
            });
        }
        return { spec, view, fired };
    };

    /** @type {{ chart: any, spec: any, view: any, fired: Set<string> }[]} */
    const created = [];
    const track = (make, spec) => {
        const p = prepare(spec);
        const chart = make(p.spec);
        created.push({ chart, spec: p.spec, view: p.view, fired: p.fired });
        patchDataset(chart.dataset);
        return chart;
    };
    const patched = new WeakSet();
    const datasetRecords = new WeakMap();
    const patchDataset = (ds) => {
        if (!ds || patched.has(ds)) return;
        patched.add(ds);
        const make = ds.chart.bind(ds);
        ds.chart = (spec) => building(() => {
            const group = datasetRecords.get(ds);
            if (rec && group) {
                const { compiled, json: chartJson, functions: chartFns } = recordSpec(spec);
                group.charts.push(chartJson);
                group.entry.call = 'Elicit.charts(compile(json))';
                group.entry.json = { ...group.dsJson, charts: group.charts };
                group.entry.functions = [...new Set([...group.entry.functions, ...chartFns])];
                return track(make, compiled);
            }
            return track(make, specOf(spec, 'dataset.chart(compile(json))'));
        });
    };
    const Elicit = Object.assign(
        (spec) => building(() => track(E.Elicit, specOf(spec, 'Elicit(compile(json))'))),
        E.Elicit,
        {
            dataset: (spec) => {
                let entry = null;
                let dsJson = null;
                const ds = building(() => {
                    if (!rec) return E.Elicit.dataset(toThisRealm(spec));
                    const recorded = recordSpec(spec);
                    dsJson = recorded.json;
                    entry = { call: 'Elicit.dataset(compile(json))', json: dsJson, functions: recorded.functions };
                    json.push(entry);
                    return E.Elicit.dataset(recorded.compiled);
                });
                if (entry && dsJson && typeof dsJson === 'object' && !Array.isArray(dsJson)) {
                    datasetRecords.set(ds, { entry, dsJson, charts: [] });
                }
                patchDataset(ds);
                return ds;
            },
            charts: (spec) => {
                const compiled = specOf(spec, 'Elicit.charts(compile(json))');
                if (!compiled || !('charts' in compiled) || compiled.charts === undefined) {
                    const key = compiled && typeof compiled.id === 'string' && compiled.id.trim() ? compiled.id.trim() : 'chart-0';
                    const single = compiled && compiled.id === key ? compiled : { ...compiled, id: key };
                    const chart = building(() => track(E.Elicit, single));
                    return { dataset: chart.dataset, charts: { [key]: chart }, destroy: () => chart.destroy() };
                }
                const { charts: list, ...dsSpec } = compiled;
                const ds = building(() => E.Elicit.dataset(dsSpec));
                const rawChart = ds.chart.bind(ds);
                patchDataset(ds);
                const out = {};
                if (Array.isArray(list)) {
                    list.forEach((c, i) => {
                        if (!c || typeof c !== 'object') return;
                        const rawId = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `chart-${i}`;
                        let id = rawId;
                        if (Object.prototype.hasOwnProperty.call(out, id)) {
                            let k = 2;
                            while (Object.prototype.hasOwnProperty.call(out, `${rawId}-${k}`)) k++;
                            id = `${rawId}-${k}`;
                        }
                        out[id] = building(() => track(rawChart, c.id === id ? c : { ...c, id }));
                    });
                }
                return {
                    dataset: ds,
                    charts: out,
                    destroy: () => { for (const c of Object.values(out)) c.destroy(); },
                };
            },
        },
    );

    // `mount` appends a DOM node, as on the docs site. A chart is mounted as `chart.dom()`.
    const mount = (node) => {
        if (isChart(node)) throw new TypeError('mount() takes a DOM node. Pass chart.dom().');
        if (!node || typeof node.nodeType !== 'number') throw new TypeError('mount() takes a DOM node, such as chart.dom().');
        win.document.body.appendChild(node);
        return node;
    };
    const userConsole = {
        log: (...a) => logs.push(a.map(formatArg).join(' ')),
        info: (...a) => logs.push(a.map(formatArg).join(' ')),
        warn: onWarn,
        error: (...a) => logs.push('error: ' + a.map(formatArg).join(' ')),
    };

    // `compile` and a recorder's `toJSON` must see this realm's objects too.
    const compile = (written, options) => {
        const asJson = toThisRealm(written);
        const spec = E.compile(asJson, options);
        compiledHere.set(spec, { json: asJson, functions: Object.keys((options && options.functions) || {}) });
        return spec;
    };
    const recorder = (...args) => {
        const r = E.recorder(...args);
        const toJSON = r.toJSON;
        r.toJSON = (spec) => toJSON(toThisRealm(spec));
        return r;
    };
    const scope = createScope(E, d3, { ...extra, mount, Elicit, compile, recorder, __spec: input.spec }, rec || undefined);
    const context = vm.createContext({
        ...scope,
        console: userConsole,
        // Main-realm constructors, so `new Date()` in a spec passes the
        // library's `instanceof Date` checks.
        Date, Map, Set, Promise,
        window: win, document: win.document,
        setTimeout: win.setTimeout.bind(win), clearTimeout: win.clearTimeout.bind(win),
        requestAnimationFrame: win.requestAnimationFrame.bind(win),
        fetch: globalThis.fetch,
    });

    const charts = [];
    let result;
    try {
        let completion = vm.runInContext(code, context, { timeout: timeoutMs, filename: 'spec.js' });
        if (completion && typeof completion.then === 'function') {
            completion = await Promise.race([
                completion,
                settle(timeoutMs).then(() => { throw new Error(`spec code did not settle within ${timeoutMs} ms`); }),
            ]);
        }
        // A trailing chart or spec object is mounted for you.
        if (completion && typeof completion === 'object' && !created.some((c) => c.chart.dom().isConnected)) {
            if (isChart(completion)) mount(completion.dom());
            else if (completion.marks || completion.schema || completion.widget) mount(Elicit(completion).dom());
        }
        await settle(settleMs);
        for (const c of created) if (c.chart.dom().isConnected) charts.push(c);
        if (!charts.length) {
            errors.push('No chart was mounted. Write `const chart = Elicit({ ... }); mount(chart.dom());`, or end the code with an Elicit(...) call or a spec object.');
        }
        result = during ? await during({ charts, E, warnings, logs, errors }) : undefined;
    } catch (e) {
        errors.push(errorText(e));
    } finally {
        errors.push(...jsdomErrors.map(cleanStack), ...asyncErrors.map(cleanStack));
        for (const { chart } of created) {
            try { chart.destroy(); } catch { /* ignore */ }
            try { chart.dom().remove(); } catch { /* ignore */ }
        }
        if (rec) rec.stop();
        console.warn = origWarn; console.error = origError; console.log = origLog; console.info = origInfo;
        offWarning();
    }
    return {
        ok: errors.length === 0,
        errors,
        warnings: [...new Set(warnings)],
        logs,
        charts,
        result,
        ...(asJson && json.length ? { json } : {}),
    };
}

/** `Name: message` first, then the useful frames. An error thrown in the `vm`
 *  context is not an `instanceof Error` here, so read its fields. */
function errorText(e) {
    if (!e || typeof e !== 'object' || typeof e.message !== 'string') return String(e);
    const frames = String(e.stack || '').split('\n').filter((l) => /^\s+at /.test(l)).join('\n');
    return cleanStack(`${e.name || 'Error'}: ${e.message}${frames ? '\n' + frames : ''}`);
}

/** Trim stack frames that point into node internals. */
function cleanStack(s) {
    return String(s).split('\n').filter((l) => !/node:internal|node_modules\/jsdom/.test(l)).slice(0, 8).join('\n');
}

/** A JSON-safe summary of one mounted chart. */
export function summarizeChart(c, { includeData = true } = {}) {
    const { chart, spec } = c;
    const out = {};
    const svg = chart.dom().querySelector('svg');
    if (svg) out.svgSize = { width: Number(svg.getAttribute('width')) || null, height: Number(svg.getAttribute('height')) || null };
    out.spec = describeSpec(spec);
    out.controls = listControls(spec);
    try { if (includeData) out.data = clone(chart.getData()); } catch (e) { out.data = `getData() threw: ${e.message}`; }
    try { if (includeData) out.schema = clone(chart.getSchema()); } catch { /* ignore */ }
    try {
        out.stage = chart.getStage();
        const label = chart.getStageLabel();
        if (label) out.stageLabel = label;
    } catch { /* ignore */ }
    out.svgElements = tagCounts(chart);
    return out;
}

// ── Simulation ───────────────────────────────────────────────────────────────
/** Data units -> inner pixels through the chart's own x/y scales. */
function toPixels(view, pt) {
    if (!view || !view.scales) throw new Error('no scales captured yet (has the chart rendered?)');
    // A map has no x or y scale: a point is [lon, lat], and the projection places both at once.
    const projection = view.scales.projection;
    if (projection && typeof projection.apply === 'function') {
        const [lon, lat] = Array.isArray(pt) ? pt : [pt.lon ?? pt.x, pt.lat ?? pt.y];
        if (lon == null || lat == null) throw new Error('on a map a point is [lon, lat]');
        const px = projection.apply([lon, lat]);
        if (!px || px.some((v) => v == null || Number.isNaN(v))) throw new Error(`${JSON.stringify([lon, lat])} is not on the map`);
        return { x: px[0], y: px[1] };
    }
    const [vx, vy] = Array.isArray(pt) ? pt : [pt.x, pt.y];
    const enc = (axis, v, fallback) => {
        if (v == null) return fallback;
        const sc = view.scales[axis];
        if (!sc) throw new Error(`the chart has no ${axis} scale; give that coordinate as null`);
        const px = typeof sc.encode === 'function' ? sc.encode(v) : sc(v);
        if (px == null || Number.isNaN(px)) throw new Error(`${JSON.stringify(v)} is not on the ${axis} scale`);
        return px;
    };
    const w = view.width - view.margins.left - view.margins.right;
    const h = view.height - view.margins.top - view.margins.bottom;
    return { x: enc('x', vx, w / 2), y: enc('y', vy, h / 2) };
}

/** Pointer path through `points` (data units), linearly resampled so a sweep crosses every column. */
function strokePath(view, points, samples) {
    const px = points.map((p) => toPixels(view, p));
    if (px.length === 1) return px;
    const out = [px[0]];
    for (let i = 1; i < px.length; i++) {
        const a = px[i - 1], b = px[i];
        for (let k = 1; k <= samples; k++) out.push({ x: a.x + (b.x - a.x) * k / samples, y: a.y + (b.y - a.y) * k / samples });
    }
    return out;
}

/**
 * Apply one step to a mounted chart. Steps:
 *   { control, index?, set }      drive a named edit by a DATA value
 *   { control, index?, fire }     fire a trigger edit (cycle/remove/toggle); fire: true or a gesture
 *   { control, index?, accepts }  report what values the edit's channel accepts
 *   { undo } { redo }             step history
 *   { select: index | index[] | null }
 *   { setStage: n } { nextStage }
 *   { setData: rows }             reseed (bypasses constraints)
 *   { setDomain: { field, domain, table? } }
 *   { emit: GestureEvent }        raw event, x/y in INNER pixels
 *   { stroke: [[x, y], ...] }     a pointer drag through points in DATA units
 *   { click: [x, y] } { dblclick: [x, y] }   a press at a point in data units
 */
/**
 * The row a step names for an edit: an index in the edit's table, or the row's key
 * (a node's id), looked up in that table first and then in the others.
 */
function rowOf(chart, name, ref) {
    const info = (chart.edits() || []).find((e) => e.name === name);
    const table = info ? info.table : null;
    if (typeof ref !== 'string') return { table, index: ref };
    const data = chart.getData();
    const tables = Array.isArray(data) ? { data } : data || {};
    const keys = keyFields(chart.getSchema());
    const order = [table, ...Object.keys(tables)].filter((t, i, all) => t != null && all.indexOf(t) === i);
    for (const t of order) {
        const key = keys[t] || (Array.isArray(data) ? keys.data : null);
        const i = key && Array.isArray(tables[t]) ? tables[t].findIndex((r) => r && String(r[key]) === ref) : -1;
        if (i >= 0) return { table: t, index: i };
    }
    throw new Error(`no row has the key ${JSON.stringify(ref)}; a row is named by its index or its key`);
}

/** The centre of a row's drawn body, in inner pixels. */
function centreOf(chart, { table, index }) {
    const drawn = chart.scene(table ? { table, index } : { index }).filter((n) => n.center && !n.channel);
    const node = drawn.find((n) => n.editable) || drawn[0];
    if (!node) throw new Error(`row ${index}${table ? ` of ${table}` : ''} is not drawn`);
    return { x: node.center.x, y: node.center.y };
}

export function applyStep(chart, step, view) {
    if (step.stroke) {
        const pts = strokePath(view, step.stroke, step.samples ?? 12);
        const mods = { shiftKey: !!step.shift, altKey: !!step.alt };
        chart.emit({ type: 'dragstart', ...pts[0], rawEvent: mods, ...mods });
        for (const p of pts.slice(1)) chart.emit({ type: 'drag', ...p, rawEvent: mods, ...mods });
        chart.emit({ type: 'dragend', ...pts[pts.length - 1], rawEvent: mods, ...mods });
        return { pixels: { from: pts[0], to: pts[pts.length - 1], points: pts.length } };
    }
    if (step.click || step.dblclick) {
        const type = step.click ? 'click' : 'dblclick';
        const p = toPixels(view, step[type]);
        const mods = { shiftKey: !!step.shift, altKey: !!step.alt };
        chart.emit({ type, ...p, rawEvent: mods, ...mods });
        return { pixels: p };
    }
    if (step.control != null) {
        const index = rowOf(chart, String(step.control), step.index ?? 0);
        const ctl = chart.control(String(step.control), index.index);
        // A drag that starts on one row and drops on another: a link between two boxes, a card into a column.
        if ('to' in step) {
            const from = centreOf(chart, index), to = centreOf(chart, rowOf(chart, String(step.control), step.to));
            ctl.emit({ type: 'dragstart', ...from });
            for (let k = 1; k <= 6; k++) ctl.emit({ type: 'drag', x: from.x + ((to.x - from.x) * k) / 6, y: from.y + ((to.y - from.y) * k) / 6 });
            ctl.emit({ type: 'dragend', ...to });
            return { pixels: { from, to } };
        }
        if ('accepts' in step) return { accepts: ctl.accepts() };
        // An edit that takes its place from the pointer and has no pointer gesture (a menu's "add").
        if ('at' in step) { const p = toPixels(view, step.at); ctl.emit({ type: typeof step.fire === 'string' ? step.fire : 'commit', ...p }); return { pixels: p }; }
        if ('fire' in step) { ctl.fire(typeof step.fire === 'string' ? step.fire : undefined); return {}; }
        if ('set' in step) { ctl.set(step.set); return {}; }
        throw new Error('a control step needs `set`, `fire`, `at` or `accepts`');
    }
    if (step.undo) return { moved: chart.undo() };
    if (step.redo) return { moved: chart.redo() };
    if ('select' in step) return { moved: chart.select(step.select) };
    if ('setStage' in step) { chart.setStage(step.setStage); return {}; }
    if (step.nextStage) { chart.nextStage(); return {}; }
    if ('setData' in step) { chart.setData(step.setData); return {}; }
    if (step.setDomain) return { ok: chart.setDomain(step.setDomain.field, step.setDomain.domain ?? null, step.setDomain.table ? { table: step.setDomain.table } : undefined) };
    if (step.emit) { chart.emit(step.emit); return {}; }
    throw new Error(`unknown step: ${JSON.stringify(step)}`);
}
