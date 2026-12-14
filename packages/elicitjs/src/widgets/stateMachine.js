// @ts-check
// stateMachine.js: states, and the events that move a machine from one to another.
// Plain-chart twin: a network whose nodes are states (`kind` state, composite,
// initial, final or choice), a nesting table that puts a state in its composite,
// and a directed transitions table that allows self-loops. A composite is a box
// that fits the states inside it. The seed is placed from the inside out
// (`placeCompound`); a state added later is placed by `layout.network.layered`.
// Its UI preset is `stateMachine.ui(chart)`.

import { move, create, remove, editText, hierarchy, network } from '../edit/index.js';
import { contain } from '../constraints/index.js';
import { composite, rect, sticker, text, point, shape, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { noteBox, measureText } from '../core/measure.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { placeFitting, toData } from './place.js';
import { COLORS, DIAGRAM, colorName, colorChannels, colorPaint, inkChannel } from './palette.js';

const KINDS = ['state', 'composite', 'initial', 'final', 'choice'];
const is = (/** @type {string} */ kind) => (/** @type {any} */ d) => d.kind === kind;
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** A state's box, its text and its corners, in px. */
const STATE = { padding: 10, minWidth: 96, maxWidth: 170, fontSize: 12, cornerRadius: 12 };
/** The pseudo-states' sizes, in px: the start dot's radius, the end ring's, the choice's half width. */
const DOT = 7;
const RING = 10;
const CHOICE = 15;
/** Room in a composite round its states, with its name across the top, in px. */
const PAD = { top: 34, right: 24, bottom: 24, left: 24 };
/** An event's label, in px. */
const LABEL_SIZE = 11;

/**
 * The size a state's box takes, to place the seed.
 * @param {{ kind: string, label: string }} d
 */
function sizeOf(d) {
    if (d.kind === 'initial') return { w: DOT * 2, h: DOT * 2 };
    if (d.kind === 'final') return { w: RING * 2, h: RING * 2 };
    if (d.kind === 'choice') return { w: CHOICE * 2, h: CHOICE * 2 };
    const b = noteBox(d.label, STATE);
    return { w: b.width, h: b.height };
}

/** @type {(opts?: import('../types').StateMachineOptions) => import('../types').ElicitSpec} */
const build = defineWidget('stateMachine', (opts, look) => {
    const {
        question = '',
        states = [],
        transitions = [],
        initial,
        direction,
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    // Flatten the nested states, each with its parent's id.
    /** @type {{ given: any, parent: number | null }[]} */
    const flat = [];
    /** @param {any[]} list @param {number | null} parent */
    const walk = (list, parent) => {
        for (const s of list) {
            const given = typeof s === 'string' ? { label: s } : (s || {});
            const at = flat.length;
            flat.push({ given, parent });
            if (Array.isArray(given.states)) walk(given.states, at);
        }
    };
    walk(states, null);
    const ids = uniqueIds(flat.map(({ given }, i) => (given.id != null ? String(given.id)
        : slug(String(given.label ?? '')) || `${given.kind || 'state'}-${i + 1}`)));
    /** @type {any[]} */
    const rows = flat.map(({ given }, i) => {
        const holds = Array.isArray(given.states) && given.states.length > 0;
        const kind = holds ? 'composite' : KINDS.includes(given.kind) ? given.kind : 'state';
        return {
            id: ids[i],
            label: String(given.label ?? ''),
            kind,
            color: colorName(given.color),
            x: given.x ?? null,
            y: given.y ?? null,
            w: null,
            h: null,
        };
    });
    /** @type {{ child: string, parent: string }[]} */
    const nesting = flat.flatMap(({ parent }, i) => (parent == null ? [] : [{ child: ids[i], parent: ids[parent] }]));
    /** @type {any[]} */
    const moves = transitions.map((tr) => ({
        source: String(tr.source),
        target: String(tr.target),
        event: tr.event == null ? '' : String(tr.event),
    }));

    // The start: a dot leading to the first state, unless one is given or `initial: false`.
    if (initial !== false && !rows.some((d) => d.kind === 'initial')) {
        const first = typeof initial === 'string' && rows.some((d) => d.id === initial) ? initial
            : rows.find((d, i) => flat[i].parent == null && (d.kind === 'state' || d.kind === 'composite'))?.id;
        if (first) {
            const id = uniqueIds([...ids, 'start']).pop();
            rows.unshift({ id, label: '', kind: 'initial', color: 'none', x: null, y: null, w: null, h: null });
            const parent = nesting.find((n) => n.child === first)?.parent;
            if (parent) nesting.push({ child: /** @type {string} */ (id), parent });
            moves.unshift({ source: id, target: first, event: '' });
        }
    }

    // Place the seed from the inside out, unless every state has its place.
    const margins = boardMargins();
    const plotW = width - margins.left - margins.right;
    const parentOf = new Map(nesting.map((n) => [n.child, n.parent]));
    const placed = placeFitting(
        rows.map((d) => ({ id: d.id, parent: parentOf.get(d.id) ?? null, ...sizeOf(d) })),
        moves.map((m) => ({
            source: m.source,
            target: m.target,
            label: m.event ? { w: measureText(m.event, { fontSize: LABEL_SIZE }) + 12, h: LABEL_SIZE + 10 } : null,
        })),
        { gap: 40, rankGap: 76, pad: PAD, inner: { gap: 36, rankGap: 64 }, minContainer: { w: 140, h: 90 } },
        direction, plotW,
    );
    const H = height ?? Math.max(320, Math.min(1200, placed.height + 48)) + margins.top + margins.bottom;
    const plotH = H - margins.top - margins.bottom;
    const seeded = rows.every((d) => d.kind === 'composite' || (d.x != null && d.y != null));
    if (!seeded) {
        const at = toData(placed.at, placed, { width: plotW, height: plotH });
        for (const d of rows) {
            const p = at.get(d.id);
            if (p && (d.x == null || d.y == null)) { d.x = p.x; d.y = p.y; }
        }
    }
    for (const d of rows) {
        if (d.kind !== 'composite') continue;
        const p = placed.at.get(d.id);
        d.w = Math.round(p ? p.w : 160);
        d.h = Math.round(p ? p.h : 100);
    }

    const tone = colorChannels({ fill: t.surface, stroke: t.stroke }, t);
    // A composite is tinted like its states, on the theme's softer box.
    const box = colorPaint({ fill: t.soft, stroke: t.stroke }, t);
    const titleInk = inkChannel(t.question, t, 'ink');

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
                states: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: KINDS },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                        w: { type: 'quantitative', domain: [0, 2000], default: 160 },
                        h: { type: 'quantitative', domain: [0, 2000], default: 100 },
                    },
                },
                nesting: {
                    nesting: true,
                    fields: { child: { type: 'child' }, parent: { type: 'parent' } },
                },
                transitions: {
                    role: 'links',
                    directed: true,
                    selfLoops: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        event: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { states: rows, nesting, transitions: moves },
        // Only a composite holds states.
        constraints: [contain({ parent: is('composite') })],
        layout: [
            layout.hierarchy.contain({ where: is('composite'), padding: PAD, fit: true }),
            // A state with no place (one added later) is placed by its transitions.
            layout.network.layered({ table: 'transitions', direction: placed.direction, gap: 40, rankGap: 76 }),
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A composite state: a box with its name across the top. Drag it by
            // either; the states inside come with it.
            composite({
                id: 'composite',
                where: is('composite'),
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'composite/box',
                        cornerRadius: DIAGRAM.groupRadius,
                        strokeWidth: DIAGRAM.hairlineWidth,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            create({ name: 'addComposite', gesture: 'commit', defaults: { kind: 'composite', label: 'Composite', color: 'none', w: 160, h: 100 } }),
                            // Removing a composite removes the states inside it, and their transitions.
                            remove({ name: 'removeComposite', gesture: 'commit' }),
                        ],
                        channels: {
                            ...box,
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                            ports: { value: true, edit: network.connect({ name: 'linkComposite', table: 'transitions', defaults: { event: 'event' } }) },
                        },
                    }),
                    text({
                        fontSize: 12,
                        fontWeight: 600,
                        textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 14,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 18,
                        edits: [drag, editText()],
                        channels: { text: { field: 'label' }, fill: titleInk },
                    }),
                ],
            }),
            // A state: a rounded box you type in.
            sticker({
                id: 'state',
                where: is('state'),
                fontSize: STATE.fontSize,
                padding: STATE.padding,
                cornerRadius: STATE.cornerRadius,
                minWidth: STATE.minWidth,
                maxWidth: STATE.maxWidth,
                strokeWidth: DIAGRAM.borderWidth,
                edits: [
                    editText({ multiline: true }),
                    hierarchy.nest(),
                    // A state made inside a composite joins it.
                    create({ name: 'addState', gesture: 'commit', defaults: { kind: 'state', label: 'New state', color: 'none' } }),
                    remove({ name: 'removeState', gesture: 'commit' }),
                ],
                channels: {
                    ...tone,
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    text: { field: 'label' },
                    ports: { value: true, edit: network.connect({ name: 'link', table: 'transitions', defaults: { event: 'event' } }) },
                },
            }),
            // The start: a filled dot. A transition leaves it.
            point({
                id: 'initial',
                where: is('initial'),
                size: DOT,
                fill: t.question,
                stroke: 'none',
                edits: [
                    hierarchy.nest(),
                    create({ name: 'addInitial', gesture: 'commit', defaults: { kind: 'initial', label: '', color: 'none' } }),
                    remove({ name: 'removeInitial', gesture: 'commit' }),
                ],
                channels: {
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    ports: { value: { out: true }, edit: network.connect({ name: 'linkInitial', table: 'transitions', defaults: { event: '' } }) },
                },
            }),
            // An end: a dot in a ring. Transitions only arrive.
            composite({
                id: 'final',
                where: is('final'),
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    point({
                        id: 'final/ring',
                        size: RING,
                        fill: t.surface,
                        stroke: t.question,
                        strokeWidth: 1.5,
                        edits: [
                            hierarchy.nest(),
                            create({ name: 'addFinal', gesture: 'commit', defaults: { kind: 'final', label: '', color: 'none' } }),
                            remove({ name: 'removeFinal', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x', edit: drag },
                            ports: { value: { in: true }, edit: network.connect({ name: 'linkFinal', table: 'transitions', defaults: { event: '' } }) },
                        },
                    }),
                    point({ size: RING - 4, fill: t.question, stroke: 'none' }),
                ],
            }),
            // A choice: a small diamond. Its transitions carry the guards.
            shape({
                id: 'choice',
                where: is('choice'),
                symbol: 'M -1 0 L 0 -1 L 1 0 L 0 1 Z',
                size: CHOICE,
                strokeWidth: DIAGRAM.borderWidth,
                edits: [
                    hierarchy.nest(),
                    create({ name: 'addChoice', gesture: 'commit', defaults: { kind: 'choice', label: '', color: 'none' } }),
                    remove({ name: 'removeChoice', gesture: 'commit' }),
                ],
                channels: {
                    ...tone,
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    ports: { value: true, edit: network.connect({ name: 'linkChoice', table: 'transitions', defaults: { event: '[guard]' } }) },
                },
            }),
            // A transition: a line or a bow, its event on it. A state may lead back to itself.
            link({
                id: 'transition',
                table: 'transitions',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                gap: 18,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: LABEL_SIZE,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                labelOpacity: 1,
                channels: { text: { field: 'event' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
        ],
    };
});

/**
 * The state machine's controls: + at a state's side adds a state and a
 * transition to it, + under a composite adds a state inside, icons on a
 * transition reverse or remove it, and a right-click menu adds each kind of
 * state and sets a state's colour.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function stateMachineUi(chart) {
    // A new state, made just inside the foot of a composite: it joins it.
    const addInside = (/** @type {any} */ c) => chart.control('addState')
        .emit({ type: 'commit', x: c.center.x, y: c.box.y + c.box.height - 22 });
    const here = (/** @type {string} */ edit) => (/** @type {{ point: { x: number, y: number } }} */ { point }) => chart.control(edit).emit({ type: 'commit', ...point });
    return [
        ui.network({ edits: { connect: 'link', create: 'addState', remove: 'removeState' }, menu: false }),
        ui.actions({ on: { mark: 'composite/box' }, placement: 'bottom', items: [{ icon: 'plus', label: 'Add a state inside', onClick: addInside }] }),
        ui.actions({ on: { mark: 'composite/box' }, items: [{ edit: 'removeComposite', icon: 'trash', label: 'Remove composite state', tone: 'danger' }] }),
        ui.contextMenu({
            items: [
                { edit: 'addState', label: 'Add a state' },
                { edit: 'addComposite', label: 'Add a composite state' },
                { edit: 'addChoice', label: 'Add a choice' },
                { edit: 'addFinal', label: 'Add an end' },
                { edit: 'addInitial', label: 'Add a start' },
                // On a composite: each kind where you clicked, inside it.
                { label: 'Add a state here', icon: 'plus', on: { mark: 'composite' }, onSelect: here('addState') },
                { label: 'Add an end here', on: { mark: 'composite' }, onSelect: here('addFinal') },
                { label: 'Add a start here', on: { mark: 'composite' }, onSelect: here('addInitial') },
                { channel: 'fill', mark: 'state', label: 'Colour' },
                { channel: 'fill', mark: 'choice', label: 'Colour' },
                { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                { edit: 'unlink', label: 'Remove transition' },
                { edit: 'removeState', label: 'Remove state' },
                { edit: 'removeChoice', label: 'Remove choice' },
                { edit: 'removeFinal', label: 'Remove end' },
                { edit: 'removeInitial', label: 'Remove start' },
                { edit: 'removeComposite', label: 'Remove composite state' },
            ],
        }),
    ];
}

export const stateMachine = Object.assign(build, { ui: stateMachineUi });
