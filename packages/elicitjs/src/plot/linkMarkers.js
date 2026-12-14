// @ts-check
// linkMarkers.js — the shapes a link can carry at an end (arrowheads, ER ends).
//
// One table keyed by name: a new marker is a row here, never a branch in link's
// build(). Each row is `{ build(size, strokeWidth) }`, drawn in a local frame
// where the tip is the origin, +u points along the link into the node, and the
// marker lies at u <= 0. It returns
//
//   { parts, inset, reach }
//
//   parts  polylines `{ points, closed, paint }`; `paint` is
//          'fill'    filled with the link's stroke colour, no stroke;
//          'stroke'  stroked with the link's colour and width, no fill;
//          'hollow'  filled with the background and stroked, hiding the line.
//   inset  how far back from the tip the link's own line stops.
//   reach  how far the marker runs back from the tip (stroke centrelines).
//
// `placeMarker` turns the local marker to a tip and a direction. The ink stays
// behind the tip: a stroke that would cross the node's outline is pulled back
// half a stroke.
//
// Sizes: every shape is drawn on one unit, `size` (a triangle is size long and
// size wide, a dot size × 0.84 across, a bar or crow's foot 1.4 × size across),
// so one `size` reads as one family. Below 3 × the stroke width a marker drowns
// in its own line, so the unit is at least that. `inset` and `reach` stay
// within 2 units.
//
// Crow's foot ends follow the usual convention (Mermaid's ER syntax, Martin/IE
// notation): the symbol nearest the entity is the maximum (bar = one, foot =
// many), the one further out the minimum (ring = zero, bar = one).

/** @typedef {[number, number]} Pt */
/** @typedef {'fill' | 'stroke' | 'hollow'} MarkerPaint */
/** @typedef {{ points: Pt[], closed: boolean, paint: MarkerPaint }} MarkerPart */
/** @typedef {{ parts: MarkerPart[], inset: number, reach: number }} Marker */
/** @typedef {{ build: (size: number, strokeWidth: number) => Marker }} MarkerEntry */

// Segments in a sampled circle.
const CIRCLE_SAMPLES = 32;

// The smallest unit a marker is drawn on, in stroke widths.
const MIN_UNIT = 3;

// Shared proportions, as fractions of the unit.
const HALF = 0.5; // triangle half-width
const OPEN_LEN = 0.9; // open V length
const OPEN_HALF = 0.55; // open V half-width
const DOT = 0.42; // dot / circle radius
const DIAMOND_LEN = 1.5;
const DIAMOND_HALF = 0.45;
const BAR_HALF = 0.7; // tee and ER bar half-length
const FOOT_LEN = 1.05; // crow's foot length
const FOOT_HALF = 0.7; // crow's foot half-spread at the entity
const NEAR = 0.75; // the bar nearest the entity
const PAIR = 0.45; // the gap between two bars
const GAP = 0.3; // the gap before a bar further out
const RING_GAP = 0.2; // the gap before a ring
const RING = 0.35; // ER ring radius

