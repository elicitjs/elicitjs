// @ts-check
// swimlanes.js: a cross-functional flowchart. Steps sit in the lane of the team
// that does them, and flows run from step to step, across lanes at a handoff.
// Plain-chart twin: a network whose steps name their `lane`, a categorical field
// on a band scale, so a step sits on its lane and a drag across a line hands it
// to that lane. The lanes are the field's domain: the axis names them and lets a
// person add, rename and remove lanes (`edit.scale.categories`). Where a step sits
// along the flow is `x` (lanes across) or `y` (lanes down). The widget places the
// seed by the flows; a guide draws the bands. Its UI preset is `swimlanes.ui(chart)`.

import { move, create, remove, editText, network, scale as scaleEdits } from '../edit/index.js';
import { spacing } from '../constraints/index.js';
import { composite, sticker, shape, text, link } from '../plot/index.js';
import { axis } from '../elements/index.js';
import { custom } from '../guides/custom.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, slug, uniqueIds } from './shared.js';
import { COLORS, DIAGRAM, colorName, colorChannels, colorPaint, tintsFor, inkChannel } from './palette.js';

const KINDS = ['step', 'decision', 'terminal'];
const is = (/** @type {string} */ kind) => (/** @type {any} */ d) => d.kind === kind;

/** A step's box, and the room between two steps along the flow, in px. */
const STEP = { padding: 9, minWidth: 96, maxWidth: 120, fontSize: 11 };
const ALONG = 148;
/** A lane's least depth, across the flow, in px. */
const LANE = 92;
/** A decision's half width. */
const DIAMOND = 46;
const LABEL_SIZE = 10;

/** How many flows deep each step is, from the steps nothing flows into. */
function ranks(/** @type {string[]} */ ids, /** @type {{ source: string, target: string }[]} */ flows) {
    /** @type {Map<string, number>} */
    const rank = new Map(ids.map((id) => [id, 0]));
    // Longest path, relaxed at most once per step, so a cycle ends.
    for (let pass = 0; pass < ids.length; pass++) {
        let moved = false;
        for (const f of flows) {
            if (!rank.has(f.source) || !rank.has(f.target) || f.source === f.target) continue;
            const r = /** @type {number} */ (rank.get(f.source)) + 1;
            if (r > /** @type {number} */ (rank.get(f.target)) && r < ids.length) { rank.set(f.target, r); moved = true; }
        }
        if (!moved) break;
    }
    return rank;
}

