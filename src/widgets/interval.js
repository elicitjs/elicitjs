// @ts-check
// interval.js: an uncertainty interval (mean + lo/hi caps) as a composite glyph.
// Plain-chart twin: an inert whisker + point + ticks, each handle a move(),
// coupled by follow, ordering, clamp and (optionally) symmetric constraints.

import { composite, point, ruleY, tick } from '../plot/index.js';
import { move } from '../edit/index.js';
import { clamp, ordering, follow, symmetric } from '../constraints/index.js';
import { prompt } from './theme.js';
import { widgetLook } from './shared.js';

/**
 * `follow` moves the interval with its mean, `ordering` keeps lo ≤ mean ≤ hi, and
 * `symmetric: true` mirrors one end's drag about the mean.
 * @param {import('../types').WidgetOptions & { category?: string, mean?: number, lo?: number, hi?: number,
 *   domain?: [number, number], symmetric?: boolean }} [opts]
 * @returns {import('../types').ElicitSpec}
 */
export function interval(opts = {}) {
    const {
        question = 'Set your interval',
        category = 'estimate',
        domain = [0, 100],
        symmetric: mirrored = false,
        onChange,
        width = 360,
        height = 280,
        stage,
        theme
    } = opts;
    const look = widgetLook(theme);
    const { t } = look;
    // The starting interval sits inside the domain: 50, 30 and 70 on [0, 100].
    const span = domain[1] - domain[0];
    const {
        mean = domain[0] + 0.5 * span,
        lo = domain[0] + 0.3 * span,
        hi = domain[0] + 0.7 * span,
    } = opts;

    return {
        width,
        height,
        theme: look.theme,
        margins: { top: 40, right: 24, bottom: 36, left: 48 },
        schema: {
            cat: { type: 'categorical', domain: [category] },
            mean: { type: 'quantitative', domain },
            lo: { type: 'quantitative', domain },
            hi: { type: 'quantitative', domain }
        },
        data: [{ cat: category, mean, lo, hi }],
        constraints: [
            follow({ field: ['lo', 'hi'], lead: 'mean' }),
            ...(mirrored ? [symmetric({ field: ['lo', 'hi'], about: 'mean' })] : []),
            ordering({ field: ['lo', 'mean', 'hi'] }),
            clamp({ min: domain[0], max: domain[1], field: ['lo', 'mean', 'hi'] }),
        ],
        onChange,
        guides: [prompt(question)],
        marks: [
            composite({
                id: 'ci',
                parts: [
                    // Inert whisker: no edit, so it never swallows a handle's drag.
                    ruleY({
                        stroke: t.accent,
                        strokeWidth: 2,
                        channels: {
                            x: { field: 'cat' },
                            y1: { field: 'lo' },
                            y2: { field: 'hi' }
                        }
                    }),
                    point({
                        size: t.radius - 2,
                        fill: t.accent,
                        channels: {
                            x: { field: 'cat' },
                            y: { field: 'mean', edit: move({ stage, guide: true }) }
                        }
                    }),
                    tick({
                        stroke: t.accent,
                        strokeWidth: 2,
                        channels: {
                            x: { field: 'cat' },
                            y: { field: 'lo', edit: move({ stage }) }
                        }
                    }),
                    tick({
                        stroke: t.accent,
                        strokeWidth: 2,
                        channels: {
                            x: { field: 'cat' },
                            y: { field: 'hi', edit: move({ stage }) }
                        }
                    })
                ]
            })
        ]
    };
}

