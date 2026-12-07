// @ts-check
import { defineConstraint, constraintOptions } from './define.js';
import { warn } from '../core/dev.js';
import { movedFields, numOf, shifted, proposedRows } from './shared.js';

// follow: when `lead` moves by a delta, every `field` column the edit did not
// change itself moves by the same delta. A proposal with no active row (a draw, a
// series move) is judged row by row; a new row has no delta to follow.
//
//   constraints: [follow({ field: ['lo', 'hi'], lead: 'mean' })]

/**
 * @param {{ field?: string | string[], lead?: string, table?: string }} [options]
 * @returns {import('../types').Constraint}
 */
export function follow(options = {}) {
    const { field, lead, table } = constraintOptions('follow', options);
    const followers = Array.isArray(field) ? field : (field != null ? [field] : []);
    if (!lead || !followers.length) {
        warn(
            'missing-option', 'follow:fields',
            "follow() needs the columns that follow and the column they follow — " +
            "follow({ field: ['lo', 'hi'], lead: 'mean' }). Without them the constraint " +
            'accepts every edit unchanged.', { at: 'field' }
        );
        return defineConstraint(() => undefined, { type: 'follow', options: { lead }, field: followers, table });
    }

    /**
     * The followers' new values when the lead moved between `before` and `row`.
     * @param {any} row @param {any} before @returns {Record<string, any> | undefined}
     */
    const followed = (row, before) => {
        const moved = movedFields([lead, ...followers], row, before);
        if (!moved.includes(lead)) return undefined;
        const delta = numOf(row[lead]) - numOf(before[lead]);
        if (!Number.isFinite(delta) || delta === 0) return undefined;
        /** @type {Record<string, any>} */
        const out = {};
        for (const f of followers) {
            if (moved.includes(f)) continue;   // the edit set it itself
            if (row[f] == null) continue;
            out[f] = shifted(row[f], delta);
        }
        return Object.keys(out).length ? out : undefined;
    };

    return defineConstraint(
        ({ data, active, oldData, activeIndex }) => {
            if (oldData == null) return undefined;
            if (!active) {
                /** @type {any[] | null} */
                let out = null;
                for (const { i, row, before } of proposedRows(data, oldData)) {
                    const patch = before && followed(row, before);
                    if (!patch) continue;
                    out = out || data.slice();
                    out[i] = { ...row, ...patch };
                }
                return out || undefined;
            }
            const before = activeIndex != null ? oldData[activeIndex] : undefined;
            return before ? followed(active, before) : undefined;
        },
        { type: 'follow', options: { lead }, field: followers, table }
    );
}
