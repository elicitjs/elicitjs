// @ts-check
// catalog.js — curated agent catalogs, prompt compilation and scoped JSON Schemas.
//
// Zero Node-only dependencies: runs in browsers, Edge runtimes and Node.
// Reads the live vocabulary, compiled namespaces, and shipped `spec.schema.json`.

import specSchema from '../../spec.schema.json' with { type: 'json' };
import {
    WIDGET_OPTIONS, WIDGET_UNIVERSAL_OPTIONS,
    MARK_OPTIONS, EDIT_OPTIONS, CONSTRAINT_OPTIONS, GUIDE_OPTIONS,
    ELEMENT_OPTIONS, LAYOUT_OPTIONS, LOOK_OPTIONS,
    baseMark, baseElement,
} from '../vocabulary.js';
import { NAMESPACES, compile as compileRaw } from '../json/index.js';
import { keywordTables } from '../json/keywords.js';
import { closestKeywords } from '../json/fuzzy.js';
import { validateSpec } from './validate.js';
import { repairSpec } from './repair.js';

/** What each widget asks, in plain words. Shared with `elicitjs-mcp`.
 *  @type {Record<string, string>} */
export const WIDGET_PURPOSE = {
    likert: 'agreement or a rating on a labelled scale',
    multipleChoice: 'pick one option, or up to maxChoices',
    slider: 'one number: how likely, how much',
    matrix: 'rate several items on the same scale',
    lineCone: 'a trend and how unsure they are',
    ranking: 'put a list in order',
    allocation: 'split a total: a budget, points, time',
    probabilityTokens: 'how likely each outcome is, with tokens',
    interval: 'a best guess with a range around it',
    histogram: 'how values spread across bins',
    region: 'an x range and a y range',
    thermometer: 'one number on a vertical scale',
    labeledValue: 'type a number or a short answer',
    kanban: 'cards in columns',
    dataModel: 'database tables and keys',
    flowchart: 'steps and decisions',
    conceptMap: 'concepts and links',
    causalMap: 'causes and effects',
    decisionTree: 'decisions, chances, outcomes',
    stateMachine: 'states and transitions',
    architecture: 'system architecture',
    swimlanes: 'steps in lanes',
    classDiagram: 'UML classes',
    sequence: 'messages in order',
    phases: 'plan in phases',
    cardSort: 'cards into categories',
    whiteboard: 'stickies and arrows',
};

/** Board widgets' input data shapes. Shared with `elicitjs-mcp`.
 *  @type {Record<string, string>} */
export const BOARD_DATA = {
    kanban: '{ columns: [{ name, cards: [string] }] }',
    dataModel: '{ tables: [{ name, fields: [{ name, type, key: "PK"|"FK" }] }], relationships: [{ source: "table.field", target, label }] }',
    flowchart: '{ steps: [{ id, label, kind: "terminal"|"step"|"decision" }], links: [{ source, target, label }] }',
    conceptMap: '{ concepts: [string], links: [{ source, target, label }] }',
    causalMap: '{ factors: [string], links: [{ source, target, sign: "+"|"-" }] }',
    decisionTree: '{ tree: { label, kind: "decision"|"chance"|"outcome", branch, children } }',
    stateMachine: '{ states: [string | { id, label, kind: "state"|"final"|"choice", states }], transitions: [{ source, target, event }] }',
    architecture: '{ nodes: [{ id, label, kind: "person"|"system"|"container"|"component"|"database"|"queue", technology, description, external, nodes }], relationships: [{ source, target, label }] }',
    swimlanes: '{ lanes: [string], steps: [{ id, label, lane, kind: "step"|"decision"|"terminal" }], links: [{ source, target, label }] }',
    classDiagram: '{ classes: [{ id, label, stereotype: ""|"interface"|"abstract"|"enum", attributes: [string], methods: [string] }], relations: [{ source, target, kind: "association"|"inheritance"|"realization"|"composition"|"aggregation"|"dependency", sourceMultiplicity, targetMultiplicity }] }',
    sequence: '{ participants: [string | { name, kind: "participant"|"actor"|"database"|"queue" }], messages: [{ source, target, label, kind: "sync"|"async"|"reply" }], autonumber, showActivations }',
    phases: '{ phases: [string | { name, color }], tasks: [{ id, label, phase, section, after: [id], status: "todo"|"doing"|"done", color }], links: [{ source, target }] }',
    cardSort: '{ cards: [string], categories: [string], open: boolean }',
    whiteboard: '{ notes: [{ id, label, kind: "sticky"|"box"|"text", color: "yellow"|"pink"|"blue"|… }], links: [{ source, target }] }',
};

