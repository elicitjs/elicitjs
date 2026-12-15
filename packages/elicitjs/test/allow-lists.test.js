// Every mark factory's option vocabulary (src/vocabulary.js) is exactly the set of
// options its body READS. Both directions: an option the body reads that the list
// lacks warns falsely at run time; one the list names that the body never reads
// is a silent no-op that validates clean (needle's arc/orient/start/end were).
// Static: the reads are the keys destructured from `opts`/`options` and any
// `opts.key` / `options.key` member access in the factory's file.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MARK_OPTIONS, MARK_UNIVERSAL_OPTIONS, MARK_SHORTHANDS, GUIDE_OPTIONS, GUIDE_UNIVERSAL_OPTIONS, UI_OPTIONS, CONSTRAINT_OPTIONS, CONSTRAINT_UNIVERSAL_OPTIONS, WIDGET_OPTIONS, WIDGET_UNIVERSAL_OPTIONS } from '../src/vocabulary.js';
import { tick, attach } from './helpers.js';

const FILE = {
    arc: 'arc', area: 'area', bar: 'bar', composite: 'composite', curve: 'curve', dotStack: 'dotStack',
    ellipse: 'ellipse', face: 'face', image: 'image', geoBasemap: 'geo', geoTile: 'geo', geoPoint: 'geo', geoPolygon: 'geo',
    geoLine: 'geo', geoText: 'geo', geoRect: 'geo', line: 'line', link: 'link', needle: 'needle', node: 'node',
    point: 'point', port: 'port', rect: 'rect', rule: 'rule', shape: 'shape', sticker: 'sticker', text: 'text', tick: 'tick', track: 'track', trend: 'trend',
    trendBand: 'trendBand', waffle: 'waffle',
};

/** The factory's source: from `mark: '<name>'` to the next factory's `mark:` (or EOF). */
function factorySource(name) {
    const src = readFileSync(new URL(`../src/plot/${FILE[name]}.js`, import.meta.url), 'utf8');
    const start = src.indexOf(`mark: '${name}'`);
    if (start < 0) throw new Error(`no normalizeMarkOptions for ${name}`);
    const next = src.slice(start + 1).search(/mark: '\w+'/);
    return src.slice(start, next < 0 ? undefined : start + 1 + next);
}

/** Option names the source reads off the normalized options object. */
function readsOf(src) {
    const keys = new Set();
    // const { a, b: alias, c = 1 } = opts;
    for (const m of src.matchAll(/const \{([\s\S]*?)\} = (?:opts|options);/g)) {
        // Strip line comments — but not the `//` inside a URL default ('https://…').
        for (const part of m[1].replace(/(^|\s)\/\/[^\n]*/g, '$1').split(',')) {
            const k = part.trim().split(/[:=\s]/)[0];
            if (k) keys.add(k);
        }
    }
    // opts.key / options.key (a rejected option read only to warn about it —
    // needle's options[dead] — is deliberately not a read)
    for (const m of src.matchAll(/\b(?:opts|options)\.(\w+)/g)) keys.add(m[1]);
    // resolveHandles(scales, opts) reads the handle trio off the options directly.
    if (/resolveHandles\(\s*scales,\s*(?:opts|options)\s*[,)]/.test(src)) {
        for (const k of ['handles', 'handleSize', 'handleColor']) keys.add(k);
    }
    return keys;
}

const universal = new Set([...MARK_UNIVERSAL_OPTIONS, ...MARK_SHORTHANDS]);

describe('mark option vocabularies match the factory bodies', () => {
    for (const [name, allow] of Object.entries(MARK_OPTIONS)) {
        it(`${name}`, () => {
            const reads = readsOf(factorySource(name));
            const undeclared = [...reads].filter((k) => !universal.has(k) && !allow.includes(k) && k !== 'channels');
            const unread = allow.filter((k) => !reads.has(k));
            expect({ undeclared, unread }).toEqual({ undeclared: [], unread: [] });
        });
    }
});

// Guides: the same two-way check against each guide factory's body.
const GUIDE_FILE = {
    rule: 'guides/rule', region: 'guides/region', remaining: 'guides/remaining', proximity: 'guides/proximity',
    tip: 'guides/tip', crosshair: 'guides/crosshair', custom: 'guides/custom', image: 'guides/image', annotate: 'guides/annotate',
    prompt: 'widgets/theme', options: 'widgets/theme', cellGrid: 'widgets/theme',
    sliderTrack: 'widgets/theme', quadrants: 'widgets/theme',
};

/** The guide factory's source: from its `export function` to the next one (or EOF). */
function guideSource(name) {
    const src = readFileSync(new URL(`../src/${GUIDE_FILE[name]}.js`, import.meta.url), 'utf8');
    const start = src.indexOf(`export function ${name}(`);
    if (start < 0) throw new Error(`no guide factory ${name}`);
    const next = src.indexOf('export function ', start + 1);
    return src.slice(start, next < 0 ? undefined : next);
}

/** Option names a guide factory reads off its options (`options`, or quadrants' `labels`). */
function guideReadsOf(src) {
    const keys = new Set();
    // Drop block comments first: an inline JSDoc cast carries braces of its own.
    src = src.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of src.matchAll(/const \{([^{}]*)\} = (?:options|labels|resolveGuideOptions\(options, ctx(?:, [^;]*)?\));/g)) {
        for (const part of m[1].split(',')) {
            const k = part.trim().split(/[:=\s]/)[0];
            if (k) keys.add(k);
        }
    }
    for (const m of src.matchAll(/\boptions\.(\w+)/g)) keys.add(m[1]);
    return keys;
}

