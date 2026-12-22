// probabilityTokens.ts: discrete probability mass via stacked tokens.
// Plain-chart twin: dotStack + probe-create/remove + count.

import { dotStackY } from '../plot/index.ts';
import { create, remove, when } from '../edit/index.ts';
import { count } from '../constraints/index.ts';
import { prompt } from './theme.ts';
import { defineWidget } from './shared.ts';
import type { ElicitSpec, ProbabilityTokensOptions } from '../types.ts';

export const probabilityTokens: (opts?: ProbabilityTokensOptions) => ElicitSpec = defineWidget('probabilityTokens', (opts, look) => {
    const {
        question = '',
        bins = ['Low', 'Med', 'High'],
        maxTokens = 20,
        onChange,
        width = 420,
        height = 300,
        stage
    } = opts;
    const { t } = look;

    return {
        width,
        height,
        theme: look.theme,
        margins: { top: 40, right: 24, bottom: 36, left: 40 },
        schema: {
            bin: { type: 'categorical', domain: bins }
        },
        data: [],
        constraints: [count({ max: maxTokens, strategy: 'reject' })],
        onChange,
        guides: [prompt(question)],
        marks: [
            dotStackY({
                id: 'tokens',
                fill: t.accent,
                channels: {
                    x: { field: 'bin' }
                },
                edits: [
                    // A tentative token: the ghost shows where it would drop; a click
                    // (or drag-release) commits. Alt-click removes an existing one.
                    create({ pick: 'probe', channels: ['x'], advance: false, when: when.noAlt, stage }),
                    remove({ pick: 'direct', when: when.alt, stage })
                ]
            })
        ]
    };
});