/** Universal widget options available in JSON specs (excludes JS-only `onChange`). */
export const WIDGET_JSON_COMMON = WIDGET_UNIVERSAL_OPTIONS.filter((o) => o !== 'onChange');

/** @type {import('../json/keywords.js').KeywordTables | null} */
let cachedTables = null;
function getTables() {
    return cachedTables || (cachedTables = keywordTables(NAMESPACES));
}

/** @typedef {'questions' | 'boards' | 'quantitative' | 'spatial' | 'diagrams' | 'glyphs' | 'full'} CatalogPreset */

/**
 * @typedef {{
 *   preset?: CatalogPreset,
 *   widgets?: boolean | string[],
 *   marks?: boolean | string[],
 *   edits?: boolean | string[],
 *   constraints?: boolean | string[],
 *   guides?: boolean | string[],
 *   elements?: boolean | string[],
 *   layouts?: boolean | string[],
 *   looks?: boolean | string[],
 *   maxWidth?: number,
 *   examples?: Array<{ title: string, spec: Record<string, any> }>,
 * }} CatalogOptions
 *
 * @typedef {{
 *   mode?: 'compact' | 'chat' | 'build',
 *   header?: string,
 *   includeBoardData?: boolean,
 *   includeExamples?: boolean,
 * }} PromptOptions
 *
 * @typedef {{
 *   target?: 'json-schema' | 'structured',
 *   title?: string,
 *   baseSchema?: Record<string, any>,
 * }} SchemaOptions
 */

const QUESTION_WIDGETS = Object.keys(WIDGET_OPTIONS).filter((w) => !(w in BOARD_DATA));
const BOARD_WIDGETS = Object.keys(BOARD_DATA);

/** Built-in curated catalog slices.
 *  @type {Record<CatalogPreset, Omit<CatalogOptions, 'preset' | 'maxWidth' | 'examples'>>} */
export const CATALOG_PRESETS = {
    questions: {
        widgets: QUESTION_WIDGETS,
        marks: false,
        edits: false,
        constraints: false,
        guides: false,
        elements: false,
        layouts: false,
        looks: false,
    },
    boards: {
        widgets: BOARD_WIDGETS,
        marks: false,
        edits: false,
        constraints: false,
        guides: false,
        elements: false,
        layouts: false,
        looks: false,
    },
    quantitative: {
        widgets: ['slider', 'thermometer', 'interval', 'allocation', 'probabilityTokens', 'histogram', 'region', 'lineCone'],
        marks: ['bar', 'barX', 'barY', 'point', 'line', 'lineX', 'lineY', 'path', 'area', 'areaX', 'areaY', 'rect', 'rule', 'text', 'tick', 'trend', 'trendBand', 'arc', 'donut', 'waffle', 'dotStack'],
        edits: ['move', 'moveSpan', 'brushSpan', 'brushRect', 'slide', 'resize', 'create', 'remove', 'line.draw', 'line.sweep', 'line.anchor', 'line.moveSeries', 'line.newSeries', 'line.removeSeries', 'stack.edge', 'stack.cut', 'stack.merge', 'trend.intercept', 'trend.slope', 'trend.interceptSpread', 'trend.slopeSpread', 'waffle.fill', 'select'],
        constraints: ['clamp', 'snap', 'maintainSum', 'ordering', 'monotonic', 'spacing', 'follow', 'symmetric', 'count', 'unique'],
        guides: ['rule', 'region', 'remaining', 'tip', 'crosshair', 'annotate', 'quadrants'],
        elements: ['axis', 'axisX', 'axisY', 'grid', 'gridX', 'gridY', 'legend', 'legendColor', 'legendSize'],
        layouts: ['dodge', 'row', 'column', 'grid'],
        looks: false,
    },
    spatial: {
        widgets: ['region'],
        marks: ['geoTile', 'geoBasemap', 'geoPoint', 'geoLine', 'geoPolygon', 'geoRect', 'geoText'],
        edits: ['geo.move', 'geo.create', 'geo.draw', 'geo.moveSeries', 'geo.brush', 'geo.createRect', 'remove', 'editText', 'select', 'view.zoom', 'view.pan'],
        constraints: ['count', 'clamp', 'unique'],
        guides: ['tip', 'annotate'],
        elements: ['legend', 'legendColor'],
        layouts: false,
        looks: false,
    },
    diagrams: {
        widgets: BOARD_WIDGETS,
        marks: ['node', 'link', 'sticker', 'text', 'rect', 'point'],
        edits: ['move', 'create', 'duplicate', 'remove', 'editText', 'select', 'brushSelect', 'network.connect', 'network.rewire', 'network.reverse', 'hierarchy.nest', 'hierarchy.fold', 'sets.assign', 'sets.join', 'sets.leave', 'sets.toggle'],
        constraints: ['contain', 'sets', 'count', 'unique'],
        guides: ['annotate', 'tip', 'region'],
        elements: ['legend', 'legendColor'],
        layouts: ['network.layered', 'network.tree', 'network.force', 'hierarchy.contain', 'sets.contain', 'sets.arrange', 'dodge', 'row', 'column', 'grid', 'pack', 'tidy'],
        looks: ['rough'],
    },
    glyphs: {
        widgets: false,
        marks: ['composite', 'point', 'line', 'path', 'polygon', 'arc', 'donut', 'rect', 'ellipse', 'shape', 'needle', 'face', 'text', 'curve', 'rule'],
        edits: ['move', 'slide', 'resize', 'rotate', 'cycle', 'toggle', 'select'],
        constraints: ['clamp', 'snap', 'maintainSum', 'ordering', 'symmetric'],
        guides: ['annotate', 'tip', 'remaining', 'rule'],
        elements: ['axis', 'axisX', 'axisY', 'axisRadial', 'legend', 'legendColor'],
        layouts: ['row', 'column', 'grid', 'dodge'],
        looks: ['rough'],
    },
    full: {
        widgets: true,
        marks: true,
        edits: true,
        constraints: true,
        guides: true,
        elements: true,
        layouts: true,
        looks: true,
    },
};

