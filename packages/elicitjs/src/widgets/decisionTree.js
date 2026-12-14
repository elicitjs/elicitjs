// @ts-check
// decisionTree.js: decisions, chance events and outcomes, growing left to right.
// Plain-chart twin: a network whose links table is a tree, drawn by three marks
// picked by `kind` (a square for a decision, a circle for a chance event, a
// triangle for an outcome) and elbow links, each labelled with its branch.
// `layout.network.tree` places every node, a new one too. Removing a node removes
// the branches under it. Its UI preset is `decisionTree.ui(chart)`.

import { move, create, remove, editText, network } from '../edit/index.js';
import { composite, shape, text, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureBlock, measureText } from '../core/measure.js';
import { tidyTree } from '../core/graph/tree.js';
import { warn } from '../core/dev.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug } from './shared.js';
import { DIAGRAM } from './palette.js';

/** @typedef {'decision' | 'chance' | 'outcome'} Kind */
const KINDS = /** @type {Kind[]} */ (['decision', 'chance', 'outcome']);
const NAMES = { decision: 'Decision', chance: 'Chance', outcome: 'Outcome' };
// A square, a circle, and a triangle pointing back at its branch.
const SYMBOLS = { decision: 'square', chance: 'circle', outcome: 'M -1 0 L 0.9 -0.9 L 0.9 0.9 Z' };

/** Half a node's shape, in px. */
const R = 11;
/** A node's name wraps at this width, in px. */
const WRAP = 140;
/** Between a shape and the name over it, in px. */
const LIFT = 5;
/** A branch label's size, and the plate round it. */
const BRANCH_SIZE = 11;
const PLATE = 4;
/** The least room for a branch label, so a new one has space to be typed. */
const BRANCH_ROOM = 44;

const is = (/** @type {Kind} */ kind) => (/** @type {any} */ d) => d.kind === kind;
const drag = move({ channels: ['x', 'y'], mode: 'relative' });
/** The edit names a kind's mark carries: `removeChance`, `branchChance`. */
const named = (/** @type {string} */ verb, /** @type {Kind} */ kind) => `${verb}${NAMES[kind]}`;
/** @type {import('../types').DecisionTreeNode} */
const DEFAULT_TREE = { label: 'Decision', kind: 'decision' };

/**
 * The nested tree as rows: nodes in reading order (each before its children) and
 * one link per child, labelled with its branch.
 * @param {import('../types').DecisionTreeNode} root
 */
function flatten(root) {
    /** @type {{ label: string, kind: Kind }[]} */
    const nodes = [];
    /** @type {{ source: number, target: number, label: string }[]} */
    const links = [];
    /** @param {any} n @param {number | null} parent */
    const walk = (n, parent) => {
        const at = nodes.length;
        const children = Array.isArray(n.children) ? n.children.filter((/** @type {any} */ c) => c && typeof c === 'object') : [];
        let kind = n.kind;
        if (kind != null && !KINDS.includes(kind)) {
            warn('invalid-value', `widgetvalue:decisionTree:kind:${String(kind)}`,
                `widgets.decisionTree: a node's kind is "decision", "chance" or "outcome", got ${JSON.stringify(kind)}. Using the default.`, { at: 'tree' });
            kind = null;
        }
        nodes.push({ label: String(n.label ?? ''), kind: kind ?? (children.length ? 'decision' : 'outcome') });
        if (parent != null) links.push({ source: parent, target: at, label: n.branch == null ? '' : String(n.branch) });
        for (const c of children) walk(c, at);
    };
    walk(root, null);
    return { nodes, links };
}

/** Ids from the labels, a number added to a repeat until it is free. @param {string[]} bases */
function idsFrom(bases) {
    const taken = new Set();
    return bases.map((base) => {
        let id = base;
        for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
        taken.add(id);
        return id;
    });
}

