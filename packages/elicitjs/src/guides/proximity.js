// @ts-check
import { GUIDE_OPTIONS } from '../vocabulary.js';
// guides.proximity: the dashed ring at the pointer showing how far a named
// mark's proximity pick reaches.
//
//   guides.proximity({ mark: "my-mark" })
//
// The edit-owned form, `move({ pick: 'nearest', guide: { catchment: true } })`,
// needs no feature id. The snapped mark's highlight is the `hovered` effect.
import { DEFAULT_CATCHMENT } from '../core/effects.js';
import { warnUnknownGuideOptions, resolveGuideOptions } from './shared.js';
import { warn } from '../core/dev.js';
import { catchmentRing } from '../edit/guide.js';
import { featureSessions } from '../edit/drivers/index.js';

// `mark` is read when the guide is made: it says which mark's catchment it is.
const KEEP = ['mark'];

/**
 * Paint options use the `guides.*` names (`stroke` / `strokeDash` / `strokeWidth`),
 * mapped onto the theme's catchment part. They may be functions of the chart
 * context, read each frame.
 * @param {import('../types').ProximityGuideOptions} [options]
 * @returns {import('../types').Guide}
 */
export function proximity(options = {}) {
    warnUnknownGuideOptions('proximity', options, GUIDE_OPTIONS.proximity);
    const { mark } = options;
    if (mark == null) {
        warn(
            'missing-option', 'proximity:mark',
            'guides.proximity() needs `mark`: the id of the mark whose proximity ' +
            'catchment it draws (guides.proximity({ mark: "line" }) beside ' +
            'lineY({ id: "line", … })). Without one it draws nothing.', { at: 'mark' }
        );
    }

    return {
        views: 'state',
        type: 'proximity',
        build: (_rows, _scales, _w, _h, ctx) => {
            const info = mark != null
                ? featureSessions(ctx.ui, mark).find((s) => s.px != null && s.py != null && s.threshold != null) || null
                : null;
            if (!info) return [];
            const { stroke, strokeDash: strokeDasharray, strokeWidth, opacity } = resolveGuideOptions(options, ctx, KEEP);
            // The theme's catchment, as an edit's own ring takes it (edit/guide.js):
            // the constraint colour, then the `guide.catchment` part.
            const theme = ctx.theme || {};
            const tone = theme.constraint && theme.constraint.color;
            return catchmentRing(info, {
                ...DEFAULT_CATCHMENT,
                ...(tone ? { color: tone } : {}),
                ...((theme.guide && theme.guide.catchment) || {}),
                ...(stroke !== undefined ? { color: stroke } : {}),
                ...(strokeDasharray !== undefined ? { dash: strokeDasharray } : {}),
                ...(strokeWidth !== undefined ? { width: strokeWidth } : {}),
                ...(opacity !== undefined ? { opacity } : {}),
            });
        }
    };
}
