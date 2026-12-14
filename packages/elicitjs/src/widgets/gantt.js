// @ts-check
// gantt.js: a Gantt chart. Each task is a bar from its start to its end, in
// sections, and a dependency runs from the end of one task to the start of the
// next. A milestone is a diamond on its date.
// Plain-chart twin: a network whose nodes are tasks with a `start` and `end`
// (temporal, on the x scale), an `order` (a band y scale, top to bottom) and a
// `section`, and a directed `dependencies` table. A drag on a bar moves it in
// time and up or down the list (`move`, `edit.rank`); a drag on either edge
// moves that end. Whole days by default (`constraints.snap`). When a task moves
// past the start of one that comes after it, that one moves with it. Guides draw
// the sections, the progress and today. Its UI preset is `gantt.ui(chart)`.

import { move, remove, editText, rank, network, custom as customEdit } from '../edit/index.js';
import { snap, ordering, custom as customConstraint } from '../constraints/index.js';
import { composite, rect, tick, shape, text, link } from '../plot/index.js';
import { axis, gridX } from '../elements/index.js';
import { custom } from '../guides/custom.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { COLORS, TINTS, colorName, colorChannels, colorPaint } from './palette.js';

const DAY = 86400000;
/** Each task's row, and how much of it the bar takes, in px. */
const ROW = 34;
const BAR_PAD = 0.28;
const LABEL = { fontSize: 11 };
const SECTION = { fontSize: 12, fontWeight: 600 };
const PROGRESS = [0, 0.25, 0.5, 0.75, 1];
/** A diamond about its centre. */
const DIAMOND = 'M0,-1 L1,0 L0,1 L-1,0 Z';

/**
 * A date from an option: a Date, a time in ms, or text such as "2026-03-02"
 * (a day with no time is midnight UTC). Null when it reads as none.
 * @param {any} v
 * @returns {Date | null}
 */
