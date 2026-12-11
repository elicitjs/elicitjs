// @ts-check
// cardSort.js: sort cards into categories, the UX research method. Every card
// starts in the "Unsorted" pile; drag it into a category, or back to the pile.
// An open sort (the default) lets people add, rename and remove categories; a
// closed sort fixes them. Cards are the stimulus: never added, removed or retyped.
// Plain-chart twin: a hierarchy (nodes + nesting) like kanban's. The pile and the
// categories hold the card rows; `layout.hierarchy.contain` fits them to their
// cards, `layout.row` lines the pile's cards up two to a line, `layout.column`
// stacks a category's, and a custom pass puts the pile on the left and the
// categories in columns on its right. The answer is each card's `parent`.
// Its UI preset is `cardSort.ui(chart)`.

import { move, create, remove, editText, hierarchy } from '../edit/index.js';
import { contain, custom } from '../constraints/index.js';
import { composite, rect, text } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';

const isPile = (/** @type {any} */ d) => d.kind === 'pile';
const isCategory = (/** @type {any} */ d) => d.kind === 'category';
const isCard = (/** @type {any} */ d) => d.kind === 'card';
const holdsCards = (/** @type {any} */ d) => isPile(d) || isCategory(d);
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** The pile's id: its cards' `parent`. */
const PILE = 'unsorted';
/** Room in a box for its name, and round its cards, in px. */
const HEAD = 34;
const PAD = 8;
/** The shortest card, and the narrowest one a column of categories may take. */
const CARD_H = 32;
const MIN_CARD_W = 140;
/** Cards to a line in the pile. */
const PILE_COLUMNS = 2;

/**
 * The widths: a card, the pile (two cards to a line) and a category (one card
 * wide), with as many columns of categories as keep a card at least MIN_CARD_W.
 * @param {number} innerW @param {number} gap
 */
function widths(innerW, gap) {
    // innerW = pile + gap + cols × category + (cols − 1) × gap
    const cardOf = (/** @type {number} */ cols) => Math.floor(
        (innerW - (PILE_COLUMNS - 1) * gap - 2 * PAD - gap - cols * 2 * PAD - (cols - 1) * gap) / (PILE_COLUMNS + cols));
    let cols = 1;
    while (cardOf(cols + 1) >= MIN_CARD_W) cols++;
    const cardW = Math.max(60, cardOf(cols));
    const pileW = PILE_COLUMNS * cardW + (PILE_COLUMNS - 1) * gap + 2 * PAD;
    const catW = cardW + 2 * PAD;
    return { cols, cardW, pileW, catW };
}

