// @ts-check
// thermometer.js — single continuous value as a vertical bar (chart twin of slider).
// Plain-chart twin: barY + probe drag + snap/clamp.

import { move } from '../edit/index.js';
import { clamp, snap } from '../constraints/index.js';
import { defineWidget } from './shared.js';
import { barWidget } from './bar.js';

/** @type {(opts?: import('../types').ThermometerOptions) => import('../types').ElicitSpec} */
export const thermometer = defineWidget('thermometer', (opts, look) => {
    const {
        question = 'Set the value',
        domain = [0, 100],
        step,
        value,
        onChange,
        width = 200,
        height = 320,
        stage
    } = opts;

    /** @type {any[]} */
    const constraints = [clamp({ min: domain[0], max: domain[1], field: 'value' })];
    if (step) constraints.push(snap({ field: 'value', step, origin: domain[0] }));

    return barWidget({
        look, id: 'thermo', opacity: 0.8, question, width, height, onChange,
        margins: { top: 40, right: 40, bottom: 36, left: 48 },
        x: 'cat', categories: ['v'], y: 'value', domain,
        data: [{ cat: 'v', value: value != null ? value : domain[0] }],
        constraints,
        edits: [move({ pick: 'probe', channels: ['y'], advance: false, guide: true, stage })],
    });
});
