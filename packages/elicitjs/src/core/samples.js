// @ts-check
// samples.js — anchor positions along a domain axis, for authoring a line's points
// (newSeries seeding, sweep). Defaults to the scale's own ticks; overridable with a
// count, explicit positions, or a time interval. A count or an interval is laid on
// the declared domain (`limit`), so a zoom does not move the anchors; the default
// follows the ticks drawn.
import * as d3 from 'd3';
import { isDiscrete } from './scales.js';

// Named time intervals -> d3 interval, for `{ every: 'month' }` on a time domain.
/** @type {Record<string, any>} */
const TIME_INTERVALS = {
    year: d3.timeYear,
    month: d3.timeMonth,
    week: d3.timeWeek,
    day: d3.timeDay,
    hour: d3.timeHour,
    minute: d3.timeMinute
};

/**
 * @param {any} scale a domain-axis scale (from createScale)
 * @param {number | any[] | { every?: string, count?: number } | undefined} samples
 * @returns {any[]} anchor values in data space (feed each through scale.encode to place)
 */
export function resolveSamples(scale, samples) {
    if (!scale) return [];

    // Categorical domain: the categories are the samples. Read the capability
    // flag, not `type` — an adopted d3.scaleBand() carries no type at all.
    if (isDiscrete(scale) || scale.kind === 'discrete') {
        return [...scale.domain()];
    }

    // Explicit positions.
    if (Array.isArray(samples)) return samples;

    // Fixed count -> evenly spaced across the (numeric/temporal) domain extent.
    if (typeof samples === 'number') return evenly(scale, samples);

    // Time interval -> ticks at that cadence.
    if (samples && typeof samples === 'object') {
        if (typeof samples.count === 'number') return evenly(scale, samples.count);
        if (samples.every && scale.temporal && TIME_INTERVALS[samples.every]
            && typeof scale.ticks === 'function') {
            const [lo, hi] = extentOf(scale);
            // An open end has no last tick: keep to the ticks drawn.
            if (!scale.limit || !Number.isFinite(lo) || !Number.isFinite(hi)) return scale.ticks(TIME_INTERVALS[samples.every]);
            return TIME_INTERVALS[samples.every].range(new Date(lo), new Date(hi + 1));
        }
    }

    // Default: the scale's own ticks (nice values; time scales get date ticks).
    if (typeof scale.ticks === 'function') {
        const t = scale.ticks();
        if (t && t.length) return t;
    }
    return [...scale.domain()];
}

/**
 * The ends of the domain a grid is laid on, as numbers and in the order the drawn
 * domain runs: the declared domain under a zoom (`limit`), else the drawn one.
 * @param {any} scale
 * @returns {[number, number]}
 */
function extentOf(scale) {
    const domain = scale.domain();
    const first = Number(domain[0]), last = Number(domain[domain.length - 1]);
    if (!scale.limit) return [first, last];
    const lo = Math.min(...scale.limit.map(Number)), hi = Math.max(...scale.limit.map(Number));
    return first > last ? [hi, lo] : [lo, hi];
}

/**
 * N values evenly spaced across a numeric/temporal domain's extent (inclusive).
 * @param {any} scale
 * @param {number} n
 * @returns {any[]}
 */
function evenly(scale, n) {
    const domain = scale.domain();
    let [lo, hi] = extentOf(scale);
    // An open end of the limit is not a number: use the drawn domain.
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [Number(domain[0]), Number(domain[domain.length - 1])];
    const isTime = !!scale.temporal;
    if (n <= 1) return [isTime ? new Date(lo) : lo];
    const out = [];
    for (let i = 0; i < n; i++) {
        const v = lo + ((hi - lo) * i) / (n - 1);
        out.push(isTime ? new Date(v) : v);
    }
    return out;
}
