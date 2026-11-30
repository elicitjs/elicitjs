// @ts-check
// histogram.js — frequency beliefs via editable rect/bar bins.
// Plain-chart twin: barY or rectY + drag + create into bins.

import { barY } from '../plot/index.js';
import { move } from '../edit/index.js';
import { clamp } from '../constraints/index.js';
import { prompt, barTracks } from './theme.js';
import { widgetLook, warnUnknownWidgetOptions } from './shared.js';
import { barPaint } from './parts.js';

/**
 * @param {import('../types').HistogramOptions} [opts]
 * @returns {import('../types').ElicitSpec}
 */
export function histogram(opts = {}) {
    warnUnknownWidgetOptions('histogram', opts);
    const {
        question = 'How often?',
        bins = ['0-1', '1-2', '2-3', '3-4', '4+'],
        domain = [0, 40],
        value,
        onChange,
        width = 480,
        height = 280,
        stage,
        theme
    } = opts;
    const look = widgetLook(theme);
    const { t, design } = look;

    const data = bins.map((bin, i) => ({
        bin,
        n: value && value[i] != null ? value[i] : domain[0]
    }));

    return {
        width,
        height,
        theme: look.theme,
        margins: { top: 40, right: 24, bottom: 40, left: 40 },
        schema: {
            bin: { type: 'categorical', domain: bins },
            n: { type: 'quantitative', domain }
        },
        data,
        constraints: [clamp({ min: domain[0], max: domain[1], field: 'n' })],
        onChange,
        guides: [prompt(question), barTracks()],
        marks: [
            barY({
                id: 'hist',
                ...barPaint(t, design, 0.7),
                channels: {
                    x: { field: 'bin' },
                    y: { field: 'n', edit: move({ guide: true, stage }) }
                }
            })
        ]
    };
}
