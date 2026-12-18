// @ts-check
// dataModel.js: tables of fields, and relationships between fields.
// Plain-chart twin: a network whose nodes are tables and fields, a nesting table
// that puts each field in its table, and a links table of relationships.
// `layout.network.layered` places the tables by their links. Its UI preset is
// `dataModel.ui(chart)`.

import { move, create, remove, editText, hierarchy, network } from '../edit/index.js';
import { contain } from '../constraints/index.js';
import { composite, rect, text, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { DIAGRAM } from './palette.js';

const isTable = (/** @type {any} */ d) => d.kind === 'table';
const isField = (/** @type {any} */ d) => d.kind === 'field';
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** A table's name row and a field row, in px. */
const HEAD = 30;
const ROW = 24;
/** The crow's-foot markers an end can draw. */
const ENDS = ['one', 'onlyOne', 'zeroOrOne', 'many', 'oneOrMany', 'zeroOrMany'];

/** @type {(opts?: import('../types').DataModelOptions) => import('../types').ElicitSpec} */
const build = defineWidget('dataModel', (opts, look) => {
    const {
        question = '',
        tables = [],
        relationships = [],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;

    const list = tables.map((tb) => ({
        name: String(tb.name ?? ''),
        fields: (tb.fields || []).map((f) => (typeof f === 'string' ? { name: f, type: '', key: '' } : { name: String(f.name ?? ''), type: f.type ?? '', key: f.key ?? '' })),
    }));
    const ids = uniqueIds(list.map((tb) => slug(tb.name) || 'table'));
    // A table is as wide as its widest field needs.
    const tableW = (/** @type {typeof list[number]} */ tb) => Math.max(150, ...tb.fields.map((f) =>
        48 + measureText(f.name, { fontSize: 11 }) + measureText(String(f.type), { fontSize: 10 }) + 16));

    /** @type {any[]} */
    const nodes = [];
    /** @type {any[]} */
    const nesting = [];
    list.forEach((tb, i) => {
        const w = Math.ceil(tableW(tb));
        nodes.push({ id: ids[i], kind: 'table', name: tb.name, type: '', key: '', w, h: HEAD + 4 });
        tb.fields.forEach((f) => {
            const id = `${ids[i]}.${f.name}`;
            nodes.push({ id, kind: 'field', name: f.name, type: String(f.type), key: String(f.key), w, h: ROW });
            nesting.push({ child: id, parent: ids[i] });
        });
    });
    const links = relationships.map((r) => ({
        source: String(r.source),
        target: String(r.target),
        label: r.label ?? '',
        sourceEnd: r.sourceEnd ?? 'onlyOne',
        targetEnd: r.targetEnd ?? 'zeroOrMany',
    }));

    const margins = boardMargins();
    const rows = list.reduce((s, tb) => s + tb.fields.length, 0);
    const H = height ?? Math.max(400, Math.min(900, 120 + (rows * ROW + list.length * HEAD) / Math.max(1, Math.ceil(Math.sqrt(list.length)))) + margins.top + margins.bottom);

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
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    kind: { type: 'categorical', domain: ['table', 'field'] },
                    name: { type: 'categorical', open: true },
                    type: { type: 'categorical', open: true },
                    key: { type: 'categorical', domain: ['PK', 'FK', ''] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    w: { type: 'quantitative', domain: [0, 2000], default: 150 },
                    h: { type: 'quantitative', domain: [0, 2000], default: HEAD + 4 },
                },
                nesting: {
                    nesting: true,
                    fields: { child: { type: 'child' }, parent: { type: 'parent' } },
                },
                links: {
                    directed: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        label: { type: 'categorical', open: true },
                        sourceEnd: { type: 'categorical', domain: ENDS },
                        targetEnd: { type: 'categorical', domain: ENDS },
                    },
                },
            },
        },
        data: { nodes, nesting, links },
        // Only a table holds fields, and only a field goes in one.
        constraints: [contain({ parent: isTable, child: isField })],
        layout: [
            layout.hierarchy.contain({ where: isTable, padding: { top: HEAD, right: 0, bottom: 4, left: 0 }, fit: true }),
            layout.column({ gap: 0, stretch: true }),
            layout.network.layered({ table: 'links', where: isTable, direction: 'down', gap: 32, rankGap: 40 }),
            layout.dodge({ gap: 24, where: isTable, in: 'roots' }),
        ],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A table: a box with its name. Drag it by either; its fields come with it.
            composite({
                id: 'table',
                where: isTable,
                channels: { x: { field: 'x' }, y: { field: 'y' } },
                parts: [
                    rect({
                        id: 'table/box',
                        cornerRadius: DIAGRAM.cardRadius,
                        fill: t.soft,
                        stroke: t.stroke,
                        strokeWidth: DIAGRAM.borderWidth,
                        edits: [
                            drag,
                            // gesture: 'commit' answers no pointer: only the UI fires these.
                            create({ name: 'addTable', gesture: 'commit', defaults: { kind: 'table', name: 'table', type: '', key: '', w: 150, h: HEAD + 4 } }),
                            // Removing a table removes its fields, and their relationships.
                            remove({ name: 'removeTable', gesture: 'commit' }),
                        ],
                        channels: {
                            x: { field: 'x' },
                            width: { field: 'w', scale: null },
                            height: { field: 'h', scale: null },
                        },
                    }),
                    text({
                        fontSize: 12,
                        fontWeight: 600,
                        fill: t.question,
                        dy: (/** @type {any} */ d) => -d.h / 2 + 16,
                        edits: [drag, editText()],
                        channels: { text: { field: 'name' } },
                    }),
                ],
            }),
            // A field: its key, name and type. Drag it to reorder it, or into
            // another table. Drag from its side to another field to relate them.
            composite({
                id: 'field',
                where: isField,
                channels: {
                    x: { field: 'x' },
                    y: { field: 'y' },
                    ports: {
                        value: ['left', 'right'],
                        edit: network.connect({ name: 'relate', table: 'links', defaults: { label: '', sourceEnd: 'onlyOne', targetEnd: 'zeroOrMany' } }),
                    },
                },
                parts: [
                    rect({
                        id: 'field/row',
                        fill: t.surface,
                        stroke: t.stroke,
                        strokeWidth: DIAGRAM.hairlineWidth,
                        edits: [
                            drag,
                            hierarchy.nest(),
                            // A field made inside a table joins it.
                            create({ name: 'addField', gesture: 'commit', defaults: { kind: 'field', name: 'field', type: 'text', key: '', h: ROW } }),
                            remove({ name: 'removeField', gesture: 'commit' }),
                        ],
                        channels: { width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                    }),
                    text({
                        fontSize: 9, fontWeight: 700, textAnchor: 'middle',
                        fill: t.accent,
                        dx: (/** @type {any} */ d) => -d.w / 2 + 16,
                        channels: { text: { field: 'key' } },
                    }),
                    text({
                        fontSize: 11, fill: t.question, textAnchor: 'start',
                        dx: (/** @type {any} */ d) => -d.w / 2 + 32,
                        edits: [editText()],
                        channels: { text: { field: 'name' } },
                    }),
                    text({
                        fontSize: 10, fill: t.label, textAnchor: 'end',
                        dx: (/** @type {any} */ d) => d.w / 2 - 8,
                        edits: [editText()],
                        channels: { text: { field: 'type' } },
                    }),
                ],
            }),
            // A relationship: right angles between two fields, a crow's foot at each end.
            link({
                id: 'relationship',
                table: 'links',
                curve: 'orthogonal',
                cornerRadius: DIAGRAM.cardRadius,
                arrow: 'both',
                stroke: t.accent,
                strokeWidth: DIAGRAM.connectorWidth,
                fontSize: 10.5,
                fill: t.accent,
                labelBackground: t.tint,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
                channels: {
                    text: { field: 'label' },
                    sourceArrow: { field: 'sourceEnd' },
                    targetArrow: { field: 'targetEnd' },
                },
                edits: [
                    network.rewire(),
                    editText(),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
        ],
    };
});

/**
 * The data model's controls: + under a table adds a field, a bin removes a
 * table or a relationship, and a right-click menu adds a table and sets each
 * end of a relationship.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function dataModelUi(chart) {
    // A new field, made just inside the foot of the table: it joins as its last row.
    const addField = (/** @type {any} */ tb) => chart.control('addField')
        .emit({ type: 'commit', x: tb.center.x, y: tb.box.y + tb.box.height - 3 });
    return [
        ui.actions({ on: { mark: 'table/box' }, placement: 'bottom', items: [{ icon: 'plus', label: 'Add a field', onClick: addField }] }),
        ui.actions({ on: { mark: 'table/box' }, items: [{ edit: 'removeTable', icon: 'trash', label: 'Remove table', tone: 'danger' }] }),
        ui.actions({ on: { mark: 'relationship' }, items: [{ edit: 'unlink', icon: 'trash', label: 'Remove relationship' }] }),
        ui.contextMenu({
            items: [
                { edit: 'addTable', label: 'Add a table' },
                { channel: 'sourceArrow', mark: 'relationship', label: 'Source end', values: ENDS },
                { channel: 'targetArrow', mark: 'relationship', label: 'Target end', values: ENDS },
                { edit: 'removeField', label: 'Remove field' },
                { edit: 'unlink', label: 'Remove relationship' },
            ],
        }),
    ];
}

export const dataModel = Object.assign(build, { ui: dataModelUi });
