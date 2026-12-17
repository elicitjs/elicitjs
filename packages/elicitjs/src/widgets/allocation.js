// @ts-check
// allocation.js — budget / share-of-N bars.
// Plain-chart twin: barY + drag + maintainSum + clamp, with snap for `step`,
// guides.remaining for `strategy: 'cap'` and a text mark for `labels`.

import { move } from '../edit/index.js';
import { clamp, maintainSum, snap } from '../constraints/index.js';
import { defineConstraint } from '../constraints/define.js';
import { remaining } from '../guides/remaining.js';
import { defineWidget } from './shared.js';
import { barWidget } from './bar.js';

/** A number written with no more decimals than `step` has. @param {number} step */
const decimalsOf = (step) => {
    const s = String(step);
    const dot = s.indexOf('.');
    return s.includes('e-') ? Number(s.split('e-')[1]) : dot >= 0 ? s.length - dot - 1 : 0;
};

/**
 * `count` whole steps split as evenly as they go, the first ones taking the rest.
 * @param {number} count @param {number} n @returns {number[]}
 */
const evenSteps = (count, n) => Array.from({ length: n }, (_, i) => Math.floor(count / n) + (i < count % n ? 1 : 0));

/**
 * The shares in whole steps, with the sum kept: the dragged share snaps to the
 * nearest step, and the other changed shares round so they still fill the rest
 * (the largest remainders round up). Runs after `maintainSum` redistributes.
 * @param {number} step @param {number} total
 * @returns {import('../types').Constraint}
 */
function stepShares(step, total) {
    const places = decimalsOf(step);
    const units = (/** @type {number} */ v) => v / step;
    const toValue = (/** @type {number} */ n) => Number((n * step).toFixed(places));
    return defineConstraint((ctx) => {
        const data = ctx.data, oldData = ctx.oldData, activeIndex = ctx.activeIndex, locked = ctx.locked;
        /** @type {(d: any, i: number) => boolean} */
        const fixed = (d, i) => (!!locked && locked(d, i)) || typeof (d && d.share) !== 'number';
        const before = oldData || [];
        // The rows that round: the dragged one, and those the sum moved.
        const moving = data.map((d, i) => i).filter((i) => i === activeIndex
            || (!fixed(data[i], i) && (!before[i] || before[i].share !== data[i].share)));
        if (!moving.length) return undefined;
        const out = data.slice();
        let held = 0;
        if (activeIndex != null && moving.includes(activeIndex) && !fixed(data[activeIndex], activeIndex)) {
            const n = Math.round(units(data[activeIndex].share));
            out[activeIndex] = { ...data[activeIndex], share: toValue(n) };
            held = n;
        }
        const others = moving.filter((i) => i !== activeIndex);
        if (!others.length) return out;
        // The steps the others share: the total less every row that does not round.
        const kept = data.reduce((sum, d, i) => (moving.includes(i) || typeof (d && d.share) !== 'number' ? sum : sum + units(d.share)), 0);
        const free = Math.round(units(total) - kept - held);
        const raw = others.map((i) => units(data[i].share));
        const floors = raw.map((v) => Math.floor(v + 1e-9));
        let left = free - floors.reduce((a, b) => a + b, 0);
        const order = raw.map((v, k) => k).sort((a, b) => (raw[b] - floors[b]) - (raw[a] - floors[a]));
        for (const k of order) {
            if (left <= 0) break;
            floors[k] += 1;
            left -= 1;
        }
        others.forEach((i, k) => { out[i] = { ...data[i], share: toValue(Math.max(0, floors[k])) }; });
        return out;
    }, { type: 'snap', options: { step, origin: 0 }, field: 'share' });
}

/** @type {(opts?: import('../types').AllocationOptions) => import('../types').ElicitSpec} */
export const allocation = defineWidget('allocation', (opts, look) => {
    const {
        question = '',
        options = ['A', 'B', 'C', 'D'],
        total = 100,
        strategy = 'redistribute',
        step,
        labels = false,
        value,
        onChange,
        width = 480,
        height = 280,
        stage
    } = opts;

    const cap = strategy === 'cap';
    // The total in whole steps, or null when `step` does not divide it.
    const steps = step && Math.abs(total / step - Math.round(total / step)) < 1e-9 ? Math.round(total / step) : null;
    // A cap starts empty; a redistribute starts equal, in whole steps when it can.
    const even = steps != null ? evenSteps(steps, options.length).map((n) => Number((n * /** @type {number} */ (step)).toFixed(decimalsOf(/** @type {number} */ (step))))) : null;
    const seed = (/** @type {number} */ i) => (value && value[i] != null ? value[i] : cap ? 0 : even ? even[i] : total / options.length);

    /** @type {import('../types').Constraint[]} */
    const constraints = [clamp({ min: 0, max: total, field: 'share' })];
    if (cap) {
        // Snapped first, so the cap cuts a value already on a step.
        if (step) constraints.push(snap({ field: 'share', step }));
        constraints.push(maintainSum({ total, field: 'share', strategy: 'cap' }));
    } else {
        constraints.push(maintainSum({ total, field: 'share', strategy: 'redistribute' }));
        if (step) constraints.push(steps != null ? stepShares(step, total) : snap({ field: 'share', step }));
    }

    // Whole numbers when the step is whole; else as many decimals as the step, or two.
    const places = step ? decimalsOf(step) : 2;
    const format = (/** @type {any} */ v) => (typeof v === 'number' ? String(Number(v.toFixed(places))) : String(v ?? ''));

    return barWidget({
        look, id: 'alloc', opacity: 0.75, question, width, height, onChange,
        margins: { top: 40, right: 24, bottom: 36, left: 48 },
        // The columns stay `cat` and `share`: stored answers name them.
        x: 'cat', categories: options, y: 'share', domain: [0, total],
        data: options.map((cat, i) => ({ cat, share: seed(i) })),
        constraints,
        guides: cap ? [remaining({ field: 'share', format })] : [],
        ...(labels ? { labels: { format } } : {}),
        // A bar that starts at zero has no body to grab: with `cap`, a press anywhere
        // in a column takes that column's bar.
        edit: move({ guide: true, stage, ...(cap ? { pick: 'nearest' } : {}) }),
    });
});
