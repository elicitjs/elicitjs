// @ts-check
// classDiagram.js: a UML class diagram. Classes with their attributes and
// methods, joined by inheritance, realization, composition, aggregation,
// association and dependency.
// Plain-chart twin: a network whose nodes are classes, each with a `stereotype`
// and its `attributes` and `methods` as lines of text, and a directed links table
// whose `kind` picks the line and the marker at each end. Each class is one
// glyph: a box in three compartments, each bound to its own text column so
// double-clicking edits that compartment inline. The seed is placed by its
// relations, a superclass above its subclasses. Its UI preset is
// `classDiagram.ui(chart)`.

import { move, create, remove, editText, network } from '../edit/index.js';
import { composite, shape, text, link } from '../plot/index.js';
import { custom } from '../guides/custom.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock, measureText } from '../core/measure.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { placeFitting, toData } from './place.js';
import { COLORS, DIAGRAM, colorName, colorChannels, colorPaint, inkChannel, swatchOf } from './palette.js';

const STEREOTYPES = ['', 'interface', 'abstract', 'enum'];
const KINDS = ['association', 'inheritance', 'realization', 'composition', 'aggregation', 'dependency'];
/** Human-readable relation names with their notation, for menus and tooltips. */
const KIND_LABELS = {
    association: 'Association (→)',
    inheritance: 'Inheritance — extends (▷)',
    realization: 'Realization — implements (⇢▷)',
    composition: 'Composition — owns (◆—)',
    aggregation: 'Aggregation — has (◇—)',
    dependency: 'Dependency — uses (⇢)',
};
/** The multiplicities the menu offers. Any text may be typed in the options. */
const MULTIPLICITIES = ['', '1', '0..1', '*', '1..*', '0..*'];
/** How each kind of relation is drawn: the marker at each end, and whether the line is dashed. */
const DRAW = {
    association: { source: null, target: 'open', dashed: false },
    inheritance: { source: null, target: 'hollowTriangle', dashed: false },
    realization: { source: null, target: 'hollowTriangle', dashed: true },
    composition: { source: 'diamond', target: null, dashed: false },
    aggregation: { source: 'hollowDiamond', target: null, dashed: false },
    dependency: { source: null, target: 'open', dashed: true },
};
/** Kinds whose target sits above its source: the parent, or what is realized. */
const UPWARD = ['inheritance', 'realization'];

const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** Fonts, and the room round the text, in px. */
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const NAME = { fontSize: 12.5, fontWeight: 600 };
const STEREO = { fontSize: 10 };
const MEMBER = { fontSize: 11, fontFamily: MONO, lineHeight: 16 };
const PAD = 12;
const MIN_W = 160;
const MAX_W = 300;
const EMPTY = 22;
const LABEL_SIZE = 10.5;

/** The lines a compartment holds, from a list or a string. @param {any} v */
const linesOf = (v) => (Array.isArray(v) ? v.map(String).join('\n') : v == null ? '' : String(v));

/**
 * One class's geometry about its centre, in px: its size, where each compartment
 * and its text sit, and an outline path for the box and each compartment. A
 * compartment's path ends with two bare points at the box's corners, so every
 * part is centred and scaled as the box is.
 * @param {any} d
 */
