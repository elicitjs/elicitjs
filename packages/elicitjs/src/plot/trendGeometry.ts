// trendGeometry.ts: geometry of a parametric line and its uncertainty band, shared
// by `trend` and `trendBand`. Pure maths: numbers and pixel points, no scene nodes.
//
// The line is y(x) = intercept + slope · x. The band is the family
// { α + β·x : α ∈ [aLo, aHi], β ∈ [bLo, bHi] }, whose envelope is
//
//     upper(x) = aHi + max(bLo·x, bHi·x)
//     lower(x) = aLo + min(bLo·x, bHi·x)
//
// It has one kink at x = 0, so sampling at { x0, 0, x1 } gives the polygon exactly
// on straight scales. On a bent scale (log, pow) each edge is sampled as a curve.
//
// The uncertainty is either a half-width (`interceptSpread` / `slopeSpread`) or a
// range (`intercept1`/`intercept2`, `slope1`/`slope2`); the range wins. Parameter
// channels are unscaled (`scale: null`); only x and y are scales.

import { encodeChannel, encodeValue } from './mark.ts';
import { warn } from '../core/dev.ts';
import { grabsNode } from '../edit/shared.ts';
import type { Datum, MarkRequirement, ScaleMap } from '../types.ts';

/** The `grip` values: handles on the line's ends, or one at `probe`. */
export const GRIPS = ['end', 'probe'];

/** The parameter channels a trend mark reads, in declaration order. */
const PARAM_CHANNELS = [
    'intercept', 'slope',
    'interceptSpread', 'slopeSpread',
    'intercept1', 'intercept2', 'slope1', 'slope2'
];

/**
 * Merge author channels over the defaults and stamp `scale: null` on every
 * parameter channel. `x` / `y` are left scaled.
 * @param defaults parameter defaults, e.g. { intercept: { field: 'intercept' } }
 */
function paramChannels(rawChannels: Record<string, any>, defaults: Record<string, any> = {}): Record<string, any> {
    const merged: Record<string, any> = { x: { field: 'x' }, y: { field: 'y' }, ...defaults, ...rawChannels };
    for (const name of PARAM_CHANNELS) {
        const spec = merged[name];
        if (spec) merged[name] = { ...spec, scale: null };
    }
    return merged;
}

/**
 * Can a live edit grab a handle tagged `channel`? Reads the channels' own edits and the
 * mark's `edits`; an edit that claims one tag (`claimEdge`) reaches only that handle.
 * @param edits the mark's `edits` option
 * @param channel the handle's `channel` tag
 */
export function editReaches(channels: Record<string, any>, edits: any, channel: string): boolean {
    const all = [
        ...Object.values(channels || {}).map((c) => c && typeof c === 'object' ? c.edit : undefined),
        edits,
    ].flat(Infinity).filter((e) => e && typeof e === 'object');
    return all.some((e) => grabsNode(e, { channel }));
}

/** A trend mark's channels: the author's over the `intercept` / `slope` column defaults. */
export function trendChannels(rawChannels: Record<string, any>): Record<string, any> {
    return paramChannels(rawChannels, { intercept: { field: 'intercept' }, slope: { field: 'slope' } });
}

/** The scale requirement both trend marks declare: the line is evaluated over two continuous axes. */
export function trendRequires(): MarkRequirement[] {
    return [{
        channels: ['x', 'y'],
        kind: 'continuous',
        match: 'all',
        why: 'an intercept and a slope are only defined over two continuous axes.',
    }];
}

/**
 * Warn that `probe` does nothing under the default grip.
 * @param mark the factory name
 * @param handle the handle `probe` would place
 * @param mount where the default grip mounts the handles
 */
export function warnProbeIgnored(mark: string, handle: string, mount: string, probe: any, grip: string) {
    if (probe == null || grip === 'probe') return;
    warn('ignored-option', `${mark}:probe-ignored`,
        `${mark}(): \`probe\` places the ${handle} handle only under \`grip: 'probe'\`. `
        + `The default grip mounts the handles on ${mount}; add `
        + "`grip: 'probe'` to put one at that column instead.", { at: 'probe' });
}

/**
 * Read one row's line (`a`, `b`) and the bounds on each. With no uncertainty
 * declared the bounds equal the line (a zero-width band).
 */
