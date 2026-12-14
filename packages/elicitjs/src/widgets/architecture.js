// @ts-check
// architecture.js: a minimal, structured software architecture diagram. People,
// systems, containers, components, databases and queues, optionally grouped in
// boundaries, joined by labelled relationships.
// Plain-chart twin: a network whose nodes (`kind`) have a name, a technology
// and a description, a nesting table that puts an element in its boundary, and
// a directed relationships table. Cards show name, description and details.
// External elements use a dashed border. The seed is placed from the
// inside out (`placeCompound`); an element added later is placed by
// `layout.network.layered`. Its UI preset is `architecture.ui(chart)`.

import { move, create, remove, editText, hierarchy, network } from '../edit/index.js';
import { contain } from '../constraints/index.js';
import { composite, rect, text, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock, measureText } from '../core/measure.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { placeFitting, toData } from './place.js';
import { COLORS, DIAGRAM, colorName, tintsFor, paintFor, swatchOf } from './palette.js';

const KINDS = ['person', 'system', 'container', 'component', 'database', 'queue', 'boundary'];
/** The element kinds, as the menu names them. */
const KIND_NAMES = {
    person: 'Person', system: 'Software System', container: 'Container', component: 'Component',
    database: 'Database', queue: 'Queue', boundary: 'Boundary',
};
const isBoundary = (/** @type {any} */ d) => d.kind === 'boundary';
const isElement = (/** @type {any} */ d) => d.kind !== 'boundary';
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** Card geometry & typography, in px. */
const W = 192;
const PAD = 15;
/** Room in a boundary round what it holds, with its name across the top. */
const BOX_PAD = { top: 44, right: 18, bottom: 18, left: 18 };
const NAME = { fontSize: 14, fontWeight: 600 };
const DESC = { fontSize: 12.5, lineHeight: 17 };
const DETAIL = { fontSize: 11.5, lineHeight: 16 };
const LABEL_SIZE = 12;
const inner = W - PAD * 2;

/** Measure the same lines the three editable fields draw. @param {any} d */
function geometry(d) {
    const kind = KIND_NAMES[/** @type {keyof typeof KIND_NAMES} */ (d.kind)] || 'Container';
    const tag = d.technology ? kind + ' ·' : kind;
    const tagWidth = measureText(tag, DETAIL) + 7;
    const stacked = !!d.technology && measureText(d.technology, DETAIL) + tagWidth > inner;
    const name = measureBlock(d.label, { maxWidth: inner, ...NAME });
    const desc = d.description && measureBlock(d.description, { maxWidth: inner, ...DESC });
    const tech = stacked ? measureBlock(d.technology, { maxWidth: inner, ...DETAIL }) : null;
    const descOffset = name.height + 5;
    const detailOffset = name.height + (desc ? 5 + desc.height : 0) + 9;
    const h = detailOffset + DETAIL.lineHeight + (tech ? tech.height : 0) + 2 * PAD;
    const top = -h / 2 + PAD;
    return {
        h, nameTop: top, descTop: top + descOffset, detailTop: top + detailOffset,
        tag: stacked ? kind : tag, techX: stacked ? 0 : tagWidth,
        techTop: top + detailOffset + (stacked ? DETAIL.lineHeight : 0),
    };
}

/** @type {Map<string, ReturnType<typeof geometry>>} */
const cache = new Map();
/** @param {any} d */
function geo(d) {
    const key = JSON.stringify([d.kind, d.label, d.description, d.technology]);
    let g = cache.get(key);
    if (!g) {
        if (cache.size > 500) cache.clear();
        g = geometry(d);
        cache.set(key, g);
    }
    return g;
}

