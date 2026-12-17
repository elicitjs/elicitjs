// @ts-check
// flowchart.js: steps, decisions and the links between them.
// Plain-chart twin: a network of steps drawn by three marks picked by `kind`
// (a pill for a terminal, a box for a step, a diamond for a decision), and a
// links table drawn at right angles. `layout.network.layered` places a step
// that has no position. Its UI preset is `flowchart.ui(chart)`.

import { move, create, remove, editText, network } from '../edit/index.js';
import { composite, sticker, shape, text, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { addBar, ADD_BAR } from './addBar.js';
import { DIAGRAM } from './palette.js';

const KINDS = ['terminal', 'step', 'decision'];
const is = (/** @type {string} */ kind) => (/** @type {any} */ d) => d.kind === kind;
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** How many ranks the longest path down the links runs through. */
function depth(/** @type {string[]} */ ids, /** @type {{ source: string, target: string }[]} */ links) {
    /** @type {Map<string, number>} */
    const rank = new Map(ids.map((id) => [id, 0]));
    // Longest path, relaxed at most once per step, so a cycle ends.
    for (let pass = 0; pass < ids.length; pass++) {
        let moved = false;
        for (const l of links) {
            const r = (rank.get(l.source) ?? 0) + 1;
            if (rank.has(l.target) && r > (rank.get(l.target) ?? 0) && r < ids.length) { rank.set(l.target, r); moved = true; }
        }
        if (!moved) break;
    }
    return Math.max(0, ...rank.values()) + 1;
}

/** @type {(opts?: import('../types').FlowchartOptions) => import('../types').ElicitSpec} */
const build = defineWidget('flowchart', (opts, look) => {
    const {
        question = '',
        steps = [],
        links = [],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    const given = steps.map((s) => (typeof s === 'string' ? { label: s } : s));
    const ids = uniqueIds(given.map((s, i) => (s.id != null ? String(s.id) : slug(String(s.label ?? '')) || `step-${i + 1}`)));
    const rows = given.map((s, i) => ({
        id: ids[i],
        label: String(s.label ?? ''),
        kind: KINDS.includes(/** @type {any} */ (s.kind)) ? s.kind : 'step',
        x: s.x ?? null,
        y: s.y ?? null,
    }));
    const flows = links.map((l) => ({ source: String(l.source), target: String(l.target), label: l.label ?? '' }));

    // The bottom margin holds the preset's Add buttons.
    const margins = { ...boardMargins(), bottom: ADD_BAR };
    const H = height ?? Math.max(360, Math.min(1100, 48 + depth(ids, flows) * 92)) + margins.top + margins.bottom;

    return {
        width,
        height: H,
        margins,
        theme: look.theme,
        axes: false,
        onChange,
        schema: {
            structure: 'network',
            tables: {
                steps: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: KINDS },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                },
                links: {
                    role: 'links',
                    directed: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        label: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { steps: rows, links: flows },
        // A step with no x and y is placed by the links; one you move stays.
        layout: [layout.network.layered({ table: 'links', direction: 'down', gap: 28, rankGap: 44 })],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A link: right angles round the steps, a label on each branch.
            link({
                id: 'link',
                table: 'links',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: 11,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // Start and end: a pill.
            sticker({
                id: 'terminal',
                where: is('terminal'),
                fill: t.tint,
                stroke: t.accent,
                strokeWidth: DIAGRAM.borderWidth,
                fontSize: 12,
                padding: 10,
                cornerRadius: 18,
                minWidth: 120,
                edits: [
                    editText(),
                    create({ name: 'addTerminal', gesture: 'commit', defaults: { label: 'End', kind: 'terminal' } }),
                    remove({ name: 'removeTerminal', gesture: 'commit' }),
                ],
                channels: {
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    text: { field: 'label' },
                    ports: { value: true, edit: network.connect({ name: 'linkTerminal', table: 'links', defaults: { label: '' } }) },
                },
            }),
            // A step: a box you type in.
            sticker({
                id: 'step',
                where: is('step'),
                fill: t.surface,
                stroke: t.stroke,
                strokeWidth: DIAGRAM.borderWidth,
                fontSize: 12,
                padding: 10,
                cornerRadius: DIAGRAM.cardRadius,
                minWidth: 140,
                maxWidth: 160,
                edits: [
                    editText({ multiline: true }),
                    create({ name: 'addStep', gesture: 'commit', defaults: { label: 'New step', kind: 'step' } }),
                    remove({ name: 'removeStep', gesture: 'commit' }),
                ],
                channels: {
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    text: { field: 'label' },
                    ports: { value: true, edit: network.connect({ name: 'link', table: 'links', defaults: { label: '' } }) },
                },
            }),
            // A decision: a diamond with its question inside. Links meet its points.
            composite({
                id: 'decision',
                where: is('decision'),
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    shape({
                        symbol: 'M -1 0 L 0 -0.55 L 1 0 L 0 0.55 Z',
                        size: 64,
                        fill: t.soft,
                        stroke: t.accent,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            editText(),
                            create({ name: 'addDecision', gesture: 'commit', defaults: { label: 'Yes or no?', kind: 'decision' } }),
                            remove({ name: 'removeDecision', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x', edit: drag },
                            text: { field: 'label' },
                            ports: { value: true, edit: network.connect({ name: 'linkDecision', table: 'links', defaults: { label: 'yes' } }) },
                        },
                    }),
                    text({ fontSize: 12, fill: t.question, channels: { text: { field: 'label' } } }),
                ],
            }),
        ],
    };
});

/**
 * The flowchart's controls: buttons under the chart add a step, a decision or an
 * end, + at a step's side adds a linked step, icons on a
 * link reverse or remove it, and a right-click menu adds a step, a decision or
 * an end.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function flowchartUi(chart) {
    return [
        addBar(chart, {
            table: 'steps', label: 'Add', size: { width: 120, height: 40 },
            items: [{ label: 'Add a step', edit: 'addStep' }, { label: 'Add a decision', edit: 'addDecision' }, { label: 'Add an end', edit: 'addTerminal' }],
        }),
        ui.network({ edits: { connect: 'link', create: 'addStep', remove: 'removeStep' }, menu: false }),
        ui.contextMenu({
            items: [
                { edit: 'addStep', label: 'Add a step' },
                { edit: 'addDecision', label: 'Add a decision' },
                { edit: 'addTerminal', label: 'Add an end' },
                { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                { edit: 'unlink', label: 'Remove link' },
                { edit: 'removeStep', label: 'Remove step' },
                { edit: 'removeDecision', label: 'Remove decision' },
                { edit: 'removeTerminal', label: 'Remove end' },
            ],
        }),
    ];
}

export const flowchart = Object.assign(build, { ui: flowchartUi });