/** @type {(opts?: import('../types').DecisionTreeOptions) => import('../types').ElicitSpec} */
const build = defineWidget('decisionTree', (opts, look) => {
    const {
        question = '',
        tree = DEFAULT_TREE,
        onChange,
        width,
        height,
    } = opts;
    const { t } = look;
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    const flat = flatten(tree);
    const ids = idsFrom(flat.nodes.map((n) => slug(n.label) || n.kind));
    const rows = flat.nodes.map((n, i) => ({ id: ids[i], label: n.label, kind: n.kind, x: null, y: null }));
    const branches = flat.links.map((l) => ({ source: ids[l.source], target: ids[l.target], label: l.label }));

    // Room between depths for the widest name and two branch labels; between
    // neighbours for a name over a shape.
    const blocks = rows.map((r) => measureBlock(r.label, { maxWidth: WRAP, fontSize: t.labelSize }));
    const nameW = Math.max(60, ...blocks.map((b) => b.width));
    const nameH = Math.max(blocks[0].lineHeight, ...blocks.map((b) => b.height));
    const branchW = Math.max(BRANCH_ROOM, ...branches.map((l) => measureText(l.label, { fontSize: BRANCH_SIZE })));
    const rankGap = Math.ceil(Math.max(nameW - 2 * R + 12, 2 * (branchW + 2 * PLATE) + 20));
    const gap = Math.ceil(LIFT + nameH + 12);

    // The drawing the layout will make, to size the chart round it, with room
    // for another depth and two more branches.
    const index = new Map(ids.map((id, i) => [id, i]));
    const { points } = tidyTree(rows.map(() => ({ cx: 0, cy: 0, hw: R, hh: R })),
        branches.map((l) => /** @type {[number, number]} */ ([index.get(l.source), index.get(l.target)])),
        { direction: 'right', gap, rankGap });
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs) + 2 * R;
    const spanY = Math.max(...ys) - Math.min(...ys) + 2 * R;
    const margins = boardMargins();
    const W = width ?? Math.max(600, Math.ceil(spanX + Math.max(0, nameW - 2 * R) + 2 * R + rankGap + 16) + margins.left + margins.right);
    const H = height ?? Math.max(260, Math.ceil(spanY + 2 * (LIFT + nameH + 6) + 2 * 1.25 * (2 * R + gap))) + margins.top + margins.bottom;

    /** A kind's node: its shape, with its name over it. @param {Kind} kind @param {{ fill: string, stroke: string, ink: string }} paint */
    const nodeMark = (kind, paint) => composite({
        id: kind,
        where: is(kind),
        channels: { x: { field: 'x' }, y: { field: 'y' } },
        parts: [
            shape({
                id: `${kind}/shape`,
                symbol: SYMBOLS[kind],
                size: R,
                fill: paint.fill,
                stroke: paint.stroke,
                strokeWidth: 1.5,
                edits: [
                    editText(),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    remove({ name: named('remove', kind), gesture: 'commit' }),
                    // The UI's + links the node it adds from here.
                    network.connect({ name: named('branch', kind), gesture: 'commit', defaults: { label: '' } }),
                    ...(kind === 'outcome' ? [create({ name: 'addNode', gesture: 'commit', defaults: { kind: 'outcome', label: 'Outcome' } })] : []),
                ],
                channels: {
                    // Dragged, a node takes its new place among its siblings.
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    text: { field: 'label' },
                },
            }),
            text({
                id: `${kind}/label`,
                fontSize: t.labelSize,
                fill: paint.ink,
                wrap: WRAP,
                lineAnchor: 'bottom',
                dy: -(R + LIFT),
                channels: { text: { field: 'label' } },
            }),
        ],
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
                nodes: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        kind: { type: 'categorical', domain: KINDS },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                },
                // A tree: one parent each, so removing a node removes what grows from it.
                links: {
                    tree: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        label: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { nodes: rows, links: branches },
        layout: [layout.network.tree({ direction: 'right', gap, rankGap, place: 'all' })],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A branch: out of the node's right side, a step, into the next node's left.
            link({
                id: 'branch',
                table: 'links',
                curve: 'step',
                sourceSide: 'right',
                targetSide: 'left',
                gap: 0,
                arrow: false,
                stroke: t.grip,
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: BRANCH_SIZE,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: PLATE,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [editText()],
            }),
            nodeMark('decision', { fill: t.tint, stroke: t.accent, ink: t.question }),
            nodeMark('chance', { fill: t.surface, stroke: t.accent, ink: t.question }),
            nodeMark('outcome', { fill: t.soft, stroke: t.grip, ink: t.label }),
        ],
    };
});

