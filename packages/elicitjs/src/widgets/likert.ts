// likert.ts: a Likert scale. One answer on an ordered row of options.
// Plain-chart twin: a mark + create({ pick: 'probe' }) + count({ max: 1 }).

import { create } from '../edit/index.ts';
import { count } from '../constraints/index.ts';
import { options as optionsGuide, prompt } from './theme.ts';
import { defineWidget, tileLayout } from './shared.ts';
import { answerMark } from './parts.ts';
import type { ElicitSpec, LikertOptions } from '../types.ts';

export const likert: (opts?: LikertOptions) => ElicitSpec = defineWidget('likert', (opts, look) => {
    const {
        question = '',
        options = [],
        value,
        onChange,
        width = 560,
        height,
        stage
    } = opts;
    const { t, design } = look;

    // Options that tile the plot size it; rings sit on its centre line.
    const tiled = design.tiles ? tileLayout({ count: options.length, layout: 'row', t, width, height }) : null;
    const total = tiled ? tiled.height : (height != null ? height : 130);
    const margins = tiled ? tiled.margins : { top: 34, right: 60, bottom: 44, left: 60 };

    return {
        width,
        height: total,
        theme: look.theme,
        margins,
        schema: { choice: { type: 'ordinal', domain: options } },
        scales: { x: tiled ? tiled.scale : { type: 'band' } },
        data: value != null ? [{ choice: value }] : [],
        constraints: [count({ max: 1, strategy: 'replace' })],
        onChange,
        axes: false,
        guides: [prompt(question, tiled ? { y: tiled.promptY } : {}), optionsGuide()],
        marks: [
            answerMark({
                id: 'likert', t, design, layout: 'row', control: 'radio',
                cell: tiled ? tiled.cell : { width: 0, height: total - margins.top - margins.bottom },
                channels: { x: { field: 'choice' } },
                edits: [create({ pick: 'probe', channels: ['x'], advance: false, stage })],
            })
        ]
    };
});
