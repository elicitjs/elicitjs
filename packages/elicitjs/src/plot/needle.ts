// needle.ts — a pivoted pointer (a gauge or dial). The value is on the `theta`
// channel; the sweep is the theta scale's range. Draws one shape per row: a
// round hub at the pivot that tapers to the tip.
//
//   needle({
//     length: 100,
//     channels: {
//       theta: { field: 'n', scale: { range: [180, 0] },
//                edit: rotate({ pivot: 'mark' }) },
//       fill: { value: '#c00' },
//     },
//   })
//
// The pivot defaults to the plot centre; x/y channels place it. `length` (or the
// `size` channel) sets the length. `handleSize` is the hub's radius (0 for none);
// the hub is part of the needle and takes its paint.
// arc/orient/start/end and an `angle` channel do nothing here and warn.

import { encodeChannel, encodeAngle, resolveStyle, normalizeMarkOptions, markDefaults, themeOf, markCommon, missingValue, HANDLE_DEFAULTS } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import { warn } from '../core/dev.ts';
import { polarToXY } from './polar.ts';
import type { Datum, FeatureNode, Mark, ScaleMap } from '../types.ts';

/** Points on the hub's circle. Enough for a smooth edge at gauge sizes. */
const HUB_STEPS = 48;

/** Convex hull of a point set (monotone chain), counter-clockwise. */
function hull(pts: [number, number][]): [number, number][] {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross: (o: number[], a: number[], b: number[]) => number = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower: [number, number][] = [];
    for (const q of p) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
        lower.push(q);
    }
    const upper: [number, number][] = [];
    for (let i = p.length - 1; i >= 0; i--) {
        const q = p[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
        upper.push(q);
    }
    return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/**
 * The needle's outline: the hub circle and the body from the base's width to
 * the tip's, as one shape (their convex hull).
 * @param hub radius
 */
function needleOutline(
    cx: number,
    cy: number,
    len: number,
    deg: number,
    baseWidth: number,
    tipWidth: number,
    hub: number,
): [number, number][] {
    const tip = polarToXY(cx, cy, len, deg);
    const at: (x: number, y: number, r: number, a: number) => [number, number] = (x, y, r, a) => {
        const q = polarToXY(x, y, r, a);
        return [q.x, q.y];
    };
    const pts: [number, number][] = [
        at(cx, cy, baseWidth / 2, deg + 90),
        at(cx, cy, baseWidth / 2, deg - 90),
    ];
    if (tipWidth > 0) pts.push(at(tip.x, tip.y, tipWidth / 2, deg + 90), at(tip.x, tip.y, tipWidth / 2, deg - 90));
    else pts.push([tip.x, tip.y]);
    if (hub > 0) {
        for (let k = 0; k < HUB_STEPS; k++) pts.push(at(cx, cy, hub, deg + (360 * k) / HUB_STEPS));
    }
    return hull(pts);
}

export function needle(options: any = {}): Mark {
    const opts = normalizeMarkOptions(options, { mark: 'needle', allow: MARK_OPTIONS.needle });
    // The sweep is the theta scale's range, so span options do nothing.
    for (const dead of ['arc', 'orient', 'start', 'end']) {
        if (options && options[dead] !== undefined) {
            warn(
                'ignored-option', `needle:span:${dead}`,
                `needle({ ${dead}: … }) does nothing: a needle's sweep is the theta scale's ` +
                `range. Set it on the channel — channels: { theta: { field, scale: { range: ` +
                `[180, 0] } } } — or chart-wide with scales: { theta: { range } }; axisRadial ` +
                `takes arc/orient/start/end for the chrome.`, { at: dead }
            );
        }
    }
    // The direction is `theta`. `angle` is accepted on every mark but this one
    // ignores it, so warn instead of pointing at 0° silently.
    if (opts.channels && opts.channels.angle && !opts.channels.theta) {
        warn(
            'ignored-channel', 'needle:angle',
            'needle({ channels: { angle: … } }) — a needle\'s direction is `theta`, the '
            + 'polar angular POSITION (what axisRadial draws). `angle` is a mark\'s '
            + 'rotation in place and this mark does not read it, so the needle would '
            + 'point at 0°. Rename the channel to `theta`.', { at: 'channels.angle', hint: 'Rename the channel to `theta`.' }
        );
    }
    const {
        channels = {},
        length: lengthOpt,
        // The hub's radius. The hub is part of the needle's shape.
        handleSize = HANDLE_DEFAULTS.size,
        baseWidth = 10,
        // 0 tapers to a point; equal to baseWidth draws an even bar.
        tipWidth = 0,
    } = opts;

    // The value is `theta`; x/y only place the pivot.
    const thetaField = channels.theta && channels.theta.field;
    const xField = channels.x && channels.x.field;
    const yField = channels.y && channels.y.field;

    return {
        ...markCommon(opts),
        type: 'needle',
        channels,
        discreteScale: 'point',
        xKey: xField || thetaField,
        yKey: yField || thetaField,
        build: (currentData: Datum[], scales: ScaleMap, width: number, height: number): FeatureNode[] => {
            const nodes: FeatureNode[] = [];

            currentData.forEach((d: Datum, i: number) => {
                // No needle for a row missing its bearing or a bound pivot position.
                if (['theta', 'x', 'y'].some((c) => missingValue(channels, c, d))) return;
                const cx = encodeChannel(scales, channels, 'x', d, width / 2, i, currentData);
                const cy = encodeChannel(scales, channels, 'y', d, height / 2, i, currentData);
                // Scaled theta inverts under rotate(); unscaled reads as raw degrees.
                const deg = encodeAngle(scales, channels, 'theta', d, 0, i, currentData);
                const len = lengthOpt != null
                    ? lengthOpt
                    : encodeChannel(scales, channels, 'size', d, Math.min(width, height) * 0.4, i, currentData);
                const style = resolveStyle(scales, channels, d,
                    markDefaults(scales, 'needle', { fill: themeOf(scales).ui.ink, stroke: themeOf(scales).ui.ink, strokeWidth: 1 }), i, currentData);
                const pts = needleOutline(cx, cy, len, deg, baseWidth, tipWidth, Math.max(0, +handleSize || 0));
                nodes.push({
                    type: 'path',
                    d: `M ${pts.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`,
                    // The outline, so a geometric pick (canvas, tips) can hit the body.
                    points: pts,
                    polygon: true,
                    ...style,
                    cx, cy,
                    data: d,
                    index: i,
                    cursor: 'grab',
                });
            });

            return nodes;
        },
    };
}
