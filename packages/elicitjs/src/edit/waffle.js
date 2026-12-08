// @ts-check
// waffle.js (edit) — fill a waffle up to the cell under the pointer, using the
// grid geometry each cell stamps (`node.grid`): value = dlo + count * unit.

import { makeEdit, resolveMarkNode, acceptPick, PICKS } from './shared.js';
import { clamp } from '../core/util.js';

/**
 * Which 1-based cell the pointer is over → the number of cells to fill.
 * @param {{ x: number, y: number }} pointer
 * @param {any} grid
 * @returns {number}
 */
function countAt(pointer, grid) {
    const p = grid.axis === 'y' ? pointer.y : pointer.x; // value-axis coord
    const q = grid.axis === 'y' ? pointer.x : pointer.y; // band-axis coord
    const alongValue = grid.sign * (p - grid.baseline);  // pixels into the block
    if (alongValue <= 0) return 0;                       // before the baseline → empty
    const row = Math.floor(alongValue / grid.cellSize);
    if (row >= grid.rows) return grid.totalCells;        // past the top → full
    let col = Math.floor((q - (grid.bandStart + grid.bandInset)) / grid.cellSize);
    col = clamp(col, 0, grid.multiple - 1);
    const count = row * grid.multiple + col + 1;
    return clamp(count, 0, grid.totalCells);
}

/**
 * edit.waffle.fill — fill a waffle up to (and including) the cell under the
 * pointer. Works with `gesture: 'drag'` (default) or `'click'`.
 * @param {import('../types').EditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function fill(options = {}) {
    return makeEdit({
        type: 'waffle.fill',
        gesture: 'drag',
        scope: 'waffle',
        ...acceptPick(options, 'waffle.fill', PICKS.row, 'it reads the grid of the cell it acts on'),
        // A cell, which carries the grid.
        grabs: (/** @type {any} */ node) => !!node.grid,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const node = resolveMarkNode(ctx);
            const grid = node && node.grid;
            const ch = ctx.channels && ctx.channels[0];
            if (!grid || !ch || !ch.field) return undefined;
            const count = countAt(ctx.pointer, grid);
            const value = clamp(grid.dlo + count * grid.unit, grid.dlo, grid.dhi);
            return { ...ctx.datum, [ch.field]: value };
        }
    });
}
