// @ts-check
// sequence.js: a minimal sequence diagram. Participants sit in clean aligned
// cards along the top, each with a quiet solid lifeline, and messages pass
// between them top to bottom. Dashed lines are reserved strictly for replies.
// Plain-chart twin: two tables. `participants` holds each participant's `name`
// and `kind`; `messages` holds each message's `source`, `target`, `label`,
// `kind` and `order`. The names are one categorical domain on a band x scale,
// shared by `name`, `source` and `target`, so renaming or removing a participant
// updates its name in every row at once (`edit.scale.categories`).
// `order` is a band y scale: a drag up or down reorders (`edit.rank`), and a
// drag on either end of a message moves that end to another lifeline. Guides
// draw the lifelines, activation bars, arrowheads and label plates. Its UI
// preset is `sequence.ui(chart)`.

import { move, remove, editText, rank, custom as customEdit, scale as scaleEdits } from '../edit/index.js';
import { composite, shape, text, rect, rule, point } from '../plot/index.js';
import { axis } from '../elements/index.js';
import { custom } from '../guides/custom.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins } from './shared.js';
import { COLORS, DIAGRAM, colorName, colorChannels, swatchOf } from './palette.js';

const PARTICIPANTS = ['participant', 'actor', 'database', 'queue'];
const MESSAGES = ['sync', 'async', 'reply'];
/** Room for the headers above the lifelines, each column's least width and each message's row, in px. */
const HEAD = 58;
const COLUMN = 176;
const ROW = 48;
/** Where a participant's header card is centred, above the plot. */
const NAME_Y = -28;
const NAME = { fontSize: 14, fontWeight: 600 };
const LABEL_SIZE = 12;
/** A self-message's loop: how far it runs out, and how tall it is. */
const LOOP_W = 36;
const LOOP_H = 10;
/** An activation bar's half width. */
const BAR = 3.5;

/** @param {number} n */
const f = (n) => Math.round(n * 100) / 100;

/** A self-message's loop with softly rounded corners, centred on the lifeline. */
const LOOP_R = 5;
const loopPath = (/** @type {number} */ inset) => `M0,${-LOOP_H} L${LOOP_W - LOOP_R},${-LOOP_H} Q${LOOP_W},${-LOOP_H} ${LOOP_W},${-LOOP_H + LOOP_R} `
    + `L${LOOP_W},${LOOP_H - LOOP_R} Q${LOOP_W},${LOOP_H} ${LOOP_W - LOOP_R},${LOOP_H} L${inset},${LOOP_H} `
    + `M${-LOOP_W},${-LOOP_H} M${-LOOP_W},${LOOP_H}`;
const self = (/** @type {any} */ d) => d.source === d.target;

/** A name no participant has yet. @param {any[]} rows */
function freshName(rows) {
    const taken = new Set(rows.map((d) => d.name));
    let n = rows.length + 1;
    while (taken.has(`Participant ${n}`)) n++;
    return `Participant ${n}`;
}

/**
 * Where each participant's activations run, in order: a synchronous message
 * starts one on its target, and the next reply from that target ends it.
 * @param {any[]} messages
 * @returns {{ name: string, from: number, to: number, depth: number }[]}
 */
export function activations(messages) {
    const sorted = [...messages].filter((m) => m && m.order != null).sort((a, b) => a.order - b.order);
    /** @type {Map<string, { from: number, depth: number }[]>} */
    const open = new Map();
    /** @type {{ name: string, from: number, to: number, depth: number }[]} */
    const out = [];
    /** @type {Map<string, number>} */
    const last = new Map();
    for (const m of sorted) {
        last.set(m.source, m.order);
        last.set(m.target, m.order);
        if (m.kind === 'reply' && m.source !== m.target) {
            const stack = open.get(m.source);
            const top = stack && stack.pop();
            if (top) out.push({ name: m.source, from: top.from, to: m.order, depth: top.depth });
        }
        if (m.kind === 'sync' && m.source !== m.target) {
            const stack = open.get(m.target) || [];
            stack.push({ from: m.order, depth: stack.length });
            open.set(m.target, stack);
        }
    }
    // One never answered runs to that participant's last message.
    for (const [name, stack] of open) {
        for (const a of stack) out.push({ name, from: a.from, to: Math.max(a.from, last.get(name) ?? a.from), depth: a.depth });
    }
    return out;
}

