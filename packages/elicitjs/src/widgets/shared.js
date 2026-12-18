// @ts-check
// shared.js: the look and the layout every widget shares.
//
// A widget is `defineWidget(name, build)`. It resolves `opts.theme` once with
// `widgetLook`, asks the design it names for its parts, and pins the resolved
// tokens on `spec.theme`, so its marks and its guides are drawn from one look:
//
//   Elicit(likert({ question, options, theme: 'survey' }))

import { resolveTheme } from '../core/theme.js';
import { warn, warnUnknownKeys } from '../core/dev.js';
import { WIDGET_OPTIONS, WIDGET_UNIVERSAL_OPTIONS } from '../vocabulary.js';
import { designOf } from './designs.js';

/** Old option names, and what to write instead. @type {Record<string, Record<string, string>>} */
const RENAMED = {
    ranking: { items: '`items` is now `options`. The old name is not read.' },
    allocation: { categories: '`categories` is now `options`. The old name is not read.' },
    lineCone: {
        x: 'the x axis title is now `xTitle`. The old name is not read.',
        y: 'the y axis title is now `yTitle`. The old name is not read.',
    },
};

/**
 * Warn about an option a widget does not read.
 * @param {string} widget
 * @param {any} opts
 */
export function warnUnknownWidgetOptions(widget, opts) {
    warnUnknownKeys(opts, {
        call: `widgets.${widget}`, id: `widgetopt:${widget}`, what: 'widget', subject: widget,
        known: [...WIDGET_UNIVERSAL_OPTIONS, ...(WIDGET_OPTIONS[widget] || [])],
        mistaken: RENAMED[widget],
    });
}

// ── option values ────────────────────────────────────────────────────────────
// An option of a fixed shape or a fixed set of values. A bad value warns and is
// dropped, so the widget's own default is used, or replaced by `use`.

/** @typedef {{ ok: (v: any) => boolean, takes: string }} Shape */
/** @typedef {Shape & { using: string, use?: any, keys?: string[], nested?: string }} Check */

/** @param {any} v @returns {boolean} */
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
/** @type {Shape} */
const RANGE = { ok: (v) => Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) && v[0] < v[1], takes: '[lo, hi], two numbers with lo below hi' };
/** @type {Shape} */
const LIST = { ok: Array.isArray, takes: 'an array' };
/** @type {Shape} */
const OBJECT = { ok: (v) => !!v && typeof v === 'object' && !Array.isArray(v), takes: 'an object' };
/** @type {Shape} */
const NUMBER = { ok: finite, takes: 'a number' };
/** @type {Shape} */
const POSITIVE = { ok: (v) => finite(v) && v > 0, takes: 'a number above 0' };
/** @type {Shape} */
const WHOLE = { ok: (v) => Number.isInteger(v) && v > 0, takes: 'a whole number above 0' };
/** @param {...string} values @returns {Shape} */
const oneOf = (...values) => ({ ok: (v) => values.includes(v), takes: values.map((v) => `"${v}"`).join(', ').replace(/, ([^,]*)$/, ' or $1') });

/** @param {Shape} shape @param {string} using @param {any} [use] @returns {Check} */
const check = (shape, using, use) => (use === undefined ? { ...shape, using } : { ...shape, using, use });
/** A list whose object items read only `keys`; a bare string item is fine. @param {string[]} keys @param {string} [using] @returns {Check} */
const items = (keys, using = '[]') => ({ ...check(LIST, using), keys });
const LINK = ['source', 'target', 'label'];
const PLACED = ['id', 'label', 'x', 'y'];

