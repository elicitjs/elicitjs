// @ts-check
// allocation.js — budget / share-of-N bars with redistribute-to-sum.
// Plain-chart twin: barY + drag + maintainSum({ strategy: 'redistribute' }) + clamp.

import { move } from '../edit/index.js';
import { clamp, maintainSum } from '../constraints/index.js';
import { defineWidget } from './shared.js';
import { barWidget } from './bar.js';

/** @type {(opts?: import('../types').AllocationOptions) => import('../types').ElicitSpec} */
export const allocation = defineWidget('allocation', (opts, look) => {
    const {
        question = '',
        options = ['A', 'B', 'C', 'D'],
        total = 100,
        value,
        onChange,
        width = 480,
        height = 280,
        stage
    } = opts;

    const equal = total / options.length;
    return barWidget({
        look, id: 'alloc', opacity: 0.75, question, width, height, onChange,
        margins: { top: 40, right: 24, bottom: 36, left: 48 },
        // The columns stay `cat` and `share`: stored answers name them.
        x: 'cat', categories: options, y: 'share', domain: [0, total],
        data: options.map((cat, i) => ({ cat, share: value && value[i] != null ? value[i] : equal })),
        constraints: [
            clamp({ min: 0, max: total, field: 'share' }),
            maintainSum({ total, field: 'share', strategy: 'redistribute' })
        ],
        edit: move({ guide: true, stage }),
    });
});
