// bar.ts: the spec `allocation`, `histogram` and `thermometer` share. One barY
// over a category and an amount, under a prompt, over the bars' tracks.

import { barY, text } from '../plot/index.ts';
import { prompt, barTracks } from './theme.ts';
import { barPaint } from './parts.ts';
import type { Constraint, Datum, Edit, ElicitSpec, Guide } from '../types.ts';

/**
 * @param o
 *   `opacity`: the bar's fill opacity in the `ring` design; `edit` goes on the
 *   `y` channel, `edits` on the mark; `guides` draw after the bars' tracks;
 *   `labels` writes each bar's value above it, with room for it under the prompt
 */
export function barWidget({ look, id, opacity, question, width, height, margins,
    x, categories, y, domain, data, constraints, onChange, edit, edits, guides = [], labels }: { look: ReturnType<typeof import('./shared.ts').widgetLook>, id: string, opacity: number,
  question: string, width: number, height: number,
  margins: { top: number, right: number, bottom: number, left: number },
  x: string, categories: any[], y: string, domain: [number, number], data: Datum[],
  constraints: Constraint[], onChange: any,
  edit?: Edit, edits?: Edit[],
  guides?: Guide[], labels?: { format: (v: any) => string } }): ElicitSpec {
    const { t } = look;
    // A full bar's value sits above the plot, so the prompt moves up by a line.
    const room = labels ? t.labelSize + 6 : 0;
    return {
        width,
        height,
        theme: look.theme,
        margins: room ? { ...margins, top: margins.top + room } : margins,
        schema: {
            [x]: { type: 'categorical', domain: categories },
            [y]: { type: 'quantitative', domain }
        },
        data,
        constraints,
        onChange,
        guides: [prompt(question, room ? { y: -18 - room } : {}), barTracks(), ...guides],
        marks: [
            barY({
                id,
                ...barPaint(look.t, look.design, opacity),
                channels: {
                    x: { field: x },
                    y: edit ? { field: y, edit } : { field: y }
                },
                ...(edits ? { edits } : {})
            }),
            // Each bar's value, above the bar. It reads the same rows, so it follows a drag.
            ...(labels ? [text({
                id: `${id}/label`,
                fontSize: t.labelSize,
                fill: t.label,
                lineAnchor: 'bottom',
                dy: -4,
                format: labels.format,
                channels: { x: { field: x }, y: { field: y }, text: { field: y } },
            })] : [])
        ]
    };
}
