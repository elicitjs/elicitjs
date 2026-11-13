// runtime.js — run spec code headlessly in jsdom and report what happened.
//
// One jsdom window is installed as the process's DOM globals the first time a
// spec runs (the library touches `document`/`window` at render time). Runs are
// serialised through a queue because that DOM is shared.
//
// Spec code runs in a `vm` context whose globals are the docs-example scope.
// `vm` is used for its TIMEOUT (an accidental infinite loop cannot hang the
// server), not as a security boundary: the code runs with your privileges, as a
// local script would.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { LIB_PATH, DOCS_PATH, checkLibrary } from './config.js';
import { createScope } from './scope.js';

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
    const entry = checkLibrary();
    const win = installDom();
    // Resolve d3 the way the library itself does, so the scope's `d3` is the same
    // module instance the library imports. Fall back to this server's own copy.
    let d3;
    try {
        const req = createRequire(path.join(LIB_PATH, 'package.json'));
        d3 = await import(pathToFileURL(req.resolve('d3')).href);
    } catch {
        d3 = await import('d3');
    }
    const E = await import(pathToFileURL(entry).href);
    return { E, d3, win };
}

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

// ── Extras: names the docs examples use beyond the library ────────────────────
let vancouverCache;
async function loadVancouver() {
    if (vancouverCache !== undefined) return vancouverCache;
    vancouverCache = null;
    const f = path.join(DOCS_PATH, 'data', 'vancouver.js');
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
 * `el.control(name)`. Names read `m<i>.<channel>.<type>` for a channel edit and
 * `m<i>.<type>` for a mark-level one (`e<i>…` on chart elements). A descriptor
 * shared by several parts keeps the first name it gets.
 */
export function autoNameEdits(spec) {
    const seen = new Set();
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
    const taken = new Set();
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
    const marks = flattenMarks(spec.marks).map(describeMark);
    const out = {
        size: { width: spec.width, height: spec.height },
        marks,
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

/** Every edit name in the spec, with where it sits — the handles `simulate` can drive. */
export function listControls(spec) {
    const out = [];
    const push = (e, where) => e && e.name && out.push({ name: e.name, type: e.type, gesture: e.gesture, ...(e.pick && e.pick !== 'direct' ? { pick: e.pick } : {}), ...where, ...(e.__autoNamed ? { autoNamed: true } : {}) });
    const walk = (m, label) => {
        for (const [ch, c] of Object.entries(m.channels || {})) {
            if (c && typeof c === 'object' && c.edit) push(c.edit, { mark: label, channel: ch, field: c.field });
        }
        for (const e of m.edits || []) push(e, { mark: label });
        for (const [j, p] of (m.parts || []).entries()) walk(p, `${label}.p${j}:${p.type}`);
    };
    flattenMarks(spec && spec.marks).forEach((m, i) => walk(m, `m${i}:${m.type}`));
    ((spec && spec.elements) || []).forEach((el, i) => {
        for (const e of [el.edit, ...(el.edits || [])].filter(Boolean)) push(e, { element: `e${i}:${el.type}` });
    });
    const dedup = new Map();
    for (const c of out) if (!dedup.has(c.name)) dedup.set(c.name, c);
    return [...dedup.values()];
}

// ── SVG ──────────────────────────────────────────────────────────────────────
export function svgOf(el) {
    const svg = el && el.querySelector && el.querySelector('svg');
    if (!svg) return null;
    const clone = svg.cloneNode(true);
    if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return clone.outerHTML;
}

function tagCounts(el) {
    const svg = el && el.querySelector && el.querySelector('svg');
    if (!svg) return null;
    const counts = {};
    for (const n of svg.querySelectorAll('*')) counts[n.tagName.toLowerCase()] = (counts[n.tagName.toLowerCase()] || 0) + 1;
    return counts;
}

// ── Running ──────────────────────────────────────────────────────────────────
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => {
    try { return structuredClone(v); } catch { return JSON.parse(JSON.stringify(v ?? null)); }
};

function formatArg(a) {
    if (typeof a === 'string') return a;
    if (a instanceof Error) return a.stack || a.message;
    try { return JSON.stringify(a); } catch { return String(a); }
}

/**
 * Run spec code and hand the mounted charts to `during` before tearing down.
 *
 * Code forms accepted (the docs-example dialect first):
 *   mount(Elicit({ ... }))            — explicit mount, any number of charts
 *   Elicit({ ... })                   — the last expression is a chart
 *   ({ schema, marks, ... })          — the last expression is a spec object
 *   widgets.likert({ ... })           — a widget returns a spec
 *
 * @param {string} code
 * @param {{ timeoutMs?: number, settleMs?: number, autoName?: boolean }} opts
 * @param {(ctx: any) => Promise<any> | any} [during]
 */
export function runSpec(code, opts = {}, during) {
    const { timeoutMs = 5000, settleMs = 30, autoName = true } = opts;
    return serial(async () => {
        const { E, d3, win } = await getRuntime();
        const extra = await extrasFor(code);
        const warnings = [];
        const logs = [];
        const errors = [];
        jsdomErrors.length = 0;
        asyncErrors.length = 0;

        const origWarn = console.warn, origError = console.error, origLog = console.log, origInfo = console.info;
        const onWarn = (...a) => {
            const s = a.map(formatArg).join(' ');
            (s.includes('[elicit]') ? warnings : logs).push(s);
        };
        console.warn = onWarn;
        console.error = (...a) => logs.push('error: ' + a.map(formatArg).join(' '));
        console.log = console.info = (...a) => logs.push(a.map(formatArg).join(' '));

        win.document.body.innerHTML = '';
        E.setWarnings(true); // also clears the once-per-key dedup store

        /** @type {{ el: any, spec: any }[]} */
        const charts = [];
        const specs = new WeakMap();
        const views = new WeakMap();
        const ElicitWrapped = (spec, ...rest) => {
            if (autoName && spec && typeof spec === 'object') autoNameEdits(spec);
            // Wrap the renderer to capture the RenderContext the engine hands it
            // each frame: `scales` and the plot size, which `stroke`/`click` steps
            // need to turn data units into the inner pixels a gesture carries.
            const view = {};
            if (spec && typeof spec === 'object') {
                const inner = spec.renderer || new E.D3Renderer();
                spec.renderer = new Proxy(inner, {
                    get(t, k) {
                        if (k === 'render') return (ctx) => { Object.assign(view, { scales: ctx.scales, width: ctx.width, height: ctx.height, margins: ctx.margins }); return t.render(ctx); };
                        const v = t[k];
                        return typeof v === 'function' ? v.bind(t) : v;
                    },
                });
            }
            const el = E.Elicit(spec, ...rest);
            views.set(el, view);
            specs.set(el, spec);
            created.push(el);
            return el;
        };
        const created = [];
        const isChart = (el) => el && typeof el.getData === 'function' && typeof el.control === 'function';
        // `mount` takes any DOM node, as on the docs site (a chart, a readout, a
        // button); only charts are reported.
        const mount = (el) => {
            if (el && typeof el === 'object' && !el.nodeType && (el.marks || el.schema)) el = ElicitWrapped(el);
            if (!el || typeof el.nodeType !== 'number') {
                throw new TypeError('mount() expects a DOM node: the element Elicit() returns, or any element (or a spec object).');
            }
            win.document.body.appendChild(el);
            if (isChart(el) && !charts.some((c) => c.el === el)) charts.push({ el, spec: specs.get(el) || null, view: views.get(el) });
            return el;
        };
        const userConsole = {
            log: (...a) => logs.push(a.map(formatArg).join(' ')),
            info: (...a) => logs.push(a.map(formatArg).join(' ')),
            warn: onWarn,
            error: (...a) => logs.push('error: ' + a.map(formatArg).join(' ')),
        };

        const scope = createScope(E, d3, { ...extra, mount, Elicit: ElicitWrapped });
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

        let result;
        try {
            let completion = vm.runInContext(code, context, { timeout: timeoutMs, filename: 'spec.js' });
            if (completion && typeof completion.then === 'function') {
                completion = await Promise.race([
                    completion,
                    settle(timeoutMs).then(() => { throw new Error(`spec code did not settle within ${timeoutMs} ms`); }),
                ]);
            }
            if (!charts.length && completion && typeof completion === 'object') {
                if (typeof completion.getData === 'function') mount(completion);
                else if (completion.marks || completion.schema) mount(ElicitWrapped(completion));
            }
            await settle(settleMs);
            // A chart mounted inside a wrapper element still counts.
            for (const el of created) {
                if (el.isConnected && !charts.some((c) => c.el === el)) charts.push({ el, spec: specs.get(el) || null, view: views.get(el) });
            }
            if (!charts.length) {
                errors.push('No chart was mounted. Wrap the chart in mount(Elicit({ ... })), or end the code with an Elicit(...) call or a spec object.');
            }
            result = during ? await during({ charts, E, warnings, logs, errors }) : undefined;
        } catch (e) {
            errors.push(e && e.stack ? cleanStack(e.stack) : String(e));
        } finally {
            errors.push(...jsdomErrors.map(cleanStack), ...asyncErrors.map(cleanStack));
            for (const { el } of charts) {
                try { el.destroy && el.destroy(); } catch { /* ignore */ }
                try { el.remove(); } catch { /* ignore */ }
            }
            console.warn = origWarn; console.error = origError; console.log = origLog; console.info = origInfo;
        }
        return { ok: errors.length === 0, errors, warnings: [...new Set(warnings)], logs, charts, result };
    });
}

/** Trim stack frames that point into node internals. */
function cleanStack(s) {
    return String(s).split('\n').filter((l) => !/node:internal|node_modules\/jsdom/.test(l)).slice(0, 8).join('\n');
}

/** A JSON-safe summary of one mounted chart. */
export function summarizeChart(c, { includeData = true } = {}) {
    const { el, spec } = c;
    const out = {};
    const svg = el.querySelector('svg');
    if (svg) out.svgSize = { width: Number(svg.getAttribute('width')) || null, height: Number(svg.getAttribute('height')) || null };
    out.spec = describeSpec(spec);
    out.controls = listControls(spec);
    try { if (includeData) out.data = clone(el.getData()); } catch (e) { out.data = `getData() threw: ${e.message}`; }
    try { out.schema = clone(el.getSchema()); } catch { /* ignore */ }
    try {
        out.stage = el.getStage();
        const label = el.getStageLabel();
        if (label) out.stageLabel = label;
    } catch { /* ignore */ }
    out.svgElements = tagCounts(el);
    return out;
}

// ── Simulation ───────────────────────────────────────────────────────────────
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
 *   { stroke: [[x, y], ...] }     a pointer drag through points in DATA units, with no
 *                                 node under it (a plane gesture: sweep, draw, brush,
 *                                 create-by-drag); null for an axis means plot centre
 *   { click: [x, y] } { dblclick: [x, y] }   a press at a point in data units
 */
/** Data units -> inner pixels through the chart's own x/y scales. */
function toPixels(view, pt) {
    if (!view || !view.scales) throw new Error('no scales captured yet (has the chart rendered?)');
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

export function applyStep(el, step, view) {
    if (step.stroke) {
        const path = strokePath(view, step.stroke, step.samples ?? 12);
        const mods = { shiftKey: !!step.shift, altKey: !!step.alt };
        el.emit({ type: 'dragstart', ...path[0], rawEvent: mods, ...mods });
        for (const p of path.slice(1)) el.emit({ type: 'drag', ...p, rawEvent: mods, ...mods });
        el.emit({ type: 'dragend', ...path[path.length - 1], rawEvent: mods, ...mods });
        return { pixels: { from: path[0], to: path[path.length - 1], points: path.length } };
    }
    if (step.click || step.dblclick) {
        const type = step.click ? 'click' : 'dblclick';
        const p = toPixels(view, step[type]);
        const mods = { shiftKey: !!step.shift, altKey: !!step.alt };
        el.emit({ type, ...p, rawEvent: mods, ...mods });
        return { pixels: p };
    }
    if (step.control != null) {
        const ctl = el.control(String(step.control), step.index ?? 0);
        if ('accepts' in step) return { accepts: ctl.accepts() };
        if ('fire' in step) { ctl.fire(typeof step.fire === 'string' ? step.fire : undefined); return {}; }
        if ('set' in step) { ctl.set(step.set); return {}; }
        throw new Error('a control step needs `set`, `fire` or `accepts`');
    }
    if (step.undo) return { moved: el.undo() };
    if (step.redo) return { moved: el.redo() };
    if ('select' in step) return { moved: el.select(step.select) };
    if ('setStage' in step) { el.setStage(step.setStage); return {}; }
    if (step.nextStage) { el.nextStage(); return {}; }
    if ('setData' in step) { el.setData(step.setData); return {}; }
    if (step.setDomain) return { ok: el.setDomain(step.setDomain.field, step.setDomain.domain ?? null, step.setDomain.table ? { table: step.setDomain.table } : undefined) };
    if (step.emit) { el.emit(step.emit); return {}; }
    throw new Error(`unknown step: ${JSON.stringify(step)}`);
}

export { clone };
