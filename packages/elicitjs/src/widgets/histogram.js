// @ts-check
// histogram.js — frequency beliefs via editable rect/bar bins.
// Plain-chart twin: barY or rectY + drag + create into bins.

import { move } from '../edit/index.js';
import { clamp } from '../constraints/index.js';
import { defineWidget } from './shared.js';
import { barWidget } from './bar.js';

/** @type {(opts?: import('../types').HistogramOptions) => import('../types').ElicitSpec} */
export const histogram = defineWidget('histogram', (opts, look) => {
    const {
        question = 'How often?',
        bins = ['0-1', '1-2', '2-3', '3-4', '4+'],
        domain = [0, 40],
        value,
        onChange,
        width = 480,
        height = 280,
        stage
    } = opts;

    return barWidget({
        look, id: 'hist', opacity: 0.7, question, width, height, onChange,
        margins: { top: 40, right: 24, bottom: 40, left: 40 },
        x: 'bin', categories: bins, y: 'n', domain,
        data: bins.map((bin, i) => ({ bin, n: value && value[i] != null ? value[i] : domain[0] })),
        constraints: [clamp({ min: domain[0], max: domain[1], field: 'n' })],
        edit: move({ guide: true, stage }),
    });
});
