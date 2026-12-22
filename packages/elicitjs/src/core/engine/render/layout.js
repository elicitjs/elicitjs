// @ts-check
import { resolveScales } from '../../resolve.js';
import { resolveView } from '../../magnify.js';
import { reserveLegends } from '../../legends.js';
import { reserveTitles } from '../../titles.js';
import { warn } from '../../dev.js';
import { warnProjectionCartesianMix } from '../../guards.js';

/** @typedef {import('../render.js').PassContext} PassContext */

/**
 * Inner dims from outer dims minus margins. A chart smaller than its margins draws
 * in a zero-size plot, never a negative one (that would reverse every scale).
 * @param {import('../state.js').ChartState} chart
 * @param {{ width: number, height: number }} dims
 */
export function recomputeInner(chart, dims) {
    const m = chart.effectiveMargins;
    const w = chart.curW - m.left - m.right;
    const h = chart.curH - m.top - m.bottom;
    if (w < 0 || h < 0) {
        warn('degraded-drawing', 'chart:margins',
            `The chart (${chart.curW} x ${chart.curH} px) is smaller than its margins (left ${m.left}, right ${m.right}, top ${m.top}, bottom ${m.bottom}), so its plot has no room to draw in.`,
            { path: 'margins', hint: 'Make the chart larger, or its margins, legends and titles smaller.' });
    }
    chart.innerWidth = Math.max(0, w);
    chart.innerHeight = Math.max(0, h);
    dims.width = chart.innerWidth;
    dims.height = chart.innerHeight;
}

/**
 * Titles wrap to the chart width from the plot's left edge.
 * @param {import('../state.js').ChartState} chart
 */
export function titleWidth(chart) {
    return Math.max(0, chart.curW - chart.effectiveMargins.left - 4);
}

/**
 * LAYOUT: reserve the legend, axis-title and chart-title bands, and size the plot
 * rect.
 * @param {PassContext} ctx
 */
export function layoutPass(ctx) {
    const { chart, features, liveSpec, dims, theme, spec, authorMargins, hasLegends, hasAxisTitles, allGuides } = ctx;
    // Legend bands depend only on scale domains, so one provisional resolve is
    // enough. Bands from inside out: author margin (axes), legends, titles.
    chart.effectiveMargins = { ...authorMargins };
    recomputeInner(chart, dims);
    let legendBands = { top: 0, right: 0, bottom: 0, left: 0 };
    // An axis title reserves only what it needs beyond the author's margin.
    /** @type {Record<string, number>} */
    const axisBands = { top: 0, right: 0, bottom: 0, left: 0 };
    /** @type {any} */
    let provisional = null;
    const provW = dims.width;
    const provH = dims.height;
    if (hasLegends || hasAxisTitles) {
        provisional = resolveScales(features, chart.tables, liveSpec, dims);
        /** @type {any} */ (provisional).theme = theme; // measure reads legend font tokens
        for (const f of features) {
            if (!f || !f.isAxis || typeof f.measureTitle !== 'function') continue;
            const side = f.anchor || (f.channel === 'y' ? 'left' : 'bottom');
            if (!(side in axisBands)) continue;
            const need = f.measureTitle(provisional) || 0;
            const short = need - /** @type {any} */ (authorMargins)[side];
            if (short > axisBands[side]) axisBands[side] = short;
        }
        if (hasLegends) {
            // A legend sits past the axis's own room, and wraps at the plot that leaves.
            const past = {
                top: authorMargins.top + axisBands.top, right: authorMargins.right + axisBands.right,
                bottom: authorMargins.bottom + axisBands.bottom, left: authorMargins.left + axisBands.left,
            };
            const plot = { width: Math.max(0, dims.width - axisBands.left - axisBands.right), height: Math.max(0, dims.height - axisBands.top - axisBands.bottom) };
            legendBands = reserveLegends(features, provisional, past, 8, plot);
        }
    }
    chart.effectiveMargins = {
        top: authorMargins.top + axisBands.top + legendBands.top,
        right: authorMargins.right + axisBands.right + legendBands.right,
        bottom: authorMargins.bottom + axisBands.bottom + legendBands.bottom,
        left: authorMargins.left + axisBands.left + legendBands.left,
    };
    // Annotations beside the plot (guides.annotate), past the legends: the widest on each side.
    /** @type {Record<string, { from: number, size: number }>} */
    const annotationBands = {};
    for (const g of allGuides) {
        const r = g && typeof g.reserve === 'function' ? g.reserve(theme, chart.hostFamily) : null;
        if (!r || !(r.side in chart.effectiveMargins)) continue;
        const was = annotationBands[r.side];
        annotationBands[r.side] = { from: 0, size: Math.max(was ? was.size : 0, r.size) };
    }
    for (const side of /** @type {const} */ (['top', 'right', 'bottom', 'left'])) {
        const band = annotationBands[side];
        if (!band) continue;
        band.from = chart.effectiveMargins[side];
        chart.effectiveMargins[side] += band.size;
    }
    chart.annotationBands = annotationBands;
    // Reserved once the left margin is known, at the width the titles are drawn at.
    const titleBands = reserveTitles(spec, theme, titleWidth(chart), chart.hostFamily);
    chart.effectiveMargins.top += titleBands.top;
    chart.effectiveMargins.bottom += titleBands.bottom;
    recomputeInner(chart, dims);
    // Reuse the provisional scale resolve in resolvePass when the inner plot size didn't move.
    /** @type {any} */ (ctx)._provisional = provisional && dims.width === provW && dims.height === provH
        ? provisional
        : null;
}

/**
 * SCALES: re-resolve the global scales from the live data, stamp the reserved keys on
 * the scale map, and settle a hierarchy. Returns whether the settle moved rows.
 * @param {PassContext} ctx
 */
export function resolvePass(ctx) {
    const { chart, features, liveSpec, dims, seedSchemaSpec, magnifies, theme, selectionPrimary, selectionList, schema, settleOwn } = ctx;
    const reused = !magnifies ? /** @type {any} */ (ctx)._provisional : null;
    /** @type {any} */ (ctx)._provisional = null;
    const view = reused
        ? { scales: reused, base: reused, magnify: null }
        : resolveView(features, chart.tables, liveSpec, dims, seedSchemaSpec, magnifies);
    chart.scales = view.scales;
    chart.baseScales = view.base;
    chart.magnify = view.magnify;
    // Reserved non-Scale keys on the scale map, shared by build() and edit ctx:
    // projection (set by resolveScales), theme, selection (first selected
    // primary row, or null), selectionAll (every selected row per table), and schema.
    for (const map of new Set([chart.scales, chart.baseScales])) {
        /** @type {any} */ (map).theme = theme;
        /** @type {any} */ (map).selection = selectionPrimary();
        /** @type {any} */ (map).selectionAll = selectionList;
        /** @type {any} */ (map).schema = schema;
    }
    warnProjectionCartesianMix(features, chart.scales);
    // Settle the hierarchy against the current scales, if this chart's pixels
    // are the ones its rows are settled in. Another chart's rows are drawn as stored.
    return settleOwn();
}
