// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { warn } from '../core/dev.js';
import { movedFields, numOf, shifted, proposedRows } from './shared.js';

// symmetric: when exactly one of a pair moves, sets the other to its mirror
// about the centre column (`2·about − moved`). Does nothing if the centre moved.
// A proposal with no active row (a draw, a series move) is judged row by row.

/**
 * @param {{ field?: string[], about?: string, table?: string }} [options]
 * @returns {import('../types').Constraint}
 */
export function symmetric(options = {}) {
    const { field, about, table } = constraintOptions('symmetric', options);
    const pair = Array.isArray(field) ? field : [];
    if (!about || pair.length !== 2) {
        warn(
            'missing-option', 'symmetric:fields',
            "symmetric() needs a pair of columns and the column they mirror about — " +
            "symmetric({ field: ['lo', 'hi'], about: 'mean' }). Without them the constraint " +
            'accepts every edit unchanged.', { at: 'field' }
        );
        return defineConstraint(() => undefined, { type: 'symmetric', options: { about }, field: pair, table });
    }
    const [a, b] = pair;

    /**
     * The mirrored partner when exactly one of the pair moved between `before` and `row`.
     * @param {any} row @param {any} before @returns {Record<string, any> | undefined}
     */
    const mirrored = (row, before) => {
        const moved = movedFields([a, b, about], row, before);
        if (moved.includes(about)) return undefined;
        const movedA = moved.includes(a), movedB = moved.includes(b);
        if (movedA === movedB) return undefined;   // neither, or both
        const centre = numOf(row[about]);
        if (!Number.isFinite(centre)) return undefined;
        const [from, to] = movedA ? [a, b] : [b, a];
        const mirror = 2 * centre - numOf(row[from]);
        if (!Number.isFinite(mirror)) return undefined;
        return { [to]: shifted(row[to], mirror - numOf(row[to])) };
    };

    return defineConstraint(
        ({ data, active, oldData, activeIndex }) => {
            if (oldData == null) return undefined;
            if (!active) {
                /** @type {any[] | null} */
                let out = null;
                for (const { i, row, before } of proposedRows(data, oldData)) {
                    const patch = before && mirrored(row, before);
                    if (!patch) continue;
                    out = out || data.slice();
                    out[i] = { ...row, ...patch };
                }
                return out || undefined;
            }
            const before = activeIndex != null ? oldData[activeIndex] : undefined;
            return before ? mirrored(active, before) : undefined;
        },
        { type: 'symmetric', options: { about }, field: pair, table }
    );
}
