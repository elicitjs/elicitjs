// curves.ts — the curve vocabulary and the line/area path generators built on it.
// Unknown names fall back to linear. A missing value (null/NaN) breaks the path.
// An area generates top and bottom edges together so the curve runs the same
// direction on both.
import * as d3 from 'd3';

export const CURVES: Record<string, any> = {
    linear: d3.curveLinear,
    catmullRom: d3.curveCatmullRom,
    natural: d3.curveNatural,
    step: d3.curveStep,
    stepAfter: d3.curveStepAfter,
    stepBefore: d3.curveStepBefore,
    basis: d3.curveBasis,
    cardinal: d3.curveCardinal,
    monotoneX: d3.curveMonotoneX,
    monotoneY: d3.curveMonotoneY
};

// The curves that can run round a closed path. Any other closes with straight sides.
export const CLOSED_CURVES: Record<string, any> = {
    linear: d3.curveLinearClosed,
    catmullRom: d3.curveCatmullRomClosed,
    basis: d3.curveBasisClosed,
    cardinal: d3.curveCardinalClosed
};

/** @param closed the path joins its last point to its first */
export function resolveCurve(name?: string, closed: boolean = false): any {
    if (closed) return (name && CLOSED_CURVES[name]) || d3.curveLinearClosed;
    return (name && CURVES[name]) || d3.curveLinear;
}

const finite = (v: any): boolean => typeof v === 'number' && Number.isFinite(v);

/**
 * Is a `[x, y]` point drawable? A null entry, or a non-finite coordinate, is a
 * gap.
 */
export function definedPoint(p: any): boolean {
    return !!p && finite(p[0]) && finite(p[1]);
}

/**
 * A `d3.line` over `[x, y]` points with this curve, breaking at undefined points.
 * Call `.context(ctx)` for canvas, or invoke it for an SVG `d`. `closed` joins the
 * last point to the first (a node's `closed` flag).
 */
export function lineGenerator(curve?: string, closed: boolean = false): any {
    return d3.line().defined(definedPoint).curve(resolveCurve(curve, closed));
}

/**
 * A `d3.area` over `{ x, y0, y1 }` samples (or `{ y, x0, x1 }` for a horizontal
 * band, when `horizontal` is set) with this curve, breaking at undefined samples.
 */
export function areaGenerator(curve?: string, horizontal: boolean = false): any {
    const c = resolveCurve(curve);
    if (horizontal) {
        return d3.area()
            .defined((s: any) => !!s && finite(s.y) && finite(s.x0) && finite(s.x1))
            .y((s: any) => s.y)
            .x0((s: any) => s.x0)
            .x1((s: any) => s.x1)
            .curve(c);
    }
    return d3.area()
        .defined((s: any) => !!s && finite(s.x) && finite(s.y0) && finite(s.y1))
        .x((s: any) => s.x)
        .y0((s: any) => s.y0)
        .y1((s: any) => s.y1)
        .curve(c);
}
