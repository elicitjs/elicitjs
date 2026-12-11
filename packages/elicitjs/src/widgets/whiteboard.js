// @ts-check
// whiteboard.js: a free board of sticky notes, boxes and text, joined by arrows.
// Plain-chart twin: a network whose nodes are notes (`kind` sticky, box or text;
// `color` one of a named palette, a categorical field drawn through a fill scale)
// and whose links are connectors. One glyph draws every kind, so every note has
// the same edits and ports. A note with no position joins a cluster with the
// notes it links to (`clusterPlaces`); a note you move stays. Its UI preset is `whiteboard.ui(chart)`: a
// toolbar, port icons and a right-click menu.

import { move, create, remove, editText, select, custom, network } from '../edit/index.js';
import { composite, rect, text, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { noteBox } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { toolbar } from './whiteboardToolbar.js';

const KINDS = ['sticky', 'box', 'text'];
/** Sticky-note pastels. Dark ink reads on each, on a light page or a dark one. */
const PALETTE = {
    yellow: '#FFE58A',
    orange: '#FFC98F',
    pink: '#FFBCD2',
    violet: '#D9C8FF',
    blue: '#B5D9FF',
    green: '#BFE8B2',
    grey: '#E2E5EA',
};
const COLORS = Object.keys(PALETTE);
/** The ink on a sticky: dark on every pastel, in any theme. */
const INK = '#1f2937';

/** A sticky's side, the text's room round it, and a box's coloured frame, in px. */
const STICKY = 120;
const PAD = 12;
const FRAME = 3;
const TEXT_SIZE = 16;
/** Room under the plot for the toolbar, in px. */
const BAR = 48;

const is = (/** @type {string} */ kind) => (/** @type {any} */ d) => d.kind === kind;
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/**
 * A note's box: a sticky is a square that grows down for long text, a box
 * fits its text, and text takes the room its words need.
 * @param {any} d @param {number} size the note text's font size
 */
function boxOf(d, size) {
    const label = d.label == null ? '' : String(d.label);
    if (d.kind === 'box') return noteBox(label, { padding: PAD, minWidth: 96, maxWidth: 180, minHeight: 44, fontSize: size });
    if (d.kind === 'text') return noteBox(label, { padding: 4, minWidth: 48, maxWidth: 240, minHeight: 28, fontSize: TEXT_SIZE });
    return noteBox(label, { padding: PAD, minWidth: STICKY, maxWidth: STICKY, minHeight: STICKY, fontSize: size });
}

/** Room between two notes of a cluster, and between two clusters, in px. */
const GAP = 16;
const APART = 32;

/**
 * Where notes with no place go, in px from the plot's top left. Each group of
 * linked notes is a cluster: the notes the others link to in a row on top, the
 * rest under them, two or three to a line. A note with no links is a cluster of
 * one. Each cluster takes the first free spot, reading left to right, clear of
 * the boxes in `taken`; with nothing taken the whole is centred.
 * @param {{ id: string, w: number, h: number }[]} items in reading order
 * @param {{ source: string, target: string }[]} links
 * @param {number} width the plot's width
 * @param {{ x0: number, y0: number, x1: number, y1: number }[]} [taken]
 * @returns {{ at: Map<string, { x: number, y: number }>, height: number }}
 */
function clusterPlaces(items, links, width, taken = []) {
    const ids = new Set(items.map((d) => d.id));
    const byId = new Map(items.map((d) => [d.id, d]));
    const of = (/** @type {string} */ id) => /** @type {{ w: number, h: number }} */ (byId.get(id));
    // Linked notes share a root.
    /** @type {Map<string, string>} */
    const up = new Map(items.map((d) => [d.id, d.id]));
    const root = (/** @type {string} */ id) => { while (up.get(id) !== id) id = /** @type {string} */ (up.get(id)); return id; };
    const ins = links.filter((l) => ids.has(l.source) && ids.has(l.target) && l.source !== l.target);
    for (const l of ins) up.set(root(l.source), root(l.target));
    /** @type {Map<string, string[]>} */
    const groups = new Map();
    for (const d of items) {
        const r = root(d.id);
        if (!groups.has(r)) groups.set(r, []);
        /** @type {string[]} */ (groups.get(r)).push(d.id);
    }

    /** @type {Map<string, { x: number, y: number }>} */
    const at = new Map();
    const boxes = taken.map((b) => ({ ...b }));
    const clear = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ w, /** @type {number} */ h) =>
        x0 + w <= width + 0.5 && boxes.every((b) => x0 + w + APART <= b.x0 || b.x1 + APART <= x0 || y0 + h + APART <= b.y0 || b.y1 + APART <= y0);
    let bottom = 0;
    let right = 0;
    for (const members of groups.values()) {
        const set = new Set(members);
        const sources = new Set(ins.filter((l) => set.has(l.source)).map((l) => l.source));
        const heads = members.filter((id) => !sources.has(id) && ins.some((l) => l.target === id));
        const rest = members.filter((id) => !heads.includes(id));
        const cols = Math.max(1, Math.min(rest.length, heads.length > 1 ? heads.length : rest.length > 4 ? 3 : 2));
        const cell = Math.max(0, ...rest.map((id) => of(id).w));
        const rowW = (/** @type {string[]} */ row) => row.reduce((s, id) => s + of(id).w, 0) + GAP * Math.max(0, row.length - 1);
        const restW = rest.length ? cols * cell + (cols - 1) * GAP : 0;
        const w = Math.max(rowW(heads), restW);
        // Each piece's centre, from the cluster's top left.
        /** @type {[string, number, number][]} */
        const local = [];
        let y = 0;
        if (heads.length) {
            const h = Math.max(...heads.map((id) => of(id).h));
            let x = (w - rowW(heads)) / 2;
            for (const id of heads) { local.push([id, x + of(id).w / 2, y + h / 2]); x += of(id).w + GAP; }
            y += h + GAP * 2;
        }
        for (let i = 0; i < rest.length; i += cols) {
            const row = rest.slice(i, i + cols);
            const h = Math.max(...row.map((id) => of(id).h));
            const x0 = (w - (row.length * cell + (row.length - 1) * GAP)) / 2;
            row.forEach((id, k) => local.push([id, x0 + k * (cell + GAP) + cell / 2, y + h / 2]));
            y += h + GAP;
        }
        const h = rest.length ? y - GAP : y - GAP * 2;
        // The first free spot, reading left to right.
        let spot = null;
        for (let y0 = 0; !spot && y0 < 20000; y0 += 8) {
            for (let x0 = 0; x0 + Math.min(w, width) <= width + 0.5; x0 += 8) {
                if (clear(x0, y0, Math.min(w, width), h)) { spot = { x: x0, y: y0 }; break; }
            }
        }
        const o = spot || { x: 0, y: bottom };
        const ox = o.x, oy = o.y;
        for (const [id, x, cy] of local) at.set(id, { x: ox + x, y: oy + cy });
        boxes.push({ x0: ox, y0: oy, x1: ox + w, y1: oy + h });
        bottom = Math.max(bottom, oy + h);
        right = Math.max(right, ox + w);
    }
    // Nothing else on the board: centre what was placed.
    if (!taken.length) {
        const dx = Math.max(0, (width - right) / 2);
        for (const p of at.values()) p.x += dx;
    }
    return { at, height: bottom };
}

