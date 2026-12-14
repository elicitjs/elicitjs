// @ts-check
// sequence.js: a sequence diagram. Participants stand side by side, each with a
// lifeline, and messages pass between them in order, top to bottom.
// Plain-chart twin: two tables. `participants` holds each participant's `name`
// and `kind`; `messages` holds each message's `source`, `target`, `label`,
// `kind` and `order`. The names are one categorical domain on a band x scale,
// shared by `name`, `source` and `target`, so the axis that names them renames
// and removes a participant in every row at once (`edit.scale.categories`).
// `order` is a band y scale: a drag up or down reorders (`edit.rank`), and a
// drag on either end of a message moves that end to another lifeline. Guides
// draw the lifelines, the arrowheads and the activation bars. Its UI preset is
// `sequence.ui(chart)`.

import { move, remove, editText, rank, custom as customEdit, scale as scaleEdits } from '../edit/index.js';
import { composite, shape, text, rect, rule, point } from '../plot/index.js';
import { axis } from '../elements/index.js';
import { custom } from '../guides/custom.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins } from './shared.js';
import { COLORS, TINTS, colorName, colorChannels } from './palette.js';

const PARTICIPANTS = ['participant', 'actor', 'database', 'queue'];
const MESSAGES = ['sync', 'async', 'reply'];

/** Room for the headers above the lifelines, each column's least width and each message's row, in px. */
const HEAD = 74;
const COLUMN = 150;
const ROW = 46;
/** Where a participant's name sits, above the plot. */
const NAME_Y = -26;
const NAME = { fontSize: 12, fontWeight: 600 };
const LABEL_SIZE = 11;
/** A self-message's loop: how far it runs out, and how tall it is. */
const LOOP_W = 34;
const LOOP_H = 9;
/** An activation bar's half width. */
const BAR = 5;

/** @param {number} n */
const f = (n) => Math.round(n * 100) / 100;
/** The ellipse constant for a cubic quarter circle. */
const K = 0.5523;

/**
 * A participant's header about its name's centre, in px: the path, and its size.
 * Each path ends with two bare points at opposite corners, so the shape is
 * centred on the name whatever it draws above it.
 * @param {any} d
 */
