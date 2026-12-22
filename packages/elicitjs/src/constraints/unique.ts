import { defineConstraint, constraintOptions } from './define.ts';
import { groupRows, checkStrategy, warnInvalid } from './shared.ts';
import { warn } from '../core/dev.ts';
import type { Constraint, Datum } from '../types.ts';

// unique: at most `max` rows share a key. `field` is one column or a list for a
// composite key (`['x', 'y']` = one mark per cell); omitted, it is the column the
// dispatching edit writes. It judges an edit that adds a row to a key (a new row,
// or a row moved onto it); rows that already shared one (the seed) are left alone.
//   strategy 'reject'  (default) -> refuse the interaction
//   strategy 'replace'           -> keep the touched row, drop the resident

export function unique(options: { field?: string | string[], max?: number, strategy?: 'reject' | 'replace', table?: string } = {}): Constraint {
    const { field, max = 1, strategy = 'reject', table } = constraintOptions('unique', options);
    // Only "reject" refuses; anything else replaces.
    checkStrategy('unique', strategy, ['reject', 'replace'], 'replace');
    if (typeof max !== 'number' || Number.isNaN(max)) {
        warnInvalid('unique', 'max', max, 'a number of rows',
            Number.isNaN(Number(max)) ? 'The rule accepts every edit unchanged.' : `It is read as ${Number(max)}.`);
    }

    return defineConstraint(
        ({ data, oldData, activeIndex, fields, field: written }) => {
            // Its own `field` may be a composite key. With none, the key is one
            // column: the first the edit writes.
            const keys = field != null ? fields : (written != null ? [written] : []);
            if (!keys.length) return undefined;
            // Joined with the unit separator, which won't appear in a label.
            const keyOf = (d: Datum) => keys.map((f) => d[f]).join('\u001f');
            // `null` is "unfilled", not a category.
            const filled = (d: Datum) => !!d && !keys.some((f) => d[f] == null);
            // Groups are oldest first.
            const groups = groupRows(data, keyOf, filled);

            const over: number[][] = [];
            for (const idxs of groups.values()) if (idxs.length > max) over.push(idxs);
            if (!over.length) return undefined;       // every slot within budget

            // How many rows held each key before this edit. A group is this edit's
            // doing only when it grew.
            const before: Map<string, number> = new Map();
            for (const d of oldData || []) {
                if (!filled(d)) continue;
                const k = keyOf(d);
                before.set(k, (before.get(k) || 0) + 1);
            }
            const grown = over.filter((idxs) => idxs.length > (before.get(keyOf(data[idxs[0]])) || 0));
            if (grown.length < over.length) {
                warn(
                    'seed-rows', `unique:seed:${keys.join(',')}`,
                    `unique({ field: ${JSON.stringify(keys.length === 1 ? keys[0] : keys)} }): more than ${max} ` +
                    `row${max === 1 ? '' : 's'} already shared a key, from \`data\` or setData(). They are ` +
                    `left as they are; the rule only judges an edit that adds a row to a key.`
                );
            }
            if (!grown.length) return undefined;
            if (strategy === 'reject') return false;  // refuse the whole interaction

            // replace: keep the newest `max` per group, always including the touched row.
            const drop: Set<number> = new Set();
            for (const idxs of grown) {
                let keep;
                if (activeIndex != null && idxs.includes(activeIndex)) {
                    const others = idxs.filter(i => i !== activeIndex);
                    keep = new Set([activeIndex, ...others.slice(others.length - (max - 1))]);
                } else {
                    keep = new Set(idxs.slice(idxs.length - max));
                }
                idxs.forEach(i => { if (!keep.has(i)) drop.add(i); });
            }
            return data.filter((_, i) => !drop.has(i));
        },
        { type: 'unique', options: { field, max, strategy }, field, table }
    );
}