/** Bucket name -> namespace key in `keywordTables`. @type {Record<string, string>} */
const BUCKET_NS = {
    widgets: 'widgets',
    marks: 'plot',
    edits: 'edit',
    constraints: 'constraints',
    guides: 'guides',
    elements: 'elements',
    layouts: 'layout',
    looks: 'looks',
};

/**
 * Resolve one catalog bucket (`true` | `false` | `string[]` | undefined) into a Set of valid keywords.
 * @param {string} bucket
 * @param {boolean | string[] | undefined} spec
 * @param {boolean | string[] | undefined} fallback
 * @returns {Set<string>}
 */
function resolveBucket(bucket, spec, fallback) {
    const tables = getTables();
    const ns = BUCKET_NS[bucket];
    const all = [...(tables[ns] ? tables[ns].keys() : [])].sort();
    const val = spec !== undefined ? spec : fallback;
    if (val === true || val === undefined) return new Set(all);
    if (val === false) return new Set();
    if (!Array.isArray(val)) throw new Error(`createCatalog: "${bucket}" must be boolean or string[]`);
    /** @type {Set<string>} */
    const out = new Set();
    const allSet = new Set(all);
    for (const item of val) {
        if (!allSet.has(item)) {
            const near = closestKeywords(item, all);
            throw new Error(`createCatalog: unknown ${bucket} keyword "${item}".${near.length ? ` Did you mean: ${near.join(', ')}?` : ''}`);
        }
        out.add(item);
    }
    return out;
}

/**
 * Format a compact human-readable type string from a JSON Schema property node in `spec.schema.json`.
 * @param {any} node
 * @param {Record<string, any>} defs
 * @param {number} [depth]
 * @returns {string}
 */
function shortType(node, defs, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 3) return '…';
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/$defs/')) {
        const name = node.$ref.slice('#/$defs/'.length);
        if (name === 'fn') return '';
        if (name === 'slot.format') return '"d3 format"';
        if (name === 'option.domain') return '[number, number]';
        return shortType(defs[name], defs, depth + 1) || name;
    }
    if ('const' in node) return JSON.stringify(node.const);
    if (Array.isArray(node.enum)) return node.enum.map((/** @type {any} */ v) => JSON.stringify(v)).join(' | ');
    if (Array.isArray(node.anyOf)) {
        const parts = [...new Set(node.anyOf.map((/** @type {any} */ b) => shortType(b, defs, depth + 1)).filter(Boolean))];
        return parts.join(' | ');
    }
    if (node.type === 'array') {
        if (node.minItems === 2 && node.maxItems === 2) return `[${shortType(node.items, defs, depth + 1)}, ${shortType(node.items, defs, depth + 1)}]`;
        return `${shortType(node.items, defs, depth + 1)}[]`;
    }
    if (node.type === 'object') {
        if (node.properties) {
            const ks = Object.keys(node.properties);
            if (ks.length <= 4) return `{ ${ks.join(', ')} }`;
        }
        return 'object';
    }
    return typeof node.type === 'string' ? node.type : '…';
}

