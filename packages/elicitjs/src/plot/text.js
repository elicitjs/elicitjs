// @ts-check
// text.js — one label per row at (x, y).
//
//   elicit.plot.text({
//     channels: {
//       x:    { field: "gdp" },       // linear position
//       y:    { field: "life" },      // linear position
//       text: { field: "country" },   // the string to draw (raw, unscaled)
//     },
//     dy: -8,                         // pixel offset above the point
//     lineAnchor: 'bottom',           // vertical anchor (top·middle·bottom)
//     format: '.1f',                  // d3-format string (or a function)
//   })
//
// x/y go through the scales; `text`, the font channels, the anchors and dx/dy are
// raw channels (unscaled). `format` only changes the display.
//
//   text  — position from x AND y
//
// An x1/x2 (or y1/y2) pair puts the label at the middle of the span: a label
// between two categories, or over an interval.
//   textX — value on x, y parked at the vertical centre (a 1-D label along x)
//   textY — value on y, x parked at the horizontal centre (a 1-D label along y)

import { encodeChannel, encodeAngle, resolveStyle, normalizeMarkOptions, rawChannel, markDefaults, positionalKeys, markCommon, themeOf, missingValue, oriented, hasSpan, spanEnds } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { measureBlock } from '../core/measure.js';
import { turn, boxBounds } from './linkRouter.js';
import { resolveFormat } from '../core/format.js';
import { clamp } from '../core/util.js';

/**
 * Map a Plot-style lineAnchor to an SVG dominant-baseline.
 * @param {string} anchor
 * @returns {string}
 */
function dominantBaselineOf(anchor) {
    switch (anchor) {
        case 'top': return 'text-before-edge';
        case 'bottom': return 'text-after-edge';
        case 'middle':
        default: return 'central';
    }
}


/**
 * A text node at an already-resolved pixel position. Shared by `text` (x/y
 * scales) and `geoText` (projection). dx/dy are visual offsets added after
 * positioning.
 *
 * `wrap` (px, or a function of the row so it can match a per-row box width)
 * splits the string into `lines`; `text` stays the whole string, one node.
 *
 * @param {import('../types').ScaleMap} scales
 * @param {Record<string, any>} channels
 * @param {any} d the datum
 * @param {number} i its index in the dataset
 * @param {number} px @param {number} py resolved position, before dx/dy
 * @param {{ format?: (v: any) => any, data?: import('../types').Datum[], wrap?: number | ((d: any, i: number, data: any[]) => number), lineHeight?: number }} [opts]
 * @returns {import('../types').FeatureNode}
 */
export function textNodeAt(scales, channels, d, i, px, py, opts = {}) {
    const { format = (/** @type {any} */ v) => v, data, wrap: wrapOpt, lineHeight } = opts;
    const wrap = typeof wrapOpt === 'function' ? wrapOpt(d, i, data || [d]) : wrapOpt;
    const style = resolveStyle(scales, channels, d, markDefaults(scales, 'text', { fill: themeOf(scales).ui.ink }), i, data);

    const dx = +rawChannel(channels, 'dx', d, 0, i, data) || 0;
    const dy = +rawChannel(channels, 'dy', d, 0, i, data) || 0;

    // Angle in math degrees, scaled when a scale exists so rotate() inverts it.
    const angle = encodeAngle(scales, channels, 'angle', d, 0, i, data);

    const lineAnchor = rawChannel(channels, 'lineAnchor', d, 'middle', i, data);
    const fontSize = rawChannel(channels, 'fontSize', d, 12, i, data);
    const text = format(rawChannel(channels, 'text', d, '', i, data));
    // Typography. Unset, a label inherits the chart's font.
    const fontWeight = rawChannel(channels, 'fontWeight', d, undefined, i, data);
    const fontStyle = rawChannel(channels, 'fontStyle', d, undefined, i, data);
    const fontFamily = rawChannel(channels, 'fontFamily', d, undefined, i, data);

    // Measure only when wrapping.
    const block = wrap || lineHeight
        ? measureBlock(text, {
            maxWidth: wrap,
            fontSize: +fontSize || 12,
            fontFamily: fontFamily || (themeOf(scales).font && themeOf(scales).font.family) || undefined,
            fontWeight,
            lineHeight,
        })
        : null;

    return {
        type: 'text',
        x: px + dx,
        y: py + dy,
        text,
        fontSize,
        textAnchor: rawChannel(channels, 'textAnchor', d, 'middle', i, data),
        lineAnchor,
        dominantBaseline: dominantBaselineOf(lineAnchor),
        ...(fontWeight != null ? { fontWeight } : {}),
        ...(fontStyle != null ? { fontStyle } : {}),
        ...(fontFamily != null ? { fontFamily } : {}),
        ...(angle ? { angle } : {}),
        ...(block && block.lines.length > 1
            ? { lines: block.lines, lineHeight: block.lineHeight }
            : {}),
        // Where it wraps, so the inline editor wraps there too.
        ...(typeof wrap === 'number' && Number.isFinite(wrap) && wrap > 0 ? { wrapWidth: wrap } : {}),
        ...style,
        data: d,
        index: i,
    };
}