/** @type {(opts?: import('../types').SwimlanesOptions) => import('../types').ElicitSpec} */
const build = defineWidget('swimlanes', (opts, look) => {
    const {
        question = '',
        lanes = [],
        steps = [],
        links = [],
        direction = 'right',
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;
    const table = tintsFor(t);
    const across = direction !== 'down';

    // The lanes: as given, then any a step names that is not among them.
    /** @type {Map<string, string>} */
    const laneColor = new Map();
    for (const l of lanes) {
        const name = typeof l === 'string' ? l : String(l?.name ?? '');
        if (!name || laneColor.has(name)) continue;
        laneColor.set(name, typeof l === 'string' ? 'none' : colorName(l.color));
    }
    const given = steps.map((s) => (typeof s === 'string' ? { label: s } : (s || {})));
    for (const s of given) if (s.lane != null && !laneColor.has(String(s.lane))) laneColor.set(String(s.lane), 'none');
    if (!laneColor.size) laneColor.set('Lane 1', 'none');
    const names = [...laneColor.keys()];

    const ids = uniqueIds(given.map((s, i) => (s.id != null ? String(s.id) : slug(String(s.label ?? '')) || `step-${i + 1}`)));
    const flows = links.map((l) => ({ source: String(l.source), target: String(l.target), label: l.label == null ? '' : String(l.label) }));

    // Where each step goes along the flow: its rank, with steps of one lane and
    // one rank side by side.
    const rank = ranks(ids, flows);
    /** @type {Map<string, number>} */
    const slot = new Map();
    /** @type {number[]} */
    const at = ids.map((id, i) => {
        const lane = String(given[i].lane ?? names[0]);
        let r = /** @type {number} */ (rank.get(id));
        while (slot.has(`${lane}\u0000${r}`)) r += 1;
        slot.set(`${lane}\u0000${r}`, 1);
        return r;
    });
    const count = Math.max(1, ...at.map((r) => r + 1));

    const labelW = Math.max(60, ...names.map((n) => measureText(n, { fontSize: 12, fontWeight: 600 })));
    const PROMPT = 34;
    const margins = across
        ? { top: PROMPT, right: 16, bottom: 16, left: Math.min(190, Math.ceil(labelW) + 50) }
        : { top: PROMPT + 30, right: 16, bottom: 16, left: 16 };
    const alongPx = count * ALONG;
    const W = width ?? Math.max(600, (across ? alongPx : names.length * 150) + margins.left + margins.right);
    const H = height ?? (across ? names.length * LANE : Math.max(300, alongPx)) + margins.top + margins.bottom;
    const plotAlong = across ? W - margins.left - margins.right : H - margins.top - margins.bottom;
    // Each rank's centre along the flow, 0 to 100; down the page, the first rank on top.
    const pos = (/** @type {number} */ r) => {
        const v = Math.round(((r + 0.5) / count) * 1000) / 10;
        return across ? v : Math.round((100 - v) * 10) / 10;
    };
    const along = across ? 'x' : 'y';
    const rows = given.map((s, i) => ({
        id: ids[i],
        label: String(s.label ?? ''),
        kind: KINDS.includes(/** @type {any} */ (s.kind)) ? s.kind : 'step',
        lane: String(s.lane ?? names[0]),
        [along]: s[along] ?? pos(at[i]),
        color: colorName(s.color),
    }));

    const tone = colorChannels({ fill: t.surface, stroke: t.stroke }, t);
    const terminal = colorPaint({ fill: t.tint, stroke: t.accent }, t);
    const decision = colorPaint({ fill: t.soft, stroke: t.accent }, t);
    const decisionInk = inkChannel(t.question, t, 'ink');
    const drag = move({ channels: ['x', 'y'], mode: 'relative' });
    const laneChannel = across
        ? { y: { field: 'lane', scale: { padding: 0, reverse: true } } }
        : { x: { field: 'lane', scale: { padding: 0 } } };
    const alongChannel = { [along]: { field: along } };
    const port = (/** @type {string} */ name, /** @type {string} */ label) => network.connect({ name, table: 'flows', defaults: { label } });

    // Steps of one lane keep a step apart along the flow, in the units of `x` or `y`.
    const apart = Math.round(((STEP.maxWidth + 20) / plotAlong) * 1000) / 10;

    /** The lanes: a band for each, tinted by its colour or every other one, with a line between. */
    const bands = custom((/** @type {any} */ { scales, width: w, height: h }) => {
        const s = scales[across ? 'y' : 'x'];
        if (!s || typeof s.bandwidth !== 'function') return [];
        const bw = s.bandwidth();
        /** @type {any[]} */
        const out = [];
        s.domain().forEach((/** @type {string} */ name, /** @type {number} */ k) => {
            const c = s.encode(name) - bw / 2;
            const tint = table[/** @type {keyof typeof table} */ (laneColor.get(name))];
            const fill = tint ? tint.fill : (k % 2 ? t.cellFill : 'none');
            // The header runs out into the margin the lane names sit in.
            const head = across ? margins.left - 6 : 30;
            if (across) {
                out.push({ type: 'rect', x: -head, y: c, width: w + head, height: bw, fill, fillOpacity: tint ? 0.45 : 1, stroke: 'none', background: true });
                if (k) out.push({ type: 'line', x1: -head, x2: w, y1: c, y2: c, stroke: t.stroke, strokeWidth: 1, background: true });
            } else {
                out.push({ type: 'rect', x: c, y: -head, width: bw, height: h + head, fill, fillOpacity: tint ? 0.45 : 1, stroke: 'none', background: true });
                if (k) out.push({ type: 'line', x1: c, x2: c, y1: -head, y2: h, stroke: t.stroke, strokeWidth: 1, background: true });
            }
        });
        // The frame round the whole pool.
        const head = across ? margins.left - 6 : 30;
        out.push(across
            ? { type: 'rect', x: -head, y: 0, width: w + head, height: h, fill: 'none', stroke: t.stroke, strokeWidth: 1, rx: 6 }
            : { type: 'rect', x: 0, y: -head, width: w, height: h + head, fill: 'none', stroke: t.stroke, strokeWidth: 1, rx: 6 });
        // The header's edge.
        out.push(across
            ? { type: 'line', x1: 0, x2: 0, y1: 0, y2: h, stroke: t.stroke, strokeWidth: 1 }
            : { type: 'line', x1: 0, x2: w, y1: 0, y2: 0, stroke: t.stroke, strokeWidth: 1 });
        return out;
    });

    return {
        width: W,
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
                        // Who does the step. The lanes are this column's domain, the first on top (or on the left).
                        lane: { type: 'categorical', domain: names },
                        [along]: { type: 'quantitative', domain: [0, 100] },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                    },
                },
                flows: {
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
        data: { steps: rows, flows },
        constraints: [spacing({ table: 'steps', field: along, min: apart, series: 'lane' })],
        guides: [
            ...(question ? [prompt(question, { y: -18 - (across ? 0 : 30) })] : []),
            bands,
        ],
        marks: [
            // The lanes' names: double-click one to rename it, × removes it and its
            // steps, ＋ adds a lane.
            axis({
                channel: across ? 'y' : 'x',
                anchor: across ? 'left' : 'top',
                line: false,
                tickSize: 0,
                tickPadding: 12,
                fontSize: 12,
                fontWeight: 600,
                fill: t.question,
                edit: scaleEdits.categories(),
            }),
            // A flow: right angles round the steps, a label on a branch.
            link({
                id: 'flow',
                table: 'flows',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: LABEL_SIZE,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // A step: a box you type in.
            sticker({
                id: 'step',
                where: is('step'),
                ...STEP,
                cornerRadius: DIAGRAM.cardRadius,
                strokeWidth: DIAGRAM.borderWidth,
                edits: [
                    drag,
                    editText({ multiline: true }),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    // A step made at a point takes the lane under it.
                    create({ name: 'addStep', gesture: 'commit', defaults: { label: 'New step', kind: 'step', color: 'none' } }),
                    remove({ name: 'removeStep', gesture: 'commit' }),
                ],
                channels: {
                    ...tone,
                    ...alongChannel,
                    ...laneChannel,
                    text: { field: 'label' },
                    ports: { value: true, edit: port('link', '') },
                },
            }),
            // A start or an end: a pill.
            sticker({
                id: 'terminal',
                where: is('terminal'),
                ...STEP,
                minWidth: 88,
                cornerRadius: 16,
                strokeWidth: DIAGRAM.borderWidth,
                edits: [
                    drag,
                    editText(),
                    create({ name: 'addTerminal', gesture: 'commit', defaults: { label: 'End', kind: 'terminal', color: 'none' } }),
                    remove({ name: 'removeTerminal', gesture: 'commit' }),
                ],
                channels: {
                    ...terminal,
                    ...alongChannel,
                    ...laneChannel,
                    text: { field: 'label' },
                    ports: { value: true, edit: port('linkTerminal', '') },
                },
            }),
            // A decision: a diamond with its question inside.
            composite({
                id: 'decision',
                where: is('decision'),
                channels: { ...alongChannel, ...laneChannel },
                parts: [
                    shape({
                        symbol: 'M -1 0 L 0 -0.62 L 1 0 L 0 0.62 Z',
                        size: DIAMOND,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            drag,
                            editText(),
                            create({ name: 'addDecision', gesture: 'commit', defaults: { label: 'Yes or no?', kind: 'decision', color: 'none' } }),
                            remove({ name: 'removeDecision', gesture: 'commit' }),
                        ],
                        channels: {
                            ...decision,
                            text: { field: 'label' },
                            ports: { value: true, edit: port('linkDecision', 'yes') },
                        },
                    }),
                    text({ fontSize: STEP.fontSize, wrap: DIAMOND * 1.2, channels: { text: { field: 'label' }, fill: decisionInk } }),
                ],
            }),
        ],
    };
});

/**
 * The swimlanes' controls: + at a step's side adds a linked step, icons on a
 * flow reverse or remove it, and a right-click menu adds a step, a decision or
 * an end where you clicked, in the lane under the pointer.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function swimlanesUi(chart) {
    const here = (/** @type {string} */ edit) => (/** @type {{ point: { x: number, y: number } }} */ { point }) => chart.control(edit).emit({ type: 'commit', ...point });
    return [
        ui.network({ edits: { connect: 'link', create: 'addStep', remove: 'removeStep' }, menu: false }),
        ui.contextMenu({
            items: [
                { label: 'Add a step here', icon: 'plus', on: 'plane', onSelect: here('addStep') },
                { label: 'Add a decision here', on: 'plane', onSelect: here('addDecision') },
                { label: 'Add an end here', on: 'plane', onSelect: here('addTerminal') },
                { channel: 'fill', mark: 'step', label: 'Colour' },
                { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                { edit: 'unlink', label: 'Remove flow' },
                { edit: 'removeStep', label: 'Remove step' },
                { edit: 'removeDecision', label: 'Remove decision' },
                { edit: 'removeTerminal', label: 'Remove end' },
            ],
        }),
    ];
}

export const swimlanes = Object.assign(build, { ui: swimlanesUi });