function header(d) {
    const w = Math.max(84, measureText(String(d.name ?? ''), NAME) + 28);
    const x0 = -w / 2, x1 = w / 2;
    const hh = 17;
    let path;
    let reach = Math.max(w / 2, hh);
    if (d.kind === 'actor') {
        // A figure standing on the name.
        const r = 6.5, cy = -40;
        path = `M0,${f(cy - r)} C${f(K * r)},${f(cy - r)} ${r},${f(cy - K * r)} ${r},${cy} `
            + `C${r},${f(cy + K * r)} ${f(K * r)},${f(cy + r)} 0,${f(cy + r)} `
            + `C${f(-K * r)},${f(cy + r)} ${-r},${f(cy + K * r)} ${-r},${cy} `
            + `C${-r},${f(cy - K * r)} ${f(-K * r)},${f(cy - r)} 0,${f(cy - r)} Z `
            + `M0,${cy + r} L0,-20 M-11,-28 L11,-28 M0,-20 L-9,-10 M0,-20 L9,-10`;
        reach = Math.max(w / 2, 48);
    } else if (d.kind === 'database') {
        const top = -hh - 4, bottom = hh + 4, cap = 6;
        /** Half an ellipse across, bulging up (-1) or down (1). @param {number} cy @param {number} dir */
        const across = (cy, dir) => `C${f(x0)},${f(cy + dir * K * cap)} ${f(-K * (w / 2))},${f(cy + dir * cap)} 0,${f(cy + dir * cap)} `
            + `C${f(K * (w / 2))},${f(cy + dir * cap)} ${f(x1)},${f(cy + dir * K * cap)} ${f(x1)},${f(cy)}`;
        path = `M${f(x0)},${f(top + cap)} ${across(top + cap, -1)} L${f(x1)},${f(bottom - cap)} `
            + `C${f(x1)},${f(bottom - cap + K * cap)} ${f(K * (w / 2))},${f(bottom)} 0,${f(bottom)} `
            + `C${f(-K * (w / 2))},${f(bottom)} ${f(x0)},${f(bottom - cap + K * cap)} ${f(x0)},${f(bottom - cap)} Z `
            + `M${f(x0)},${f(top + cap)} ${across(top + cap, 1)}`;
        reach = Math.max(w / 2, hh + 4);
    } else if (d.kind === 'queue') {
        // A pipe lying down, with the near rim of its right end.
        const r = 9, a = x0 - r, b = x1 + r;
        path = `M${f(a + r)},${-hh} L${f(b - r)},${-hh} `
            + `C${f(b - r + K * r)},${-hh} ${f(b)},${f(-K * hh)} ${f(b)},0 `
            + `C${f(b)},${f(K * hh)} ${f(b - r + K * r)},${hh} ${f(b - r)},${hh} `
            + `L${f(a + r)},${hh} `
            + `C${f(a + r - K * r)},${hh} ${f(a)},${f(K * hh)} ${f(a)},0 `
            + `C${f(a)},${f(-K * hh)} ${f(a + r - K * r)},${-hh} ${f(a + r)},${-hh} Z `
            + `M${f(b - r)},${-hh} C${f(b - r - K * r)},${-hh} ${f(b - 2 * r)},${f(-K * hh)} ${f(b - 2 * r)},0 `
            + `C${f(b - 2 * r)},${f(K * hh)} ${f(b - r - K * r)},${hh} ${f(b - r)},${hh}`;
        reach = Math.max(b, hh);
    } else {
        const r = 6;
        path = `M${f(x0 + r)},${-hh} L${f(x1 - r)},${-hh} Q${f(x1)},${-hh} ${f(x1)},${-hh + r} `
            + `L${f(x1)},${hh - r} Q${f(x1)},${hh} ${f(x1 - r)},${hh} L${f(x0 + r)},${hh} `
            + `Q${f(x0)},${hh} ${f(x0)},${hh - r} L${f(x0)},${-hh + r} Q${f(x0)},${-hh} ${f(x0 + r)},${-hh} Z`;
    }
    return { path: `${path} M${f(-reach)},${f(-reach)} M${f(reach)},${f(reach)}`, size: reach, w };
}

/** Each header, measured once for each name and kind. @type {Map<string, ReturnType<typeof header>>} */
const cache = new Map();
/** @param {any} d */
function head(d) {
    const key = `${d.kind}\u0000${d.name}`;
    let g = cache.get(key);
    if (!g) {
        if (cache.size > 500) cache.clear();
        g = header(d);
        cache.set(key, g);
    }
    return g;
}

