// magnify.ts — size zoom (`edit.view.zoom({ mode: 'magnify' })`).
//
// A magnified chart builds its marks at the declared domain (the base scales)
// and maps the nodes to where the current domain puts them. On each axis that
// map is `px' = a * px + b`: `a` is the zoom level, so positions, sizes, strokes
// and text all grow by it. Layout and edits work in the mapped pixels, with the
// length scales' ranges grown to match.

import { rescaled } from './scales.ts';
import { resolveScales } from './resolve.ts';
import { LENGTH_CHANNELS } from './encoding.ts';
import type { Datum, FeatureNode, ScaleMap, SchemaSpec } from '../types.ts';
import type { Feature } from './engine/types.ts';

/**
 * `k` is the factor for a length with no axis (a radius, a font size): the
 * smaller of the two levels.
 */
export type Magnify = { ax: number, bx: number, ay: number, by: number, k: number };

/**
 * The map from base pixels to view pixels on one axis, read off two values.
 * @returns [a, b]
 */
function axisMap(base: any, view: any): [number, number] {
    if (!base || !view || base.kind !== 'continuous' || view.kind !== 'continuous' || base.paired) return [1, 0];
    const dom = typeof base.domain === 'function' ? base.domain() : [];
    if (dom.length < 2) return [1, 0];
    const b0 = Number(base.encode(dom[0])), b1 = Number(base.encode(dom[dom.length - 1]));
    const v0 = Number(view.encode(dom[0])), v1 = Number(view.encode(dom[dom.length - 1]));
    const a = (v1 - v0) / (b1 - b0);
    if (!Number.isFinite(a) || a <= 0) return [1, 0];
    return [a, v0 - a * b0];
}

/**
 * The magnification between two scale maps, or null when the view is at its
 * declared size (a pan alone moves positions, which the scales already do).
 */
function magnifyOf(base: ScaleMap, view: ScaleMap): Magnify | null {
    const [ax, bx] = axisMap(base.x, view.x);
    const [ay, by] = axisMap(base.y, view.y);
    if (Math.abs(ax - 1) < 1e-9 && Math.abs(ay - 1) < 1e-9) return null;
    return { ax, bx, ay, by, k: Math.min(ax, ay) };
}

const factorOf = (m: Magnify, which: 'x' | 'y' | 'k') => (which === 'x' ? m.ax : which === 'y' ? m.ay : m.k);

/**
 * The view's scale map: every length scale with its pixel range grown by the
 * zoom level, so an edit inverts a pointer distance to the same value at any zoom.
 */
function magnifyScales(scales: ScaleMap, m: Magnify): ScaleMap {
    const out: any = { ...scales };
    const grown: Map<any, any> = new Map();
    for (const key of Object.keys(scales)) {
        const which = LENGTH_CHANNELS[key.split('\u0000')[0]];
        const scale = (scales as any)[key];
        if (!which || !scale || typeof scale.range !== 'function' || typeof scale.copy !== 'function') continue;
        const range = scale.range();
        if (!Array.isArray(range) || !range.every((v) => typeof v === 'number')) continue;
        if (!grown.has(scale)) grown.set(scale, rescaled(scale, { range: range.map((v) => v * factorOf(m, which)) }));
        out[key] = grown.get(scale);
    }
    return out;
}

/** A pointer in view pixels, as the base build sees it. */
function toBase(p: { x: number, y: number }, m: Magnify) {
    return { ...p, x: (p.x - m.bx) / m.ax, y: (p.y - m.by) / m.ay };
}

/** A node box in view pixels. */
function magnifyBox(box: any, m: Magnify) {
    if (!box || typeof box !== 'object') return box;
    return {
        ...box,
        cx: box.cx * m.ax + m.bx,
        cy: box.cy * m.ay + m.by,
        hw: box.hw * m.ax,
        hh: box.hh * m.ay,
    };
}

const X_FIELDS = ['x', 'x1', 'x2', 'cx'];
const Y_FIELDS = ['y', 'y1', 'y2', 'cy'];
const K_FIELDS = ['r', 'fontSize', 'lineHeight', 'strokeWidth', 'r0', 'r1'];
/** Geometry a node carries beside its own. */
const NESTED = ['editBox', 'effectShape', 'sector', 'placed'];

/** How many numbers each path command takes. */
const ARITY: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

/**
 * An SVG path `d` under the map. Absolute commands move and scale; relative
 * ones only scale.
 */
