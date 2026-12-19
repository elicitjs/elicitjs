// @ts-check
// waffle.js: a block per category, cut into countable cells. The category axis
// sets position and thickness; the `count` channel (its own count axis, not y)
// sets how many cells fill.
//
//   waffleY({ channels: { x: { field: 'cat' }, count: { field: 'n' } } })  // blocks grow UP
//   waffleX({ channels: { y: { field: 'cat' }, count: { field: 'n' } } })  // blocks grow RIGHT
//
// One cell is `unit` of the field (default 1). Cells are touching squares laid out
// `multiple` across the band; `multiple` defaults to the largest count whose cells
// still fill the block, floor(sqrt(totalCells * thickness / blockLen)). The count
// axis is opt-in (`axes: { count: true }`).
//
// Empty cells up to the domain top are drawn too, as the drag target
// (`showEmpty: false` makes them transparent, still grabbable). `shape` is 'square'
// or 'circle', as on `point`; a `symbol` channel turns cells into glyphs.
//
// Edit with `edit.waffle.fill()`, which maps the pointer to the cell under it via
// `node.grid`. A plain `move()` inverts the 1-D scale and lands on the wrong row.

import { baselineOf } from '../core/scales.js';
import { warn } from '../core/dev.js';
import { encodeChannel, categorySlot, resolveStyle, resolveImage, resolveSymbol, symbolNode, normalizeMarkOptions, themeOf, markDefaults, positionalKeys, markCommon, resolveValueAxis, orientationOf, missingValue, oriented } from './mark.js';
import { MARK_OPTIONS } from '../vocabulary.js';
import { clamp } from '../core/util.js';

/**
 * The grid for `totalCells` cells: `multiple` across the band, `rows` along the
 * count axis, and a square `cellSize` that fits `thickness x blockLen`. Pure, so
 * the resolver and build() get the same grid.
 * @param {{ totalCells: number, thickness: number, blockLen: number, multiple?: number }} o
 * @returns {{ totalCells: number, multiple: number, rows: number, cellSize: number }}
 */
export function waffleLayout({ totalCells, thickness, blockLen, multiple: multipleOption }) {
    let multiple = /** @type {number} */ (multipleOption);
    if (!(multiple >= 1)) {
        const fit = Math.sqrt((totalCells * thickness) / blockLen);
        multiple = Number.isFinite(fit) && fit >= 1 ? Math.floor(fit) : 1;
    }
    multiple = clamp(Math.round(multiple), 1, totalCells);
    const rows = Math.ceil(totalCells / multiple);
    const cellSize = Math.min(thickness / multiple, blockLen / rows);
    return { totalCells, multiple, rows, cellSize };
}

/**
 * The outline of a row's filled cells as a path `d`: the full rows plus the
 * part-filled row, traced on the cells' edges. With nothing filled it traces
 * the first cell. `round` rounds the outer corners (circle and glyph cells).
 * `at(a, v)` maps a point across the band and out from the baseline to screen.
 * @param {{ filled: number, multiple: number, cellSize: number, gap: number, round: number,
 *   at: (a: number, v: number) => number[] }} o
 * @returns {string}
 */