/** Each widget's options of a fixed shape. `using` names the default the widget then takes. @type {Record<string, Record<string, Check>>} */
const SHAPES = {
    likert: { options: check(LIST, '[]') },
    multipleChoice: {
        options: check(LIST, '[]'),
        maxChoices: check({ ok: (v) => v === Infinity || WHOLE.ok(v), takes: WHOLE.takes }, 'no limit'),
        value: check(LIST, '[]'),
    },
    slider: { domain: check(RANGE, '[0, 100]'), step: check(POSITIVE, 'no step') },
    matrix: { questions: check(LIST, '[]'), options: check(LIST, '[]'), value: check(LIST, '[]') },
    lineCone: {
        value: check(OBJECT, '{}'),
        samples: check(WHOLE, '60'),
        seed: check(NUMBER, '7'),
        // An unknown `render` has always drawn the region.
        render: check(oneOf('samples', 'region', 'gradient'), '"region"', 'region'),
    },
    ranking: { options: check(LIST, '["A", "B", "C", "D"]') },
    allocation: {
        options: check(LIST, '["A", "B", "C", "D"]'), total: check(POSITIVE, '100'),
        strategy: check(oneOf('redistribute', 'cap'), '"redistribute"'), step: check(POSITIVE, 'no step'),
        labels: check({ ok: (v) => typeof v === 'boolean', takes: 'true or false' }, 'false'),
        value: check(LIST, 'an equal share each, or 0 each with strategy "cap"'),
    },
    probabilityTokens: { bins: check(LIST, '["Low", "Med", "High"]'), maxTokens: check(WHOLE, '20') },
    interval: { domain: check(RANGE, '[0, 100]'), value: check(OBJECT, '{}') },
    histogram: { bins: check(LIST, '["0-1", "1-2", "2-3", "3-4", "4+"]'), domain: check(RANGE, '[0, 40]'), value: check(LIST, 'the domain\'s low end in each bin') },
    region: { value: check(OBJECT, '{}') },
    thermometer: { domain: check(RANGE, '[0, 100]'), step: check(POSITIVE, 'no step') },
    kanban: { columns: items(['name', 'cards'], '["To do", "Doing", "Done"]') },
    dataModel: { tables: items(['name', 'fields']), relationships: items([...LINK, 'sourceEnd', 'targetEnd']) },
    flowchart: { steps: items([...PLACED, 'kind']), links: items(LINK) },
    conceptMap: { concepts: items(PLACED), links: items(LINK) },
    causalMap: { factors: items(PLACED), links: items([...LINK, 'sign']) },
    decisionTree: { tree: { ...check(OBJECT, '{ label: "Decision" }'), keys: ['label', 'kind', 'branch', 'children'], nested: 'children' } },
    cardSort: { cards: check(LIST, '[]'), categories: check(LIST, '[]'), open: check({ ok: (v) => typeof v === 'boolean', takes: 'true or false' }, 'true', true) },
    whiteboard: { notes: items([...PLACED, 'kind', 'color']), links: items(LINK) },
    stateMachine: {
        states: { ...check(LIST, '[]'), keys: [...PLACED, 'kind', 'color', 'states'], nested: 'states' },
        transitions: items(['source', 'target', 'event']),
        initial: check({ ok: (v) => v === false || typeof v === 'string', takes: 'a state\'s id or false' }, 'the first state'),
        direction: check(oneOf('down', 'right'), 'right when it fits'),
    },
    swimlanes: {
        lanes: items(['name', 'color']),
        steps: items([...PLACED, 'lane', 'kind', 'color']),
        links: items(LINK),
        direction: check(oneOf('right', 'down'), '"right"'),
    },
    classDiagram: {
        classes: items([...PLACED, 'stereotype', 'attributes', 'methods', 'color']),
        relations: items([...LINK, 'kind', 'sourceMultiplicity', 'targetMultiplicity']),
        direction: check(oneOf('down', 'right'), '"down"'),
    },
    sequence: {
        participants: items(['name', 'kind', 'color']),
        messages: items(['source', 'target', 'label', 'kind']),
        autonumber: check({ ok: (v) => typeof v === 'boolean', takes: 'true or false' }, 'false'),
        showActivations: check({ ok: (v) => typeof v === 'boolean', takes: 'true or false' }, 'false'),
    },
    phases: {
        phases: items(['name', 'color']),
        tasks: items(['id', 'label', 'phase', 'section', 'after', 'status', 'color']),
        links: items(['source', 'target']),
    },
    architecture: {
        nodes: { ...check(LIST, '[]'), keys: [...PLACED, 'kind', 'technology', 'description', 'external', 'color', 'nodes'], nested: 'nodes' },
        relationships: items(LINK),
        direction: check(oneOf('down', 'right'), '"down"'),
    },
    labeledValue: { input: check(oneOf('number', 'text'), '"number"'), domain: check(RANGE, '[0, 100]') },
};

/** @param {any} v @returns {string} */
const show = (v) => (typeof v === 'function' ? 'a function'
    : JSON.stringify(v, (_, x) => (typeof x === 'number' && !Number.isFinite(x) ? String(x) : x)) ?? String(v));