export function magnifyPath(d: string, m: Magnify): string {
    const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
    if (!tokens) return d;
    const out: string[] = [];
    const fx = (v: number, rel: boolean) => v * m.ax + (rel ? 0 : m.bx);
    const fy = (v: number, rel: boolean) => v * m.ay + (rel ? 0 : m.by);
    let i = 0;
    let cmd = '';
    while (i < tokens.length) {
        if (/[a-zA-Z]/.test(tokens[i])) { cmd = tokens[i++]; if (ARITY[cmd.toUpperCase()] === 0) { out.push(cmd); continue; } }
        const up = cmd.toUpperCase();
        const n = ARITY[up];
        if (!n) return d;
        const rel = cmd !== up;
        const nums = tokens.slice(i, i + n).map(Number);
        if (nums.length < n || nums.some((v) => !Number.isFinite(v))) return d;
        i += n;
        let mapped: number[];
        if (up === 'H') mapped = [fx(nums[0], rel)];
        else if (up === 'V') mapped = [fy(nums[0], rel)];
        else if (up === 'A') mapped = [nums[0] * m.ax, nums[1] * m.ay, nums[2], nums[3], nums[4], fx(nums[5], rel), fy(nums[6], rel)];
        else mapped = nums.map((v, j) => (j % 2 === 0 ? fx(v, rel) : fy(v, rel)));
        out.push(cmd + mapped.join(','));
        // Numbers after a moveto's first pair are linetos.
        if (up === 'M') cmd = rel ? 'l' : 'L';
    }
    return out.join('');
}

/**
 * A composite's local scale in view pixels. `frameFamily` says how it lands on
 * the plot (core/scales.ts: createFrameScale).
 */
function magnifyFrameScale(scale: any, m: Magnify) {
    const family = scale && scale.frameFamily;
    if (!family || family === 'plain' || typeof scale.range !== 'function') return scale;
    const map = family === 'x' ? (v: number) => v * m.ax + m.bx
        : family === 'y' ? (v: number) => v * m.ay + m.by
            : (v: number) => v * m.k;
    const next = rescaled(scale, { range: scale.range().map(map) });
    if (scale.frameExtent != null) (next as any).frameExtent = scale.frameExtent * (family === 'y' ? m.ay : family === 'x' ? m.ax : m.k);
    return next;
}

/** Map one built node from base pixels to view pixels, in place. */
function magnifyNode(node: FeatureNode, m: Magnify): any {
    if (!node || typeof node !== 'object') return node;
    for (const f of X_FIELDS) if (typeof node[f] === 'number') node[f] = node[f] * m.ax + m.bx;
    for (const f of Y_FIELDS) if (typeof node[f] === 'number') node[f] = node[f] * m.ay + m.by;
    if (typeof node.width === 'number') node.width *= m.ax;
    if (typeof node.height === 'number') node.height *= m.ay;
    for (const f of K_FIELDS) if (typeof node[f] === 'number') node[f] *= m.k;
    // An ellipse's radii run along the axes; a rect's are its corner radius.
    if (node.type === 'ellipse') {
        if (typeof node.rx === 'number') node.rx *= m.ax;
        if (typeof node.ry === 'number') node.ry *= m.ay;
    } else {
        if (typeof node.rx === 'number') node.rx *= m.k;
        if (typeof node.ry === 'number') node.ry *= m.k;
    }
    if (Array.isArray(node.points)) {
        node.points = node.points.map((p: any) => (Array.isArray(p) && p.length >= 2
            ? [p[0] * m.ax + m.bx, p[1] * m.ay + m.by, ...p.slice(2)] : p));
    }
    if (typeof node.d === 'string') node.d = magnifyPath(node.d, m);
    if (typeof node.strokeDasharray === 'string') {
        node.strokeDasharray = node.strokeDasharray.replace(/-?\d*\.?\d+/g, (v: string) => String(Number(v) * m.k));
    }
    for (const key of NESTED) {
        if (node[key] && typeof node[key] === 'object') node[key] = magnifyNode({ ...node[key] }, m);
    }
    if (node.stack && node.stack.geometry && typeof node.stack.geometry.cx === 'number') {
        const g = node.stack.geometry;
        node.stack = { ...node.stack, geometry: { ...g, cx: g.cx * m.ax + m.bx, cy: g.cy * m.ay + m.by } };
    }
    if (node.frame && typeof node.frame === 'object') {
        const seen: Map<any, any> = new Map();
        const frame: any = {};
        for (const [key, scale] of Object.entries(node.frame)) {
            if (!seen.has(scale)) seen.set(scale, magnifyFrameScale(scale, m));
            frame[key] = seen.get(scale);
        }
        node.frame = frame;
    }
    return node;
}

const sameDomain = (a: any[] | undefined, b: any[] | undefined) => !!a && !!b && a.length === b.length && a.every((v, i) => +v === +b[i]);

/**
 * The live spec with every x and y field back at its declared domain, or null
 * when none has moved.
 */