export function readParams(
    datum: Datum,
    channels: Record<string, any>,
    scales: ScaleMap,
    index?: number,
    data?: Datum[],
): { a: number, b: number, aLo: number, aHi: number, bLo: number, bHi: number } {
    const read = (name: string, fallback: number) => {
        const v = encodeChannel(scales, channels, name, datum, fallback, index, data);
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
    };

    const a = read('intercept', 0);
    const b = read('slope', 0);

    // The range form wins over the half-width. Bounds are sorted so a reversed
    // range still draws; ordering() keeps the data itself in order.
    const bound = (param: string, mid: number) => {
        if (channels[`${param}1`] || channels[`${param}2`]) {
            const lo = read(`${param}1`, mid);
            const hi = read(`${param}2`, mid);
            return lo <= hi ? [lo, hi] : [hi, lo];
        }
        const spread = Math.abs(read(`${param}Spread`, 0));
        return [mid - spread, mid + spread];
    };

    const [aLo, aHi] = bound('intercept', a);
    const [bLo, bHi] = bound('slope', b);
    return { a, b, aLo, aHi, bLo, bHi };
}

/** The two ends of the declared x domain (not the data's extent). */
function domainEndsOf(scales: ScaleMap): { x0: number, x1: number } {
    const dom = scales.x && (scales.x as any).domainConfig;
    return {
        x0: Array.isArray(dom) ? Number(dom[0]) : 0,
        x1: Array.isArray(dom) ? Number(dom[dom.length - 1]) : 1
    };
}

/**
 * The two x positions a trend's handles use.
 *   anchor — the pivot the intercept handle sits at and the slope rotates about.
 *            Defaults to 0 when in the x domain, else the domain's first end.
 *   probe  — the slope handle's column under `grip: 'probe'`. Defaults to the
 *            domain's last end.
 */
export function anchorsOf(
    scales: ScaleMap,
    opts: { anchor?: number, probe?: number } = {},
): { anchor: number, probe: number } {
    const { x0, x1 } = domainEndsOf(scales);
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    const defaultAnchor = (lo <= 0 && 0 <= hi) ? 0 : x0;
    return {
        anchor: opts.anchor != null ? Number(opts.anchor) : defaultAnchor,
        probe: opts.probe != null ? Number(opts.probe) : x1
    };
}

/** The line's value at x. */
export const valueAt = (p: {a: number, b: number}, x: number) => p.a + p.b * x;

/**
 * Clip an infinite line through (x1,y1)-(x2,y2) to the plot rectangle [0,w]×[0,h].
 * Returns the clipped segment, or null if it misses the plot entirely. With `bounded`
 * the line stops at its two ends instead of running on to every plot edge.
 */
function clipLineToPlot(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    w: number,
    h: number,
    bounded: boolean = false,
): { x1: number, y1: number, x2: number, y2: number } | null {
    const dx = x2 - x1;
    const dy = y2 - y1;
    // Degenerate: a point. Keep it only if it sits inside the plot.
    if (dx === 0 && dy === 0) {
        if (x1 < 0 || x1 > w || y1 < 0 || y1 > h) return null;
        return { x1, y1, x2, y2 };
    }

    // Liang–Barsky against [0,w] × [0,h], with t unbounded so the infinite line
    // reaches every plot edge.
    let t0 = bounded ? 0 : -Infinity;
    let t1 = bounded ? 1 : Infinity;
    const clip = (p: number, q: number) => {
        if (p === 0) return q >= 0;
        const r = q / p;
        if (p < 0) {
            if (r > t1) return false;
            if (r > t0) t0 = r;
        } else {
            if (r < t0) return false;
            if (r < t1) t1 = r;
        }
        return true;
    };

    if (!clip(-dx, x1 - 0)) return null;
    if (!clip(dx, w - x1)) return null;
    if (!clip(-dy, y1 - 0)) return null;
    if (!clip(dy, h - y1)) return null;
    if (t0 > t1) return null;

    return {
        x1: x1 + t0 * dx,
        y1: y1 + t0 * dy,
        x2: x1 + t1 * dx,
        y2: y1 + t1 * dy
    };
}

/**
 * Clip a convex polygon to the plot rectangle (Sutherland–Hodgman). A wide slope
 * range runs past the plot, and the renderer clips to the plot rect only when
 * `spec.clip` (or a viewport edit) turns it on.
 */