/** The channels a label reads itself, unscaled (`rawChannel`). Shared with
 *  `geoText`, which places the same node through a projection.
 *  @type {string[]} */
export const TEXT_RAW_CHANNELS = [
    'text', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'textAnchor', 'lineAnchor', 'dx', 'dy',
];

/**
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function text(options = {}) {
    const opts = normalizeMarkOptions(options, {
        mark: 'text', allow: MARK_OPTIONS.text,
    });
    const { channels = {}, format: formatOpt, wrap: wrapOpt, lineHeight, avoidOverlap } = opts;
    const format = resolveFormat(formatOpt);
    const avoidGap = avoidOverlap === true ? 4
        : (typeof avoidOverlap === 'number' && Number.isFinite(avoidOverlap) && avoidOverlap >= 0 ? avoidOverlap : null);
    /**
     * The wrap width for one row, in px: `true` is the plot width.
     * @param {any} d @param {number} i @param {any[]} rows @param {number} width
     */
    const wrapAt = (d, i, rows, width) => {
        const w = typeof wrapOpt === 'function' ? wrapOpt(d, i, rows) : wrapOpt;
        return w === true ? width : w;
    };

    return {
        ...markCommon(opts),
        type: 'text',
        channels,
        // Read through `rawChannel`, so the resolver builds no scale for them.
        rawChannels: TEXT_RAW_CHANNELS,
        // A label sits at a category, not over an interval.
        discreteScale: 'point',
        ...positionalKeys(channels),

        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @param {number} width
         * @param {number} height
         * @param {any} [context]
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales, width, height, context) => {
            const nodes = currentData.flatMap((d, i) => {
                // A row with no x or y value has no position: no label.
                if (unplaced(d)) return [];
                const { x, y } = anchorOf(d, i, currentData, scales, width, height);
                return [textNodeAt(scales, channels, d, i, x, y, {
                    format, data: currentData, wrap: wrapAt(d, i, currentData, width), lineHeight,
                })];
            });
            if (avoidGap !== null && nodes.length > 1) {
                placeNonOverlappingText(nodes, currentData, scales, width, height, context, avoidGap, lineHeight);
            }
            return nodes;
        },

        // A label's box: another shape over the same rows is the node, if there is one.
        labelBox: true,
        /**
         * The block this row's text occupies, so a label can be a network node.
         * Anchored, shifted and turned the way the text is drawn.
         * @param {any} d @param {number} i @param {any[]} rows
         * @param {import('../types').ScaleMap} scales @param {number} width @param {number} height
         * @returns {import('../types').NodeBox}
         */
        nodeBox: (d, i, rows, scales, width, height) => {
            const at = anchorOf(d, i, rows, scales, width, height);
            const dx = +rawChannel(channels, 'dx', d, 0, i, rows) || 0;
            const dy = +rawChannel(channels, 'dy', d, 0, i, rows) || 0;
            const fontSize = +rawChannel(channels, 'fontSize', d, 12, i, rows) || 12;
            const block = measureBlock(format(rawChannel(channels, 'text', d, '', i, rows)), {
                maxWidth: wrapAt(d, i, rows, width),
                fontSize,
                fontWeight: rawChannel(channels, 'fontWeight', d, undefined, i, rows),
                fontFamily: rawChannel(channels, 'fontFamily', d, undefined, i, rows)
                    || (themeOf(scales).font && themeOf(scales).font.family) || undefined,
                lineHeight,
            });
            const hw = block.width / 2;
            const hh = block.height / 2;
            const anchor = rawChannel(channels, 'textAnchor', d, 'middle', i, rows);
            const line = rawChannel(channels, 'lineAnchor', d, 'middle', i, rows);
            const x = at.x + dx;
            const y = at.y + dy;
            const cx = anchor === 'start' ? x + hw : anchor === 'end' ? x - hw : x;
            const cy = line === 'top' ? y + hh : line === 'bottom' ? y - hh : y;
            // Text turns about its anchor, which carries the block's centre with it.
            const angle = encodeAngle(scales, channels, 'angle', d, 0, i, rows) || 0;
            const c = turn(cx - x, cy - y, angle);
            return { cx: x + c.x, cy: y + c.y, hw, hh, angle };
        },
    };

    /**
     * Where a row's label is anchored: each axis through its global scale, parked at
     * the centre when the axis isn't used (textX/textY force the counter-axis centre).
     * @param {any} d @param {number} i @param {any[]} rows
     * @param {import('../types').ScaleMap} scales @param {number} width @param {number} height
     */
    function anchorOf(d, i, rows, scales, width, height) {
        const forcedAxis = opts.orientation === 'vertical' ? 'y'
            : opts.orientation === 'horizontal' ? 'x' : null;
        /** @param {'x' | 'y'} axis @param {number} park */
        const at = (axis, park) => {
            if (hasSpan(channels, axis)) {
                const [a, b] = spanEnds(scales, channels, axis, d, i, rows);
                return a === undefined || b === undefined ? park : (a + b) / 2;
            }
            return encodeChannel(scales, channels, axis, d, park, i, rows);
        };
        return {
            x: forcedAxis === 'y' ? width / 2 : at('x', width / 2),
            y: forcedAxis === 'x' ? height / 2 : at('y', height / 2),
        };
    }

    /**
     * Does this row lack its position? A span lacks it only when every end it
     * binds is missing, as a rule's does.
     * @param {any} d
     */
    function unplaced(d) {
        return /** @type {('x' | 'y')[]} */ (['x', 'y']).some((axis) => {
            if (!hasSpan(channels, axis)) return missingValue(channels, axis, d);
            const bound = [`${axis}1`, `${axis}2`].filter((c) => channels[c] && channels[c].field != null);
            return bound.length > 0 && bound.every((c) => missingValue(channels, c, d));
        });
    }
}