function fillOutline({ filled, multiple, cellSize: cs, gap, round, at }) {
    const n = Math.max(1, filled);
    const full = Math.floor(n / multiple);
    const rem = n % multiple;
    const g = gap / 2;
    const across = multiple * cs - g;
    // [a, v, convex]
    /** @type {[number, number, boolean][]} */
    const pts = rem === 0
        ? [[g, g, true], [across, g, true], [across, full * cs - g, true], [g, full * cs - g, true]]
        : full === 0
            ? [[g, g, true], [rem * cs - g, g, true], [rem * cs - g, cs - g, true], [g, cs - g, true]]
            : [[g, g, true], [across, g, true], [across, full * cs - g, true],
                [rem * cs - g, full * cs - g, false], [rem * cs - g, (full + 1) * cs - g, true],
                [g, (full + 1) * cs - g, true]];
    const fmt = (/** @type {number} */ a, /** @type {number} */ v) => at(a, v).map((c) => Math.round(c * 100) / 100).join(',');
    let d = '';
    pts.forEach(([a, v, convex], i) => {
        const [pa, pv] = pts[(i + pts.length - 1) % pts.length];
        const [na, nv] = pts[(i + 1) % pts.length];
        const inLen = Math.hypot(a - pa, v - pv);
        const outLen = Math.hypot(na - a, nv - v);
        const r = convex ? Math.min(round, inLen / 2, outLen / 2) : 0;
        if (!(r > 0)) { d += `${d ? 'L' : 'M'}${fmt(a, v)}`; return; }
        const ea = a - ((a - pa) / inLen) * r, ev = v - ((v - pv) / inLen) * r;
        const xa = a + ((na - a) / outLen) * r, xv = v + ((nv - v) / outLen) * r;
        d += `${d ? 'L' : 'M'}${fmt(ea, ev)}Q${fmt(a, v)} ${fmt(xa, xv)}`;
    });
    return d + 'Z';
}

/** @param {any} scale @returns {[number, number]} */
function domainExtent(scale) {
    const d = scale && scale.domainConfig;
    if (Array.isArray(d) && d.length >= 2) {
        const lo = Math.min(d[0], d[d.length - 1]);
        const hi = Math.max(d[0], d[d.length - 1]);
        return [lo, hi];
    }
    // The cell count is domainSpan / unit, so a missing domain breaks the grid.
    warn(
        'schema-incomplete', 'waffle:domain',
        'a waffle needs a declared DOMAIN on its value axis — one cell is a fixed '
        + 'quantity, so the number of cells is (domain span / unit). Without it the '
        + 'domain falls back to [0, 1] and the grid stops being countable. Declare it: '
        + 'schema: { <field>: { type: "quantitative", domain: [0, max] } }, and bind it '
        + 'to the `count` channel.'
    );
    return [0, 1];
}

const SHAPES = ['square', 'circle'];

/**
 * @param {any} [options]
 * @returns {import('../types').Mark}
 */