/**
 * Warn about a key an item of a list option does not read (a note's `text` for
 * `label`): the item would draw without it. Once per widget, option and key.
 * @param {string} widget @param {string} key @param {any} value @param {Check} c
 */
function checkItemKeys(widget, key, value, c) {
    const keys = /** @type {string[]} */ (c.keys);
    /** @param {any} item @param {string} at */
    const visit = (item, at) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return;
        for (const k of Object.keys(item)) {
            if (keys.includes(k)) continue;
            warn('unknown-option', `widgetitem:${widget}:${key}:${k}`,
                `widgets.${widget}({ ${key} }): ${at} has "${k}", which it does not read, so it is ignored. It reads: ${keys.join(', ')}.`,
                { at, hint: 'Fix the spelling or remove it.' });
        }
        if (c.nested && Array.isArray(item[c.nested])) item[c.nested].forEach((/** @type {any} */ child, /** @type {number} */ i) => visit(child, `${at}.${c.nested}[${i}]`));
    };
    if (Array.isArray(value)) value.forEach((item, i) => visit(item, `${key}[${i}]`));
    else visit(value, key);
}

/**
 * Warn about an option value a widget cannot use, and drop it (or replace it), so
 * the widget builds as it would without it. Returns `opts` itself when every value
 * is fine.
 * @template O
 * @param {string} widget
 * @param {O} opts
 * @returns {O}
 */
function checkWidgetValues(widget, opts) {
    const shapes = SHAPES[widget];
    const given = /** @type {any} */ (opts);
    if (!given || typeof given !== 'object') return opts;
    /** @type {any} */
    let out = given;
    const fix = (/** @type {string} */ key, /** @type {any} */ use) => {
        if (out === given) out = { ...given };
        if (use === undefined) delete out[key]; else out[key] = use;
    };
    if (shapes) {
        for (const key of Object.keys(shapes)) {
            const v = given[key];
            if (v === undefined) continue;
            const c = shapes[key];
            if (c.ok(v)) { if (c.keys) checkItemKeys(widget, key, v, c); continue; }
            warn('invalid-value', `widgetvalue:${widget}:${key}:${show(v)}`,
                `widgets.${widget}({ ${key} }) is ${c.takes}, got ${show(v)}. Using ${c.using}.`, { at: key });
            fix(key, c.use);
        }
    }
    if (widget === 'region' && given.domain !== undefined) {
        const domain = regionDomain(given.domain);
        if (domain !== given.domain) fix('domain', domain);
    }
    return out;
}

/**
 * `region`'s domain, `{ x, y }`, each a range. A bad part is left out, so it
 * takes the default [0, 10].
 * @param {any} domain
 * @returns {any} the domain itself when it is fine
 */
function regionDomain(domain) {
    if (!OBJECT.ok(domain)) {
        warn('invalid-value', `widgetvalue:region:domain:${show(domain)}`,
            `widgets.region({ domain }) is { x, y }, each ${RANGE.takes}, got ${show(domain)}. Using { x: [0, 10], y: [0, 10] }.`, { at: 'domain' });
        return undefined;
    }
    let out = domain;
    for (const axis of ['x', 'y']) {
        const v = domain[axis];
        if (v === undefined || RANGE.ok(v)) continue;
        warn('invalid-value', `widgetvalue:region:domain.${axis}:${show(v)}`,
            `widgets.region({ domain: { ${axis} } }) is ${RANGE.takes}, got ${show(v)}. Using [0, 10].`, { at: `domain.${axis}` });
        if (out === domain) out = { ...domain };
        delete out[axis];
    }
    for (const key of Object.keys(domain)) {
        if (key === 'x' || key === 'y') continue;
        warn('unknown-option', `widgetvalue:region:domain:key:${key}`,
            `widgets.region({ domain: { ${key} } }): the domain has an "x" and a "y", so "${key}" is ignored.`, { at: `domain.${key}` });
    }
    return out;
}

/**
 * A widget's look: its tokens, the design they name, and the theme to put on the
 * spec. The spec's theme carries the resolved widget tokens, so a guide (which
 * reads the theme each frame) and a mark (which took its paint when the widget
 * was built) cannot disagree.
 * @param {import('../types').ThemeSpec | undefined} [theme]
 * @returns {{ t: import('../types').WidgetTokens, design: import('../types').ResolvedWidgetDesign, theme: import('../types').ThemeSpec }}
 */