function declaredSpec(liveSpec: any, seed: SchemaSpec, view: ScaleMap) {
    const schemaSpec = liveSpec.schemaSpec;
    const tables: Record<string, any> = { ...schemaSpec.tables };
    let moved = false;
    for (const axis of ['x', 'y', 'lon', 'lat']) {
        const scale = (view as any)[axis];
        if (!scale || scale.kind !== 'continuous') continue;
        for (const ref of scale.fieldRefs || []) {
            const now = schemaSpec.tables[ref.table] && schemaSpec.tables[ref.table].fields[ref.field];
            const was = seed.tables[ref.table] && seed.tables[ref.table].fields[ref.field];
            if (!now || !was || sameDomain(now.domain, was.domain)) continue;
            // A map's lon and lat may be declared with no domain; x and y always have one.
            if (!was.domain && (!scale.paired || !now.domain)) continue;
            moved = true;
            const { domain: _moved, ...bare } = now;
            tables[ref.table] = { ...tables[ref.table], fields: { ...tables[ref.table].fields, [ref.field]: was.domain ? { ...now, domain: was.domain } : bare } };
        }
    }
    if (!moved) return null;
    const declared = { ...schemaSpec, tables };
    return { ...liveSpec, schemaSpec: declared, schema: tables[schemaSpec.primary].fields };
}

/**
 * The chart's scales for this frame. A chart that magnifies also gets the base
 * scales its marks build with and the map between the two.
 * @param seed the schema as declared
 */
export function resolveView(
    features: Feature[],
    tables: Record<string, any[]>,
    liveSpec: any,
    dims: { width: number, height: number },
    seed: SchemaSpec,
    magnifies: boolean,
): { scales: ScaleMap, base: ScaleMap, magnify: Magnify | null } {
    const view = resolveScales(features, tables, liveSpec, dims);
    const plain = { scales: view, base: view, magnify: null };
    if (!magnifies) return plain;
    const projection = (view as any).projection;
    // A map at its declared size draws through the plain path, as a pan alone does.
    if (projection && !(Math.abs((projection.level || 1) - 1) > 1e-9)) return plain;
    const declared = declaredSpec(liveSpec, seed, view);
    if (!declared) return plain;
    const base = resolveScales(features, tables, declared, dims);
    // A map's view is its declared projection scaled and shifted, by one factor.
    const magnify = projection
        ? { ax: projection.level, bx: projection.shift[0], ay: projection.level, by: projection.shift[1], k: projection.level }
        : magnifyOf(base, view);
    return magnify ? { scales: magnifyScales(view, magnify), base, magnify } : plain;
}

/**
 * Make a mark draw magnified: it builds at the base scales and its nodes and box
 * are mapped to the view. `state` is read each call.
 */
export function magnifyFeature(
    feature: Feature,
    state: { scales: ScaleMap, baseScales: ScaleMap, magnify: Magnify | null },
) {
    const build = feature.build;
    const nodeBox = feature.nodeBox;
    if (typeof build === 'function') {
        feature.build = (rows: Datum[], scales: ScaleMap, w: number, h: number, ctx: any) => {
            const m = state.magnify;
            if (!m || scales !== state.scales) return build(rows, scales, w, h, ctx);
            const viewBox = ctx && ctx.nodeBox;
            const viewBoxFor = ctx && ctx.nodeBoxFor;
            const baseCtx = ctx && {
                ...ctx,
                // The other marks' boxes, as the base build sees them.
                nodeBox: viewBox ? (row: Datum, i: number, all: any[]) => baseBox(viewBox(row, i, all), m) : viewBox,
                nodeBoxFor: viewBoxFor
                    ? (table: string) => {
                        const rule = viewBoxFor(table);
                        return rule ? (row: Datum, i: number, all: any[]) => baseBox(rule(row, i, all), m) : null;
                    }
                    : viewBoxFor,
                ghost: ctx.ghost && ctx.ghost.pointer ? { ...ctx.ghost, pointer: toBase(ctx.ghost.pointer, m) } : ctx.ghost,
            };
            const nodes = build(rows, state.baseScales, w, h, baseCtx);
            for (const node of nodes) magnifyNode(node, m);
            return nodes;
        };
    }
    if (typeof nodeBox === 'function') {
        feature.nodeBox = (row: Datum, i: number, rows: Datum[], scales: ScaleMap, w: number, h: number) => {
            const m = state.magnify;
            if (!m || scales !== state.scales) return nodeBox(row, i, rows, scales, w, h);
            return magnifyBox(nodeBox(row, i, rows, state.baseScales, w, h), m);
        };
    }
}

/** A view box back in base pixels. */
function baseBox(box: any, m: Magnify) {
    if (!box || typeof box !== 'object') return box;
    return { ...box, cx: (box.cx - m.bx) / m.ax, cy: (box.cy - m.by) / m.ay, hw: box.hw / m.ax, hh: box.hh / m.ay };
}