/**
 * Reposition colliding text nodes so labels and container titles stay readable.
 * Labels centred inside their own node stay pinned first; perimeter titles (e.g.
 * set or group headers offset with `dx`/`dy`) pick the clearest corner or arc of
 * their container; a final dodge pass separates any remaining overlaps.
 * @param {import('../types').FeatureNode[]} nodes
 * @param {any[]} currentData
 * @param {import('../types').ScaleMap} scales
 * @param {number} width
 * @param {number} height
 * @param {any} context
 * @param {number} gap
 * @param {number | undefined} lineHeight
 */
function placeNonOverlappingText(nodes, currentData, scales, width, height, context, gap, lineHeight) {
    const fontDefault = (themeOf(scales).font && themeOf(scales).font.family) || undefined;
    const nodeBoxRule = context && typeof context.nodeBox === 'function' ? context.nodeBox : null;
    /** @type {Map<number, any>} */
    const rowBoxes = new Map();
    if (nodeBoxRule) {
        currentData.forEach((row, idx) => {
            if (!row) return;
            const raw = nodeBoxRule(row, idx, currentData);
            const b = raw ? boxBounds(raw) : null;
            if (b && [b.cx, b.cy, b.hw, b.hh].every(Number.isFinite) && b.hw > 0 && b.hh > 0) {
                rowBoxes.set(idx, { ...b, round: !!raw.round });
            }
        });
    }

    /** Measure a node's text extents and compute its box around anchor `(x, y)`. */
    const items = nodes.map((node) => {
        const fontSize = +(node.fontSize ?? 12) || 12;
        const nx = typeof node.x === 'number' ? node.x : 0;
        const ny = typeof node.y === 'number' ? node.y : 0;
        const block = measureBlock(node.text == null ? '' : String(node.text), {
            maxWidth: node.wrapWidth,
            fontSize,
            fontFamily: node.fontFamily || fontDefault,
            fontWeight: node.fontWeight,
            lineHeight: node.lineHeight || lineHeight,
        });
        const hw = Math.max(1, block.width / 2);
        const hh = Math.max(1, block.height / 2);
        const box = typeof node.index === 'number' ? rowBoxes.get(node.index) || null : null;
        // A perimeter title is offset away from its own node's centre (e.g. set/group header).
        const perimeter = !!(box && Math.hypot(nx - box.cx, ny - box.cy) > Math.min(box.hw, box.hh) * 0.35);
        return { node, hw, hh, box, perimeter, x: nx, y: ny };
    });

    /** @param {typeof items[0]} it @param {number} x @param {number} y */
    const rectOf = (it, x, y) => {
        const anchor = it.node.textAnchor || 'middle';
        const line = it.node.lineAnchor || 'middle';
        const cx = anchor === 'start' ? x + it.hw : anchor === 'end' ? x - it.hw : x;
        const cy = line === 'top' ? y + it.hh : line === 'bottom' ? y - it.hh : y;
        return { x0: cx - it.hw, y0: cy - it.hh, x1: cx + it.hw, y1: cy + it.hh, cx, cy };
    };

    /** Overlap area between two rectangles expanded by `pad`. */
    const overlapArea = (/** @type {{ x0: number, y0: number, x1: number, y1: number }} */ a, /** @type {{ x0: number, y0: number, x1: number, y1: number }} */ b, pad = 0) => {
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + pad;
        const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + pad;
        return ox > 0 && oy > 0 ? ox * oy : 0;
    };

    // Place non-perimeter (centred item) labels first so container titles never cover them.
    const order = [
        ...items.filter((it) => !it.perimeter),
        ...items.filter((it) => it.perimeter),
    ];

    /** @type {{ x0: number, y0: number, x1: number, y1: number }[]} */
    const placed = [];

    for (const it of order) {
        if (it.perimeter && it.box) {
            const b = it.box;
            /** @type {{ x: number, y: number }[]} */
            const cands = [{ x: it.x, y: it.y }];
            if (b.round) {
                const rx = Math.max(b.hw + it.hh + 4, Math.hypot(it.x - b.cx, it.y - b.cy));
                const ry = Math.max(b.hh + it.hh + 4, Math.hypot(it.x - b.cx, it.y - b.cy));
                for (const ang of [-Math.PI / 2, -Math.PI * 0.72, -Math.PI * 0.28, Math.PI / 2, Math.PI * 0.72, Math.PI * 0.28, Math.PI, 0]) {
                    cands.push({ x: b.cx + Math.cos(ang) * rx, y: b.cy + Math.sin(ang) * ry });
                }
            } else {
                // Mirror the author's top offset (inside or outside) on top-left, top-right, bottom corners.
                const topOffset = (b.cy - b.hh) - it.y;
                const yTop = it.y;
                const yBot = b.cy + b.hh + topOffset;
                const insetX = Math.min(b.hw - 4, Math.max(10, it.hw + 10));
                const xLeft = b.cx - b.hw + insetX;
                const xRight = b.cx + b.hw - insetX;
                cands.push(
                    { x: xLeft, y: yTop },
                    { x: xRight, y: yTop },
                    { x: b.cx, y: yBot },
                    { x: xLeft, y: yBot },
                    { x: xRight, y: yBot },
                    { x: it.x, y: yTop - (2 * it.hh + gap) },
                    { x: it.x, y: yTop + (2 * it.hh + gap) },
                );
            }

            let best = cands[0];
            let bestScore = Infinity;
            const myArea = 4 * b.hw * b.hh;
            cands.forEach((cand, ci) => {
                const r = rectOf(it, cand.x, cand.y);
                let score = ci * 0.25;
                // Hard penalty for colliding with any already-placed label.
                for (const p of placed) {
                    const a = overlapArea(r, p, gap);
                    if (a > 0) score += 10000 + a * 20;
                }
                // Keep inside the plot area when possible.
                if (r.x0 < 0 || r.x1 > width || r.y0 < 0 || r.y1 > height) score += 2000;
                // Prefer corners outside other containers and clear of smaller item boxes.
                for (const [idx, ob] of rowBoxes) {
                    if (idx === it.node.index) continue;
                    const or = { x0: ob.cx - ob.hw, y0: ob.cy - ob.hh, x1: ob.cx + ob.hw, y1: ob.cy + ob.hh };
                    const a = overlapArea(r, or, 2);
                    if (a > 0) {
                        const obArea = 4 * ob.hw * ob.hh;
                        score += obArea < myArea * 0.5 ? 600 + a : 40 + a * 0.05;
                    }
                }
                if (score < bestScore) { bestScore = score; best = cand; }
            });
            it.x = best.x;
            it.y = best.y;
        }
        placed.push(rectOf(it, it.x, it.y));
    }

    // Final dodge pass: guarantee zero residual label-label overlap.
    for (let iter = 0; iter < 16; iter++) {
        let moved = false;
        for (let i = 0; i < order.length; i++) {
            for (let j = i + 1; j < order.length; j++) {
                const a = order[i], b = order[j];
                const ra = rectOf(a, a.x, a.y);
                const rb = rectOf(b, b.x, b.y);
                const ox = Math.min(ra.x1, rb.x1) - Math.max(ra.x0, rb.x0) + gap;
                const oy = Math.min(ra.y1, rb.y1) - Math.max(ra.y0, rb.y0) + gap;
                if (ox <= 0.1 || oy <= 0.1) continue;
                moved = true;
                // Keep centred item labels fixed when pushing a perimeter title away from them.
                const aFixed = !a.perimeter && b.perimeter;
                const bFixed = a.perimeter && !b.perimeter;
                if (oy <= ox * 1.4) {
                    const sgn = rb.cy >= ra.cy ? 1 : -1;
                    if (aFixed) b.y += sgn * oy;
                    else if (bFixed) a.y -= sgn * oy;
                    else { a.y -= sgn * oy * 0.5; b.y += sgn * oy * 0.5; }
                } else {
                    const sgn = rb.cx >= ra.cx ? 1 : -1;
                    if (aFixed) b.x += sgn * ox;
                    else if (bFixed) a.x -= sgn * ox;
                    else { a.x -= sgn * ox * 0.5; b.x += sgn * ox * 0.5; }
                }
            }
        }
        if (!moved) break;
        for (const it of order) {
            if (!it.perimeter) continue;
            const r = rectOf(it, it.x, it.y);
            if (width > 2 * it.hw) {
                const dx = clamp(r.cx, it.hw, width - it.hw) - r.cx;
                it.x += dx;
            }
            if (height > 2 * it.hh) {
                const dy = clamp(r.cy, it.hh, height - it.hh) - r.cy;
                it.y += dy;
            }
        }
    }

    for (const it of order) {
        it.node.x = it.x;
        it.node.y = it.y;
    }
}

/** A 1-D label along x: value on x, parked at the vertical centre. */
export const textX = oriented(text, 'horizontal');

/** A 1-D label along y: value on y, parked at the horizontal centre. */
export const textY = oriented(text, 'vertical');