export function widgetLook(theme) {
    const t = { ...resolveTheme(theme).widget };
    const own = typeof theme === 'string' ? { extends: theme } : (theme || {});
    return {
        t,
        design: designOf(t.design),
        theme: /** @type {any} */ ({ ...own, widget: t }),
    };
}

/**
 * A widget: it warns about options it does not read and values it cannot use, resolves `opts.theme` once
 * with `widgetLook`, and hands both to `build`, which returns the spec.
 * @template O
 * @param {string} name the keyword, as in `WIDGET_OPTIONS`
 * @param {(opts: O, look: ReturnType<typeof widgetLook>) => import('../types').ElicitSpec} build
 * @returns {(opts?: O) => import('../types').ElicitSpec}
 */
export function defineWidget(name, build) {
    return (opts = /** @type {O} */ ({})) => {
        warnUnknownWidgetOptions(name, opts);
        const checked = checkWidgetValues(name, opts);
        const spec = build(checked, widgetLook(/** @type {any} */ (checked).theme));
        const question = /** @type {any} */ (checked).question;
        if (typeof question === 'string' && question) spec.accessibility = { label: question, ...spec.accessibility };
        return spec;
    };
}

/** Room for the prompt over the plot, and at its other edges, in px. */
const PROMPT = 34;
const EDGE = 16;

/**
 * Size a plot to `count` options that tile it: a row of boxes or a stacked list.
 * The band scale's padding is the gap, so the marks and the guides read one
 * geometry and both follow a resize.
 * @param {{ count: number, layout: 'row' | 'list', t: import('../types').WidgetTokens,
 *   width: number, height?: number, size?: number }} o `size`: one option's
 *   height, when the widget has measured it
 * @returns {{ margins: { top: number, right: number, bottom: number, left: number },
 *   height: number, scale: { type: 'band', padding: number, range?: [number, number] },
 *   cell: { width: number, height: number }, promptY: number }}
 *   `promptY`: where the prompt sits, for `guides.prompt(text, { y })`
 */
export function tileLayout({ count, layout, t, width, height, size }) {
    const n = Math.max(1, count);
    const gap = Math.max(0, t.gap);
    if (layout === 'row') {
        // The band's outer padding is one gap, so the margin gives the rest of the edge.
        const side = Math.max(0, EDGE - gap);
        const inner = width - 2 * side;
        const cell = Math.max(1, (inner - (n + 1) * gap) / n);
        const optionHeight = size != null ? size : t.optionHeight;
        const total = height != null ? height : PROMPT + optionHeight + EDGE - 4;
        return {
            margins: { top: PROMPT, right: side, bottom: Math.max(0, total - PROMPT - optionHeight), left: side },
            height: total,
            scale: { type: 'band', padding: gap / (cell + gap) },
            cell: { width: cell, height: optionHeight },
            promptY: -18,
        };
    }
    // The band's outer padding is one gap, above the first row and under the last.
    const top = PROMPT;
    const bottom = Math.max(0, EDGE - 4 - gap);
    // A given height sets the row; otherwise the row sets the height.
    const row = height != null
        ? Math.max(1, (height - top - bottom - (n + 1) * gap) / n)
        : (size != null ? size : t.rowHeight);
    const inner = n * row + (n + 1) * gap;
    return {
        margins: { top, right: EDGE, bottom, left: EDGE },
        height: height != null ? height : top + inner + bottom,
        scale: { type: 'band', padding: gap / (row + gap), range: [0, inner] },
        cell: { width: width - 2 * EDGE, height: row },
        // The first row starts one gap into the plot, so the prompt comes down with it.
        promptY: gap - 18,
    };
}

// ── diagrams and boards ──────────────────────────────────────────────────────

/** A board's margins: room for the prompt over it, asked or not. */
export function boardMargins() {
    return { top: PROMPT, right: EDGE, bottom: EDGE, left: EDGE };
}

/**
 * A name as an id: lower case, words joined by '-'.
 * @param {string} name
 */
export function slug(name) {
    return String(name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * The ids as given, with a number added to each repeat.
 * @param {string[]} ids
 * @returns {string[]}
 */
export function uniqueIds(ids) {
    const seen = new Map();
    return ids.map((id) => {
        const n = (seen.get(id) || 0) + 1;
        seen.set(id, n);
        return n === 1 ? id : `${id}-${n}`;
    });
}