/** @type {(opts?: import('../types').WhiteboardOptions) => import('../types').ElicitSpec} */
const build = defineWidget('whiteboard', (opts, look) => {
    const {
        question = '',
        notes = [],
        links = [],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;
    const size = t.itemSize;

    const given = notes.map((n) => (typeof n === 'string' ? { label: n } : n));
    const ids = uniqueIds(given.map((n, i) => (n.id != null ? String(n.id) : slug(String(n.label ?? '')) || `note-${i + 1}`)));
    const rows = given.map((n, i) => ({
        id: ids[i],
        label: String(n.label ?? ''),
        kind: KINDS.includes(/** @type {any} */ (n.kind)) ? n.kind : 'sticky',
        color: COLORS.includes(/** @type {any} */ (n.color)) ? n.color : 'yellow',
        x: n.x ?? null,
        y: n.y ?? null,
    }));
    const joins = links.map((l) => ({ source: String(l.source), target: String(l.target), label: l.label ?? '' }));

    const margins = { ...boardMargins(), bottom: BAR };
    const sizeOf = (/** @type {any} */ d) => boxOf(d, size);
    // Tall enough for the clusters the notes with no place make, and room to add more.
    const innerW = width - margins.left - margins.right;
    const isLoose = (/** @type {any} */ d) => d.x == null || d.y == null;
    const loose = rows.filter(isLoose).map((d) => ({ id: d.id, w: sizeOf(d).width, h: sizeOf(d).height }));
    // A note you placed moves with the height (y is a share of it), and the
    // clusters go round it: settle on a height they all fit in.
    let innerH = Math.max(430, clusterPlaces(loose, joins, innerW).height + STICKY);
    for (let k = 0; k < 12 && rows.some((d) => !isLoose(d)); k++) {
        const taken = rows.filter((d) => !isLoose(d)).map((d) => {
            const b = sizeOf(d), cx = (Number(d.x) / 100) * innerW, cy = (1 - Number(d.y) / 100) * innerH;
            return { x0: cx - b.width / 2, y0: cy - b.height / 2, x1: cx + b.width / 2, y1: cy + b.height / 2 };
        });
        const next = Math.max(430, clusterPlaces(loose, joins, innerW, taken).height + GAP, ...taken.map((b) => b.y1 + GAP));
        if (next <= innerH + 1) break;
        innerH = next;
    }
    const H = height ?? Math.ceil(innerH) + margins.top + margins.bottom;

    // A note with no x and y takes a place in its cluster; one you move stays.
    const place = layout.custom(({ rows: notes, tables, extentOf, write, scales, preview, width: plotW }) => {
        if (preview) return;
        const open = notes.map((d, i) => (d && (d.x == null || d.y == null) ? i : -1)).filter((i) => i >= 0);
        if (!open.length) return;
        const box = (/** @type {number} */ i) => extentOf(i);
        /** @type {{ x0: number, y0: number, x1: number, y1: number }[]} */
        const taken = [];
        notes.forEach((d, i) => {
            const b = d && !open.includes(i) ? box(i) : null;
            if (b) taken.push({ x0: b.cx - b.hw, y0: b.cy - b.hh, x1: b.cx + b.hw, y1: b.cy + b.hh });
        });
        /** @type {{ id: string, w: number, h: number }[]} */
        const items = [];
        for (const i of open) {
            const b = box(i);
            if (b) items.push({ id: String(notes[i].id), w: 2 * b.hw, h: 2 * b.hh });
        }
        const { at } = clusterPlaces(items, /** @type {any[]} */ ((tables && tables.links) || []), plotW, taken);
        // A row with no position has nothing to shift from: write it through the scales.
        const sx = /** @type {any} */ (scales.x), sy = /** @type {any} */ (scales.y);
        for (const i of open) {
            const p = at.get(String(notes[i].id));
            if (p) write(i, { x: sx.invert(p.x), y: sy.invert(p.y) });
        }
    }, { table: 'notes' });
    const corner = (/** @type {any} */ d) => (d.kind === 'box' ? 10 : d.kind === 'text' ? 4 : 3);
    // A label wraps inside its note.
    const label = (/** @type {string} */ kind, /** @type {Record<string, any>} */ paint) => text({
        id: `note/${kind}`,
        where: is(kind),
        wrap: (/** @type {any} */ d) => sizeOf(d).width - (kind === 'text' ? 8 : 2 * PAD),
        textAnchor: 'middle',
        lineAnchor: 'middle',
        channels: { text: { field: 'label' } },
        ...paint,
    });

    return {
        width,
        height: H,
        margins,
        theme: look.theme,
        axes: false,
        onChange,
        schema: {
            structure: 'network',
            tables: {
                notes: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: KINDS },
                        color: { type: 'categorical', domain: COLORS },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                },
                links: {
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
        data: { notes: rows, links: joins },
        layout: [place],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A connector: a curve with an arrow, and a label you can type.
            link({
                id: 'link',
                table: 'links',
                curve: 'bezier',
                stroke: t.grip,
                strokeWidth: 1.5,
                fill: t.label,
                fontSize: 11,
                labelBackground: t.surface,
                labelRadius: 6,
                labelPadding: 4,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // A note. The body owns every edit; the face and the labels are inert.
            composite({
                id: 'note',
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'note/body',
                        stroke: t.shadow,
                        edits: [
                            select({ multi: true }),
                            editText({ multiline: true }),
                            create({ name: 'addSticky', gesture: 'commit', defaults: { label: '', kind: 'sticky', color: 'yellow' } }),
                            create({ name: 'addBox', gesture: 'commit', defaults: { label: '', kind: 'box', color: 'blue' } }),
                            create({ name: 'addText', gesture: 'commit', defaults: { label: 'Text', kind: 'text', color: 'grey' } }),
                            remove({ name: 'removeNote', gesture: 'commit' }),
                            // Every note loses its place in one commit, so the layout places them all again.
                            custom((/** @type {any} */ ctx) => ctx.data.map((/** @type {any} */ d) => ({ ...d, x: null, y: null })), { name: 'tidy', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x', edit: drag },
                            text: { field: 'label' },
                            fill: { field: 'color', scale: { range: COLORS.map((c) => PALETTE[/** @type {keyof typeof PALETTE} */ (c)]) } },
                            // Text has no box: its body is there to hold and to link to.
                            fillOpacity: { fn: (/** @type {any} */ d) => (d.kind === 'text' ? 0 : 1), scale: null },
                            strokeOpacity: { fn: (/** @type {any} */ d) => (d.kind === 'text' ? 0 : 1), scale: null },
                            width: { fn: (/** @type {any} */ d) => sizeOf(d).width },
                            height: { fn: (/** @type {any} */ d) => sizeOf(d).height },
                            cornerRadius: { fn: corner },
                            ports: { value: true, edit: network.connect({ name: 'link', table: 'links', defaults: { label: '' } }) },
                        },
                    }),
                    // A box: the surface inside a frame of its colour.
                    rect({
                        id: 'note/face',
                        where: is('box'),
                        fill: t.surface,
                        channels: {
                            width: { fn: (/** @type {any} */ d) => sizeOf(d).width - 2 * FRAME },
                            height: { fn: (/** @type {any} */ d) => sizeOf(d).height - 2 * FRAME },
                            cornerRadius: { value: 10 - FRAME },
                        },
                    }),
                    label('sticky', { fill: INK, fontSize: size }),
                    label('box', { fill: t.label, fontSize: size }),
                    label('text', { fill: t.question, fontSize: TEXT_SIZE, fontWeight: 600 }),
                ],
            }),
        ],
    };
});

/**
 * The whiteboard's controls: a toolbar under the board (add a sticky, a box or
 * text; the colours; remove the selected notes; tidy up), + and link icons at a
 * note's ports, icons on a connector, and a right-click menu.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function whiteboardUi(chart) {
    // The colour a new note takes, shared by the toolbar and the menu.
    const state = { color: 'yellow' };
    const bar = toolbar(chart, {
        state,
        palette: PALETTE,
        table: 'notes',
        body: 'note/body',
        sizes: { sticky: { width: STICKY, height: STICKY }, box: { width: 96, height: 44 }, text: { width: 48, height: 28 } },
        add: { sticky: 'addSticky', box: 'addBox', text: 'addText' },
        remove: 'removeNote',
        tidy: 'tidy',
    });
    const addAt = (/** @type {string} */ kind) => (/** @type {any} */ target) => bar.add(kind, target.point);
    return [
        bar.part,
        ui.network({ edits: { connect: 'link', create: 'addSticky', remove: 'removeNote' }, menu: false }),
        ui.contextMenu({
            items: (target) => {
                const d = target.view && target.view.mark.startsWith('note/') ? target.view.datum : null;
                return [
                    { label: 'Add a sticky', icon: 'plus', on: 'plane', onSelect: addAt('sticky') },
                    { label: 'Add a box', icon: 'plus', on: 'plane', onSelect: addAt('box') },
                    { label: 'Add text', icon: 'plus', on: 'plane', onSelect: addAt('text') },
                    // Text takes no colour.
                    ...(d && d.kind !== 'text' ? [{ channel: 'fill', mark: 'note/body', label: 'Colour' }] : []),
                    { separator: true },
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'unlink', label: 'Remove link' },
                    { edit: 'removeNote', label: 'Remove note' },
                ];
            },
        }),
    ];
}

export const whiteboard = Object.assign(build, { ui: whiteboardUi });
