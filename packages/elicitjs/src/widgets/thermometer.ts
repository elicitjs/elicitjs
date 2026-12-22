// thermometer.ts — single continuous value as a vertical bar (chart twin of slider).
// Plain-chart twin: barY + probe drag + snap/clamp.

import { move } from '../edit/index.ts';
import { clamp, snap } from '../constraints/index.ts';
import { defineWidget } from './shared.ts';
import { barWidget } from './bar.ts';
import type { Constraint, ElicitSpec, ThermometerOptions } from '../types.ts';

export const thermometer: (opts?: ThermometerOptions) => ElicitSpec = defineWidget('thermometer', (opts, look) => {
    const {
        question = '',
        domain = [0, 100],
        step,
        value,
        onChange,
        width = 200,
        height = 320,
        stage
    } = opts;

    const constraints: Constraint[] = [clamp({ min: domain[0], max: domain[1], field: 'value' })];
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
