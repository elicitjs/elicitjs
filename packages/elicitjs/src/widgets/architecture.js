// @ts-check
// architecture.js: a C4-style software architecture diagram. People, software
// systems, containers, components, databases and queues, in boundaries, joined
// by labelled relationships.
// Plain-chart twin: a network whose nodes (`kind`) have a name, a
// technology and a description, a nesting table that puts an element in its
// boundary, and a directed relationships table. Each element is one glyph: a
// shape drawn from its row (a box, a person, a cylinder or a pipe) with its name,
// `[Kind: technology]` and description inside. The seed is placed from the inside
// out (`placeCompound`); an element added later is placed by
// `layout.network.layered`. Its UI preset is `architecture.ui(chart)`.

import { move, create, remove, editText, hierarchy, network } from '../edit/index.js';
import { contain } from '../constraints/index.js';
import { composite, rect, text, shape, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock, measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { placeFitting, toData } from './place.js';
import { COLORS, TINTS, INK, colorName } from './palette.js';

const KINDS = ['person', 'system', 'container', 'component', 'database', 'queue', 'boundary'];
/** The element kinds, as the menu and the type line name them. */
const KIND_NAMES = {
    person: 'Person', system: 'Software System', container: 'Container', component: 'Component',
    database: 'Database', queue: 'Queue', boundary: 'Boundary',
};
/** What the type line says: a database and a queue are containers. */
const TYPE_NAMES = {
    person: 'Person', system: 'Software System', container: 'Container', component: 'Component',
    database: 'Container', queue: 'Container',
};
/** The C4 model's blues, and grey for what is outside the system. */
const C4 = {
    person: { fill: '#08427B', stroke: '#073B6F', ink: '#FFFFFF' },
    system: { fill: '#1168BD', stroke: '#0B4884', ink: '#FFFFFF' },
    container: { fill: '#438DD5', stroke: '#2E6295', ink: '#FFFFFF' },
    component: { fill: '#85BBF0', stroke: '#5D82A8', ink: '#0B2440' },
    externalPerson: { fill: '#686868', stroke: '#4D4D4D', ink: '#FFFFFF' },
    external: { fill: '#8C8C8C', stroke: '#6B6B6B', ink: '#FFFFFF' },
};

const isBoundary = (/** @type {any} */ d) => d.kind === 'boundary';
const isElement = (/** @type {any} */ d) => d.kind !== 'boundary';
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** An element's width, its padding, the type line's height and a person's head, in px. */
const W = 184;
const PAD = 12;
const TYPE_H = 14;
const HEAD = 16;
/** A cylinder's cap: half its height. A pipe's end: half its width. */
const CAP = 9;
/** Room in a boundary round what it holds, with its name and type across the top. */
const BOX_PAD = { top: 46, right: 20, bottom: 20, left: 20 };
const NAME = { fontSize: 13, fontWeight: 600 };
const DESC = { fontSize: 11, lineHeight: 15 };
const TYPE = { fontSize: 10 };
const LABEL_SIZE = 10;
/** Cubic Bézier arms of a quarter ellipse. */
const K = 0.5523;

/**
 * One element's geometry about its centre, in px: its size, where its body and
 * its lines of text sit, and the outline as an SVG path (the body first, so a
 * link docks on the body; a person's head and a cylinder's rim after).
 * @param {any} d
 */
function geometry(d) {
    const kind = d.kind;
    const w = kind === 'queue' ? W + 2 * CAP : W;
    const inner = W - 2 * PAD;
    const name = measureBlock(String(d.label ?? ''), { maxWidth: inner, ...NAME });
    const desc = d.description ? measureBlock(String(d.description), { maxWidth: inner, ...DESC }) : null;
    const content = name.height + 2 + TYPE_H + (desc ? 6 + desc.height : 0);
    const cap = kind === 'database' ? CAP : 0;
    const bodyH = Math.max(kind === 'person' ? 72 : 64, content + 2 * PAD) + 2 * cap;
    const head = kind === 'person' ? 2 * HEAD + 4 : 0;
    const h = bodyH + head;
    const top = -h / 2 + head;
    const bottom = h / 2;
    const textTop = top + 2 * cap + (bodyH - 2 * cap - content) / 2;
    const typeY = textTop + name.height + 2 + TYPE_H / 2;
    const x0 = -w / 2, x1 = w / 2;
    /** @param {number} n */
    const f = (n) => Math.round(n * 100) / 100;
    /** A box with corners of radius r. @param {number} r */
    const box = (r) => `M${f(x0 + r)},${f(top)} L${f(x1 - r)},${f(top)} Q${f(x1)},${f(top)} ${f(x1)},${f(top + r)} `
        + `L${f(x1)},${f(bottom - r)} Q${f(x1)},${f(bottom)} ${f(x1 - r)},${f(bottom)} L${f(x0 + r)},${f(bottom)} `
        + `Q${f(x0)},${f(bottom)} ${f(x0)},${f(bottom - r)} L${f(x0)},${f(top + r)} Q${f(x0)},${f(top)} ${f(x0 + r)},${f(top)} Z`;
    /** Half an ellipse across, from left to right, bulging up (-1) or down (1). @param {number} cy @param {number} ry @param {number} dir */
    const across = (cy, ry, dir) => `C${f(x0)},${f(cy + dir * K * ry)} ${f(-K * (w / 2))},${f(cy + dir * ry)} 0,${f(cy + dir * ry)} `
        + `C${f(K * (w / 2))},${f(cy + dir * ry)} ${f(x1)},${f(cy + dir * K * ry)} ${f(x1)},${f(cy)}`;
    let path;
    if (kind === 'person') {
        const cy = -h / 2 + HEAD;
        path = `${box(14)} M0,${f(cy - HEAD)} C${f(K * HEAD)},${f(cy - HEAD)} ${HEAD},${f(cy - K * HEAD)} ${HEAD},${f(cy)} `
            + `C${HEAD},${f(cy + K * HEAD)} ${f(K * HEAD)},${f(cy + HEAD)} 0,${f(cy + HEAD)} `
            + `C${f(-K * HEAD)},${f(cy + HEAD)} ${-HEAD},${f(cy + K * HEAD)} ${-HEAD},${f(cy)} `
            + `C${-HEAD},${f(cy - K * HEAD)} ${f(-K * HEAD)},${f(cy - HEAD)} 0,${f(cy - HEAD)} Z`;
    } else if (kind === 'database') {
        // The silhouette, then the near rim of the top.
        path = `M${f(x0)},${f(top + cap)} ${across(top + cap, cap, -1)} L${f(x1)},${f(bottom - cap)} `
            + `C${f(x1)},${f(bottom - cap + K * cap)} ${f(K * (w / 2))},${f(bottom)} 0,${f(bottom)} `
            + `C${f(-K * (w / 2))},${f(bottom)} ${f(x0)},${f(bottom - cap + K * cap)} ${f(x0)},${f(bottom - cap)} Z `
            + `M${f(x0)},${f(top + cap)} ${across(top + cap, cap, 1)}`;
    } else if (kind === 'queue') {
        // A pipe lying down: round ends, and the near rim of the right end.
        const r = CAP;
        path = `M${f(x0 + r)},${f(top)} L${f(x1 - r)},${f(top)} `
            + `C${f(x1 - r + K * r)},${f(top)} ${f(x1)},${f(-K * (bodyH / 2))} ${f(x1)},0 `
            + `C${f(x1)},${f(K * (bodyH / 2))} ${f(x1 - r + K * r)},${f(bottom)} ${f(x1 - r)},${f(bottom)} `
            + `L${f(x0 + r)},${f(bottom)} `
            + `C${f(x0 + r - K * r)},${f(bottom)} ${f(x0)},${f(K * (bodyH / 2))} ${f(x0)},0 `
            + `C${f(x0)},${f(-K * (bodyH / 2))} ${f(x0 + r - K * r)},${f(top)} ${f(x0 + r)},${f(top)} Z `
            + `M${f(x1 - r)},${f(top)} C${f(x1 - r - K * r)},${f(top)} ${f(x1 - 2 * r)},${f(-K * (bodyH / 2))} ${f(x1 - 2 * r)},0 `
            + `C${f(x1 - 2 * r)},${f(K * (bodyH / 2))} ${f(x1 - r - K * r)},${f(bottom)} ${f(x1 - r)},${f(bottom)}`;
    } else {
        path = box(kind === 'component' ? 4 : 8);
    }
    return { w, h, path, size: Math.max(w, h) / 2, nameTop: textTop, typeY, descTop: typeY + TYPE_H / 2 + 6, inner };
}

/** Each row's geometry, measured once for each text it holds. @type {Map<string, ReturnType<typeof geometry>>} */
const cache = new Map();
/** @param {any} d */
function geo(d) {
    const key = `${d.kind}\u0000${d.label}\u0000${d.description}`;
    let g = cache.get(key);
    if (!g) {
        if (cache.size > 500) cache.clear();
        g = geometry(d);
        cache.set(key, g);
    }
    return g;
}

/** An element's paint: its tint, else its kind's C4 colour. @param {any} d */
function paintOf(d) {
    const tint = TINTS[/** @type {keyof typeof TINTS} */ (d.color)];
    if (tint) return { fill: tint.fill, stroke: tint.stroke, ink: INK };
    if (d.external) return d.kind === 'person' ? C4.externalPerson : C4.external;
    return C4[/** @type {keyof typeof C4} */ (d.kind === 'database' || d.kind === 'queue' ? 'container' : d.kind)] || C4.container;
}

/**
 * The type line in three pieces, so the technology between them can be typed in.
 * The head ends and the technology starts at one point, `at`, so they never part
 * or overlap whatever the font measures.
 * @param {any} d
 */
function typeLine(d) {
    const kind = (d.external ? 'External ' : '') + (TYPE_NAMES[/** @type {keyof typeof TYPE_NAMES} */ (d.kind)] || 'Container');
    const tech = d.technology ? String(d.technology) : '';
    // A no-break space: a trailing space would be dropped when drawn.
    const head = tech ? `[${kind}:\u00A0` : `[${kind}]`;
    const tail = tech ? ']' : '';
    const a = measureText(head, TYPE), b = measureText(tech, TYPE), c = measureText(tail, TYPE);
    const at = tech ? -(a + b + c) / 2 + a : 0;
    return { head, tail, at, headAnchor: tech ? 'end' : 'middle', tailX: at + b + 1 };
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
            technology: given.technology == null ? (kind === 'boundary' ? 'Software System' : '') : String(given.technology),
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
        const g = isBoundary(d) ? { w: 0, h: 0 } : geo(d);
        return { id: d.id, parent: parentOf.get(d.id) ?? null, w: g.w, h: g.h };
    });
    const edges = links.map((l) => ({
        source: l.source,
        target: l.target,
        label: l.label ? { w: Math.min(160, measureText(l.label, { fontSize: LABEL_SIZE })) + 12, h: LABEL_SIZE + 10 } : null,
    }));
    const options = { gap: 40, rankGap: 84, pad: BOX_PAD, inner: { gap: 40, rankGap: 80 }, minContainer: { w: 200, h: 120 } };
    const room = (width ?? 600) - margins.left - margins.right;
    let placed = placeFitting(items, edges, options, direction ?? 'down', room);
    if (!direction && placed.width > room) {
        const right = placeFitting(items, edges, options, 'right', room);
        if (right.width < placed.width) placed = right;
    }
    // A board too narrow for the drawing grows, unless its width is given.
    const W0 = width ?? Math.max(600, Math.ceil(placed.width + 48) + margins.left + margins.right);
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

    const ink = (/** @type {any} */ d) => paintOf(d).ink;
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
            layout.network.layered({ table: 'relationships', direction: placed.direction, gap: 40, rankGap: 84 }),
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A boundary: a dashed box with its name and type at the top left.
            composite({
                id: 'boundary',
                where: isBoundary,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'boundary/box',
                        cornerRadius: 10,
                        strokeWidth: 1.5,
                        strokeDash: '7 5',
                        edits: [
                            drag,
                            hierarchy.nest(),
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            create({ name: 'addBoundary', gesture: 'commit', defaults: { kind: 'boundary', label: 'Boundary', technology: 'Software System', description: '', external: false, color: 'none', w: 240, h: 140 } }),
                            // Removing a boundary removes what it holds, and their relationships.
                            remove({ name: 'removeBoundary', gesture: 'commit' }),
                        ],
                        channels: {
                            fill: { fn: (/** @type {any} */ d) => TINTS[/** @type {keyof typeof TINTS} */ (d.color)]?.fill ?? 'none', scale: null },
                            stroke: { fn: (/** @type {any} */ d) => TINTS[/** @type {keyof typeof TINTS} */ (d.color)]?.stroke ?? t.grip, scale: null },
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                            ports: { value: true, edit: network.connect({ name: 'linkBoundary', table: 'relationships', defaults: { label: 'Uses' } }) },
                        },
                    }),
                    text({
                        fontSize: 12,
                        fontWeight: 600,
                        fill: t.question,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 14,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 18,
                        edits: [drag, editText()],
                        channels: { text: { field: 'label' } },
                    }),
                    text({
                        fontSize: 10,
                        fill: t.label,
                        textAnchor: 'start',
                        format: (/** @type {any} */ v) => (v ? `[${v}]` : ''),
                        dx: (/** @type {any} */ d) => -d.w / 2 + 14,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 33,
                        edits: [editText()],
                        channels: { text: { field: 'technology' } },
                    }),
                ],
            }),
            // An element: its shape, then its name, type line and description.
            composite({
                id: 'element',
                where: isElement,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    shape({
                        id: 'element/body',
                        symbol: (/** @type {any} */ d) => geo(d).path,
                        strokeWidth: 1.5,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            make('person', 'Person'),
                            make('system', 'Software system'),
                            make('container', 'Container'),
                            make('component', 'Component'),
                            make('database', 'Database'),
                            make('queue', 'Queue'),
                            remove({ name: 'removeElement', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x' },
                            size: { fn: (/** @type {any} */ d) => geo(d).size, scale: null },
                            fill: { fn: (/** @type {any} */ d) => paintOf(d).fill, scale: null },
                            stroke: { fn: (/** @type {any} */ d) => paintOf(d).stroke, scale: null },
                            ports: { value: true, edit: port },
                        },
                    }),
                    text({
                        ...NAME,
                        lineAnchor: 'top',
                        wrap: W - 2 * PAD,
                        dy: (/** @type {any} */ d) => geo(d).nameTop,
                        edits: [editText()],
                        channels: { text: { field: 'label' }, fill: { fn: ink, scale: null } },
                    }),
                    text({
                        ...TYPE,
                        textAnchor: (/** @type {any} */ d) => typeLine(d).headAnchor,
                        dx: (/** @type {any} */ d) => typeLine(d).at,
                        dy: (/** @type {any} */ d) => geo(d).typeY,
                        channels: { text: { fn: (/** @type {any} */ d) => typeLine(d).head }, fill: { fn: ink, scale: null }, opacity: { value: 0.85 } },
                    }),
                    text({
                        ...TYPE,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => typeLine(d).at,
                        dy: (/** @type {any} */ d) => geo(d).typeY,
                        edits: [editText()],
                        channels: { text: { field: 'technology' }, fill: { fn: ink, scale: null }, opacity: { value: 0.85 } },
                    }),
                    text({
                        ...TYPE,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => typeLine(d).tailX,
                        dy: (/** @type {any} */ d) => geo(d).typeY,
                        channels: { text: { fn: (/** @type {any} */ d) => typeLine(d).tail }, fill: { fn: ink, scale: null }, opacity: { value: 0.85 } },
                    }),
                    text({
                        fontSize: DESC.fontSize,
                        lineHeight: DESC.lineHeight,
                        lineAnchor: 'top',
                        wrap: W - 2 * PAD,
                        dy: (/** @type {any} */ d) => geo(d).descTop,
                        edits: [editText({ multiline: true })],
                        channels: { text: { field: 'description' }, fill: { fn: ink, scale: null } },
                    }),
                ],
            }),
            // A relationship: a dashed line at right angles, what it does on it.
            link({
                id: 'relationship',
                table: 'relationships',
                curve: 'orthogonal',
                cornerRadius: 8,
                gap: 16,
                stroke: t.grip,
                strokeWidth: 1.5,
                strokeDash: '6 4',
                fill: t.label,
                fontSize: LABEL_SIZE,
                labelBackground: t.surface,
                labelRadius: 6,
                labelPadding: 4,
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
    return [
        ui.network({ edits: { connect: 'link', create: 'addContainer', remove: 'removeElement' }, menu: false }),
        ui.actions({ on: { mark: 'boundary/box' }, placement: 'bottom', items: [{ icon: 'plus', label: 'Add a container inside', onClick: addInside }] }),
        ui.actions({ on: { mark: 'boundary/box' }, items: [{ edit: 'removeBoundary', icon: 'trash', label: 'Remove boundary', tone: 'danger' }] }),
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
                        label: c === 'none' ? 'By kind' : c,
                        ...(c === 'none' ? {} : { swatch: TINTS[/** @type {keyof typeof TINTS} */ (c)].fill }),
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
                    { edit: 'addBoundary', label: 'Add a boundary' },
                    ...own,
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'unlink', label: 'Remove relationship' },
                    { edit: 'removeElement', label: 'Remove element' },
                    { edit: 'removeBoundary', label: 'Remove boundary' },
                ];
            },
        }),
    ];
}

export const architecture = Object.assign(build, { ui: architectureUi });