/**
 * Format a question widget's one-line recipe from `spec.schema.json` + `WIDGET_OPTIONS`.
 * @param {string} name
 * @param {Record<string, any>} defs
 * @returns {string}
 */
function widgetLine(name, defs) {
    const def = defs[`widget.${name}`];
    const props = (def && def.properties) || {};
    const opts = (WIDGET_OPTIONS[name] || []).filter((o) => o !== 'stage');
    const parts = opts.map((o) => {
        const t = props[o] ? shortType(props[o], defs) : '';
        return t ? `${o}: ${t}` : o;
    });
    const purpose = WIDGET_PURPOSE[name] || name;
    return `${name}: ${purpose}. { ${parts.join(', ')} }`;
}

/**
 * Deep clone plain JSON data.
 * @param {any} v
 */
function cloneJson(v) {
    return JSON.parse(JSON.stringify(v));
}

/**
 * Prune and optionally lower `spec.schema.json` for a catalog's allowed sets.
 * @param {Record<string, Set<string>>} allow
 * @param {SchemaOptions} [options]
 * @returns {Record<string, any>}
 */
function buildCatalogSchema(allow, options = {}) {
    const target = options.target || 'json-schema';
    const structured = target === 'structured';
    const root = cloneJson(options.baseSchema || specSchema);
    const defs = /** @type {Record<string, any>} */ (root.$defs || {});

    if (options.title) root.title = options.title;
    // Pruned schemas are distinct from the full spec schema: drop `$id` so multiple
    // catalogs can be compiled on one Ajv instance without ID collisions.
    delete root.$id;

    // 1. Prune `widget` top-level union.
    if (root.properties && root.properties.widget && Array.isArray(root.properties.widget.anyOf)) {
        const kept = root.properties.widget.anyOf.filter((/** @type {any} */ entry) => {
            const ref = entry && entry.$ref;
            if (typeof ref !== 'string' || !ref.startsWith('#/$defs/widget.')) return false;
            return allow.widgets.has(ref.slice('#/$defs/widget.'.length));
        });
        if (!kept.length) delete root.properties.widget;
        else root.properties.widget = kept.length === 1 ? kept[0] : { anyOf: kept };
    }

    // 2. Helper to filter a descriptor def whose `properties.type` may be `const` or `enum` (e.g. `mark.bar`).
    /**
     * @param {string} defKey
     * @param {Set<string>} allowed
     * @returns {boolean}
     */
    const pruneDescriptorDef = (defKey, allowed) => {
        const def = defs[defKey];
        if (!def || !def.properties || !def.properties.type) return false;
        const t = def.properties.type;
        if (typeof t.const === 'string') return allowed.has(t.const);
        if (Array.isArray(t.enum)) {
            const next = t.enum.filter((/** @type {string} */ k) => allowed.has(k));
            if (!next.length) return false;
            def.properties.type = next.length === 1 ? { const: next[0] } : { enum: next };
            return true;
        }
        return false;
    };

    /**
     * Filter a `slot.*` union in `$defs` against one or more prefix->allowed maps.
     * @param {string} slotKey
     * @param {Array<[string, Set<string>]>} matchers
     * @returns {boolean} true if any entry remains
     */
    const pruneSlot = (slotKey, matchers) => {
        const slot = defs[slotKey];
        if (!slot || !Array.isArray(slot.anyOf)) return false;
        const kept = slot.anyOf.filter((/** @type {any} */ entry) => {
            const ref = entry && entry.$ref;
            if (typeof ref !== 'string' || !ref.startsWith('#/$defs/')) {
                // Keep `{ fn }` only when not lowering for structured LLM output.
                return !structured;
            }
            const name = ref.slice('#/$defs/'.length);
            if (name === 'fn') return !structured;
            for (const [prefix, allowed] of matchers) {
                if (name.startsWith(prefix)) return pruneDescriptorDef(name, allowed);
            }
            return true;
        });
        if (!kept.length) {
            delete defs[slotKey];
            return false;
        }
        defs[slotKey] = kept.length === 1 ? kept[0] : { anyOf: kept };
        return true;
    };

    const hasMarks = pruneSlot('slot.marks', [['mark.', allow.marks], ['element.', allow.elements]]);
    const hasElements = pruneSlot('slot.elements', [['element.', allow.elements]]);
    const hasEdits = pruneSlot('slot.edit', [['edit.', allow.edits]]);
    pruneSlot('slot.edits', [['edit.', allow.edits]]);
    if (!hasEdits) {
        delete defs['slot.edits'];
        delete defs['slot.edit[]'];
    }
    const hasConstraints = pruneSlot('slot.constraints', [['constraint.', allow.constraints]]);
    if (!hasConstraints) delete defs['slot.constraints|slot.constraints[]'];
    const hasGuides = pruneSlot('slot.guides', [['guide.', allow.guides]]);
    const hasLayouts = pruneSlot('slot.layout', [['layout.', allow.layouts]]);
    const hasLooks = pruneSlot('slot.looks', [['look.', allow.looks]]);

    // 3. Prune top-level spec properties that correspond to disabled buckets.
    const props = root.properties || {};
    if (!hasMarks) delete props.marks;
    if (!hasElements) delete props.elements;
    if (!hasGuides) delete props.guides;
    if (!hasConstraints) delete props.constraints;
    if (!hasLayouts) delete props.layout;
    if (!hasLooks) delete props.looks;
    if (!hasEdits) delete props.view;

    const widgetOnly = allow.widgets.size > 0 && !hasMarks && !hasElements && !hasGuides && !hasConstraints && !hasLayouts && !hasLooks;
    if (widgetOnly) {
        for (const k of ['data', 'schema', 'scales', 'axes', 'legends', 'projection', 'lock', 'context', 'effects', 'motion', 'clip', 'overflow', 'focusOutline', 'margins', 'renderer', 'stage', 'stageLabels', 'onChange']) {
            delete props[k];
        }
    }

    // 4. Clean up dangling `$ref`s to pruned slots (always) and lower for LLM structured outputs (`target: 'structured'`).
    if (structured) {
        delete root.$schema;
        delete root.$id;
        delete props.onChange;
    }

    /** Recursively drop references to pruned `$defs` (and `{ "$ref": "#/$defs/fn" }` + `onChange` in structured mode).
     *  @param {any} node @returns {any} */
    const clean = (node) => {
        if (Array.isArray(node)) return node.map(clean);
        if (!node || typeof node !== 'object') return node;
        if (node.properties && typeof node.properties === 'object') {
            if (structured) delete node.properties.onChange;
            for (const [k, v] of Object.entries(node.properties)) {
                if (structured && v && typeof v === 'object' && v.$ref === '#/$defs/fn') {
                    delete node.properties[k];
                } else if (v && typeof v === 'object' && typeof v.$ref === 'string' && v.$ref.startsWith('#/$defs/')) {
                    const targetDef = v.$ref.slice('#/$defs/'.length);
                    if (!(targetDef in defs)) delete node.properties[k];
                    else node.properties[k] = clean(v);
                } else if (v && typeof v === 'object' && v.type === 'array' && v.items && typeof v.items.$ref === 'string' && v.items.$ref.startsWith('#/$defs/')) {
                    const targetDef = v.items.$ref.slice('#/$defs/'.length);
                    if (!(targetDef in defs)) delete node.properties[k];
                    else node.properties[k] = clean(v);
                } else {
                    const next = clean(v);
                    if (next === null) delete node.properties[k];
                    else node.properties[k] = next;
                }
            }
        }
        if (Array.isArray(node.anyOf)) {
            const next = node.anyOf
                .filter((/** @type {any} */ b) => {
                    if (!b || typeof b !== 'object') return true;
                    if (structured && b.$ref === '#/$defs/fn') return false;
                    if (typeof b.$ref === 'string' && b.$ref.startsWith('#/$defs/')) {
                        return b.$ref.slice('#/$defs/'.length) in defs;
                    }
                    if (b.type === 'array' && b.items && typeof b.items.$ref === 'string' && b.items.$ref.startsWith('#/$defs/')) {
                        return b.items.$ref.slice('#/$defs/'.length) in defs;
                    }
                    return true;
                })
                .map(clean)
                .filter((/** @type {any} */ x) => x !== null);
            if (!next.length) return null;
            if (next.length === 1) return next[0];
            node.anyOf = next;
        }
        if (node.items) {
            const nextItems = clean(node.items);
            if (nextItems === null) return null;
            node.items = nextItems;
        }
        if (node.additionalProperties && typeof node.additionalProperties === 'object') {
            node.additionalProperties = clean(node.additionalProperties) || false;
        }
        return node;
    };

    clean(root);
    for (const k of Object.keys(defs)) {
        const next = clean(defs[k]);
        if (next === null) delete defs[k];
        else defs[k] = next;
    }

    // 5. Garbage-collect unreachable `$defs` starting from `root.properties`.
    /** @type {Set<string>} */
    const reachable = new Set();
    /** @param {any} node */
    const markRefs = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(markRefs); return; }
        if (typeof node.$ref === 'string' && node.$ref.startsWith('#/$defs/')) {
            const name = node.$ref.slice('#/$defs/'.length);
            if (!reachable.has(name) && name in defs) {
                reachable.add(name);
                markRefs(defs[name]);
            }
        }
        for (const v of Object.values(node)) markRefs(v);
    };
    markRefs(root.properties);

    /** @type {Record<string, any>} */
    const prunedDefs = {};
    for (const k of Object.keys(defs).sort()) {
        if (reachable.has(k)) prunedDefs[k] = defs[k];
    }
    if (Object.keys(prunedDefs).length) root.$defs = prunedDefs;
    else delete root.$defs;

    return root;
}