/** @type {(opts?: import('../types').ArchitectureOptions) => import('../types').ElicitSpec} */
const build = defineWidget('architecture', (opts, look) => {
    const {
        question = '',
        nodes = [],
        relationships = [],
        direction,
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;
    const table = tintsFor(t);

    // Flatten the nested nodes, each with its boundary's index.
    /** @type {{ given: any, parent: number | null }[]} */
    const flat = [];
    /** @param {any[]} list @param {number | null} parent */
    const walk = (list, parent) => {
        for (const e of list) {
            const given = typeof e === 'string' ? { label: e } : (e || {});
            const at = flat.length;
            flat.push({ given, parent });
            if (Array.isArray(given.nodes)) walk(given.nodes, at);
        }
    };
    walk(nodes, null);
    const ids = uniqueIds(flat.map(({ given }, i) => (given.id != null ? String(given.id)
        : slug(String(given.label ?? '')) || `${given.kind || 'element'}-${i + 1}`)));
    /** @type {any[]} */
    const rows = flat.map(({ given }, i) => {
        const holds = Array.isArray(given.nodes);
        const kind = holds ? 'boundary' : KINDS.includes(given.kind) ? given.kind : 'container';
        return {
            id: ids[i],
            label: String(given.label ?? ''),
            kind,
            technology: String(given.technology ?? ''),
            description: given.description == null ? '' : String(given.description),
            external: !!given.external,
            color: colorName(given.color),
            x: given.x ?? null,
            y: given.y ?? null,
            w: null,
            h: null,
        };
    });
    /** @type {{ child: string, parent: string }[]} */
    const nesting = flat.flatMap(({ parent }, i) => (parent == null ? [] : [{ child: ids[i], parent: ids[parent] }]));
    const links = relationships.map((r) => ({
        source: String(r.source),
        target: String(r.target),
        label: r.label == null ? '' : String(r.label),
    }));

    // Place the seed from the inside out: down when it fits across, else right.
    const margins = boardMargins();
    const parentOf = new Map(nesting.map((n) => [n.child, n.parent]));
    const items = rows.map((d) => {
        const group = isBoundary(d);
        return { id: d.id, parent: parentOf.get(d.id) ?? null, w: group ? 0 : W, h: group ? 0 : geo(d).h };
    });
    const edges = links.map((l) => ({
        source: l.source,
        target: l.target,
        label: l.label ? { w: Math.min(160, measureText(l.label, { fontSize: LABEL_SIZE })) + 14, h: LABEL_SIZE + 10 } : null,
    }));
    const options = { gap: 32, rankGap: 72, pad: BOX_PAD, inner: { gap: 28, rankGap: 68 }, minContainer: { w: 220, h: 120 } };
    const room = (width ?? 640) - margins.left - margins.right;
    let placed = placeFitting(items, edges, options, direction ?? 'down', room);
    if (!direction && placed.width > room) {
        const right = placeFitting(items, edges, options, 'right', room);
        if (right.width < placed.width) placed = right;
    }
    const W0 = width ?? Math.max(640, Math.ceil(placed.width + 48) + margins.left + margins.right);
    const plotW = W0 - margins.left - margins.right;
    const H = height ?? Math.max(360, Math.min(1400, placed.height + 48)) + margins.top + margins.bottom;
    const plotH = H - margins.top - margins.bottom;
    if (!rows.every((d) => isBoundary(d) || (d.x != null && d.y != null))) {
        const at = toData(placed.at, placed, { width: plotW, height: plotH });
        for (const d of rows) {
            const p = at.get(d.id);
            if (p && (d.x == null || d.y == null)) { d.x = p.x; d.y = p.y; }
        }
    }
    for (const d of rows) {
        if (!isBoundary(d)) continue;
        const p = placed.at.get(d.id);
        d.w = Math.round(p ? p.w : 240);
        d.h = Math.round(p ? p.h : 140);
    }

    const paint = (/** @type {any} */ d) => paintFor(d.color, { fill: t.surface, stroke: d.external ? t.grip : t.stroke }, t);
    const port = network.connect({ name: 'link', table: 'relationships', defaults: { label: 'Uses' } });
    /** A new element of each kind, with words to type over. @param {string} kind @param {string} label */
    const make = (kind, label) => create({
        name: `add${kind[0].toUpperCase()}${kind.slice(1)}`,
        gesture: 'commit',
        defaults: {
            kind, label, technology: kind === 'person' || kind === 'system' ? '' : 'Technology',
            description: 'What it does', external: false, color: 'none',
        },
    });

    return {
        width: W0,
        height: H,
        margins,
        theme: look.theme,
        axes: false,
        onChange,
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: KINDS },
                        technology: { type: 'categorical', open: true },
                        description: { type: 'categorical', open: true },
                        external: { type: 'boolean' },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                        w: { type: 'quantitative', domain: [0, 3000], default: 240 },
                        h: { type: 'quantitative', domain: [0, 3000], default: 140 },
                    },
                },
                nesting: {
                    nesting: true,
                    fields: { child: { type: 'child' }, parent: { type: 'parent' } },
                },
                relationships: {
                    role: 'links',
                    directed: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        label: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { nodes: rows, nesting, relationships: links },
        // Only a boundary holds elements.
        constraints: [contain({ parent: isBoundary })],
        layout: [
            layout.hierarchy.contain({ where: isBoundary, padding: BOX_PAD, fit: true }),
            layout.network.layered({ table: 'relationships', direction: placed.direction, gap: 32, rankGap: 72 }),
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A boundary: a soft rounded group panel with its name and type across the top.
            composite({
                id: 'boundary',
                where: isBoundary,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'boundary/box',
                        cornerRadius: DIAGRAM.groupRadius,
                        strokeWidth: DIAGRAM.hairlineWidth,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            create({ name: 'addBoundary', gesture: 'commit', defaults: { kind: 'boundary', label: 'Group', technology: '', description: '', external: false, color: 'none', w: 240, h: 140 } }),
                            // Removing a boundary removes what it holds, and their relationships.
                            remove({ name: 'removeBoundary', gesture: 'commit' }),
                        ],
                        channels: {
                            fill: { fn: (/** @type {any} */ d) => table[/** @type {keyof typeof table} */ (d.color)]?.fill ?? t.soft, scale: null },
                            stroke: { fn: (/** @type {any} */ d) => table[/** @type {keyof typeof table} */ (d.color)]?.stroke ?? t.stroke, scale: null },
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                            ports: { value: true, edit: network.connect({ name: 'linkBoundary', table: 'relationships', defaults: { label: 'Uses' } }) },
                        },
                    }),
                    text({
                        fontSize: 13,
                        fontWeight: 600,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 14,
                        dy: (/** @type {any} */ d) => -d.h / 2 + (d.technology ? 15 : 22),
                        edits: [drag, editText()],
                        channels: {
                            text: { field: 'label' },
                            fill: { fn: (/** @type {any} */ d) => table[/** @type {keyof typeof table} */ (d.color)]?.ink ?? t.question, scale: null },
                        },
                    }),
                    text({
                        fontSize: 11,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 14,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 31,
                        edits: [editText()],
                        channels: {
                            text: { field: 'technology' },
                            fill: { fn: (/** @type {any} */ d) => table[/** @type {keyof typeof table} */ (d.color)]?.muted ?? t.label, scale: null },
                        },
                    }),
                ],
            }),
            composite({
                id: 'element',
                where: isElement,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'element/body',
                        cornerRadius: DIAGRAM.cardRadius,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            editText({ name: 'editName' }),
                            make('person', 'Person'),
                            make('system', 'Software system'),
                            make('container', 'Container'),
                            make('component', 'Component'),
                            make('database', 'Database'),
                            make('queue', 'Queue'),
                            remove({ name: 'removeElement', gesture: 'commit' }),
                        ],
                        channels: {
                            text: { field: 'label' },
                            width: { value: W },
                            height: { fn: (/** @type {any} */ d) => geo(d).h, scale: null },
                            fill: { fn: (/** @type {any} */ d) => paint(d).fill, scale: null },
                            stroke: { fn: (/** @type {any} */ d) => paint(d).stroke, scale: null },
                            // Dashed outline meaningfully distinguishes external systems.
                            strokeDash: { fn: (/** @type {any} */ d) => (d.external ? '5 4' : null), scale: null },
                            ports: { value: true, edit: port },
                        },
                    }),
                    text({
                        ...NAME,
                        textAnchor: 'start',
                        lineAnchor: 'top',
                        wrap: inner,
                        dx: -inner / 2,
                        dy: (/** @type {any} */ d) => geo(d).nameTop,
                        edits: [drag, editText({ name: 'editLabel' })],
                        channels: {
                            text: { field: 'label' },
                            fill: { fn: (/** @type {any} */ d) => paint(d).ink, scale: null },
                        },
                    }),
                    text({
                        ...DESC,
                        textAnchor: 'start',
                        lineAnchor: 'top',
                        wrap: inner,
                        dx: -inner / 2,
                        dy: (/** @type {any} */ d) => geo(d).descTop,
                        edits: [editText({ name: 'editDescription', multiline: true })],
                        channels: {
                            text: { field: 'description' },
                            fill: { fn: (/** @type {any} */ d) => paint(d).ink, scale: null },
                        },
                    }),
                    text({
                        ...DETAIL,
                        textAnchor: 'start', lineAnchor: 'top', dx: -inner / 2,
                        dy: (/** @type {any} */ d) => geo(d).detailTop,
                        channels: {
                            text: { fn: (/** @type {any} */ d) => geo(d).tag },
                            fill: { fn: (/** @type {any} */ d) => paint(d).muted, scale: null },
                        },
                    }),
                    text({
                        ...DETAIL,
                        textAnchor: 'start', lineAnchor: 'top', wrap: inner,
                        dx: (/** @type {any} */ d) => -inner / 2 + geo(d).techX,
                        dy: (/** @type {any} */ d) => geo(d).techTop,
                        edits: [editText({ name: 'editTechnology' })],
                        channels: {
                            text: { field: 'technology' },
                            fill: { fn: (/** @type {any} */ d) => paint(d).muted, scale: null },
                        },
                    }),
                ],
            }),
            // A relationship: crisp solid orthogonal line with its label on a clean plate.
            link({
                id: 'relationship',
                table: 'relationships',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                gap: 16,
                arrowSize: 7.5,
                stroke: t.label,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: LABEL_SIZE,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
        ],
    };
});