/** @type {(opts?: import('../types').CardSortOptions) => import('../types').ElicitSpec} */
const build = defineWidget('cardSort', (opts, look) => {
    const {
        question = '',
        cards = [],
        categories = [],
        open = true,
        onChange,
        width = 720,
        height,
    } = opts;
    const { t } = look;
    const gap = t.gap;

    const cardLabels = cards.map((c) => String(c));
    // An open sort with no categories starts with one empty one, so there is
    // somewhere to drop a card and a name to change.
    const catLabels = categories.length ? categories.map((c) => String(c)) : (open ? ['New category'] : []);

    const margins = boardMargins();
    const innerW = width - margins.left - margins.right;
    const { cols, cardW, pileW, catW } = widths(innerW, gap);
    const cardH = (/** @type {string} */ label) => Math.max(CARD_H,
        measureBlock(label, { maxWidth: cardW - 20, fontSize: t.itemSize }).height + 16);
    const heights = cardLabels.map(cardH);
    // A category with no cards is as tall as one with a single short card.
    const emptyH = HEAD + CARD_H + PAD;

    // The pile with every card in it, two to a line.
    /** @type {{ x: number, y: number }[]} */
    const pileSlots = [];
    let lineY = HEAD, pileH = emptyH;
    for (let i = 0; i < heights.length; i += PILE_COLUMNS) {
        const line = heights.slice(i, i + PILE_COLUMNS);
        const thick = Math.max(...line);
        line.forEach((h, j) => pileSlots.push({ x: PAD + j * (cardW + gap) + cardW / 2, y: lineY + h / 2 }));
        pileH = lineY + thick + PAD;
        lineY += thick + gap;
    }

    // Room for the categories once the cards are sorted: an even share each and one more.
    const meanH = heights.length ? heights.reduce((s, h) => s + h, 0) / heights.length : CARD_H;
    const slots = Math.max(catLabels.length, open ? cols : 1);
    const share = Math.ceil(cardLabels.length / slots) + 1;
    const catH = Math.max(emptyH, HEAD + share * meanH + (share - 1) * gap + PAD);
    const stacked = Math.ceil(slots / cols);
    const plotH = Math.max(240, pileH, stacked * catH + (stacked - 1) * gap) + gap;
    const H = height ?? plotH + margins.top + margins.bottom;
    const innerH = H - margins.top - margins.bottom;

    // Inner pixels (y down) to the 0-100 domains (y up).
    const px = (/** @type {number} */ x) => (x / innerW) * 100;
    const py = (/** @type {number} */ y) => 100 - (y / innerH) * 100;
    const catX = (/** @type {number} */ c) => pileW + gap + c * (catW + gap);

    const ids = uniqueIds([PILE, ...catLabels.map((c) => slug(c) || 'category'), ...cardLabels.map((c) => slug(c) || 'card')]);
    const catIds = ids.slice(1, 1 + catLabels.length);
    const cardIds = ids.slice(1 + catLabels.length);
    /** @type {any[]} */
    const nodes = [{ id: PILE, kind: 'pile', label: 'Unsorted', x: px(pileW / 2), y: py(pileH / 2), w: pileW, h: pileH }];
    catLabels.forEach((label, k) => {
        const c = k % cols, r = Math.floor(k / cols);
        nodes.push({ id: catIds[k], kind: 'category', label, x: px(catX(c) + catW / 2), y: py(r * (emptyH + gap) + emptyH / 2), w: catW, h: emptyH });
    });
    /** @type {any[]} */
    const nesting = [];
    cardLabels.forEach((label, i) => {
        nodes.push({ id: cardIds[i], kind: 'card', label, x: px(pileSlots[i].x), y: py(pileSlots[i].y), w: cardW, h: heights[i] });
        nesting.push({ child: cardIds[i], parent: PILE });
    });

    // The pile on the left; the categories in columns on its right, in row order,
    // each column stacking its own. Runs on a commit, not mid-drag.
    const board = layout.custom(({ rows, extentOf, shiftTree, preview }) => {
        if (preview) return;
        const colY = Array.from({ length: cols }, () => 0);
        let k = 0;
        rows.forEach((d, i) => {
            if (!d || !holdsCards(d)) return;
            const b = extentOf(i);
            if (!b) return;
            let x0 = 0, y0 = 0;
            if (isCategory(d)) {
                const c = k++ % cols;
                x0 = catX(c);
                y0 = colY[c];
                colY[c] += 2 * b.hh + gap;
            }
            const dx = x0 - (b.cx - b.hw), dy = y0 - (b.cy - b.hh);
            if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) shiftTree(i, dx, dy);
        });
    });

    // Cards stay the cards given: none made, none lost (removing a category
    // that still holds some is refused; the preset empties it first).
    const keepCards = custom((ctx) => {
        const had = ctx.oldData.filter(isCard).map((d) => d.id).sort().join('\n');
        const has = ctx.data.filter(isCard).map((d) => d.id).sort().join('\n');
        return had === has ? undefined : false;
    }, { type: 'cardSort.cards', table: 'nodes' });
    // Every card is in the pile or a category: a drop on the board refuses, and
    // the card goes back where it was.
    const placed = custom((ctx) => {
        const parents = new Set(ctx.data.map((l) => l && l.child));
        const all = ((ctx.tables && ctx.tables.nodes) || []).filter(isCard);
        return all.every((d) => parents.has(d.id)) ? undefined : false;
    }, { type: 'cardSort.placed', table: 'tree' });

    /** A box with its name at the top left. */
    const box = (/** @type {string} */ id, /** @type {any} */ where, /** @type {any} */ paint, /** @type {any[]} */ boxEdits, /** @type {any[]} */ nameEdits) => composite({
        id,
        where,
        channels: { x: { field: 'x' }, y: { field: 'y' } },
        parts: [
            rect({
                id: `${id}/box`,
                cornerRadius: t.corner,
                ...paint,
                edits: boxEdits,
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
                edits: nameEdits,
                channels: { text: { field: 'label' } },
            }),
        ],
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
                    kind: { type: 'categorical', domain: ['pile', 'category', 'card'] },
                    label: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    // An empty pile or category returns to this size.
                    w: { type: 'quantitative', domain: [0, 2000], default: catW },
                    h: { type: 'quantitative', domain: [0, 2000], default: emptyH },
                },
                nesting: {
                    nesting: true,
                    fields: { child: { type: 'child' }, parent: { type: 'parent' } },
                },
            },
        },
        data: { nodes, nesting },
        // Only the pile and a category hold cards, and only a card goes in one.
        constraints: [contain({ parent: holdsCards, child: isCard }), keepCards, placed],
        layout: [
            layout.hierarchy.contain({ where: holdsCards, padding: { top: HEAD, right: PAD, bottom: PAD, left: PAD }, fit: 'y' }),
            layout.row({ gap, in: isPile }),
            layout.column({ gap, in: isCategory, stretch: true }),
            board,
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // The pile: fixed, unnamed by the reader, never removed.
            box('pile', isPile, { fill: t.cellFill, stroke: t.stroke, strokeDash: '4 3' }, [], []),
            // A category: in an open sort, add, rename and remove it.
            box('category', isCategory, { fill: t.soft, stroke: t.stroke }, open
                ? [
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    create({ name: 'addCategory', gesture: 'commit', defaults: { kind: 'category', label: 'New category', w: catW, h: emptyH } }),
                    remove({ name: 'removeCategory', gesture: 'commit' }),
                ]
                : [], open ? [editText({ name: 'renameCategory' })] : []),
            // A card: drag it into a category, or back to the pile.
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
                        edits: [drag, hierarchy.nest({ name: 'sortCard' })],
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
 * Remove a category, its cards back to the pile first, as one step. Not
 * `remove({ children: 'keep' })`: a category has no parent, so its cards would
 * become roots, and the pile is its sibling.
 * @param {import('../types').Chart} chart
 * @param {number | null} index the category's row
 */
function removeCategory(chart, index) {
    if (index == null) return;
    const { nodes, nesting } = /** @type {any} */ (chart.getData());
    const id = nodes[index] && nodes[index].id;
    if (id == null) return;
    const done = chart.transaction();
    try {
        nesting.forEach((/** @type {any} */ l, /** @type {number} */ i) => {
            if (l.parent === id) chart.set('parent', PILE, { index: i, table: 'nesting' });
        });
        chart.control('removeCategory', index).fire();
    } finally {
        done();
    }
}

/**
 * The card sort's controls. In an open sort: a bin on a category and a
 * right-click menu add and remove categories; removing one returns its cards to
 * the pile. A closed sort has no category edits, so it adds nothing.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function cardSortUi(chart) {
    if (!chart.edits().some((e) => e.name === 'removeCategory')) return [];
    return [
        ui.actions({
            on: { mark: 'category/box' },
            items: [{ icon: 'trash', label: 'Remove category', tone: 'danger', onClick: (view) => removeCategory(chart, view.index) }],
        }),
        ui.contextMenu({
            items: [
                { edit: 'addCategory', label: 'Add a category' },
                { label: 'Remove category', icon: 'trash', tone: 'danger', on: { mark: 'category' }, onSelect: ({ view }) => removeCategory(chart, view ? view.index : null) },
            ],
        }),
    ];
}

export const cardSort = Object.assign(build, { ui: cardSortUi });
