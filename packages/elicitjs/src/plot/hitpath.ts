// hitpath.ts — Bézier samplers for the wide transparent hit path a curved mark
// draws over its visible `d` path. Picking only measures `points` polylines, so a
// `d`-only path can't be grabbed (and canvas can't hit-test it at all).
// The hit path leaves `pointerEvents` unset so the engine decides, and is never
// raised above the real marks.

// Segments per sampled Bézier.
const HIT_SAMPLES = 16;

// Minimum grab width for an invisible hit path, in px.
export const HIT_WIDTH = 16;

/**
 * Sample a quadratic Bézier into a polyline. `samples` lets a rounded corner
 * (linkGeometry.ts) use fewer segments.
 * @param samples segments to divide the curve into
 */
export function sampleQuadratic(
    p1: [number, number],
    c: [number, number],
    p2: [number, number],
    samples: number = HIT_SAMPLES,
): [number, number][] {
    const pts: [number, number][] = [];
    for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const u = 1 - t;
        pts.push([
            u * u * p1[0] + 2 * u * t * c[0] + t * t * p2[0],
            u * u * p1[1] + 2 * u * t * c[1] + t * t * p2[1],
        ]);
    }
    return pts;
}

/** Sample a cubic Bézier into a polyline. */
export function sampleCubic(
    p1: [number, number],
    c1: [number, number],
    c2: [number, number],
    p2: [number, number],
): [number, number][] {
    const pts: [number, number][] = [];
    for (let i = 0; i <= HIT_SAMPLES; i++) {
        const t = i / HIT_SAMPLES;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const e = t * t * t;
        pts.push([
            a * p1[0] + b * c1[0] + c * c2[0] + e * p2[0],
            a * p1[1] + b * c1[1] + c * c2[1] + e * p2[1],
        ]);
    }
    return pts;
}

/**
 * A polyline with `start` px cut off its first end and `end` px off its last,
 * each only while the line is longer than both cuts.
 */
export function trimPolyline(points: [number, number][], start: number, end: number): [number, number][] {
    let total = 0;
    for (let k = 1; k < points.length; k++) total += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
    if (!(total > start + end) || (!start && !end)) return points;
    const cutFront = (pts: [number, number][], cut: number) => {
        let left = cut;
        for (let k = 1; k < pts.length; k++) {
            const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
            const len = Math.hypot(bx - ax, by - ay);
            if (len >= left) {
                const t = len > 0 ? left / len : 0;
                return [[ax + (bx - ax) * t, ay + (by - ay) * t], ...pts.slice(k)] as [number, number][];
            }
            left -= len;
        }
        return pts;
    };
    let out = start ? cutFront(points, start) : points;
    if (end) out = cutFront([...out].reverse(), end).reverse();
    return out;
}