function clipPolygonToPlot(points: [number, number][], w: number, h: number): [number, number][] {
    const edges: { inside: (p: [number, number]) => boolean, at: (a: [number, number], b: [number, number]) => [number, number] }[] = [
        { inside: (p) => p[0] >= 0, at: (a, b) => cut(a, b, 0, 0) },
        { inside: (p) => p[0] <= w, at: (a, b) => cut(a, b, 0, w) },
        { inside: (p) => p[1] >= 0, at: (a, b) => cut(a, b, 1, 0) },
        { inside: (p) => p[1] <= h, at: (a, b) => cut(a, b, 1, h) }
    ];

    function cut(a: [number, number], b: [number, number], axis: 0 | 1, at: number) {
        const span = b[axis] - a[axis];
        const t = span === 0 ? 0 : (at - a[axis]) / span;
        return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as [number, number];
    }

    let out = points;
    for (const edge of edges) {
        const next: [number, number][] = [];
        for (let i = 0; i < out.length; i++) {
            const cur = out[i];
            const prev = out[(i + out.length - 1) % out.length];
            const curIn = edge.inside(cur);
            const prevIn = edge.inside(prev);
            if (curIn) {
                if (!prevIn) next.push(edge.at(prev, cur));
                next.push(cur);
            } else if (prevIn) {
                next.push(edge.at(prev, cur));
            }
        }
        out = next;
        if (!out.length) return [];
    }
    return out;
}

/**
 * The line y = a + b·x clipped to the plot, extended edge to edge rather than
 * stopping at the domain ends.
 */
export function lineSegment(
    params: { a: number, b: number },
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
): { x1: number, y1: number, x2: number, y2: number } | null {
    const { x0, x1 } = domainEndsOf(scales);
    const px = (x: number) => encodeValue(scales, channels, 'x', x, 0);
    const py = (y: number) => encodeValue(scales, channels, 'y', y, 0);
    return clipLineToPlot(
        px(x0), py(valueAt(params, x0)),
        px(x1), py(valueAt(params, x1)),
        width, height
    );
}

/**
 * Does this axis map data to pixels along a straight line? Read off the scale's own
 * output at the domain ends and between them, so any scale that is affine passes.
 * @param name 'x' or 'y'
 */