/**
 * Create a curated ElicitJS agent catalog with scoped prompt compilation,
 * pruned JSON Schemas, validation, lossless repair and compilation.
 *
 * @param {CatalogOptions} [options]
 */
export function createCatalog(options = {}) {
    const presetName = options.preset;
    if (presetName !== undefined && !(presetName in CATALOG_PRESETS)) {
        const known = Object.keys(CATALOG_PRESETS);
        throw new Error(`createCatalog: unknown preset "${presetName}". Presets: ${known.join(', ')}.`);
    }
    const base = presetName ? CATALOG_PRESETS[presetName] : CATALOG_PRESETS.full;

    /** @type {Record<string, Set<string>>} */
    const allow = {
        widgets: resolveBucket('widgets', options.widgets, base.widgets),
        marks: resolveBucket('marks', options.marks, base.marks),
        edits: resolveBucket('edits', options.edits, base.edits),
        constraints: resolveBucket('constraints', options.constraints, base.constraints),
        guides: resolveBucket('guides', options.guides, base.guides),
        elements: resolveBucket('elements', options.elements, base.elements),
        layouts: resolveBucket('layouts', options.layouts, base.layouts),
        looks: resolveBucket('looks', options.looks, base.looks),
    };

    const maxWidth = options.maxWidth;
    const customExamples = Array.isArray(options.examples) ? options.examples : [];

    const catalog = {
        allow,

        /**
         * Compile a token-efficient system prompt describing only what this catalog enables.
         * @param {PromptOptions} [promptOptions]
         * @returns {string}
         */
        prompt(promptOptions = {}) {
            const defs = /** @type {Record<string, any>} */ (specSchema.$defs || {});
            const lines = [];
            if (promptOptions.header) lines.push(promptOptions.header, '');
            else lines.push('Generate an interactive ElicitJS JSON spec. Gestures write back to rows; the rows are the person\'s answer.', '');

            const qWidgets = [...allow.widgets].filter((w) => !(w in BOARD_DATA));
            const bWidgets = [...allow.widgets].filter((w) => w in BOARD_DATA);

            if (qWidgets.length) {
                lines.push(`Question widgets ({ "widget": { "type": "<name>", ... } }; universal options: ${WIDGET_JSON_COMMON.join(', ')}; "value" seeds the answer):`);
                for (const w of qWidgets) lines.push(`- ${widgetLine(w, defs)}`);
                lines.push('');
            }
            if (bWidgets.length) {
                lines.push('Board widgets ({ "widget": { "type": "<name>", "question": "...", ... } }):');
                for (const w of bWidgets) {
                    const shape = promptOptions.includeBoardData && BOARD_DATA[w] ? ` Data: ${BOARD_DATA[w]}` : '';
                    lines.push(`- ${w}: ${WIDGET_PURPOSE[w] || w}.${shape}`);
                }
                lines.push('');
            }
            if (allow.marks.size) {
                lines.push('Custom specs: { "width", "height", "title", "caption", "data", "schema", "marks": [{ "type", "channels": { ... } }], "constraints": [...] }.');
                lines.push('Rules: put domains in `schema` (not channels), put `constraints` at the root (not marks), use `fill`/`stroke` (not `color`) and `size` (not `r`), and attach an `edit` on each channel the person should change.');
                lines.push(`Allowed marks: ${[...allow.marks].join(', ')}.`);
                if (allow.edits.size) lines.push(`Allowed edits: ${[...allow.edits].join(', ')}.`);
                if (allow.constraints.size) lines.push(`Allowed constraints: ${[...allow.constraints].join(', ')}.`);
                if (allow.guides.size) lines.push(`Allowed guides: ${[...allow.guides].join(', ')}.`);
                if (allow.elements.size) lines.push(`Allowed elements: ${[...allow.elements].join(', ')}.`);
                if (allow.layouts.size) lines.push(`Allowed layouts: ${[...allow.layouts].join(', ')}.`);
                if (allow.looks.size) lines.push(`Allowed looks: ${[...allow.looks].join(', ')}.`);
                lines.push('');
            }
            if (typeof maxWidth === 'number') {
                lines.push(`Keep "width" at ${maxWidth} or less.`);
            }
            if (promptOptions.includeExamples !== false && customExamples.length) {
                lines.push('', 'Examples:');
                for (const ex of customExamples) {
                    lines.push(`- ${ex.title}: ${JSON.stringify(ex.spec)}`);
                }
            }
            return lines.join('\n').trim();
        },

        /**
         * Generate a pruned JSON Schema covering only this catalog's enabled vocabulary.
         * @param {SchemaOptions} [schemaOptions]
         * @returns {Record<string, any>}
         */
        schema(schemaOptions = {}) {
            return buildCatalogSchema(allow, schemaOptions);
        },

        /**
         * Validate a JSON spec against ElicitJS rules and this catalog's allowlist.
         * @param {any} json
         * @param {Omit<import('./validate.js').ValidateOptions, 'catalog'>} [opts]
         */
        validate(json, opts = {}) {
            return validateSpec(json, {
                ...(typeof maxWidth === 'number' ? { maxWidth } : {}),
                ...opts,
                catalog,
            });
        },

        /**
         * Deterministically repair common LLM slips in a JSON spec.
         * @param {any} json
         * @param {import('./repair.js').RepairOptions} [opts]
         */
        repair(json, opts = {}) {
            return repairSpec(json, {
                ...(typeof maxWidth === 'number' ? { maxWidth } : {}),
                ...opts,
            });
        },

        /**
         * Optionally repair, validate against this catalog, and compile a JSON spec for `Elicit()`.
         * @param {any} json
         * @param {{ repair?: boolean, lossy?: boolean, validate?: boolean, functions?: Record<string, Function> }} [opts]
         */
        compile(json, opts = {}) {
            const { repair = false, lossy = false, validate = true, functions } = opts;
            let working = json;
            /** @type {import('./repair.js').SpecRepair[]} */
            let repairs = [];
            if (repair) {
                const rep = repairSpec(json, { lossy, ...(typeof maxWidth === 'number' ? { maxWidth } : {}) });
                working = rep.spec;
                repairs = rep.repairs;
            }
            const validation = validate ? catalog.validate(working, { functions }) : null;
            if (validation && validation.errors.length) {
                const detail = validation.errors.map((e) => `${e.path}: ${e.message}${e.hint ? ` ${e.hint}` : ''}`).join('\n');
                throw new Error(`[elicit] catalog.compile failed with ${validation.errors.length} error${validation.errors.length > 1 ? 's' : ''}:\n${detail}`);
            }
            const compiled = compileRaw(working, functions ? { functions } : undefined);
            return { spec: compiled, json: working, repairs, validation };
        },
    };

    return catalog;
}

// Keep vocabulary references accessible if needed.
void MARK_OPTIONS; void EDIT_OPTIONS; void CONSTRAINT_OPTIONS; void GUIDE_OPTIONS;
void ELEMENT_OPTIONS; void LAYOUT_OPTIONS; void LOOK_OPTIONS; void baseMark; void baseElement;