function geometry(d) {
    const stereo = d.stereotype ? `«${d.stereotype}»` : '';
    const label = String(d.label ?? '');
    const attrs = String(d.attributes ?? '');
    const meths = String(d.methods ?? '');
    const widest = Math.max(
        measureText(label, NAME),
        stereo ? measureText(stereo, STEREO) : 0,
        ...attrs.split('\n').map((l) => measureText(l, MEMBER)),
        ...meths.split('\n').map((l) => measureText(l, MEMBER)),
    );
    const w = Math.ceil(Math.min(MAX_W, Math.max(MIN_W, widest + 2 * PAD)));
    const inner = w - 2 * PAD;
    const name = measureBlock(label, { maxWidth: inner, ...NAME });
    const block = (/** @type {string} */ s) => (s ? measureBlock(s, { maxWidth: inner, ...MEMBER }).height : 0);
    const headH = 9 + (stereo ? 14 : 0) + name.height + 9;
    const attrH = attrs ? block(attrs) + 12 : EMPTY;
    const methH = meths ? block(meths) + 12 : EMPTY;
    const h = headH + attrH + methH;
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
    const a = y0 + headH, b = a + attrH;
    const r = DIAGRAM.cardRadius;
    /** @param {number} n */
    const f = (n) => Math.round(n * 100) / 100;
    const corners = ` M${f(x0)},${f(y0)} M${f(x1)},${f(y1)}`;
    return {
        w, h,
        box: `M${f(x0 + r)},${f(y0)} L${f(x1 - r)},${f(y0)} Q${f(x1)},${f(y0)} ${f(x1)},${f(y0 + r)} L${f(x1)},${f(y1 - r)} `
            + `Q${f(x1)},${f(y1)} ${f(x1 - r)},${f(y1)} L${f(x0 + r)},${f(y1)} Q${f(x0)},${f(y1)} ${f(x0)},${f(y1 - r)} `
            + `L${f(x0)},${f(y0 + r)} Q${f(x0)},${f(y0)} ${f(x0 + r)},${f(y0)} Z`,
        head: `M${f(x0 + r)},${f(y0)} L${f(x1 - r)},${f(y0)} Q${f(x1)},${f(y0)} ${f(x1)},${f(y0 + r)} L${f(x1)},${f(a)} `
            + `L${f(x0)},${f(a)} L${f(x0)},${f(y0 + r)} Q${f(x0)},${f(y0)} ${f(x0 + r)},${f(y0)} Z${corners}`,
        attrs: `M${f(x0)},${f(a)} L${f(x1)},${f(a)} L${f(x1)},${f(b)} L${f(x0)},${f(b)} Z${corners}`,
        meths: `M${f(x0)},${f(b)} L${f(x1)},${f(b)} L${f(x1)},${f(y1 - r)} Q${f(x1)},${f(y1)} ${f(x1 - r)},${f(y1)} `
            + `L${f(x0 + r)},${f(y1)} Q${f(x0)},${f(y1)} ${f(x0)},${f(y1 - r)} Z${corners}`,
        size: Math.max(w, h) / 2,
        stereo,
        stereoY: y0 + 9 + 6,
        nameTop: y0 + 9 + (stereo ? 14 : 0),
        attrTop: a + (attrs ? 6 : 3),
        methTop: b + (meths ? 6 : 3),
        left: x0 + PAD,
        inner,
    };
}

/** Each row's geometry, measured once for each text it holds. @type {Map<string, ReturnType<typeof geometry>>} */
const cache = new Map();
/** @param {any} d */
function geo(d) {
    const key = `${d.stereotype}\u0000${d.label}\u0000${d.attributes}\u0000${d.methods}`;
    let g = cache.get(key);
    if (!g) {
        if (cache.size > 500) cache.clear();
        g = geometry(d);
        cache.set(key, g);
    }
    return g;
}

/**
 * The point `back` px in from one end of a polyline, and the line's direction there.
 * @param {[number, number][]} pts
 * @param {number} back
 */
function inFrom(pts, back) {
    let left = back;
    for (let i = 1; i < pts.length; i++) {
        const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (!len) continue;
        const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
        if (len >= left) return { x: x1 + ux * left, y: y1 + uy * left, ux, uy };
        left -= len;
    }
    return null;
}

/**
 * Each relation's multiplicities, by its ends, to one side of the line with a
 * subtle backing pill so they never clash with lines or box borders.
 * @param {string} ink
 * @param {string} backdrop
 */
function multiplicities(ink, backdrop) {
    return custom((/** @type {any} */ ctx) => {
        const drawn = (ctx.featureNodes && ctx.featureNodes.relation) || [];
        /** @type {any[]} */
        const out = [];
        for (const n of drawn) {
            if (!n.routeForm || !Array.isArray(n.linkRoute) || !n.data) continue;
            for (const [end, pts] of /** @type {const} */ ([['sourceMultiplicity', n.linkRoute], ['targetMultiplicity', [...n.linkRoute].reverse()]])) {
                const label = n.data[end];
                if (!label) continue;
                const at = inFrom(pts, 22);
                if (!at) continue;
                // Off the line, on its left as it leaves the end.
                const side = 11;
                const text = String(label);
                const x = at.x + at.uy * side;
                const y = at.y - at.ux * side;
                const anchor = Math.abs(at.uy) > 0.5 ? (at.uy > 0 ? 'start' : 'end') : 'middle';
                const tw = measureText(text, { fontSize: LABEL_SIZE }) + 6;
                const th = LABEL_SIZE + 4;
                const rx = anchor === 'start' ? x - 3 : anchor === 'end' ? x - tw + 3 : x - tw / 2;
                out.push({
                    type: 'path',
                    d: `M${rx + 3},${y - th / 2} h${tw - 6} q3,0 3,3 v${th - 6} q0,3 -3,3 h${-(tw - 6)} q-3,0 -3,-3 v${-(th - 6)} q0,-3 3,-3 Z`,
                    fill: backdrop, fillOpacity: 0.9, stroke: 'none',
                });
                out.push({
                    type: 'text', x, y,
                    text, fontSize: LABEL_SIZE, fill: ink,
                    textAnchor: anchor,
                    dominantBaseline: 'central',
                });
            }
        }
        return out;
    });
}