function isAffine(scales: ScaleMap, channels: Record<string, any>, name: string): boolean {
    const spec = channels[name];
    const scale = scales[name] as any;
    if ((spec && spec.scale === null) || !scale) return true;
    const dom = scale.domainConfig;
    if (!Array.isArray(dom) || dom.length < 2) return true;
    const a = Number(dom[0]);
    const b = Number(dom[dom.length - 1]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return true;
    const at = (t: number) => Number(scale.encode(a + t * (b - a), NaN));
    const p0 = at(0);
    const p1 = at(1);
    if (!Number.isFinite(p0) || !Number.isFinite(p1)) return true;
    const tol = 1e-6 * Math.abs(p1 - p0) + 1e-9;
    return [0.25, 0.5, 0.75].every((t) => Math.abs(at(t) - (p0 + t * (p1 - p0))) <= tol);
}

/** Samples along a curved trend line; enough that a log or pow bend reads as smooth. */
const CURVE_SAMPLES = 96;

/**
 * y = f(x) across the x domain in plot pixels, unclipped: sampled at even steps in
 * pixels (so a log axis keeps its detail where the pixels are), plus each data x in
 * `extra` (a kink). A point with no pixel (a log axis at a value <= 0) has NaN.
 * Null when the domain ends have no pixel.
 */
function curveSamples(
    f: (x: number) => number,
    scales: ScaleMap,
    channels: Record<string, any>,
    extra: number[] = [],
): [number, number][] | null {
    const { x0, x1 } = domainEndsOf(scales);
    const xs = scales.x as any;
    const raw = channels.x && channels.x.scale === null;
    const px = (x: number) => Number(encodeValue(scales, channels, 'x', x, NaN));
    const py = (y: number) => Number(encodeValue(scales, channels, 'y', y, NaN));
    const p0 = px(x0);
    const p1 = px(x1);
    if (!Number.isFinite(p0) || !Number.isFinite(p1)) return null;
    const out: [number, number][] = [];
    for (let k = 0; k <= CURVE_SAMPLES; k++) {
        const pixel = p0 + (p1 - p0) * (k / CURVE_SAMPLES);
        const x = raw || !xs.invertible ? pixel : Number(xs.invertValue(pixel));
        out.push([pixel, py(f(x))]);
    }
    for (const x of extra) {
        const pixel = px(x);
        if (Number.isFinite(pixel)) out.push([pixel, py(f(x))]);
    }
    // In pixel order, so an extra point falls in its place.
    return p1 >= p0 ? out.sort((a, b) => a[0] - b[0]) : out.sort((a, b) => b[0] - a[0]);
}

/** The longest run of a polyline inside the plot. Null when none of it is. */
function longestRun(samples: [number, number][], width: number, height: number): [number, number][] | null {
    const runs: [number, number][][] = [];
    let run: [number, number][] | null = null;
    for (let k = 1; k < samples.length; k++) {
        const [ax, ay] = samples[k - 1];
        const [bx, by] = samples[k];
        const seg = Number.isFinite(ay) && Number.isFinite(by)
            ? clipLineToPlot(ax, ay, bx, by, width, height, true) : null;
        if (!seg) { run = null; continue; }
        const from = [seg.x1, seg.y1] as [number, number];
        const last = run && run[run.length - 1];
        if (!run || !last || last[0] !== from[0] || last[1] !== from[1]) {
            run = [from];
            runs.push(run);
        }
        run.push([seg.x2, seg.y2]);
    }
    if (!runs.length) return null;
    return runs.reduce((best, r) => (r.length > best.length ? r : best));
}

/**
 * The line y = a + b·x as a polyline in plot pixels, for a log, pow or other scale
 * where the line bends, clipped to the plot. Null when it misses the plot.
 */
export function linePath(
    params: { a: number, b: number },
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
): [number, number][] | null {
    const samples = curveSamples((x) => valueAt(params, x), scales, channels);
    return samples ? longestRun(samples, width, height) : null;
}

/**
 * y = f(x) as a polyline in plot pixels, clipped to the plot: the longest run inside
 * it, or null. `extra` adds data xs to sample (a kink).
 */
export function curvePath(
    f: (x: number) => number,
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
    extra: number[] = [],
): [number, number][] | null {
    const samples = curveSamples(f, scales, channels, extra);
    return samples ? longestRun(samples, width, height) : null;
}

/**
 * The drawn line as plot-pixel points: the clipped segment's two ends, or the
 * curve on bent scales. Null when it misses the plot.
 */
export function drawnLine(
    params: { a: number, b: number },
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
): [number, number][] | null {
    if (bends(scales, channels)) return linePath(params, scales, channels, width, height);
    const seg = lineSegment(params, scales, channels, width, height);
    return seg ? [[seg.x1, seg.y1], [seg.x2, seg.y2]] : null;
}

/**
 * Where a handle meant for (x, y) sits, so it never leaves the plot: there when that
 * point is inside it, else the nearest point of the drawn curve `points`, kept
 * `inset` px in from its ends. `x` is the data x the handle stands for. Null when
 * the curve misses the plot.
 * @param points the drawn curve, in plot pixels
 * @param y the handle's point in data units
 */
export function handleAt(
    points: [number, number][] | null,
    x: number,
    y: number,
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
    inset: number = 0,
): { cx: number, cy: number, x: number } | null {
    const tx = Number(encodeValue(scales, channels, 'x', x, NaN));
    const ty = Number(encodeValue(scales, channels, 'y', y, NaN));
    const inside = (v: number, hi: number) => v >= -0.5 && v <= hi + 0.5;
    if (Number.isFinite(tx) && Number.isFinite(ty) && inside(tx, width) && inside(ty, height)) {
        return { cx: tx, cy: ty, x };
    }
    if (!points || !points.length) return null;
    const ends = pathEnds(points, inset);
    const pts = ends && points.length > 1 ? trimTo(points, ends) : points;
    let best = null;
    let bestD = Infinity;
    for (let k = 0; k < pts.length; k++) {
        const a = pts[k];
        const b = pts[k + 1] || a;
        const p = nearestOnSegment(a, b, tx, ty);
        const d = Number.isFinite(ty) ? Math.hypot(p[0] - tx, p[1] - ty) : Math.abs(p[0] - tx);
        if (d < bestD) { bestD = d; best = p; }
    }
    if (!best) return null;
    return { cx: best[0], cy: best[1], x: dataX(scales, channels, best[0]) };
}

/** The data x at a plot pixel along x. */
export function dataX(scales: ScaleMap, channels: Record<string, any>, px: number): number {
    const xs = scales.x as any;
    const raw = channels.x && channels.x.scale === null;
    return raw || !xs || !xs.invertible ? px : Number(xs.invertValue(px));
}

/**
 * (x, y) pulled onto the plot's edge: for a handle whose line misses the plot, so
 * it can still be grabbed. Null when x has no pixel.
 */
export function edgeOf(
    scales: ScaleMap,
    channels: Record<string, any>,
    x: number,
    y: number,
    width: number,
    height: number,
): { cx: number, cy: number, x: number } | null {
    const tx = Number(encodeValue(scales, channels, 'x', x, NaN));
    if (!Number.isFinite(tx)) return null;
    const ty = Number(encodeValue(scales, channels, 'y', y, NaN));
    const cx = Math.max(0, Math.min(width, tx));
    // No pixel for y (a log axis at a value <= 0): the edge it runs off, the bottom.
    const cy = Number.isFinite(ty) ? Math.max(0, Math.min(height, ty)) : height;
    return { cx, cy, x: dataX(scales, channels, cx) };
}

/**
 * A polyline with its first and last points moved to `ends`, dropping the points
 * they passed.
 */
function trimTo(points: [number, number][], ends: { x: number, y: number }[]): [number, number][] {
    const [first, last] = ends;
    const along = (e: { x: number, y: number }) => {
        let best = 0, bestD = Infinity;
        for (let k = 0; k < points.length - 1; k++) {
            const p = nearestOnSegment(points[k], points[k + 1], e.x, e.y);
            const d = Math.hypot(p[0] - e.x, p[1] - e.y);
            if (d < bestD) { bestD = d; best = k; }
        }
        return best;
    };
    const i = along(first);
    const j = along(last);
    return [[first.x, first.y], ...points.slice(i + 1, j + 1), [last.x, last.y]];
}

/** The point of segment ab nearest (x, y); with y NaN, nearest in x. */
function nearestOnSegment(a: [number, number], b: [number, number], x: number, y: number): [number, number] {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = Number.isFinite(y) ? dx * dx + dy * dy : dx * dx;
    if (!(len2 > 0)) return a;
    const dot = Number.isFinite(y) ? (x - a[0]) * dx + (y - a[1]) * dy : (x - a[0]) * dx;
    const t = Math.max(0, Math.min(1, dot / len2));
    return [a[0] + t * dx, a[1] + t * dy];
}

/** Does the trend line bend on these scales, so it must be drawn as a curve? */
export function bends(scales: ScaleMap, channels: Record<string, any>): boolean {
    return !isAffine(scales, channels, 'x') || !isAffine(scales, channels, 'y');
}

/**
 * The two ends of a polyline, pulled in along it by `inset` px, as `segmentEnds`
 * does for a segment. A polyline too short for it keeps its ends.
 */
export function pathEnds(points: [number, number][] | null, inset: number = 0): { x: number, y: number }[] | null {
    if (!points || points.length < 2) return null;
    const walk = (pts: [number, number][]) => {
        let left = inset;
        for (let k = 1; k < pts.length; k++) {
            const len = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
            if (len >= left && len > 0) {
                const t = left / len;
                return { x: pts[k - 1][0] + t * (pts[k][0] - pts[k - 1][0]), y: pts[k - 1][1] + t * (pts[k][1] - pts[k - 1][1]) };
            }
            left -= len;
        }
        return { x: pts[0][0], y: pts[0][1] };
    };
    const total = points.reduce((sum, p, k) => (k ? sum + Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1]) : 0), 0);
    if (!(total > 4 * inset)) return [{ x: points[0][0], y: points[0][1] }, { x: points[points.length - 1][0], y: points[points.length - 1][1] }];
    return [walk(points), walk([...points].reverse())];
}