export function waffle(options = {}) {
    const opts = normalizeMarkOptions(options, { mark: 'waffle', allow: MARK_OPTIONS.waffle });
    const {
        channels = {},
        orientation: orientationOption,
        unit = 1,
        multiple: multipleOption,
        gap = 1,
        shape = 'square',
        showEmpty = true,
        emptyFill: emptyFillOption
    } = opts;

    if (!SHAPES.includes(shape)) {
        const hint = shape === 'rect' ? ' A square cell is \'square\'.'
            : shape === 'symbol' ? ' Bind a `symbol` channel to draw glyph cells.' : '';
        warn('invalid-value', `waffle:shape:${shape}`, `waffle({ shape: ${JSON.stringify(shape)} }) is not one of ` +
            `${SHAPES.join(', ')}; drawing square cells.${hint}`, { at: 'shape' });
    }

    const { xKey, yKey } = positionalKeys(channels);

    // Orientation comes from the channel map at factory time, never the scales:
    // `countAxis` sets the count scale's range before any build() runs, and both
    // must agree. The bound category channel is the band; count runs the other way.
    const orientation = orientationOf(resolveValueAxis(channels, null, { orientation: orientationOption, single: 'other' }));
    const vertical = orientation !== 'horizontal';

    /** @type {{ totalCells: number, multiple: number, rows: number, cellSize: number } | null} */
    let layoutHint = null;
    return {
        ...markCommon(opts),
        type: 'waffle',
        channels,
        rawChannels: ['image'],
        // The screen direction of the count axis, for its scale's range (channelRange).
        countAxis: vertical ? 'y' : 'x',
        // The resolver ranges the count scale to the grid's drawn length (a
        // width-limited grid is shorter than the block). Cached so build() matches.
        /**
         * @param {{ thickness: number, blockLen: number, domainSpan: number }} o
         * @returns {number} the grid's length along the count axis, px
         */
        countLayout: ({ thickness, blockLen, domainSpan }) => {
            const totalCells = Math.max(1, Math.round(domainSpan / unit));
            layoutHint = waffleLayout({ totalCells, thickness, blockLen, multiple: multipleOption });
            return layoutHint.rows * layoutHint.cellSize;
        },
        discreteScale: 'band',
        xKey,
        yKey,
        // Cell pitch comes from the band width; checked by warnScaleRequirements.
        requires: [{
            channels: ['x', 'y'],
            kind: 'discrete',
            match: 'any',
            why: 'a waffle tiles ONE category\'s block into countable cells, so its '
                + 'category axis has to be a band (an interval to tile).',
        }],
        // Stamps `node.grid`, which edit.waffle.fill reads.
        supportsWaffle: true,
        /**
         * @param {any[]} currentData
         * @param {import('../types').ScaleMap} scales
         * @returns {import('../types').FeatureNode[]}
         */
        build: (currentData, scales) => {

            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];

            const waffleDefaults = markDefaults(scales, 'waffle', { fill: themeOf(scales).ink });
            // Unfilled cells are the track the fill runs along.
            const emptyFill = emptyFillOption ?? themeOf(scales).widget.track;
            currentData.forEach((/** @type {any} */ d, i) => {
                // No category (or nested category): draw nothing. A missing count
                // keeps its empty grid for the reader to fill.
                if (missingValue(channels, vertical ? 'x' : 'y', d)) return;
                if (missingValue(channels, vertical ? 'xOffset' : 'yOffset', d)) return;
                const style = resolveStyle(scales, channels, d, waffleDefaults, i, currentData);
                // Only filled cells show the row's image; empty ones stay the track.
                const image = resolveImage(channels, 'image', d, i, currentData);
                // Glyph cells from a `symbol` channel.
                const glyph = resolveSymbol(scales, channels, d, i, currentData);

                const valueChannel = 'count';
                const valueScale = /** @type {any} */ (scales).count;
                const bandKey = vertical ? xKey : yKey;

                // The category's band, or its sub-band under an offset.
                const { start: bandStart, width: thickness } = categorySlot(
                    scales, channels, vertical ? 'x' : 'y', d, bandKey, i, currentData);
                const baseline = baselineOf(valueScale);

                // The count domain and its pixel length; the grid tiles all of it.
                const [dlo, dhi] = domainExtent(valueScale);
                const domainSpan = Math.abs(dhi - dlo) || 1;
                const domainTopPx = valueScale ? valueScale.encode(dhi, baseline) : baseline;
                const blockLen = Math.abs(baseline - domainTopPx) || 1;

                // The block holds domainSpan / unit cells; warn when that isn't whole.
                const exactCells = domainSpan / unit;
                if (Math.abs(exactCells - Math.round(exactCells)) > 1e-9) {
                    warn(
                        'degraded-drawing', 'waffle:unit',
                        `a waffle's domain span (${domainSpan}) is not a whole number of `
                        + `\`unit\`s (${unit}) — it needs ${exactCells.toFixed(2)} cells, so the `
                        + `grid is rounded to ${Math.round(exactCells)} and one cell no longer `
                        + `means exactly ${unit}. Pick a unit that divides the domain.`, { at: 'unit' }
                    );
                }
                const totalCells = Math.max(1, Math.round(exactCells));
                // The resolver's cached layout (`countLayout` above), else computed here.
                const layout = layoutHint && layoutHint.totalCells === totalCells
                    ? layoutHint
                    : waffleLayout({ totalCells, thickness, blockLen, multiple: multipleOption });
                const { multiple, rows, cellSize } = layout;
                const bandInset = (thickness - multiple * cellSize) / 2;
                const drawSize = Math.max(0.5, cellSize - gap);

                // Shared by every cell of the row; edit.waffle.fill maps a pointer to
                // a cell (row + column) through it.
                const grid = {
                    axis: vertical ? 'y' : 'x',
                    sign: vertical ? -1 : 1, // pixels grow this way into the block
                    baseline, cellSize, rows, multiple, bandStart, bandInset,
                    unit, dlo, dhi, totalCells
                };

                // Pixel direction away from the baseline.
                const valueDir = vertical ? -1 : 1;

                // Fill level through encodeChannel, rounded to whole cells.
                const level = encodeChannel(scales, channels, valueChannel, d, baseline, i, currentData);
                // Signed along the fill direction: a level on the far side of the baseline
                // (below the domain minimum) fills nothing.
                const fillFraction = ((level - baseline) * valueDir) / blockLen;
                const filled = clamp(Math.round(fillFraction * totalCells), 0, totalCells);

                // The filled cells' outline, stamped on every cell so a hover or
                // selection traces the row's fill, not one cell.
                const effectShape = {
                    type: 'path',
                    d: fillOutline({
                        filled, multiple, cellSize, gap,
                        round: shape === 'circle' || glyph !== undefined ? drawSize / 2 : 0,
                        at: (/** @type {number} */ a, /** @type {number} */ v) => {
                            const across = bandStart + bandInset + a;
                            const along = baseline + valueDir * v;
                            return vertical ? [across, along] : [along, across];
                        },
                    }),
                    fill: style.fill,
                    stroke: style.stroke,
                };

                for (let idx = 0; idx < totalCells; idx++) {
                    const row = Math.floor(idx / multiple); // 0 at the baseline
                    const col = idx % multiple;
                    const isFilled = idx < filled;

                    // Empty cells are the drag track, so `showEmpty: false` makes
                    // them transparent rather than removing them.
                    const cellStyle = isFilled
                        ? { ...style, ...image }
                        : { ...style, fill: showEmpty ? emptyFill : 'transparent' };

                    // Cell origin: centred across the band, stepped from the baseline.
                    const bandPos = bandStart + bandInset + col * cellSize;
                    const valueNear = baseline + valueDir * row * cellSize;       // edge closer to baseline
                    const valueFar = baseline + valueDir * (row + 1) * cellSize;  // edge further out
                    const valueTop = Math.min(valueNear, valueFar);              // smaller pixel

                    // Glyph cell at the cell centre; empty ones fade but stay grabbable.
                    if (glyph !== undefined) {
                        const bandCenter = bandPos + cellSize / 2;
                        const valCenter = (valueNear + valueFar) / 2;
                        /** @type {Record<string, any>} */
                        const extra = { ...style, data: d, index: i, grid, effectShape };
                        if (!isFilled) extra.opacity = showEmpty ? 0.2 : 0;
                        nodes.push(symbolNode(
                            glyph,
                            vertical ? bandCenter : valCenter,
                            vertical ? valCenter : bandCenter,
                            drawSize / 2,
                            extra
                        ));
                        continue;
                    }

                    if (shape === 'circle') {
                        const r = drawSize / 2;
                        const bandCenter = bandPos + cellSize / 2;
                        const valCenter = (valueNear + valueFar) / 2;
                        nodes.push({
                            type: 'circle',
                            cx: vertical ? bandCenter : valCenter,
                            cy: vertical ? valCenter : bandCenter,
                            r,
                            ...cellStyle,
                            data: d,
                            index: i,
                            grid,
                            effectShape
                        });
                        continue;
                    }

                    nodes.push({
                        type: 'rect',
                        x: (vertical ? bandPos : valueTop) + gap / 2,
                        y: (vertical ? valueTop : bandPos) + gap / 2,
                        width: drawSize,
                        height: drawSize,
                        ...cellStyle,
                        data: d,
                        index: i,
                        grid,
                        effectShape
                    });
                }
            });

            return nodes;
        }
    };
}

export const waffleY = oriented(waffle, 'vertical');
export const waffleX = oriented(waffle, 'horizontal');