const build = defineWidget('sequence', (opts, look) => {
    const {
        question = '',
        participants = [],
        messages = [],
        autonumber = false,
        showActivations = false,
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    // The participants as given, then any a message names that the list does not.
    /** @type {any[]} */
    const people = [];
    const named = new Set();
    for (const p of participants) {
        const given = typeof p === 'string' ? { name: p } : (p || {});
        const name = String(given.name ?? '').trim();
        if (!name || named.has(name)) continue;
        named.add(name);
        people.push({
            name,
            kind: PARTICIPANTS.includes(given.kind) ? given.kind : 'participant',
            color: colorName(given.color),
        });
    }
    for (const m of messages) {
        for (const end of [m && m.source, m && m.target]) {
            const name = end == null ? '' : String(end);
            if (!name || named.has(name)) continue;
            named.add(name);
            people.push({ name, kind: 'participant', color: 'none' });
        }
    }
    const names = people.map((d) => d.name);
    const rows = messages
        .filter((/** @type {any} */ m) => m && m.source != null && m.target != null)
        .map((/** @type {any} */ m, /** @type {number} */ i) => ({
            source: String(m.source),
            target: String(m.target),
            label: m.label == null ? '' : String(m.label),
            kind: MESSAGES.includes(/** @type {any} */ (m.kind)) ? m.kind : 'sync',
            order: i + 1,
        }));
    // Two empty rows under the last message, for the next ones.
    const slots = Math.max(6, rows.length + 2);
    const orders = Array.from({ length: slots }, (_, i) => i + 1);

    const base = boardMargins();
    const margins = { ...base, top: base.top + HEAD, left: 24, right: 24 };
    const widest = Math.max(140, ...names.map((name) => measureText(name, NAME) + 28));
    const column = Math.max(COLUMN, widest + 36);
    const W = width ?? Math.max(540, names.length * column + margins.left + margins.right);
    const H = height ?? slots * ROW + margins.top + margins.bottom;

    // Drive the same domain edit from the card menu, without a permanent × on the axis.
    const [, rename, drop] = scaleEdits.categories();
    const callInk = t.label;
    const replyInk = t.label;
    /** @type {import('../types').FieldSchema} */
    const who = { type: 'categorical', domain: names, open: true };

    /** Quiet solid vertical lifelines behind everything — dashed lines are reserved for replies. */
    const lifelines = custom((/** @type {any} */ { scales, height: h }) => {
        const s = scales.x;
        if (!s || typeof s.domain !== 'function') return [];
        return s.domain().map((/** @type {string} */ name) => {
            const x = s.encode(name);
            return { type: 'line', x1: x, x2: x, y1: -6, y2: h, stroke: t.stroke, strokeWidth: DIAGRAM.hairlineWidth, opacity: 0.75, background: true };
        });
    });

    /** Subtle backing plates behind message labels, so crossing lifelines never cut through text. */
    const labelPlates = custom((/** @type {any} */ { scales, featureNodes }) => {
        const sx = scales.x, sy = scales.y;
        if (!sx || !sy) return [];
        const drawn = (featureNodes && featureNodes['message/label']) || [];
        /** @type {any[]} */
        const out = [];
        for (const n of drawn) {
            const m = n.data;
            if (!m || !m.label) continue;
            const xs = sx.encode(m.source), xt = sx.encode(m.target), y = sy.encode(m.order);
            if (xs == null || xt == null || y == null) continue;
            const tw = measureText(String(m.label), { fontSize: LABEL_SIZE }) + 10;
            const th = LABEL_SIZE + 5;
            if (m.source === m.target) {
                out.push({ type: 'rect', x: xs + LOOP_W + 2, y: y - th / 2, width: tw, height: th, rx: 4, fill: backdrop, fillOpacity: 0.92, stroke: 'none', background: true });
            } else {
                const mx = (xs + xt) / 2;
                out.push({ type: 'rect', x: mx - tw / 2, y: y - 7 - th, width: tw, height: th, rx: 4, fill: backdrop, fillOpacity: 0.92, stroke: 'none', background: true });
            }
        }
        return out;
    });

    /** Activation bars, arrowheads, and optional step numbers. */
    const heads = custom((/** @type {any} */ { scales, featureNodes }) => {
        const sx = scales.x, sy = scales.y;
        if (!sx || !sy) return [];
        const drawn = (featureNodes && featureNodes['message/label']) || [];
        const msgs = drawn.map((/** @type {any} */ n) => n.data).filter(Boolean);
        const step = typeof sy.bandwidth === 'function' ? sy.bandwidth() : ROW;
        const yOf = (/** @type {any} */ o) => sy.encode(o);
        /** @type {any[]} */
        const out = [];
        const bars = showActivations ? activations(msgs) : [];
        for (const a of bars) {
            const x = sx.encode(a.name);
            const y1 = yOf(a.from), y2 = yOf(a.to);
            if (x == null || y1 == null || y2 == null) continue;
            out.push({
                type: 'rect', x: x - BAR + a.depth * 3, y: y1 - 3, width: 2 * BAR, height: Math.max(step * 0.45, y2 - y1 + 6),
                rx: BAR, fill: t.tint, stroke: t.accent, strokeWidth: 1,
            });
        }
        /** How far from its lifeline a bar on `name` reaches at `order`, to the side `dir`. */
        const edge = (/** @type {string} */ name, /** @type {number} */ order, /** @type {number} */ dir) => {
            let reach = 0;
            for (const a of bars) {
                if (a.name !== name || order < a.from || order > a.to) continue;
                reach = Math.max(reach, dir > 0 ? BAR + a.depth * 3 : BAR - a.depth * 3);
            }
            return reach;
        };
        const sorted = [...msgs].sort((a, b) => a.order - b.order);
        sorted.forEach((m, k) => {
            const xs = sx.encode(m.source), xt = sx.encode(m.target), y = yOf(m.order);
            if (xs == null || xt == null || y == null) return;
            const loop = m.source === m.target;
            const dir = loop ? -1 : Math.sign(xt - xs) || 1;
            const strokeColor = m.kind === 'reply' ? replyInk : callInk;
            // The tip stops at the bar it enters, if there is one.
            const tipX = loop ? xs + edge(m.target, m.order, 1) + 1 : xt - dir * edge(m.target, m.order, -dir);
            const tipY = loop ? y + LOOP_H : y;
            const len = 8, half = 3.8;
            const back = tipX - dir * len;
            if (m.kind === 'sync') {
                out.push({ type: 'path', d: `M${f(tipX)},${f(tipY)} L${f(back)},${f(tipY - half)} L${f(back)},${f(tipY + half)} Z`, fill: strokeColor, stroke: strokeColor, strokeWidth: 1 });
            } else {
                out.push({ type: 'path', d: `M${f(back)},${f(tipY - half)} L${f(tipX)},${f(tipY)} L${f(back)},${f(tipY + half)}`, fill: 'none', stroke: strokeColor, strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round' });
            }
            if (autonumber) {
                const at = loop ? xs : xs + Math.sign(xt - xs) * (edge(m.source, m.order, Math.sign(xt - xs)) + 10);
                out.push({ type: 'circle', cx: at, cy: y, r: 8, fill: t.accent, stroke: backdrop, strokeWidth: 1.5 });
                out.push({ type: 'text', x: at, y, text: String(k + 1), fontSize: 9, fontWeight: 700, fill: t.onAccent, textAnchor: 'middle', dominantBaseline: 'central' });
            }
        });
        return out;
    });

    // Meaningful dash: solid for calls (sync/async), dashed strictly for replies.
    const dash = { fn: (/** @type {any} */ d) => (d.kind === 'reply' ? '5 4' : null), scale: null };
    const lineStroke = { fn: (/** @type {any} */ d) => (d.kind === 'reply' ? replyInk : callInk), scale: null };
    const order = rank({ name: 'reorder', channels: ['y'], cursor: 'ns-resize' });
    /** A drag on one end moves it to the lifeline under the pointer. @param {'source' | 'target'} end */
    const endHandle = (end) => point({
        id: `message/${end}`,
        size: 9,
        fill: callInk,
        fillOpacity: 0,
        strokeWidth: 0,
        edits: [move({ name: end === 'source' ? 'moveSource' : 'moveTarget', channels: ['x'], cursor: 'ew-resize' })],
        channels: { x: { field: end } },
    });

    return {
        width: W,
        height: H,
        margins,
        theme: look.theme,
        axes: false,
        onChange,
        schema: {
            structure: 'table',
            tables: {
                participants: {
                    role: 'data',
                    fields: {
                        name: { ...who, key: true },
                        kind: { type: 'categorical', domain: PARTICIPANTS },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                    },
                },
                messages: {
                    fields: {
                        source: who,
                        target: who,
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: MESSAGES },
                        order: { type: 'ordinal', domain: orders, open: true },
                    },
                },
            },
        },
        data: { participants: people, messages: rows },
        guides: [
            ...(question ? [prompt(question, { y: -HEAD - 14 })] : []),
            lifelines,
            labelPlates,
            heads,
        ],
        marks: [
            // A participant's unified header card above its lifeline.
            composite({
                id: 'participant',
                table: 'participants',
                channels: { x: { field: 'name' }, y: { value: NAME_Y } },
                parts: [
                    rect({
                        id: 'participant/card',
                        cornerRadius: DIAGRAM.cardRadius,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            customEdit((/** @type {any} */ ctx) => drop.apply({ ...ctx, node: { removeCategory: ctx.datum.name } }),
                                { name: 'removeParticipant', gesture: 'commit', channels: ['x'], target: 'domain' }),
                            customEdit((/** @type {any} */ ctx) => [...ctx.data, { name: freshName(ctx.data), kind: 'participant', color: 'none' }],
                                { name: 'addParticipant', gesture: 'commit', pick: 'plane' }),
                        ],
                        channels: {
                            width: { value: widest },
                            height: { value: 44 },
                            ...colorChannels({ fill: t.surface, stroke: t.stroke }, t),
                        },
                    }),
                ],
            }),
            axis({
                channel: 'x',
                anchor: 'top',
                line: false,
                tickSize: 0,
                tickPadding: -NAME_Y - NAME.fontSize,
                ...NAME,
                fill: t.question,
                edit: rename,
            }),
            composite({
                id: 'message',
                table: 'messages',
                channels: { y: { field: 'order', scale: { padding: 0, reverse: true } } },
                parts: [
                    // The row's band between its two lifelines: it takes the drag and the typing.
                    rect({
                        id: 'message/hit',
                        fill: callInk,
                        fillOpacity: 0,
                        stroke: 'none',
                        edits: [
                            order,
                            editText(),
                            customEdit((/** @type {any} */ ctx) => (ctx.datum ? { ...ctx.datum, source: ctx.datum.target, target: ctx.datum.source } : undefined),
                                { name: 'reverse', gesture: 'commit', pick: 'direct' }),
                            remove({ name: 'removeMessage', gesture: 'commit' }),
                            addMessage(),
                        ],
                        channels: { x1: { field: 'source' }, x2: { field: 'target' }, text: { field: 'label' } },
                    }),
                    rule({
                        id: 'message/line',
                        strokeWidth: DIAGRAM.connectorWidth,
                        channels: { x1: { field: 'source' }, x2: { field: 'target' }, stroke: lineStroke, strokeDash: dash },
                    }),
                    // A message to itself: a rounded loop out to the right and back.
                    shape({
                        id: 'message/loop',
                        where: self,
                        symbol: loopPath(showActivations ? BAR + 1 : 0),
                        fill: 'none',
                        strokeWidth: DIAGRAM.connectorWidth,
                        edits: [order, editText()],
                        channels: {
                            x: { field: 'source' },
                            text: { field: 'label' },
                            size: { value: LOOP_W },
                            stroke: lineStroke,
                            strokeDash: dash,
                        },
                    }),
                    text({
                        id: 'message/label',
                        fontSize: LABEL_SIZE,
                        channels: {
                            x1: { field: 'source' },
                            x2: { field: 'target' },
                            text: { field: 'label' },
                            fill: { fn: (/** @type {any} */ d) => (d.kind === 'reply' ? t.label : t.question), scale: null },
                            dx: { fn: (/** @type {any} */ d) => (self(d) ? LOOP_W + 7 : 0), scale: null },
                            dy: { fn: (/** @type {any} */ d) => (self(d) ? 0 : -8), scale: null },
                            textAnchor: { fn: (/** @type {any} */ d) => (self(d) ? 'start' : 'middle'), scale: null },
                            lineAnchor: { fn: (/** @type {any} */ d) => (self(d) ? 'middle' : 'bottom'), scale: null },
                        },
                    }),
                    endHandle('source'),
                    endHandle('target'),
                ],
            }),
        ],
    };

    /**
     * A new message at a point: from the lifeline there to its neighbour, in the
     * row there. The messages from that row down move one row down.
     */
    function addMessage() {
        return customEdit((/** @type {any} */ ctx) => {
            const [cx, cy] = ctx.channels;
            const p = ctx.pointer;
            if (!cx || !cy || !p) return undefined;
            const domain = cx.scale && typeof cx.scale.domain === 'function' ? cx.scale.domain() : [];
            if (!domain.length) return undefined;
            const source = cx.scale.invertValue(p.x);
            const k = domain.indexOf(source);
            if (k < 0) return undefined;
            const target = domain.length === 1 ? source : domain[k + 1] ?? domain[k - 1];
            let at = Number(cy.scale.invertValue(p.y));
            const used = ctx.data.map((/** @type {any} */ d) => Number(d.order)).filter(Number.isFinite);
            const lastUsed = Math.max(0, ...used);
            if (!Number.isFinite(at) || at > lastUsed + 1) at = lastUsed + 1;
            const taken = used.includes(at);
            const moved = ctx.data.map((/** @type {any} */ d) => (taken && Number(d.order) >= at ? { ...d, order: Number(d.order) + 1 } : d));
            return [...moved, { source, target, label: 'message', kind: 'sync', order: at }];
        }, { name: 'addMessage', gesture: 'commit', pick: 'plane', channels: ['x1', 'y'] });
    }
});

/**
 * The sequence diagram's controls: a right-click menu adds a participant or a
 * message where you clicked, sets a message's kind and a participant's kind and
 * colour, reverses a message and removes it.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function sequenceUi(chart) {
    /** The row under the pointer in `table`. @param {any} view @param {string} table */
    const rowOf = (view, table) => {
        if (!view || view.table !== table || view.index == null) return null;
        return /** @type {any} */ (chart.getData())[table][view.index] || null;
    };
    /** Rows that set `field` of the row under the pointer to each of `values`. */
    const choose = (/** @type {any} */ view, /** @type {string} */ table, /** @type {string} */ field, /** @type {any[]} */ values, /** @type {(v: any) => string} */ name) => {
        const row = rowOf(view, table);
        if (!row) return [];
        return values.map((v) => ({
            label: name(v),
            checked: row[field] === v,
            onSelect: () => chart.set(field, v, { table, index: view.index }),
        }));
    };
    const title = (/** @type {string} */ k) => k[0].toUpperCase() + k.slice(1);
    const here = (/** @type {string} */ edit) => (/** @type {{ point: { x: number, y: number } }} */ { point }) => chart.control(edit).emit({ type: 'commit', ...point });
    const MESSAGE_NAMES = { sync: 'Call (solid)', async: 'Asynchronous (open arrow)', reply: 'Reply (dashed)' };
    const t = chart.theme && chart.theme.widget;
    return [
        ui.contextMenu({
            items: (/** @type {any} */ { view, point }) => {
                // The editable axis text sits above its card and has no table row.
                if (point.y < 0) {
                    view = chart.scene({ mark: 'participant/card' }).find(({ box }) =>
                        box && point.x >= box.x && point.x <= box.x + box.width &&
                        point.y >= box.y && point.y <= box.y + box.height) ?? view;
                }
                const onMessage = !!rowOf(view, 'messages');
                const onParticipant = !!rowOf(view, 'participants');
                return [
                    ...(onParticipant || onMessage ? [] : [
                        { label: 'Add a message here', icon: 'plus', onSelect: here('addMessage') },
                        { label: 'Add a participant', onSelect: here('addParticipant') },
                    ]),
                    ...(onMessage ? [
                        { heading: 'Message' },
                        ...choose(view, 'messages', 'kind', MESSAGES, (k) => MESSAGE_NAMES[/** @type {keyof typeof MESSAGE_NAMES} */ (k)]),
                        { separator: true },
                    ] : []),
                    ...(onParticipant ? [
                        { heading: 'Kind' },
                        ...choose(view, 'participants', 'kind', PARTICIPANTS, title),
                        { heading: 'Colour' },
                        ...choose(view, 'participants', 'color', COLORS, (c) => c).map((row, k) => (k ? { ...row, swatch: swatchOf(COLORS[k], t) } : row)),
                        { label: 'Remove participant', icon: 'trash', onSelect: () => chart.control('removeParticipant', view.index).fire() },
                    ] : []),
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'removeMessage', label: 'Remove message' },
                ];
            },
        }),
    ];
}

export const sequence = Object.assign(build, { ui: sequenceUi });