/**
 * The decision tree's controls: + beside a node adds a branch to a new outcome,
 * and a right-click menu on a node adds a branch, sets its kind or removes it.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function decisionTreeUi(chart) {
    const data = () => /** @type {{ nodes: any[], links: any[] }} */ (chart.getData());
    const shapeOf = (/** @type {number} */ index) => chart.scene({ table: 'nodes', index })
        .find((v) => v.channel == null && v.center && /\/shape$/.test(v.mark)) || null;

    // A new outcome linked from row `index`, as one undo step. An outcome that
    // grows a branch becomes a decision.
    const addBranch = (/** @type {number} */ index) => {
        const parent = data().nodes[index];
        if (!parent) return;
        const had = new Set(data().nodes.map((n) => n.id));
        const linksBefore = data().links.length;
        const end = chart.transaction();
        let made = false, linked = false;
        try {
            if (parent.kind === 'outcome') chart.set('kind', 'decision', { index, table: 'nodes' });
            const from = shapeOf(index);
            if (!from || !from.center || !from.box) return;
            // Right of the node and under everything, so it joins as the last branch.
            const m = chart.metrics();
            const lowest = Math.max(...chart.scene({ table: 'nodes' }).map((v) => (v.box ? v.box.y + v.box.height : 0)));
            const x = Math.min(m.innerWidth - R, from.center.x + from.box.width * 2);
            const y = Math.min(m.innerHeight - R, lowest + R);
            chart.control('addNode').emit({ type: 'commit', x, y });
            const added = data().nodes.findIndex((n) => !had.has(n.id));
            if (added < 0) return;
            made = true;
            const to = shapeOf(added);
            const kind = /** @type {Kind} */ (data().nodes[index].kind);
            if (!to || !to.center) return;
            const c = chart.control(named('branch', kind), index);
            c.begin();
            c.emit({ type: 'drag', x: to.center.x, y: to.center.y });
            c.end();
            linked = data().links.length === linksBefore + 1;
        } finally { end(); }
        if (made && !linked && chart.canUndo()) chart.undo();
    };

    const isRoot = (/** @type {any} */ node) => !data().links.some((l) => l.target === node.id);

    return [
        ...KINDS.map((kind) => ui.actions({
            on: { mark: `${kind}/shape` },
            placement: 'right',
            items: [{ icon: 'plus', label: 'Add a branch', onClick: (view) => { if (view.index != null) addBranch(view.index); } }],
        })),
        ui.contextMenu({
            items: ({ view }) => {
                if (!view || view.table !== 'nodes' || view.index == null) return [];
                const index = view.index;
                const node = data().nodes[index];
                if (!node) return [];
                /** @type {import('../types').MenuEntry[]} */
                const items = [
                    { label: 'Add a branch', icon: 'plus', onSelect: () => addBranch(index) },
                    { separator: true },
                    ...KINDS.map((kind) => ({
                        label: NAMES[kind],
                        disabled: node.kind === kind,
                        onSelect: () => { chart.set('kind', kind, { index, table: 'nodes' }); },
                    })),
                ];
                // The root holds the whole tree: it is not removed.
                if (!isRoot(node)) items.push({ separator: true }, { edit: named('remove', node.kind), label: 'Remove' });
                return items;
            },
        }),
    ];
}

export const decisionTree = Object.assign(build, { ui: decisionTreeUi });