/**
 * The two ends of a clipped segment, pulled in along it by `inset` px so a grip
 * isn't half-cut by the plot edge. Skipped on a segment too short for it, where the
 * ends would cross.
 * @returns the two ends, in the segment's own order
 */
export function segmentEnds(
    seg: { x1: number, y1: number, x2: number, y2: number } | null,
    inset: number = 0,
): { x: number, y: number }[] | null {
    if (!seg) return null;
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const len = Math.hypot(dx, dy);
    if (!Number.isFinite(len)) return null;
    const t = (inset > 0 && len > 4 * inset) ? inset / len : 0;
    return [
        { x: seg.x1 + t * dx, y: seg.y1 + t * dy },
        { x: seg.x2 - t * dx, y: seg.y2 - t * dy }
    ];
}

/**
 * The envelope polygon of a line family, in plot pixels, clipped to the plot.
 * Exact on straight scales: the x-domain ends plus x = 0 (the kink) when that lies
 * between them. Sampled on a bent scale, where each edge is a curve.
 */
export function envelopePolygon(
    params: { aLo: number, aHi: number, bLo: number, bHi: number },
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
): [number, number][] {
    const { aLo, aHi, bLo, bHi } = params;
    const { x0, x1 } = domainEndsOf(scales);
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);

    const xs: number[] = [lo];
    if (lo < 0 && 0 < hi) xs.push(0);
    xs.push(hi);

    const upper = (x: number) => aHi + Math.max(bLo * x, bHi * x);
    const lower = (x: number) => aLo + Math.min(bLo * x, bHi * x);
    // On a bent scale each edge is a curve: sample both, kink included.
    if (bends(scales, channels)) {
        const kink = lo < 0 && 0 < hi ? [0] : [];
        const top = curveSamples(upper, scales, channels, kink) || [];
        const bottom = curveSamples(lower, scales, channels, kink) || [];
        const ring = [...top, ...bottom.reverse()].filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
        return ring.length >= 3 ? clipPolygonToPlot(ring, width, height) : [];
    }
    const px = (x: number) => encodeValue(scales, channels, 'x', x, 0);
    const py = (y: number) => encodeValue(scales, channels, 'y', y, 0);

    const ring: [number, number][] = [];
    for (const x of xs) ring.push([px(x), py(upper(x))]);
    for (let i = xs.length - 1; i >= 0; i--) ring.push([px(xs[i]), py(lower(xs[i]))]);
    return clipPolygonToPlot(ring, width, height);
}