/**
 * The architecture diagram's controls: + at an element's side adds a linked
 * container, + under a boundary adds one inside, icons on a relationship reverse
 * or remove it, and a right-click menu adds each kind, and sets an element's
 * kind, whether it is external, and its colour.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function architectureUi(chart) {
    const addInside = (/** @type {any} */ b) => chart.control('addContainer')
        .emit({ type: 'commit', x: b.center.x, y: b.box.y + b.box.height - 24 });
    /** The row under the pointer, if it is an element. @param {any} view */
    const rowOf = (view) => {
        if (!view || view.table !== 'nodes' || view.index == null) return null;
        const row = /** @type {any} */ (chart.getData()).nodes[view.index];
        return row && row.kind !== 'boundary' ? row : null;
    };
    const set = (/** @type {string} */ field, /** @type {any} */ value) => (/** @type {any} */ { view }) => {
        if (view && view.index != null) chart.set(field, value, { table: 'nodes', index: view.index });
    };
    const kinds = KINDS.filter((k) => k !== 'boundary');
    const t = chart.theme && chart.theme.widget;
    return [
        ui.network({ edits: { connect: 'link', create: 'addContainer', remove: 'removeElement' }, menu: false }),
        ui.actions({ on: { mark: 'boundary/box' }, placement: 'bottom', items: [{ icon: 'plus', label: 'Add a container inside', onClick: addInside }] }),
        ui.actions({ on: { mark: 'boundary/box' }, items: [{ edit: 'removeBoundary', icon: 'trash', label: 'Remove group', tone: 'danger' }] }),
        ui.contextMenu({
            items: (/** @type {any} */ { view }) => {
                const row = rowOf(view);
                /** @type {import('../types').MenuEntry[]} */
                const own = row ? [
                    { heading: 'Kind' },
                    ...kinds.map((k) => ({ label: KIND_NAMES[/** @type {keyof typeof KIND_NAMES} */ (k)], checked: row.kind === k, onSelect: set('kind', k) })),
                    { separator: true },
                    { label: 'External', checked: !!row.external, onSelect: set('external', !row.external) },
                    { heading: 'Colour' },
                    ...COLORS.map((c) => ({
                        label: c === 'none' ? 'Default' : c,
                        ...(c === 'none' ? {} : { swatch: swatchOf(c, t) }),
                        checked: row.color === c,
                        onSelect: set('color', c),
                    })),
                    { separator: true },
                ] : [];
                return [
                    { edit: 'addPerson', label: 'Add a person' },
                    { edit: 'addSystem', label: 'Add a software system' },
                    { edit: 'addContainer', label: 'Add a container' },
                    { edit: 'addComponent', label: 'Add a component' },
                    { edit: 'addDatabase', label: 'Add a database' },
                    { edit: 'addQueue', label: 'Add a queue' },
                    { edit: 'addBoundary', label: 'Add a group' },
                    ...own,
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'unlink', label: 'Remove relationship' },
                    { edit: 'removeElement', label: 'Remove element' },
                    { edit: 'removeBoundary', label: 'Remove group' },
                ];
            },
        }),
    ];
}

export const architecture = Object.assign(build, { ui: architectureUi });
