// @ts-check
// kanban.js: columns of cards. Drag a card within a column or into another;
// add, rename and remove cards and columns.
// Plain-chart twin: a hierarchy (nodes + nesting) where each column row holds
// its card rows, `layout.hierarchy.contain({ fit })` sizes a column to its cards,
// `layout.column` stacks them, and `edit.hierarchy.nest` moves a card between
// columns. Its UI preset is `kanban.ui(chart)`.

import { move, create, remove, editText, hierarchy } from '../edit/index.js';
import { contain } from '../constraints/index.js';
import { composite, rect, text } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';

const isColumn = (/** @type {any} */ d) => d.kind === 'column';
const isCard = (/** @type {any} */ d) => d.kind === 'card';
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** Room in a column for its name, and round its cards, in px. */
const HEAD = 34;
const PAD = 8;

/** @type {(opts?: import('../types').KanbanOptions) => import('../types').ElicitSpec} */
const build = defineWidget('kanban', (opts, look) => {
    const {
        question = '',
        columns = ['To do', 'Doing', 'Done'],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;

    const lanes = columns.map((c) => (typeof c === 'string' ? { name: c, cards: [] } : { name: String(c.name ?? ''), cards: c.cards || [] }));
    const margins = boardMargins();
    const innerW = width - margins.left - margins.right;
    const n = Math.max(1, lanes.length);
    const laneW = Math.max(96, Math.floor(innerW / n) - t.gap);
    const cardW = laneW - 2 * PAD;
    const cardH = (/** @type {string} */ label) => Math.max(32,
        measureBlock(label, { maxWidth: cardW - 20, fontSize: t.itemSize }).height + 16);

    // The tallest column, and room under it for a few more cards.
    const tallest = lanes.reduce((h, lane) => Math.max(h,
        lane.cards.reduce((s, c) => s + cardH(String(c)) + t.gap, 0)), 0);
    const plotH = Math.max(280, HEAD + PAD + tallest + 4 * (32 + t.gap));
    const H = height ?? plotH + margins.top + margins.bottom;
    const innerH = H - margins.top - margins.bottom;

    const laneIds = uniqueIds(lanes.map((l) => slug(l.name) || 'column'));
    // Every column starts at the top of the plot; it grows down as cards join it.
    const laneH = HEAD + PAD;
    const top = 100 - ((laneH / 2 + 2) / innerH) * 100;
    /** @type {any[]} */
    const nodes = [];
    /** @type {any[]} */
    const nesting = [];
    lanes.forEach((lane, i) => {
        const id = laneIds[i];
        const x = ((i + 0.5) / n) * 100;
        nodes.push({ id, kind: 'column', label: lane.name, x, y: top, w: laneW, h: laneH });
        lane.cards.forEach((card, j) => {
            const cid = `${id}-${j + 1}`;
            nodes.push({ id: cid, kind: 'card', label: String(card), x, y: top - j, w: cardW, h: cardH(String(card)) });
            nesting.push({ child: cid, parent: id });
        });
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
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    kind: { type: 'categorical', domain: ['column', 'card'] },
                    label: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    // An empty column returns to this size.
                    w: { type: 'quantitative', domain: [0, 2000], default: laneW },
                    h: { type: 'quantitative', domain: [0, 2000], default: laneH },
                },
                nesting: {
                    nesting: true,
                    fields: { child: { type: 'child' }, parent: { type: 'parent' } },
                },
            },
        },
        data: { nodes, nesting },
        // Only a column holds cards, and only a card goes in one.
        constraints: [contain({ parent: isColumn, child: isCard })],
        layout: [
            layout.hierarchy.contain({ where: isColumn, padding: { top: HEAD, right: PAD, bottom: PAD, left: PAD }, fit: true }),
            layout.column({ gap: t.gap, stretch: true }),
            layout.dodge({ gap: t.gap, where: isColumn, in: 'roots' }),
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A column: a tinted box with its name. Drag it by either.
            composite({
                id: 'column',
                where: isColumn,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'column/box',
                        cornerRadius: t.corner,
                        fill: t.soft,
                        stroke: t.stroke,
                        edits: [
                            drag,
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            create({ name: 'addColumn', gesture: 'commit', defaults: { kind: 'column', label: 'Column', w: laneW, h: laneH } }),
                            // Removing a column removes its cards.
                            remove({ name: 'removeColumn', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x' },
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                        },
                    }),
                    text({
                        fontSize: t.labelSize,
                        fontWeight: 600,
                        fill: t.question,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 12,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 18,
                        edits: [drag, editText()],
                        channels: { text: { field: 'label' } },
                    }),
                ],
            }),
            // A card: drag it to reorder it, or into another column.
            composite({
                id: 'card',
                where: isCard,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'card/box',
                        cornerRadius: Math.min(t.corner, 8),
                        fill: t.surface,
                        stroke: t.stroke,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            editText({ multiline: true }),
                            // A card made inside a column joins it.
                            create({ name: 'addCard', gesture: 'commit', defaults: { kind: 'card', label: 'New card', w: cardW, h: 32 } }),
                            remove({ name: 'removeCard', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x' },
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                            text: { field: 'label' },
                        },
                    }),
                    text({
                        fontSize: t.itemSize,
                        fill: t.label,
                        channels: { text: { field: 'label' } },
                    }),
                ],
            }),
        ],
    };
});

/**
 * The kanban's controls: + at a column's foot adds a card, a bin beside a card
 * or a column removes it, and a right-click menu adds a column.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function kanbanUi(chart) {
    // A new card, made just inside the foot of the column: it joins as its last card.
    const addCard = (/** @type {any} */ col) => chart.control('addCard')
        .emit({ type: 'commit', x: col.center.x, y: col.box.y + col.box.height - PAD / 2 });
    return [
        ui.actions({ on: { mark: 'column/box' }, placement: 'bottom', items: [{ icon: 'plus', label: 'Add a card', onClick: addCard }] }),
        ui.actions({ on: { mark: 'column/box' }, items: [{ edit: 'removeColumn', icon: 'trash', label: 'Remove column', tone: 'danger' }] }),
        ui.actions({ on: { mark: 'card/box' }, items: [{ edit: 'removeCard', icon: 'trash', label: 'Remove card' }] }),
        ui.contextMenu({
            items: [
                { edit: 'addColumn', label: 'Add a column' },
                { label: 'Add a card', icon: 'plus', on: { mark: 'column' }, onSelect: ({ point }) => chart.control('addCard').emit({ type: 'commit', ...point }) },
                { edit: 'removeCard', label: 'Remove card' },
                { edit: 'removeColumn', label: 'Remove column' },
            ],
        }),
    ];
}

export const kanban = Object.assign(build, { ui: kanbanUi });