/**
 * `levels` nested envelopes, innermost first: the band at increasing fractions of
 * its spread. Stacked at low opacity they darken toward the line.
 */
export function nestedEnvelopes(
    params: { a: number, b: number, aLo: number, aHi: number, bLo: number, bHi: number },
    levels: number,
    scales: ScaleMap,
    channels: Record<string, any>,
    width: number,
    height: number,
): [number, number][][] {
    const { a, b, aLo, aHi, bLo, bHi } = params;
    const out: [number, number][][] = [];
    for (let k = 1; k <= levels; k++) {
        const t = k / levels;
        const scaled = {
            aLo: a - (a - aLo) * t, aHi: a + (aHi - a) * t,
            bLo: b - (b - bLo) * t, bHi: b + (bHi - b) * t
        };
        const ring = envelopePolygon(scaled, scales, channels, width, height);
        if (ring.length >= 3) out.push(ring);
    }
    return out;
}

/** Deterministic PRNG so a sampled fan is stable across re-renders. */
function mulberry32(seed: number) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A standard-normal draw (Box-Muller) from a uniform generator. */
function gauss(rnd: () => number) {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Draw `samples` lines from the family.
 *
 * `'normal'` treats the bounds as a `sigma`-wide envelope (default 1.96, so ~95%
 * of draws land inside). Each side is scaled separately, so an asymmetric range
 * samples asymmetrically; a symmetric one is `Normal(mid, spread / sigma)`.
 * `'uniform'` draws flat across the bounds.
 */
export function sampleLines(
    params: { a: number, b: number, aLo: number, aHi: number, bLo: number, bHi: number },
    opts: { samples?: number, seed?: number, distribution?: string, sigma?: number } = {},
): { a: number, b: number }[] {
    const { samples = 60, seed = 7, distribution = 'normal', sigma = 1.96 } = opts;
    const { a, b, aLo, aHi, bLo, bHi } = params;
    const rnd = mulberry32(seed);
    const safeSigma = sigma > 0 ? sigma : 1.96;

    const draw = (mid: number, lo: number, hi: number) => {
        if (distribution === 'uniform') return lo + rnd() * (hi - lo);
        const z = gauss(rnd) / safeSigma;
        return z >= 0 ? mid + z * (hi - mid) : mid + z * (mid - lo);
    };

    const out: { a: number, b: number }[] = [];
    for (let k = 0; k < samples; k++) {
        out.push({ a: draw(a, aLo, aHi), b: draw(b, bLo, bHi) });
    }
    return out;
}