describe('guide option vocabularies match the factory bodies', () => {
    it('every guide has a source file listed', () => {
        expect(Object.keys(GUIDE_OPTIONS).sort()).toEqual(Object.keys(GUIDE_FILE).sort());
    });
    for (const [name, allow] of Object.entries(GUIDE_OPTIONS)) {
        it(`${name}`, () => {
            const src = guideSource(name);
            const reads = guideReadsOf(src);
            const undeclared = [...reads].filter((k) => !GUIDE_UNIVERSAL_OPTIONS.includes(k) && !allow.includes(k));
            const unread = allow.filter((k) => !reads.has(k));
            expect({ undeclared, unread }).toEqual({ undeclared: [], unread: [] });
            // custom takes a builder, so its options are not validated.
            if (name !== 'custom') expect(src).toContain(`warnUnknownGuideOptions('${name}'`);
        });
    }
});

// ── constraints: the same contract, over src/constraints ────────────────────
// Each factory destructures its options from `constraintOptions('<name>', options)`.
// `custom` takes a rule and a meta object, not options, so it is skipped.
describe('constraint option vocabularies match the factory bodies', () => {
    for (const [name, allow] of Object.entries(CONSTRAINT_OPTIONS)) {
        if (name === 'custom') continue;
        it(`${name}`, () => {
            const src = readFileSync(new URL(`../src/constraints/${name}.js`, import.meta.url), 'utf8');
            const m = src.match(new RegExp(`const \\{([^}]*)\\} = constraintOptions\\('${name}', options\\);`));
            expect(m, `${name} validates its options with constraintOptions`).toBeTruthy();
            const reads = new Set(m[1].split(',').map((p) => p.trim().split(/[:=\s]/)[0]).filter(Boolean));
            const known = [...CONSTRAINT_UNIVERSAL_OPTIONS, ...allow];
            const undeclared = [...reads].filter((k) => !known.includes(k));
            const unread = known.filter((k) => !reads.has(k));
            expect({ undeclared, unread }).toEqual({ undeclared: [], unread: [] });
        });
    }
});

// ── ui parts: the same contract, over src/ui ────────────────────────────────
const UI_FILE = { attach: 'attach', contextMenu: 'parts/contextMenu', actions: 'parts/actions', handles: 'parts/handles', network: 'network', sets: 'sets' };

describe('ui option vocabularies match the part bodies', () => {
    it('every part has a source file listed', () => {
        expect(Object.keys(UI_OPTIONS).sort()).toEqual(Object.keys(UI_FILE).sort());
    });
    for (const [name, allow] of Object.entries(UI_OPTIONS)) {
        it(`${name}`, () => {
            const src = readFileSync(new URL(`../src/ui/${UI_FILE[name]}.js`, import.meta.url), 'utf8');
            const reads = readsOf(src);
            const undeclared = [...reads].filter((k) => !allow.includes(k));
            const unread = allow.filter((k) => !reads.has(k));
            expect({ undeclared, unread }).toEqual({ undeclared: [], unread: [] });
            expect(src).toContain(`warnUnknownUiOptions('${name}'`);
        });
    }
});

// ── widgets: the same contract, over src/widgets ───────────────────────────
const WIDGET_FILE = {
    likert: 'likert', multipleChoice: 'choice', slider: 'slider', matrix: 'matrix', lineCone: 'lineCone',
    ranking: 'ranking', allocation: 'allocation', probabilityTokens: 'probabilityTokens', interval: 'interval',
    histogram: 'histogram', region: 'region', thermometer: 'thermometer', labeledValue: 'labeledValue',
    kanban: 'kanban', dataModel: 'dataModel', flowchart: 'flowchart',
    conceptMap: 'conceptMap', causalMap: 'causalMap', decisionTree: 'decisionTree', cardSort: 'cardSort', whiteboard: 'whiteboard',
    stateMachine: 'stateMachine', architecture: 'architecture', swimlanes: 'swimlanes', classDiagram: 'classDiagram', sequence: 'sequence', phases: 'phases',
};

/** Option names a widget reads off `opts` (its own `options` option is not the bag).
 *  `defineWidget` reads `theme` for every widget. */
function widgetReadsOf(src) {
    const keys = new Set(['theme']);
    for (const m of src.matchAll(/const \{([\s\S]*?)\} = opts;/g)) {
        // Drop comments and array / object defaults, whose commas are not keys.
        const body = m[1].replace(/(^|\s)\/\/[^\n]*/g, '$1').replace(/\[[^\]]*\]/g, '').replace(/\{[^}]*\}/g, '');
        for (const part of body.split(',')) {
            const k = part.trim().split(/[:=\s]/)[0];
            if (k) keys.add(k);
        }
    }
    for (const m of src.matchAll(/\bopts\.(\w+)/g)) keys.add(m[1]);
    return keys;
}

describe('widget option vocabularies match the widget bodies', () => {
    it('every widget has a source file listed', () => {
        expect(Object.keys(WIDGET_OPTIONS).sort()).toEqual(Object.keys(WIDGET_FILE).sort());
    });
    for (const [name, allow] of Object.entries(WIDGET_OPTIONS)) {
        it(`${name}`, () => {
            const src = readFileSync(new URL(`../src/widgets/${WIDGET_FILE[name]}.js`, import.meta.url), 'utf8');
            const reads = widgetReadsOf(src);
            const known = [...WIDGET_UNIVERSAL_OPTIONS, ...allow];
            const undeclared = [...reads].filter((k) => !known.includes(k));
            const unread = known.filter((k) => !reads.has(k));
            expect({ undeclared, unread }).toEqual({ undeclared: [], unread: [] });
            // defineWidget calls warnUnknownWidgetOptions(name, opts) first.
            expect(src).toContain(`defineWidget('${name}'`);
        });
    }
});