/** A self-message's loop, about the lifeline: out to the right and back, a point on the left so it centres there. */
const LOOP = `M0,${-LOOP_H} L${LOOP_W},${-LOOP_H} L${LOOP_W},${LOOP_H} L${BAR + 1},${LOOP_H} M${-LOOP_W},${-LOOP_H} M${-LOOP_W},${LOOP_H}`;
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
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;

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
    const widest = Math.max(0, ...people.map((d) => head(d).w));
    const column = Math.max(COLUMN, widest + 36);
    const W = width ?? Math.max(520, names.length * column + margins.left + margins.right);
    const H = height ?? slots * ROW + margins.top + margins.bottom;

    const line = t.question;
    /** @type {import('../types').FieldSchema} */
    const who = { type: 'categorical', domain: names, open: true };

    /** The lifelines, behind everything. */
    const lifelines = custom((/** @type {any} */ { scales, height: h }) => {
        const s = scales.x;
        if (!s || typeof s.domain !== 'function') return [];
        return s.domain().map((/** @type {string} */ name) => {
            const x = s.encode(name);
            return { type: 'line', x1: x, x2: x, y1: -6, y2: h, stroke: t.grip, strokeWidth: 1.25, strokeDasharray: '5 4', background: true };
        });
    });

    /** The activation bars, then each message's arrowhead and number, over the lines. */
    const heads = custom((/** @type {any} */ { scales, featureNodes }) => {
        const sx = scales.x, sy = scales.y;
        if (!sx || !sy) return [];
        const drawn = (featureNodes && featureNodes['message/label']) || [];
        const msgs = drawn.map((/** @type {any} */ n) => n.data).filter(Boolean);
        const step = typeof sy.bandwidth === 'function' ? sy.bandwidth() : ROW;
        const yOf = (/** @type {any} */ o) => sy.encode(o);
        /** @type {any[]} */
        const out = [];
        const bars = activations(msgs);
        for (const a of bars) {
            const x = sx.encode(a.name);
            const y1 = yOf(a.from), y2 = yOf(a.to);
            if (x == null || y1 == null || y2 == null) continue;
            out.push({
                type: 'rect', x: x - BAR + a.depth * 4, y: y1 - 2, width: 2 * BAR, height: Math.max(step * 0.5, y2 - y1 + 4),
                fill: t.soft, stroke: t.grip, strokeWidth: 1,
            });
        }
        /** How far from its lifeline a bar on `name` reaches at `order`, to the side `dir`. */
        const edge = (/** @type {string} */ name, /** @type {number} */ order, /** @type {number} */ dir) => {
            let reach = 0;
            for (const a of bars) {
                if (a.name !== name || order < a.from || order > a.to) continue;
                reach = Math.max(reach, dir > 0 ? BAR + a.depth * 4 : BAR - a.depth * 4);
            }
            return reach;
        };
        const sorted = [...msgs].sort((a, b) => a.order - b.order);
        sorted.forEach((m, k) => {
            const xs = sx.encode(m.source), xt = sx.encode(m.target), y = yOf(m.order);
            if (xs == null || xt == null || y == null) return;
            const loop = m.source === m.target;
            const dir = loop ? -1 : Math.sign(xt - xs) || 1;
            // The tip stops at the bar it enters, if there is one.
            const tipX = loop ? xs + edge(m.target, m.order, 1) + 1 : xt - dir * edge(m.target, m.order, -dir);
            const tipY = loop ? y + LOOP_H : y;
            const len = 9, half = 4.5;
            const back = tipX - dir * len;
            if (m.kind === 'sync') {
                out.push({ type: 'path', d: `M${f(tipX)},${f(tipY)} L${f(back)},${f(tipY - half)} L${f(back)},${f(tipY + half)} Z`, fill: line, stroke: line, strokeWidth: 1 });
            } else {
                out.push({ type: 'path', d: `M${f(back)},${f(tipY - half)} L${f(tipX)},${f(tipY)} L${f(back)},${f(tipY + half)}`, fill: 'none', stroke: line, strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round' });
            }
            if (autonumber) {
                const at = loop ? xs : xs + Math.sign(xt - xs) * (edge(m.source, m.order, Math.sign(xt - xs)) + 9);
                out.push({ type: 'circle', cx: at, cy: y, r: 8, fill: line, stroke: t.surface, strokeWidth: 1.5 });
                out.push({ type: 'text', x: at, y, text: String(k + 1), fontSize: 9, fontWeight: 700, fill: t.surface, textAnchor: 'middle', dominantBaseline: 'central' });
            }
        });
        return out;
    });

    // A message's paint: solid, or dashed for a reply.
    const dash = { fn: (/** @type {any} */ d) => (d.kind === 'reply' ? '6 4' : null), scale: null };
    const order = rank({ name: 'reorder', channels: ['y'], cursor: 'ns-resize' });
    /** A drag on one end moves it to the lifeline under the pointer. @param {'source' | 'target'} end */
    const endHandle = (end) => point({
        id: `message/${end}`,
        size: 9,
        fill: line,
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
            heads,
        ],
        marks: [
            // A participant's header, above its lifeline. The axis over it writes the name.
            shape({
                id: 'participant',
                table: 'participants',
                symbol: (/** @type {any} */ d) => head(d).path,
                strokeWidth: 1.5,
                edits: [
                    customEdit((/** @type {any} */ ctx) => [...ctx.data, { name: freshName(ctx.data), kind: 'participant', color: 'none' }],
                        { name: 'addParticipant', gesture: 'commit', pick: 'plane' }),
                ],
                channels: {
                    x: { field: 'name' },
                    y: { value: NAME_Y },
                    size: { fn: (/** @type {any} */ d) => head(d).size, scale: null },
                    ...colorChannels({ fill: t.surface, stroke: t.grip }),
                },
            }),
            axis({
                channel: 'x',
                anchor: 'top',
                line: false,
                tickSize: 0,
                tickPadding: -NAME_Y - 4,
                ...NAME,
                fill: t.question,
                // Renaming and removing reach every row; a new participant comes from the menu.
                edit: scaleEdits.categories().filter((e) => /** @type {any} */ (e).action !== 'add'),
            }),
            composite({
                id: 'message',
                table: 'messages',
                channels: { y: { field: 'order', scale: { padding: 0, reverse: true } } },
                parts: [
                    // The row's band between its two lifelines: it takes the drag and the typing.
                    rect({
                        id: 'message/hit',
                        fill: line,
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
                        channels: { x1: { field: 'source' }, x2: { field: 'target' } },
                    }),
                    rule({
                        id: 'message/line',
                        stroke: line,
                        strokeWidth: 1.5,
                        channels: { x1: { field: 'source' }, x2: { field: 'target' }, strokeDash: dash },
                    }),
                    // A message to itself: a loop out to the right and back.
                    shape({
                        id: 'message/loop',
                        where: self,
                        symbol: LOOP,
                        fill: 'none',
                        stroke: line,
                        strokeWidth: 1.5,
                        edits: [order, editText()],
                        channels: {
                            x: { field: 'source' },
                            size: { value: LOOP_W },
                            strokeDash: dash,
                        },
                    }),
                    text({
                        id: 'message/label',
                        fontSize: LABEL_SIZE,
                        fill: t.question,
                        channels: {
                            x1: { field: 'source' },
                            x2: { field: 'target' },
                            text: { field: 'label' },
                            dx: { fn: (/** @type {any} */ d) => (self(d) ? LOOP_W + 6 : 0), scale: null },
                            dy: { fn: (/** @type {any} */ d) => (self(d) ? 0 : -6), scale: null },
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
    const MESSAGE_NAMES = { sync: 'Call', async: 'Asynchronous', reply: 'Reply' };
    return [
        ui.contextMenu({
            items: (/** @type {any} */ { view }) => {
                const onMessage = !!rowOf(view, 'messages');
                const onParticipant = !!rowOf(view, 'participants');
                return [
                    { label: 'Add a message here', icon: 'plus', on: 'plane', onSelect: here('addMessage') },
                    { label: 'Add a participant', on: 'plane', onSelect: here('addParticipant') },
                    ...(onMessage ? [
                        { heading: 'Message' },
                        ...choose(view, 'messages', 'kind', MESSAGES, (k) => MESSAGE_NAMES[/** @type {keyof typeof MESSAGE_NAMES} */ (k)]),
                        { separator: true },
                    ] : []),
                    ...(onParticipant ? [
                        { heading: 'Kind' },
                        ...choose(view, 'participants', 'kind', PARTICIPANTS, title),
                        { heading: 'Colour' },
                        ...choose(view, 'participants', 'color', COLORS, (c) => c).map((row, k) => (k ? { ...row, swatch: TINTS[/** @type {keyof typeof TINTS} */ (COLORS[k])].fill } : row)),
                    ] : []),
                    { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                    { edit: 'removeMessage', label: 'Remove message' },
                ];
            },
        }),
    ];
}

export const sequence = Object.assign(build, { ui: sequenceUi });
