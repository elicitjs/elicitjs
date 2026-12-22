// fade.ts — eased effects (`effects.motion`). A motion client: for every row
// of a feature, how far it is into each effect state, from 0 to 1, eased on the
// chart's one clock. The state pass blends each restyle from the node's own paint
// by that weight and fades each outline by it, so feedback comes and goes
// gradually. Rows only; the states and what they light are decided as before.

import { color as d3color, interpolateRgb, interpolateString } from 'd3';
import type { Motion } from '../motion.ts';
import type { FeatureNode } from '../../types.ts';

/** A weight runs 0..SCALE, so the track's rest threshold (0.25) is a fine step. */
const SCALE = 100;

export function createFade(motion: Motion) {
    /** The weights drawn last frame per feature: key -> 0..1, only those above 0. */
    const last: Map<string, Map<string, number>> = new Map();
    const rowCounts: Map<string, number> = new Map();
    let snapFrame = false;

    return {
        /** Start a frame. `snap`: draw every weight at its goal (data from outside). */
        begin(snap: boolean) { snapFrame = snap; },
        /**
         * Step one feature's weights: keys in `on` go to 1, every other key still
         * drawn goes to 0. A new key fades in from 0.
         * @param rowCount  a change in row count moves indices, so it snaps
         * @returns the keys to draw, with their weight (0..1]
         */
        step(featureId: string, on: Set<string>, rowCount: number): Map<string, number> {
            const was = last.get(featureId) || new Map();
            const goals: Map<any, Record<string, number>> = new Map();
            for (const k of on) goals.set(k, { w: SCALE });
            for (const k of was.keys()) if (!on.has(k)) goals.set(k, { w: 0 });
            const snap = snapFrame || rowCounts.get(featureId) !== rowCount;
            rowCounts.set(featureId, rowCount);
            const drawn = motion.track(`effects:${featureId}`).step(goals, { snap, start: () => ({ w: 0 }) });
            const out: Map<string, number> = new Map();
            for (const [k, v] of drawn) if (v.w > 0) out.set(k, Math.min(v.w / SCALE, 1));
            last.set(featureId, out);
            return out;
        },
    };
}

/** The restyle properties a fade blends; `cursor` is never eased. */
const BLENDED = ['filter', 'opacity', 'fill', 'stroke', 'strokeWidth'];

/**
 * A node's restyle with each layer blended in by its weight, in order, starting
 * from the node's own paint. With every weight 1 it is the plain merge: the last
 * layer that sets a property wins.
 */
export function blendStyle(
    node: FeatureNode,
    layers: { props: Record<string, any>, w: number }[],
    cursor: string | null | undefined,
): Record<string, any> | null {
    const out: Record<string, any> = {};
    let any = false;
    for (const key of BLENDED) {
        let value = baseOf(node, key);
        let set = false;
        for (const { props, w } of layers) {
            if (props[key] == null) continue;
            value = mix(key, value, props[key], w);
            set = true;
        }
        if (set && value != null) { out[key] = value; any = true; }
    }
    if (cursor != null) { out.cursor = cursor; any = true; }
    return any ? out : null;
}

function baseOf(node: FeatureNode, key: string) {
    if (key === 'opacity') return node.opacity != null ? Number(node.opacity) : 1;
    if (key === 'strokeWidth') return node.strokeWidth != null ? Number(node.strokeWidth) : 1;
    if (key === 'filter') return null;
    return node[key];
}

/** Part-way from `from` to `to`. */
function mix(key: string, from: any, to: any, w: number) {
    if (w >= 1) return to;
    if (key === 'opacity' || key === 'strokeWidth') {
        const a = Number(from), b = Number(to);
        return Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * w : (w >= 0.5 ? to : from);
    }
    if (key === 'filter') return mixFilter(from, to, w);
    return mixColor(from, to, w);
}

function mixColor(from: any, to: any, w: number) {
    const b = typeof to === 'string' ? d3color(to) : null;
    if (!b) return w >= 0.5 ? to : from;
    let a = typeof from === 'string' && from !== 'none' ? d3color(from) : null;
    // No paint to start from: the target colour, clear.
    if (!a) { a = b.copy(); a.opacity = 0; }
    return interpolateRgb(a, b)(w);
}

/** What each CSS filter function does nothing at. */
const FILTER_IDENTITY = {
    brightness: '1', contrast: '1', saturate: '1', opacity: '1',
    grayscale: '0', sepia: '0', invert: '0', blur: '0px', 'hue-rotate': '0deg',
} as Record<string, string>;
const FILTER_FN = /([a-z-]+)\(([^()]*)\)/g;

/** The filter's functions by name, or ''. */
const fnNames = (f: string) => [...f.matchAll(FILTER_FN)].map((m) => m[1]).join(' ');

/**
 * The same filter doing nothing, or null when a function has no identity here
 * (`drop-shadow`, a `url()`).
 */
function identityOf(filter: string) {
    let ok = true;
    const out = filter.replace(FILTER_FN, (m, name) => {
        if (!(name in FILTER_IDENTITY)) { ok = false; return m; }
        return `${name}(${FILTER_IDENTITY[name]})`;
    });
    return ok ? out : null;
}

function mixFilter(from: any, to: any, w: number) {
    if (typeof to !== 'string') return w >= 0.5 ? to : from;
    const a = typeof from === 'string' ? from : identityOf(to);
    if (a == null || fnNames(a) !== fnNames(to)) return w >= 0.5 ? to : from;
    return interpolateString(a, to)(w);
}