/** @type {(opts?: import('../types').ClassDiagramOptions) => import('../types').ElicitSpec} */
const build = defineWidget('classDiagram', (opts, look) => {
    const {
        question = '',
        classes = [],
        relations = [],
        direction,
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    const given = classes.map((c) => (typeof c === 'string' ? { label: c } : (c || {})));
    const ids = uniqueIds(given.map((c, i) => (c.id != null ? String(c.id) : slug(String(c.label ?? '')) || `class-${i + 1}`)));
    /** @type {any[]} */
    const rows = given.map((c, i) => ({
        id: ids[i],
        label: String(c.label ?? ''),
        stereotype: STEREOTYPES.includes(/** @type {any} */ (c.stereotype)) ? c.stereotype : '',
        attributes: linesOf(c.attributes),
        methods: linesOf(c.methods),
        color: colorName(c.color),
        x: c.x ?? null,
        y: c.y ?? null,
    }));
    const links = relations.map((r) => ({
        source: String(r.source),
        target: String(r.target),
        kind: KINDS.includes(/** @type {any} */ (r.kind)) ? r.kind : 'association',
        label: r.label == null ? '' : String(r.label),
        sourceMultiplicity: r.sourceMultiplicity == null ? '' : String(r.sourceMultiplicity),
        targetMultiplicity: r.targetMultiplicity == null ? '' : String(r.targetMultiplicity),
    }));

    // Place the seed: a parent above its children, so an inheritance runs up.
    const margins = boardMargins();
    const room = (width ?? 600) - margins.left - margins.right;
    const placed = placeFitting(
        rows.map((d) => ({ id: d.id, ...geo(d) })),
        links.map((l) => {
            const up = UPWARD.includes(/** @type {any} */ (l.kind));
            return {
                source: up ? l.target : l.source,
                target: up ? l.source : l.target,
                label: l.label ? { w: measureText(l.label, { fontSize: LABEL_SIZE }) + 12, h: LABEL_SIZE + 10 } : null,
            };
        }),
        { gap: 48, rankGap: 72 },
        direction ?? 'down', room,
    );
    const W0 = width ?? Math.max(600, Math.ceil(placed.width + 48) + margins.left + margins.right);
    const H = height ?? Math.max(360, Math.min(1400, placed.height + 48)) + margins.top + margins.bottom;
    if (!rows.every((d) => d.x != null && d.y != null)) {
        const at = toData(placed.at, placed, { width: W0 - margins.left - margins.right, height: H - margins.top - margins.bottom });
        for (const d of rows) {
            const p = at.get(d.id);
            if (p && (d.x == null || d.y == null)) { d.x = p.x; d.y = p.y; }
        }
    }

    const body = colorChannels({ fill: t.surface, stroke: t.stroke }, t);
    const head = colorPaint({ fill: t.soft, stroke: t.stroke }, t);
    const plain = colorPaint({ fill: t.surface, stroke: t.stroke }, t);
    const primaryInk = inkChannel(t.question, t, 'ink');
    const secondaryInk = inkChannel(t.label, t, 'muted');

    /**
     * A compartment you type in: bound to `field` on its `text` channel so
     * `editText` reads, previews and writes that exact column.
     * @param {'head' | 'attrs' | 'meths'} part
     * @param {'label' | 'attributes' | 'methods'} field
     * @param {any} paint
     * @param {any} typing
     */
    const compartment = (part, field, paint, typing) => shape({
        id: `class/${part}`,
        symbol: (/** @type {any} */ d) => geo(d)[part],
        strokeWidth: DIAGRAM.hairlineWidth,
        edits: [drag, typing],
        channels: {
            size: { fn: (/** @type {any} */ d) => geo(d).size, scale: null },
            text: { field },
            ...paint,
        },
    });
    const member = (/** @type {'attributes' | 'methods'} */ field, /** @type {'attrTop' | 'methTop'} */ top) => text({
        ...MEMBER,
        textAnchor: 'start',
        lineAnchor: 'top',
        wrap: (/** @type {any} */ d) => geo(d).inner,
        dx: (/** @type {any} */ d) => geo(d).left,
        dy: (/** @type {any} */ d) => geo(d)[top],
        channels: { text: { field }, fill: primaryInk },
    });
    /** A new class of each stereotype. @param {string} name @param {string} stereotype @param {string} label */
    const make = (name, stereotype, label) => create({
        name, gesture: 'commit',
        defaults: { label, stereotype, attributes: stereotype === 'interface' ? '' : '+ name: string', methods: '+ method(): void', color: 'none' },
    });
    const draw = (/** @type {any} */ d) => DRAW[/** @type {keyof typeof DRAW} */ (d.kind)] || DRAW.association;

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
                classes: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        stereotype: { type: 'categorical', domain: STEREOTYPES },
                        attributes: { type: 'categorical', open: true },
                        methods: { type: 'categorical', open: true },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                },
                relations: {
                    role: 'links',
                    directed: true,
                    selfLoops: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        kind: { type: 'categorical', domain: KINDS },
                        label: { type: 'categorical', open: true },
                        sourceMultiplicity: { type: 'categorical', open: true },
                        targetMultiplicity: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { classes: rows, relations: links },
        layout: [layout.network.layered({ table: 'relations', direction: placed.direction, gap: 48, rankGap: 72 })],
        guides: [
            ...(question ? [prompt(question, { y: -18 })] : []),
            multiplicities(t.label, backdrop),
        ],
        marks: [
            // A relation: right angles between two classes, its kind's line and ends.
            link({
                id: 'relation',
                table: 'relations',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                gap: 18,
                arrowSize: 10,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: LABEL_SIZE,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                labelOpacity: 1,
                channels: {
                    text: { field: 'label' },
                    arrow: { fn: (/** @type {any} */ d) => {
                        const k = draw(d);
                        return k.source && k.target ? 'both' : k.source ? 'source' : k.target ? 'target' : 'none';
                    } },
                    sourceArrow: { fn: (/** @type {any} */ d) => draw(d).source || 'triangle' },
                    targetArrow: { fn: (/** @type {any} */ d) => draw(d).target || 'triangle' },
                    strokeDash: { fn: (/** @type {any} */ d) => (draw(d).dashed ? '5 4' : null), scale: null },
                },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // A class: its box, then three compartments you type in, then their text.
            composite({
                id: 'class',
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    shape({
                        id: 'class/box',
                        symbol: (/** @type {any} */ d) => geo(d).box,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            drag,
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            make('addClass', '', 'NewClass'),
                            make('addInterface', 'interface', 'NewInterface'),
                            make('addAbstract', 'abstract', 'NewAbstractClass'),
                            create({ name: 'addEnum', gesture: 'commit', defaults: { label: 'NewEnum', stereotype: 'enum', attributes: 'FIRST\nSECOND', methods: '', color: 'none' } }),
                            remove({ name: 'removeClass', gesture: 'commit' }),
                        ],
                        channels: {
                            ...body,
                            size: { fn: (/** @type {any} */ d) => geo(d).size, scale: null },
                            ports: { value: true, edit: network.connect({ name: 'link', table: 'relations', defaults: { kind: 'association', label: '', sourceMultiplicity: '', targetMultiplicity: '' } }) },
                        },
                    }),
                    compartment('head', 'label', head, editText({ name: 'editName' })),
                    compartment('attrs', 'attributes', plain, editText({ name: 'editAttributes', multiline: true })),
                    compartment('meths', 'methods', plain, editText({ name: 'editMethods', multiline: true })),
                    text({
                        ...STEREO,
                        dy: (/** @type {any} */ d) => geo(d).stereoY,
                        channels: { text: { fn: (/** @type {any} */ d) => geo(d).stereo }, fill: secondaryInk },
                    }),
                    text({
                        ...NAME,
                        lineAnchor: 'top',
                        wrap: (/** @type {any} */ d) => geo(d).inner,
                        dy: (/** @type {any} */ d) => geo(d).nameTop,
                        channels: {
                            text: { field: 'label' },
                            fill: primaryInk,
                            fontStyle: { fn: (/** @type {any} */ d) => (d.stereotype === 'abstract' ? 'italic' : 'normal'), scale: null },
                        },
                    }),
                    member('attributes', 'attrTop'),
                    member('methods', 'methTop'),
                ],
            }),
        ],
    };
});

