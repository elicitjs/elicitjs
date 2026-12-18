// @ts-check
// guides.crosshair: rules that follow the pointer, with the value under it read
// off each axis at the plot edge.
import { labelSurface } from '../core/theme.js';
import { GUIDE_OPTIONS } from '../vocabulary.js';
import { warnUnknownGuideOptions, plainValue, resolveGuideOptions, guideLabelSize } from './shared.js';
import { measureText } from '../core/measure.js';
import { resolveFormat } from '../core/format.js';

// Read when the guide is made: which rules it draws, and the formatter (a
// function there is the formatter, not a function of the chart context).
const KEEP = ['x', 'y', 'format'];

/**
 * @param {import('../types').CrosshairGuideOptions} [options]
 *   x / y     which rules to draw (default both)
 *   readout   label each rule with the axis value under the pointer (default true)
 *   touch     show for a finger, while it is on the chart (default true)
 * The others may be functions of the chart context, read each frame.
 * @returns {import('../types').Guide}
 */
export function crosshair(options = {}) {
    warnUnknownGuideOptions('crosshair', options, GUIDE_OPTIONS.crosshair);
    const { x: onX = true, y: onY = true, format } = options;
    const fmt = format != null ? resolveFormat(format) : null;
    /** @param {any} v @returns {string} */
    const show = (v) => (v == null ? '' : fmt ? fmt(v) : plainValue(v, 100));

    return {
        views: 'state',
        type: 'crosshair',
        tracksPointer: true,
        build: (_rows, scales, width, height, ctx) => {
            const p = ctx.ui?.pointer;
            if (!p || p.x < 0 || p.y < 0 || p.x > width || p.y > height) return [];
            const {
                readout = true, stroke, strokeDash = '3 3', fontSize = guideLabelSize(ctx.theme), touch = true,
            } = resolveGuideOptions(options, ctx, KEEP);
            if (p.touch && !touch) return [];
            const rt = ctx.theme?.guide?.rule || {};
            const ink = stroke ?? rt.stroke ?? '#64748b';
            const labelFill = ctx.theme?.axis?.labelFill || '#374151';
            const bg = labelSurface(ctx.theme);
            /** @type {import('../types').FeatureNode[]} */
            const nodes = [];
            /** @param {number} cx @param {number} cy @param {string} text @param {string} anchor */
            const label = (cx, cy, text, anchor) => {
                const w = measureText(text, { fontSize }) + 6;
                const lx = anchor === 'end' ? cx - w : anchor === 'middle' ? cx - w / 2 : cx;
                // A readout sits at the plot's edge, so a clipping chart must not cut it.
                nodes.push({ type: 'rect', x: lx, y: cy - fontSize, width: w, height: fontSize + 4, fill: bg, opacity: 0.85, pointerEvents: 'none', guide: true, front: true, unclipped: true });
                nodes.push({ type: 'text', x: cx, y: cy, text, fill: labelFill, fontSize, textAnchor: anchor, pointerEvents: 'none', guide: true, unclipped: true });
            };
            if (onX) {
                nodes.push({ type: 'line', x1: p.x, x2: p.x, y1: 0, y2: height, stroke: ink, strokeDasharray: strokeDash, strokeWidth: 1, pointerEvents: 'none', guide: true });
                const sx = /** @type {any} */ (scales).x;
                if (readout && sx && typeof sx.invertValue === 'function') {
                    const anchor = p.x > width - 40 ? 'end' : p.x < 40 ? 'start' : 'middle';
                    label(p.x, height - 3, show(sx.invertValue(p.x)), anchor);
                }
            }
            if (onY) {
                nodes.push({ type: 'line', x1: 0, x2: width, y1: p.y, y2: p.y, stroke: ink, strokeDasharray: strokeDash, strokeWidth: 1, pointerEvents: 'none', guide: true });
                const sy = /** @type {any} */ (scales).y;
                if (readout && sy && typeof sy.invertValue === 'function') {
                    label(3, Math.max(fontSize, Math.min(height, p.y - 3)), show(sy.invertValue(p.y)), 'start');
                }
            }
            return nodes;
        },
    };
}
