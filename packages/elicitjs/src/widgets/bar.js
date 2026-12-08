// @ts-check
// bar.js: the spec `allocation`, `histogram` and `thermometer` share. One barY
// over a category and an amount, under a prompt, over the bars' tracks.

import { barY } from '../plot/index.js';
import { prompt, barTracks } from './theme.js';
import { barPaint } from './parts.js';

/**
 * @param {{ look: ReturnType<typeof import('./shared.js').widgetLook>, id: string, opacity: number,
 *   question: string, width: number, height: number,
 *   margins: { top: number, right: number, bottom: number, left: number },
 *   x: string, categories: any[], y: string, domain: [number, number], data: any[],
 *   constraints: import('../types').Constraint[], onChange: any,
 *   edit?: import('../types').Edit, edits?: import('../types').Edit[] }} o
 *   `opacity`: the bar's fill opacity in the `ring` design; `edit` goes on the
 *   `y` channel, `edits` on the mark
 * @returns {import('../types').ElicitSpec}
 */
export function barWidget({ look, id, opacity, question, width, height, margins,
    x, categories, y, domain, data, constraints, onChange, edit, edits }) {
    return {
        width,
        height,
        theme: look.theme,
        margins,
        schema: {
            [x]: { type: 'categorical', domain: categories },
            [y]: { type: 'quantitative', domain }
        },
        data,
        constraints,
        onChange,
        guides: [prompt(question), barTracks()],
        marks: [
            barY({
                id,
                ...barPaint(look.t, look.design, opacity),
                channels: {
                    x: { field: x },
                    y: edit ? { field: y, edit } : { field: y }
                },
                ...(edits ? { edits } : {})
            })
        ]
    };
}