/**
 * The class diagram's controls: + at a class's side adds an associated class,
 * icons on a relation cycle its kind, reverse or remove it, and a right-click
 * menu adds a class, an interface, an abstract class or an enum, appends an
 * attribute or method, and sets a class's stereotype and colour and a
 * relation's kind and multiplicities.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function classDiagramUi(chart) {
    /** The row under the pointer in `table`. @param {any} view @param {string} table */
    const rowOf = (view, table) => {
        if (!view || view.table !== table || view.index == null) return null;
        return /** @type {any} */ (chart.getData())[table][view.index] || null;
    };
    /** Rows that set `field` of the row under the pointer to each of `values`. */
    const choose = (/** @type {any} */ view, /** @type {string} */ table, /** @type {string} */ field, /** @type {any[]} */ values, /** @type {(v: any) => string} */ name) => {
        const row = rowOf(view, table);
        if (!row) return [];
        return values.map((v) => ({
            label: name(v),
            checked: row[field] === v,
            onSelect: () => chart.set(field, v, { table, index: view.index }),
        }));
    };
    const appendMember = (/** @type {any} */ view, /** @type {'attributes' | 'methods'} */ field, /** @type {string} */ line) => {
        const row = rowOf(view, 'classes');
        if (!row) return;
        const cur = String(row[field] || '').trim();
        chart.set(field, cur ? `${cur}\n${line}` : line, { table: 'classes', index: view.index });
    };
    const cycleKind = (/** @type {any} */ view) => {
        const row = rowOf(view, 'relations');
        if (!row) return;
        const next = KINDS[(KINDS.indexOf(row.kind) + 1) % KINDS.length];
        chart.set('kind', next, { table: 'relations', index: view.index });
    };
    const t = chart.theme && chart.theme.widget;
    return [
        ui.network({
            edits: { connect: 'link', create: 'addClass', remove: 'removeClass' },
            links: {
                items: [{ icon: 'rotate', label: 'Change relation kind', onClick: cycleKind }],
            },
            menu: false,
        }),
        ui.contextMenu({
            items: (/** @type {any} */ { view }) => {
                const onClass = !!rowOf(view, 'classes');
                const onRelation = !!rowOf(view, 'relations');
                return [
                    { edit: 'addClass', label: 'Add a class' },
                    { edit: 'addInterface', label: 'Add an interface' },
                    { edit: 'addAbstract', label: 'Add an abstract class' },
                    { edit: 'addEnum', label: 'Add an enum' },
                    ...(onClass ? [
                        { separator: true },
                        { label: 'Add attribute', icon: 'plus', onSelect: () => appendMember(view, 'attributes', '- field: string') },
                        { label: 'Add method', icon: 'plus', onSelect: () => appendMember(view, 'methods', '+ method(): void') },
                        { heading: 'Stereotype' },
                        ...choose(view, 'classes', 'stereotype', STEREOTYPES, (s) => (s ? `«${s}»` : 'None')),
                        { heading: 'Colour' },
                        ...choose(view, 'classes', 'color', COLORS, (c) => c).map((row, k) => (k ? { ...row, swatch: swatchOf(COLORS[k], t) } : row)),
                        { separator: true },
                    ] : []),
                    ...(onRelation ? [
                        { heading: 'Relation kind' },
                        ...choose(view, 'relations', 'kind', KINDS, (k) => KIND_LABELS[/** @type {keyof typeof KIND_LABELS} */ (k)]),
                        { heading: 'At the source' },
                        ...choose(view, 'relations', 'sourceMultiplicity', MULTIPLICITIES, (m) => m || 'None'),
                        { heading: 'At the target' },
                        ...choose(view, 'relations', 'targetMultiplicity', MULTIPLICITIES, (m) => m || 'None'),
                        { separator: true },
                    ] : []),
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'unlink', label: 'Remove relation' },
                    { edit: 'removeClass', label: 'Remove class' },
                ];
            },
        }),
    ];
}

export const classDiagram = Object.assign(build, { ui: classDiagramUi });
