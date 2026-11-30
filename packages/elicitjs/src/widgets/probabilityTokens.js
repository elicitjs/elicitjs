// @ts-check
// probabilityTokens.js: discrete probability mass via stacked tokens.
// Plain-chart twin: dotStack + probe-create/remove + count.

import { dotStackY } from '../plot/index.js';
import { create, remove, when } from '../edit/index.js';
import { count } from '../constraints/index.js';
import { prompt } from './theme.js';
import { widgetLook, warnUnknownWidgetOptions } from './shared.js';

/**
 * @param {import('../types').ProbabilityTokensOptions} [opts]
 * @returns {import('../types').ElicitSpec}
 */
export function probabilityTokens(opts = {}) {
    warnUnknownWidgetOptions('probabilityTokens', opts);
    const {
        question = 'Place tokens to express probability',
        bins = ['Low', 'Med', 'High'],
        maxTokens = 20,
        onChange,
        width = 420,
        height = 300,
        stage,
        theme
    } = opts;
    const look = widgetLook(theme);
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
}