export function dateOf(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : new Date(v.getTime());
    if (typeof v === 'number') return Number.isFinite(v) ? new Date(v) : null;
    const s = String(v).trim();
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00Z` : s);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** Midnight UTC of a date's day. @param {Date} d */
const dayOf = (d) => new Date(Math.floor(d.getTime() / DAY) * DAY);

/**
 * The seed rows: each task's dates, from its own, else after what it depends on,
 * else after the task before it.
 * @param {any[]} tasks
 * @returns {{ rows: any[], links: { source: string, target: string }[] }}
 */
export function seedTasks(tasks) {
    const given = tasks.map((t) => (typeof t === 'string' ? { label: t } : (t || {})));
    const ids = uniqueIds(given.map((t, i) => (t.id != null ? String(t.id) : slug(String(t.label ?? '')) || `task-${i + 1}`)));
    /** @type {Map<string, any>} */
    const byId = new Map();
    /** @type {{ source: string, target: string }[]} */
    const links = [];
    let section = '';
    /** @type {Date | null} */
    let previous = null;
    const rows = given.map((t, i) => {
        if (t.section != null) section = String(t.section);
        /** @type {string[]} */
        const after = (Array.isArray(t.after) ? t.after : t.after != null ? [t.after] : []).map(String).filter((/** @type {string} */ a) => ids.includes(a));
        for (const a of after) links.push({ source: a, target: ids[i] });
        const ends = after.map((a) => byId.get(a)).filter(Boolean).map((/** @type {any} */ r) => r.end.getTime());
        const start = dateOf(t.start)
            || (ends.length ? new Date(Math.max(...ends)) : null)
            || previous
            || dayOf(new Date());
        const milestone = !!t.milestone;
        const days = Number.isFinite(+t.days) && +t.days >= 0 ? +t.days : 3;
        const end = milestone ? start : (dateOf(t.end) || new Date(start.getTime() + days * DAY));
        const row = {
            id: ids[i],
            label: String(t.label ?? ids[i]),
            section,
            start,
            end: end < start ? start : end,
            order: i + 1,
            progress: Number.isFinite(+t.progress) ? Math.max(0, Math.min(1, +t.progress)) : 0,
            milestone,
            color: colorName(t.color),
        };
        byId.set(row.id, row);
        previous = row.end;
        return row;
    });
    return { rows, links };
}

/**
 * Move the tasks that come after a moved one, so none starts before it ends.
 * Only from the row the edit moved, and only later: a follower may still be
 * dragged earlier than what it follows.
 * @param {any[]} rows
 * @param {any[]} deps
 * @param {number} moved
 * @returns {any[]}
 */
export function pushFollowers(rows, deps, moved) {
    const out = rows.slice();
    const at = new Map(out.map((d, i) => [d.id, i]));
    const queue = [moved];
    const seen = new Set();
    while (queue.length) {
        const i = /** @type {number} */ (queue.shift());
        if (seen.has(i)) continue;
        seen.add(i);
        const lead = out[i];
        for (const l of deps) {
            if (l.source !== lead.id) continue;
            const j = at.get(l.target);
            if (j == null || j === moved) continue;
            const next = out[j];
            const gap = +lead.end - +next.start;
            if (gap <= 0) continue;
            out[j] = { ...next, start: new Date(+next.start + gap), end: new Date(+next.end + gap) };
            queue.push(j);
        }
    }
    return out;
}

const build = defineWidget('gantt', (opts, look) => {
    const {
        question = '',
        tasks = [],
        today = false,
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;

    const { rows, links } = seedTasks(tasks);
    const slots = Math.max(4, rows.length + 2);
    const orders = Array.from({ length: slots }, (_, i) => i + 1);

    // The section names, in a column on the left.
    const sections = [...new Set(rows.map((d) => d.section).filter(Boolean))];
    const sectionW = sections.length ? Math.max(...sections.map((s) => measureText(s, SECTION))) + 28 : 0;
    const base = boardMargins();
    const margins = { top: base.top + 28, right: 24, bottom: 16, left: Math.max(16, sectionW) };
    const W = width ?? 760;
    const plotW = W - margins.left - margins.right;
    const H = height ?? slots * ROW + margins.top + margins.bottom;

    // The days shown: the tasks, a day before, room after to move them later
    // (a fifth of the span, at least three days), and for the labels that sit
    // past their bars.
    const todayAt = today === true ? dayOf(new Date()) : dateOf(today);
    const starts = rows.map((d) => +d.start);
    const ends = rows.map((d) => +d.end);
    const lo0 = rows.length ? Math.min(...starts) : +dayOf(new Date());
    const hi0 = rows.length ? Math.max(...ends) : lo0 + 14 * DAY;
    const lo = lo0 - DAY;
    let hi = Math.max(hi0 + Math.max(3 * DAY, Math.ceil((hi0 - lo0) / DAY / 5) * DAY), lo + 7 * DAY);
    const fits = (/** @type {any} */ d, /** @type {number} */ perDay) => !d.milestone
        && measureText(String(d.label ?? ''), LABEL) + 14 <= ((+d.end - +d.start) / DAY) * perDay;
    for (let k = 0; k < 120; k++) {
        const perDay = plotW / ((hi - lo) / DAY);
        const over = rows.some((d) => {
            if (fits(d, perDay)) return false;
            const right = ((+d.end - lo) / DAY) * perDay + (d.milestone ? 10 : 6) + measureText(String(d.label ?? ''), LABEL);
            return right > plotW;
        });
        if (!over) break;
        hi += DAY;
    }
    const domain = [new Date(lo), new Date(hi)];
    // Where the bars are drawn at the start; a label goes in its bar when it fits there.
    const perDay = plotW / ((hi - lo) / DAY);
    const inside = (/** @type {any} */ d) => fits(d, perDay);
    const barPx = (/** @type {any} */ d) => ((+d.end - +d.start) / DAY) * perDay;

    const tone = colorChannels({ fill: t.tint, stroke: t.accent });
    const ink = colorPaint({ fill: t.accent, stroke: t.accent });
    const isMilestone = (/** @type {any} */ d) => !!d.milestone;
    const isBar = (/** @type {any} */ d) => !d.milestone;

    /** The sections: a band behind each run of tasks in one, with its name on the left. */
    const bands = custom((/** @type {any} */ { scales, featureNodes, width: w }) => {
        const sy = scales.y;
        if (!sy || typeof sy.bandwidth !== 'function') return [];
        const step = typeof sy.step === 'function' ? sy.step() : sy.bandwidth();
        const drawn = [...((featureNodes && featureNodes['task/label']) || [])].map((n) => n.data).filter(Boolean)
            .sort((a, b) => a.order - b.order);
        /** @type {any[]} */
        const out = [];
        /** @type {{ name: string, top: number, bottom: number }[]} */
        const runs = [];
        for (const d of drawn) {
            const c = sy.encode(d.order);
            if (c == null) continue;
            const top = c - step / 2, bottom = c + step / 2;
            const last = runs[runs.length - 1];
            if (last && last.name === d.section && Math.abs(last.bottom - top) < 1) last.bottom = bottom;
            else runs.push({ name: d.section, top, bottom });
        }
        runs.forEach((r, k) => {
            if (k % 2) out.push({ type: 'rect', x: -margins.left, y: r.top, width: w + margins.left, height: r.bottom - r.top, fill: t.cellFill, stroke: 'none', background: true });
            if (k) out.push({ type: 'line', x1: -margins.left, x2: w, y1: r.top, y2: r.top, stroke: t.stroke, strokeWidth: 1, background: true });
            if (r.name) {
                out.push({ type: 'text', x: -margins.left + 12, y: r.top + 10, text: r.name, textAnchor: 'start', dominantBaseline: 'hanging', ...SECTION, fill: t.question, background: true });
            }
        });
        return out;
    });

    /** How much of each task is done, as a darker part of its bar; and today. */
    const overlay = custom((/** @type {any} */ { scales, featureNodes, height: h }) => {
        /** @type {any[]} */
        const out = [];
        for (const n of (featureNodes && featureNodes['task/bar']) || []) {
            const d = n.data;
            if (!d || !(d.progress > 0) || n.width == null) continue;
            // A path, since a guide's rect paints under the marks.
            const x0 = n.x, x1 = n.x + n.width * Math.min(1, d.progress), y0 = n.y, y1 = n.y + n.height;
            out.push({
                type: 'path', d: `M${x0},${y0} L${x1},${y0} L${x1},${y1} L${x0},${y1} Z`,
                fill: n.stroke || t.accent, fillOpacity: 0.3, stroke: 'none',
            });
        }
        if (todayAt && scales.x) {
            const x = scales.x.encode(todayAt);
            if (x != null && x >= 0 && x <= (scales.x.range ? Math.max(...scales.x.range()) : Infinity)) {
                out.push({ type: 'line', x1: x, x2: x, y1: -6, y2: h, stroke: '#dc2626', strokeWidth: 1.5, strokeDasharray: '4 3' });
                out.push({ type: 'text', x: x + 4, y: h - 4, text: 'Today', fontSize: 10, fontWeight: 600, fill: '#dc2626', textAnchor: 'start' });
            }
        }
        return out;
    });

    const shift = move({ name: 'shift', channels: ['x1', 'x2'], mode: 'relative' });
    const reorder = rank({ name: 'reorder', channels: ['y'] });
    /** A bar's edge: a drag moves that end. @param {'start' | 'end'} end */
    const edge = (end) => tick({
        id: `task/${end}`,
        where: isBar,
        inset: 3,
        stroke: t.accent,
        strokeOpacity: 0,
        strokeWidth: 8,
        edits: [move({ name: end === 'start' ? 'moveStart' : 'moveEnd', channels: ['x'], cursor: 'ew-resize' })],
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
            structure: 'network',
            tables: {
                tasks: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        section: { type: 'categorical', open: true },
                        start: { type: 'temporal', domain },
                        end: { type: 'temporal', domain },
                        order: { type: 'ordinal', domain: orders, open: true },
                        progress: { type: 'quantitative', domain: [0, 1], default: 0 },
                        milestone: { type: 'boolean', default: false },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                    },
                },
                dependencies: {
                    role: 'links',
                    directed: true,
                    fields: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
        },
        data: { tasks: rows, dependencies: links },
        constraints: [
            snap({ table: 'tasks', field: ['start', 'end'], step: DAY }),
            ordering({ table: 'tasks', field: ['start', 'end'] }),
            customConstraint((/** @type {any} */ ctx) => {
                let out = ctx.data.map((/** @type {any} */ d) => (d.milestone && d.start != null && +d.end !== +d.start ? { ...d, end: d.start } : d));
                if (ctx.activeIndex != null && ctx.tables) out = pushFollowers(out, ctx.tables.dependencies || [], ctx.activeIndex);
                return out;
            }, { type: 'ganttDates', table: 'tasks' }),
        ],
        guides: [
            ...(question ? [prompt(question, { y: -46 })] : []),
            bands,
            overlay,
        ],
        marks: [
            gridX({ stroke: t.stroke }),
            axis({ channel: 'x', anchor: 'top', tickSize: 0, tickPadding: 8, fontSize: 10, fill: t.label, line: false }),
            // A dependency: from the end of one task to the start of the next.
            link({
                id: 'dependency',
                table: 'dependencies',
                curve: 'orthogonal',
                cornerRadius: 5,
                gap: 2,
                arrowSize: 7,
                stroke: t.label,
                strokeWidth: 1.25,
                edits: [
                    network.rewire({ name: 'rewire' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            composite({
                id: 'task',
                table: 'tasks',
                channels: { y: { field: 'order', scale: { padding: BAR_PAD, reverse: true } } },
                parts: [
                    rect({
                        id: 'task/bar',
                        where: isBar,
                        cornerRadius: 4,
                        strokeWidth: 1.25,
                        edits: [
                            shift,
                            reorder,
                            editText(),
                            addTask('addTask', false),
                            addTask('addMilestone', true),
                            remove({ name: 'removeTask', gesture: 'commit' }),
                        ],
                        channels: {
                            x1: { field: 'start' },
                            x2: { field: 'end' },
                            ...tone,
                            ports: { value: { out: 'right', in: 'left' }, edit: network.connect({ name: 'link' }) },
                        },
                    }),
                    shape({
                        id: 'task/milestone',
                        where: isMilestone,
                        symbol: DIAMOND,
                        strokeWidth: 1.25,
                        edits: [
                            move({ name: 'shiftMilestone', channels: ['x'], mode: 'relative' }),
                            reorder,
                            editText(),
                            remove({ name: 'removeMilestone', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'start' },
                            size: { value: 8 },
                            ...ink,
                            ports: { value: { out: 'right', in: 'left' }, edit: network.connect({ name: 'linkMilestone' }) },
                        },
                    }),
                    edge('start'),
                    edge('end'),
                    text({
                        id: 'task/label',
                        ...LABEL,
                        fill: t.question,
                        channels: {
                            x1: { field: 'start' },
                            x2: { field: 'end' },
                            text: { field: 'label' },
                            // In the bar when it fits, else past its end.
                            dx: { fn: (/** @type {any} */ d) => (inside(d) ? 0 : (d.milestone ? 0 : barPx(d) / 2) + (d.milestone ? 13 : 7)), scale: null },
                            textAnchor: { fn: (/** @type {any} */ d) => (inside(d) ? 'middle' : 'start'), scale: null },
                        },
                    }),
                ],
            }),
        ],
    };

    /**
     * A new task (or milestone) at a point: on the day there, in the row there.
     * The tasks from that row down move one row down.
     * @param {string} name @param {boolean} milestone
     */
    function addTask(name, milestone) {
        return customEdit((/** @type {any} */ ctx) => {
            const [cx, cy] = ctx.channels;
            const p = ctx.pointer;
            if (!cx || !cy || !p) return undefined;
            const at = cx.scale.invertValue(p.x);
            const day = at instanceof Date ? dayOf(at) : null;
            if (!day) return undefined;
            const used = ctx.data.map((/** @type {any} */ d) => Number(d.order)).filter(Number.isFinite);
            const lastUsed = Math.max(0, ...used);
            let order = Number(cy.scale.invertValue(p.y));
            if (!Number.isFinite(order) || order > lastUsed + 1) order = lastUsed + 1;
            const taken = used.includes(order);
            const moved = ctx.data.map((/** @type {any} */ d) => (taken && Number(d.order) >= order ? { ...d, order: Number(d.order) + 1 } : d));
            // The section of the task above, so it joins the run it lands in.
            const above = [...ctx.data].filter((d) => Number(d.order) < order).sort((a, b) => b.order - a.order)[0];
            const ids = new Set(ctx.data.map((/** @type {any} */ d) => d.id));
            let n = ctx.data.length + 1;
            while (ids.has(`task-${n}`)) n++;
            return [...moved, {
                id: `task-${n}`,
                label: milestone ? 'Milestone' : 'New task',
                section: above ? above.section : (ctx.data[0] && ctx.data[0].section) || '',
                start: day,
                end: milestone ? day : new Date(+day + 3 * DAY),
                order,
                progress: 0,
                milestone,
                color: 'none',
            }];
        }, { name, gesture: 'commit', pick: 'plane', channels: ['x1', 'y'] });
    }
});

/**
 * The Gantt chart's controls: a right-click menu adds a task or a milestone
 * where you clicked, and sets a task's progress, section and colour.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function ganttUi(chart) {
    /** The row under the pointer in `table`. @param {any} view @param {string} table */
    const rowOf = (view, table) => {
        if (!view || view.table !== table || view.index == null) return null;
        return /** @type {any} */ (chart.getData())[table][view.index] || null;
    };
    /** Rows that set `field` of the row under the pointer to each of `values`. */
    const choose = (/** @type {any} */ view, /** @type {string} */ field, /** @type {any[]} */ values, /** @type {(v: any) => string} */ name) => {
        const row = rowOf(view, 'tasks');
        if (!row) return [];
        return values.map((v) => ({
            label: name(v),
            checked: row[field] === v,
            onSelect: () => chart.set(field, v, { table: 'tasks', index: view.index }),
        }));
    };
    const here = (/** @type {string} */ edit) => (/** @type {{ point: { x: number, y: number } }} */ { point }) => chart.control(edit).emit({ type: 'commit', ...point });
    return [
        ui.network({ edits: { connect: 'link', remove: 'removeTask' }, menu: false }),
        ui.contextMenu({
            items: (/** @type {any} */ { view }) => {
                const row = rowOf(view, 'tasks');
                const sections = [...new Set(/** @type {any} */ (chart.getData()).tasks.map((/** @type {any} */ d) => d.section).filter(Boolean))];
                return [
                    { label: 'Add a task here', icon: 'plus', on: 'plane', onSelect: here('addTask') },
                    { label: 'Add a milestone here', on: 'plane', onSelect: here('addMilestone') },
                    ...(row && !row.milestone ? [
                        { heading: 'Done' },
                        ...choose(view, 'progress', PROGRESS, (p) => `${Math.round(p * 100)}%`),
                    ] : []),
                    ...(row && sections.length > 1 ? [
                        { heading: 'Section' },
                        ...choose(view, 'section', sections, (s) => s),
                    ] : []),
                    ...(row ? [
                        { heading: 'Colour' },
                        ...choose(view, 'color', COLORS, (c) => c).map((r, k) => (k ? { ...r, swatch: TINTS[/** @type {keyof typeof TINTS} */ (COLORS[k])].fill } : r)),
                        { separator: true },
                    ] : []),
                    { edit: 'unlink', label: 'Remove dependency' },
                    { edit: 'removeTask', label: 'Remove task' },
                    { edit: 'removeMilestone', label: 'Remove milestone' },
                ];
            },
        }),
    ];
}

export const gantt = Object.assign(build, { ui: ganttUi });
