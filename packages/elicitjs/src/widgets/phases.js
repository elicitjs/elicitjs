// @ts-check
// phases.js: a discrete phased plan of action. Tasks sit in phase columns
// (Phase 1 -> Phase 2 -> Phase 3) and stack top to bottom like a Gantt chart,
// without continuous dates. Relationships between tasks are optional.
// Plain-chart twin: a network whose nodes (`tasks`) have a `phase` (categorical
// band x scale — the axis renames, adds and removes phases via
// `edit.scale.categories`), an `order` (ordinal band y scale, reordered by
// `edit.rank`), an optional `section`, `status` and `color`, and an optional
// directed `links` table. Dragging a task moves it across phases and reorders
// it in one fluid gesture; ports on left/right have no conflicting resize
// handles. Its UI preset is `phases.ui(chart)`.

import { move, remove, editText, rank, network, custom as customEdit, scale as scaleEdits } from '../edit/index.js';
import { composite, rect, text, link } from '../plot/index.js';
import { axis } from '../elements/index.js';
import { custom } from '../guides/custom.js';
import * as ui from '../ui/index.js';
import { resolveTheme } from '../core/theme.js';
import { measureBlock, measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { COLORS, DIAGRAM, colorName, tintsFor, paintFor, swatchOf } from './palette.js';

const STATUSES = ['todo', 'doing', 'done'];
const STATUS_LABELS = { todo: 'To do', doing: 'In progress', done: 'Done' };

/** Layout geometry, in px. */
const LINE = 17;
const INSET = 12;
const STATUS_SPACE = 14;
const ROW_GAP = 10;
const COL_PAD_X = 0.14;
const HEAD_H = 44;
const MIN_COL = 156;
const HEADER = { fontSize: 12, fontWeight: 600 };
const LABEL = { fontSize: 12.5, fontWeight: 500, lineHeight: LINE };
const SECTION = { fontSize: 11.5, fontWeight: 600 };

/**
 * Normalise the seed phases, tasks, and optional dependency links.
 * @param {any[]} phases
 * @param {any[]} tasks
 * @param {any[]} explicitLinks
 */
export function seedPhases(phases = [], tasks = [], explicitLinks = []) {
    /** @type {Map<string, string>} */
    const phaseColor = new Map();
    for (const p of phases) {
        const name = typeof p === 'string' ? p.trim() : String(p?.name ?? '').trim();
        if (!name || phaseColor.has(name)) continue;
        phaseColor.set(name, typeof p === 'string' ? 'none' : colorName(p.color));
    }
    const given = tasks.map((tk) => (typeof tk === 'string' ? { label: tk } : (tk || {})));
    for (const tk of given) {
        const name = tk.phase != null ? String(tk.phase).trim() : '';
        if (name && !phaseColor.has(name)) phaseColor.set(name, 'none');
    }
    if (!phaseColor.size) {
        for (const d of ['Phase 1', 'Phase 2', 'Phase 3']) phaseColor.set(d, 'none');
    }
    const phaseNames = [...phaseColor.keys()];

    const ids = uniqueIds(given.map((tk, i) => (tk.id != null ? String(tk.id) : slug(String(tk.label ?? '')) || `task-${i + 1}`)));
    const idSet = new Set(ids);

    /** @type {{ source: string, target: string }[]} */
    const links = [];
    const linkSeen = new Set();
    const pushLink = (/** @type {string} */ source, /** @type {string} */ target) => {
        if (!source || !target || source === target || !idSet.has(source) || !idSet.has(target)) return;
        const key = `${source}\u0000${target}`;
        if (linkSeen.has(key)) return;
        linkSeen.add(key);
        links.push({ source, target });
    };

    let currentPhase = phaseNames[0];
    let currentSection = '';
    const rows = given.map((tk, i) => {
        if (tk.phase != null && String(tk.phase).trim()) currentPhase = String(tk.phase).trim();
        if (tk.section != null) currentSection = String(tk.section);
        const after = (Array.isArray(tk.after) ? tk.after : tk.after != null ? [tk.after] : []).map(String);
        for (const a of after) pushLink(a, ids[i]);
        return {
            id: ids[i],
            label: String(tk.label ?? ids[i]),
            phase: currentPhase,
            section: currentSection,
            order: i + 1,
            status: STATUSES.includes(tk.status) ? tk.status : 'todo',
            color: colorName(tk.color),
        };
    });
    for (const l of explicitLinks) {
        if (l && l.source != null && l.target != null) pushLink(String(l.source), String(l.target));
    }

    return { phaseNames, phaseColor, rows, links };
}

/**
 * Paint for one task bar: its explicit colour, else a semantic tone from its
 * status (`doing` → accent tint, `done` → green tint, `todo` → crisp surface).
 * @param {any} d
 * @param {import('../types').WidgetTokens} t
 */
function barPaint(d, t) {
    const table = tintsFor(t);
    if (d.color && d.color !== 'none') {
        return paintFor(d.color, { fill: t.surface, stroke: t.stroke, accent: t.accent, ink: t.question, muted: t.label }, t);
    }
    if (d.status === 'done') return table.green;
    if (d.status === 'doing') {
        return { fill: t.tint, stroke: t.accent, accent: t.accent, ink: t.question, muted: t.label };
    }
    return { fill: t.surface, stroke: t.stroke, accent: t.accent, ink: t.question, muted: t.label };
}

/** @type {(opts?: import('../types').PhasesOptions) => import('../types').ElicitSpec} */
const build = defineWidget('phases', (opts, look) => {
    const {
        question = '',
        phases = [],
        tasks = [],
        links: explicitLinks = [],
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const table = tintsFor(t);

    const { phaseNames, phaseColor, rows, links } = seedPhases(phases, tasks, explicitLinks);
    // Two open slots at the bottom for adding tasks.
    const slots = Math.max(4, rows.length + 2);
    const orders = Array.from({ length: slots }, (_, i) => i + 1);

    // Optional left column when tasks carry `section`.
    const sections = [...new Set(rows.map((d) => d.section).filter(Boolean))];
    const sectionW = sections.length ? Math.max(...sections.map((s) => measureText(s, SECTION))) + 28 : 0;
    const base = boardMargins();
    const margins = { top: base.top + HEAD_H + 6, right: 32, bottom: 16, left: Math.max(16, sectionW) };
    const sides = margins.left + margins.right;
    const ends = margins.top + margins.bottom;
    const fontFamily = resolveTheme(opts.theme).font?.family || 'system-ui';
    const label = { ...LABEL, fontFamily };
    // Band padding takes space both between columns and at the two outside edges.
    // Reserve the icon even for a pending task so a status change cannot rewrap it.
    const inset = 2 * INSET + STATUS_SPACE;
    const headerStep = (/** @type {string} */ name) => measureText(name, { ...HEADER, fontFamily }) + 64;
    const longest = Math.max(0, ...rows.map((d) => measureText(d.label, label)));
    const minStep = Math.max(MIN_COL, ...phaseNames.map(headerStep));
    const step = width == null ? Math.max(minStep, Math.min(260, (longest + inset + 4) / (1 - COL_PAD_X))) : minStep;
    const columns = phaseNames.length + COL_PAD_X;
    const W = Math.max(width ?? 580, Math.ceil(columns * step) + sides);
    const wrap = Math.floor((W - sides) / columns * (1 - COL_PAD_X)) - inset;
    const rowHeight = (/** @type {string} */ value) => measureBlock(value, { ...label, maxWidth: wrap }).height + 16;
    const boardHeight = (/** @type {any[]} */ data) => {
        const tallest = Math.max(LINE + 16, ...data.map((d) => rowHeight(d.label)));
        return Math.max(height ?? 0, slots * (tallest + ROW_GAP) + ends);
    };
    const H = boardHeight(rows);

    // Commit the text and the space it needs together, so undo restores both.
    const rename = editText();
    const renameTask = {
        ...rename,
        target: /** @type {const} */ ('domain'),
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const next = rename.apply(ctx);
            if (!next) return undefined;
            const data = ctx.data.map((d, i) => i === ctx.index ? next : d);
            return { domains: {}, data, resize: { height: boardHeight(data) } };
        },
    };
    const phaseEdits = scaleEdits.categories({ mode: 'grow' }).map((edit) => ({
        ...edit,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const result = edit.apply(ctx);
            const names = result?.domains.phase ?? result?.tables?.tasks?.domains.phase;
            if (names?.length && ctx.value != null) {
                const needed = Math.ceil((names.length + COL_PAD_X) * headerStep(String(ctx.value))) + sides;
                result.resize = { width: Math.max(result.resize?.width ?? (ctx.width ?? W - sides) + sides, needed) };
            }
            return result;
        },
    }));

    /** Phase column headers, subtle alternating bands, vertical dividers, and optional section dividers. */
    const frame = custom((/** @type {any} */ { scales, featureNodes, width: w, height: h }) => {
        const sx = scales.x, sy = scales.y;
        if (!sx || typeof sx.domain !== 'function') return [];
        const cols = sx.domain();
        const stepX = typeof sx.step === 'function' ? sx.step() : (w / Math.max(1, cols.length));
        /** @type {any[]} */
        const out = [];

        // Header bar across the top.
        out.push({
            type: 'rect', x: -margins.left + (sectionW ? 0 : margins.left), y: -HEAD_H,
            width: w + (sectionW ? margins.left : 0), height: HEAD_H, rx: DIAGRAM.cardRadius,
            fill: t.soft, stroke: t.stroke, strokeWidth: DIAGRAM.hairlineWidth, background: true,
        });

        // Column backdrops, step numbers, and hairline dividers.
        cols.forEach((/** @type {string} */ name, /** @type {number} */ k) => {
            const cx = sx.encode(name);
            if (cx == null) return;
            const x0 = cx - stepX / 2;
            const tint = table[/** @type {keyof typeof table} */ (phaseColor.get(name))];
            if (tint) {
                out.push({ type: 'rect', x: x0, y: 0, width: stepX, height: h, fill: tint.fill, fillOpacity: 0.35, stroke: 'none', background: true });
            } else if (k % 2) {
                out.push({ type: 'rect', x: x0, y: 0, width: stepX, height: h, fill: t.cellFill, fillOpacity: 0.7, stroke: 'none', background: true });
            }
            if (k) {
                out.push({ type: 'line', x1: x0, x2: x0, y1: -HEAD_H, y2: h, stroke: t.stroke, strokeWidth: DIAGRAM.hairlineWidth, background: true });
            }
            // Quiet step index badge in the top-left of each phase header.
            out.push({
                type: 'text', x: x0 + 12, y: -HEAD_H / 2 - 4,
                text: String(k + 1), fontSize: 10, fontWeight: 600,
                fill: tint ? tint.muted : t.label, textAnchor: 'start', dominantBaseline: 'central', background: true,
            });
        });

        // Subtle outer border around the grid body.
        out.push({
            type: 'rect', x: 0, y: 0, width: w, height: h, rx: DIAGRAM.compactRadius,
            fill: 'none', stroke: t.stroke, strokeWidth: DIAGRAM.hairlineWidth, background: true,
        });

        // Optional section headers on the left, matching contiguous runs of tasks.
        if (sectionW && sy && typeof sy.bandwidth === 'function') {
            const stepY = typeof sy.step === 'function' ? sy.step() : sy.bandwidth();
            const drawn = [...((featureNodes && featureNodes['task/bar']) || [])].map((n) => n.data).filter(Boolean)
                .sort((a, b) => a.order - b.order);
            /** @type {{ name: string, top: number, bottom: number }[]} */
            const runs = [];
            for (const d of drawn) {
                const cy = sy.encode(d.order);
                if (cy == null) continue;
                const top = cy - stepY / 2, bottom = cy + stepY / 2;
                const last = runs[runs.length - 1];
                if (last && last.name === d.section && Math.abs(last.bottom - top) < 1) last.bottom = bottom;
                else runs.push({ name: d.section, top, bottom });
            }
            runs.forEach((r, k) => {
                if (k) out.push({ type: 'line', x1: -margins.left, x2: w, y1: r.top, y2: r.top, stroke: t.stroke, strokeWidth: DIAGRAM.hairlineWidth, background: true });
                if (r.name) {
                    out.push({ type: 'text', x: -margins.left + 10, y: r.top + 11, text: r.name, textAnchor: 'start', dominantBaseline: 'hanging', ...SECTION, fill: t.question, background: true });
                }
            });
        }

        return out;
    });

    /** Subtle status badge inside the left of a task bar (dot for doing, check for done). */
    const statusMarks = custom((/** @type {any} */ { featureNodes }) => {
        /** @type {any[]} */
        const out = [];
        for (const n of (featureNodes && featureNodes['task/bar']) || []) {
            const d = n.data;
            if (!d || n.x == null || n.y == null || n.height == null || d.status === 'todo') continue;
            const cx = n.x + INSET, cy = n.y + n.height / 2;
            const p = barPaint(d, t);
            if (d.status === 'doing') {
                out.push({ type: 'circle', cx, cy, r: 3.5, fill: p.accent, stroke: 'none' });
            } else if (d.status === 'done') {
                out.push({
                    type: 'path',
                    d: `M${cx - 3.5},${cy} l2.3,2.3 l4.2,-4.6`,
                    fill: 'none', stroke: p.accent, strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round',
                });
            }
        }
        return out;
    });

    const movePhase = move({ name: 'movePhase', channels: ['x'] });
    const reorder = rank({ name: 'reorder', channels: ['y'] });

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
                        phase: { type: 'categorical', domain: phaseNames, open: true },
                        section: { type: 'categorical', open: true },
                        order: { type: 'ordinal', domain: orders, open: true },
                        status: { type: 'categorical', domain: STATUSES, default: 'todo' },
                        color: { type: 'categorical', domain: COLORS, default: 'none' },
                    },
                },
                links: {
                    role: 'links',
                    directed: true,
                    fields: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
        },
        data: { tasks: rows, links },
        guides: [
            ...(question ? [prompt(question, { y: -HEAD_H - 18 })] : []),
            frame,
            statusMarks,
        ],
        marks: [
            // Phase names across the top: double-click to rename, × to remove, ＋ to add a phase.
            axis({
                channel: 'x',
                anchor: 'top',
                line: false,
                tickSize: 0,
                tickPadding: 22,
                ...HEADER,
                fill: t.question,
                edit: phaseEdits,
            }),
            // Optional relationships between tasks.
            link({
                id: 'dependency',
                table: 'links',
                curve: 'orthogonal',
                cornerRadius: 6,
                gap: 4,
                arrowSize: 7,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                edits: [
                    network.rewire({ name: 'rewire' }),
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            composite({
                id: 'task',
                table: 'tasks',
                channels: {
                    x: { field: 'phase', scale: { padding: COL_PAD_X } },
                    y: { field: 'order', scale: { padding: 0, reverse: true } },
                },
                parts: [
                    rect({
                        id: 'task/bar',
                        cornerRadius: DIAGRAM.compactRadius,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            movePhase,
                            reorder,
                            renameTask,
                            addTask(),
                            remove({ name: 'removeTask', gesture: 'commit' }),
                        ],
                        channels: {
                            text: { field: 'label' },
                            height: { fn: (/** @type {any} */ d) => rowHeight(d.label), scale: null },
                            fill: { fn: (/** @type {any} */ d) => barPaint(d, t).fill, scale: null },
                            stroke: { fn: (/** @type {any} */ d) => barPaint(d, t).stroke, scale: null },
                            // Left/right ports are completely free of resize handles.
                            ports: { value: { out: 'right', in: 'left' }, edit: network.connect({ name: 'link', table: 'links' }) },
                        },
                    }),
                    text({
                        id: 'task/label',
                        ...label,
                        wrap,
                        channels: {
                            text: { field: 'label' },
                            fill: { fn: (/** @type {any} */ d) => barPaint(d, t).ink, scale: null },
                            dx: { fn: (/** @type {any} */ d) => (d.status === 'todo' ? 0 : STATUS_SPACE / 2), scale: null },
                        },
                    }),
                ],
            }),
        ],
    };

    /**
     * A new task at `(x, y)`: in the phase column and row under the pointer.
     * Tasks at or below that row move down by one; array indices stay stable.
     */
    function addTask() {
        return customEdit((/** @type {any} */ ctx) => {
            const [cx, cy] = ctx.channels;
            const p = ctx.pointer;
            if (!cx || !cy || !p) return undefined;
            const domain = cx.scale && typeof cx.scale.domain === 'function' ? cx.scale.domain() : [];
            if (!domain.length) return undefined;
            const phase = cx.scale.invertValue(p.x) || domain[0];
            const used = ctx.data.map((/** @type {any} */ d) => Number(d.order)).filter(Number.isFinite);
            const lastUsed = Math.max(0, ...used);
            let order = Number(cy.scale.invertValue(p.y));
            if (!Number.isFinite(order) || order > lastUsed + 1) order = lastUsed + 1;
            const taken = used.includes(order);
            const moved = ctx.data.map((/** @type {any} */ d) => (taken && Number(d.order) >= order ? { ...d, order: Number(d.order) + 1 } : d));
            const above = [...ctx.data].filter((d) => Number(d.order) < order).sort((a, b) => b.order - a.order)[0];
            const ids = new Set(ctx.data.map((/** @type {any} */ d) => d.id));
            let n = ctx.data.length + 1;
            while (ids.has(`task-${n}`)) n++;
            return [...moved, {
                id: `task-${n}`,
                label: 'New task',
                phase,
                section: above ? above.section : (ctx.data[0] && ctx.data[0].section) || '',
                order,
                status: 'todo',
                color: 'none',
            }];
        }, { name: 'addTask', gesture: 'commit', pick: 'plane', cardinality: 'append', channels: ['x', 'y'] });
    }
});