/** @param {number} cu @param {number} r @returns {Pt[]} */
function circle(cu, r) {
    /** @type {Pt[]} */
    const pts = [];
    for (let i = 0; i < CIRCLE_SAMPLES; i++) {
        const a = (i / CIRCLE_SAMPLES) * Math.PI * 2;
        pts.push([cu + Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
}

/** A bar across the link at `u`. @param {number} u @param {number} h @returns {MarkerPart} */
const bar = (u, h) => ({ points: [[u, -h], [u, h]], closed: false, paint: 'stroke' });

/** A hollow ring centred at `u`. @param {number} u @param {number} r @returns {MarkerPart} */
const ring = (u, r) => ({ points: circle(u, r), closed: true, paint: 'hollow' });

/** Three prongs from (-len, 0) out to the tip line. @param {number} len @param {number} h @returns {MarkerPart} */
const foot = (len, h) => ({ points: [[0, -h], [-len, 0], [0, h]], closed: false, paint: 'stroke' });

/** The middle prong of a foot. @param {number} len @returns {MarkerPart} */
const prong = (len) => ({ points: [[0, 0], [-len, 0]], closed: false, paint: 'stroke' });

/**
 * How far back a filled shape that narrows to a point at `back` lets the line
 * stop, so the line's own width stays inside it. `slope` is the half-width
 * gained per px towards the tip.
 * @param {number} back @param {number} slope @param {number} sw
 */
const pointInset = (back, slope, sw) => Math.max(0, back - sw / 2 / slope);

/** @type {Record<string, MarkerEntry>} */
export const LINK_MARKERS = {
    // Today's arrowhead: a filled triangle, size long and size wide.
    triangle: {
        build: (s) => ({
            parts: [{ points: [[0, 0], [-s, s * HALF], [-s, -s * HALF]], closed: true, paint: 'fill' }],
            inset: s,
            reach: s,
        }),
    },
    // An open V; its round apex sits half a stroke behind the tip.
    open: {
        build: (s, sw) => {
            const apex = -sw / 2;
            const back = apex - s * OPEN_LEN;
            return {
                parts: [{ points: [[back, s * OPEN_HALF], [apex, 0], [back, -s * OPEN_HALF]], closed: false, paint: 'stroke' }],
                inset: -apex,
                reach: -back,
            };
        },
    },
    dot: {
        build: (s, sw) => {
            const r = s * DOT;
            // Stop where the circle is as wide as the line.
            const h = Math.min(sw / 2, r);
            return {
                parts: [{ points: circle(-r, r), closed: true, paint: 'fill' }],
                inset: r + Math.sqrt(r * r - h * h),
                reach: 2 * r,
            };
        },
    },
    circle: {
        build: (s, sw) => {
            const r = s * DOT;
            const cu = -r - sw / 2;
            return {
                parts: [{ points: circle(cu, r), closed: true, paint: 'hollow' }],
                inset: r - cu,
                reach: r - cu,
            };
        },
    },
    diamond: {
        build: (s, sw) => {
            const len = s * DIAMOND_LEN;
            const h = s * DIAMOND_HALF;
            return {
                parts: [{ points: [[0, 0], [-len / 2, h], [-len, 0], [-len / 2, -h]], closed: true, paint: 'fill' }],
                inset: pointInset(len, h / (len / 2), sw),
                reach: len,
            };
        },
    },
    // UML's hollow ends: a triangle (a generalization) and a diamond (an
    // aggregation), filled with the background and stroked, so the line stops at
    // the base. The tip sits half a stroke behind, so its outline stays off the node's.
    hollowTriangle: {
        build: (s, sw) => {
            const tip = -sw / 2;
            const len = s * 1.15;
            const half = s * 0.6;
            return {
                parts: [{ points: [[tip, 0], [tip - len, half], [tip - len, -half]], closed: true, paint: 'hollow' }],
                inset: len - tip,
                reach: len - tip,
            };
        },
    },
    hollowDiamond: {
        build: (s, sw) => {
            const tip = -sw / 2;
            const len = s * DIAMOND_LEN;
            const h = s * DIAMOND_HALF;
            return {
                parts: [{ points: [[tip, 0], [tip - len / 2, h], [tip - len, 0], [tip - len / 2, -h]], closed: true, paint: 'hollow' }],
                inset: len - tip,
                reach: len - tip,
            };
        },
    },
    // A tee flush against the outline; the line runs into it.
    bar: {
        build: (s, sw) => ({
            parts: [bar(-sw / 2, s * BAR_HALF)],
            inset: sw / 2,
            reach: sw / 2,
        }),
    },

    // Crow's foot ends. The line runs to the tip under each of them.
    one: {
        build: (s) => ({ parts: [bar(-s * NEAR, s * BAR_HALF)], inset: 0, reach: s * NEAR }),
    },
    onlyOne: {
        build: (s) => ({
            parts: [bar(-s * NEAR, s * BAR_HALF), bar(-s * (NEAR + PAIR), s * BAR_HALF)],
            inset: 0,
            reach: s * (NEAR + PAIR),
        }),
    },
    zeroOrOne: {
        build: (s) => {
            const cu = -s * (NEAR + RING_GAP + RING);
            return {
                parts: [bar(-s * NEAR, s * BAR_HALF), ring(cu, s * RING)],
                inset: 0,
                reach: s * RING - cu,
            };
        },
    },
    many: {
        build: (s) => ({
            parts: [foot(s * FOOT_LEN, s * FOOT_HALF), prong(s * FOOT_LEN)],
            inset: 0,
            reach: s * FOOT_LEN,
        }),
    },
    oneOrMany: {
        build: (s) => ({
            parts: [foot(s * FOOT_LEN, s * FOOT_HALF), prong(s * FOOT_LEN), bar(-s * (FOOT_LEN + GAP), s * BAR_HALF)],
            inset: 0,
            reach: s * (FOOT_LEN + GAP),
        }),
    },
    zeroOrMany: {
        build: (s) => {
            const cu = -s * (FOOT_LEN + RING_GAP + RING);
            return {
                parts: [foot(s * FOOT_LEN, s * FOOT_HALF), prong(s * FOOT_LEN), ring(cu, s * RING)],
                inset: 0,
                reach: s * RING - cu,
            };
        },
    },
};

/** The names an author may give, for the dev warning on an unknown one. */
export const LINK_MARKER_NAMES = Object.keys(LINK_MARKERS);

/**
 * A marker in its local frame (tip at the origin, pointing along +x), or null
 * for an unknown name. Its `inset` is what the link adds to that end's gap.
 * @param {string} name
 * @param {number} size
 * @param {number} [strokeWidth]
 * @returns {Marker | null}
 */
export function markerShape(name, size, strokeWidth = 1) {
    const entry = Object.prototype.hasOwnProperty.call(LINK_MARKERS, name) ? LINK_MARKERS[name] : null;
    if (!entry) return null;
    const sw = Number.isFinite(strokeWidth) && strokeWidth > 0 ? strokeWidth : 0;
    const s = Math.max(Number.isFinite(size) && size > 0 ? size : 0, MIN_UNIT * sw);
    return entry.build(s, sw);
}

/**
 * Turn a local marker to its place: tip at `tip`, `dir` a unit vector along the
 * link into the node.
 * @param {Marker} marker
 * @param {{ x: number, y: number }} tip
 * @param {{ x: number, y: number }} dir
 * @returns {Marker}
 */
export function placeMarker(marker, tip, dir) {
    const { x, y } = tip;
    // u along dir, v along dir turned a quarter clockwise on screen.
    const ux = dir.x, uy = dir.y;
    const vx = -dir.y, vy = dir.x;
    return {
        parts: marker.parts.map((p) => ({
            ...p,
            points: p.points.map(([u, v]) => /** @type {Pt} */ ([x + ux * u + vx * v, y + uy * u + vy * v])),
        })),
        inset: marker.inset,
        reach: marker.reach,
    };
}

/**
 * The marker `name` at one end, or null for an unknown name (the caller warns).
 * @param {string} name
 * @param {{ x: number, y: number }} tip where the link meets the node's outline
 * @param {{ x: number, y: number }} dir unit vector along the link into the node
 * @param {number} size
 * @param {number} [strokeWidth]
 * @returns {Marker | null}
 */
export function markerFor(name, tip, dir, size, strokeWidth = 1) {
    const m = markerShape(name, size, strokeWidth);
    return m && placeMarker(m, tip, dir);
}

/**
 * Paint fields for each part: path nodes without `data`/`index`, which the
 * caller adds.
 * @param {Marker} marker
 * @param {{ color: string, background: string, strokeWidth: number }} paint
 * @returns {Record<string, any>[]}
 */
export function markerNodes(marker, { color, background, strokeWidth }) {
    return marker.parts.map((p) => ({
        type: 'path',
        points: p.points,
        closed: p.closed,
        curve: 'linear',
        ...(p.paint === 'fill'
            ? { fill: color, stroke: 'none' }
            : {
                fill: p.paint === 'hollow' ? background : 'none',
                stroke: color,
                strokeWidth,
                strokeLinejoin: 'round',
                strokeLinecap: 'butt',
            }),
    }));
}
