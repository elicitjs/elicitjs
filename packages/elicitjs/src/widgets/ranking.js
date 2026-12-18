// @ts-check
// ranking.js: drag cards to reorder them.
// Plain-chart twin: a composite card per row (rect + text + shape) on a band y
// scale, edit.rank() on the card's body, and `motion: true` on the glyph.

import { rank } from '../edit/index.js';
import { measureBlock } from '../core/measure.js';
import { prompt, rankSlots } from './theme.js';
import { defineWidget, tileLayout } from './shared.js';
import { card } from './parts.js';

/** @type {(opts?: import('../types').RankingOptions) => import('../types').ElicitSpec} */
export const ranking = defineWidget('ranking', (opts, look) => {
    const {
        question = '',
        options = ['A', 'B', 'C', 'D'],
        onChange,
        width = 420,
        height,
        stage
    } = opts;
    const { t, design } = look;

    const ranks = options.map((_, i) => i + 1);
    // The column stays `item`: stored answers name it.
    const data = options.map((item, i) => ({ item, rank: i + 1 }));

    // A card is as tall as its tallest label needs, and never shorter than a row.
    const wrap = width - 32 - 44;
    const tallest = options.reduce((h, item) => Math.max(h,
        measureBlock(String(item), { maxWidth: wrap - 46, fontSize: t.itemSize }).height), 0);
    const tiled = tileLayout({
        count: options.length, layout: 'list', t, width, height,
        size: Math.max(t.rowHeight, tallest + 16),
    });
    const cards = card({
        id: 'rank', t, design,
        width: tiled.cell.width, height: tiled.cell.height,
        slot: 'rank', label: 'item', wrap,
        edit: rank({ stage, cursor: 'grab' }),
    });

    return {
        accessibility: { tables: { data: { labelField: 'item', orderBy: 'rank' } } },
        width,
        height: tiled.height,
        theme: look.theme,
        margins: tiled.margins,
        schema: {
            item: { type: 'categorical', domain: options },
            rank: { type: 'ordinal', domain: ranks }
        },
        // Rank 1 is at the top: the band runs down the plot.
        scales: { y: tiled.scale },
        data,
        onChange,
        axes: false,
        effects: cards.effects,
        guides: [prompt(question, { y: tiled.promptY }), rankSlots()],
        marks: [cards.marks]
    };
});