/**
 * The phases diagram's controls: + / link at a task's right port adds or links
 * a follow-up task, icons on a link reverse or remove it, and a right-click
 * menu adds a task in the phase and row you clicked and sets status, section
 * and colour.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function phasesUi(chart) {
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
    const t = chart.theme && chart.theme.widget;
    return [
        ui.network({ edits: { connect: 'link', create: 'addTask', remove: 'removeTask' }, menu: false }),
        ui.contextMenu({
            items: (/** @type {any} */ { view }) => {
                const row = rowOf(view, 'tasks');
                const sections = [...new Set(/** @type {any} */ (chart.getData()).tasks.map((/** @type {any} */ d) => d.section).filter(Boolean))];
                return [
                    { label: 'Add a task here', icon: 'plus', on: 'plane', onSelect: here('addTask') },
                    ...(row ? [
                        { heading: 'Status' },
                        ...choose(view, 'status', STATUSES, (s) => STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (s)]),
                    ] : []),
                    ...(row && sections.length > 1 ? [
                        { heading: 'Section' },
                        ...choose(view, 'section', sections, (s) => s),
                    ] : []),
                    ...(row ? [
                        { heading: 'Colour' },
                        ...choose(view, 'color', COLORS, (c) => c).map((r, k) => (k ? { ...r, swatch: swatchOf(COLORS[k], t) } : r)),
                        { separator: true },
                    ] : []),
                    { edit: 'reverse', label: 'Reverse link', icon: 'swap' },
                    { edit: 'unlink', label: 'Remove link' },
                    { edit: 'removeTask', label: 'Remove task' },
                ];
            },
        }),
    ];
}

export const phases = Object.assign(build, { ui: phasesUi });
