import { defineConstraint, constraintOptions } from './define.ts';
import { acceptsAll, movedFields, numOf, shifted, proposedRows } from './shared.ts';
import type { Constraint, Datum } from '../types.ts';

// symmetric: when exactly one of a pair moves, sets the other to its mirror
// about the centre column (`2·about − moved`). Does nothing if the centre moved.
// A proposal with no active row (a draw, a series move) is judged row by row.

export function symmetric(options: { field?: string[], about?: string, table?: string } = {}): Constraint {
    const { field, about, table } = constraintOptions('symmetric', options);
    const pair = Array.isArray(field) ? field : [];
    if (!about || pair.length !== 2) {
        return acceptsAll(
            'symmetric:fields',
            "symmetric() needs a pair of columns and the column they mirror about — " +
            "symmetric({ field: ['lo', 'hi'], about: 'mean' }). Without them the constraint " +
            'accepts every edit unchanged.',
            'field', { type: 'symmetric', options: { about }, field: pair, table }
        );
    }
    const [a, b] = pair;

    /** The mirrored partner when exactly one of the pair moved between `before` and `row`. */
    const mirrored = (row: Datum, before: Datum): Record<string, any> | undefined => {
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
                let out: any[] | null = null;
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
