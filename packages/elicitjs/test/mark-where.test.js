// @vitest-environment jsdom
// A mark's `where`: the rows it draws. Several marks draw different kinds of row
// from one table, and each node keeps its dataset row index.
import { describe, it, expect } from 'vitest';
import { plot, edit, compile } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const show = async (spec) => { const el = mount(spec); await tick(); return el; };

const px = { scale: null };
const at = { x: { field: 'x', ...px }, y: { field: 'y', ...px } };
const rows = [
    { kind: 'a', x: 100, y: 100 },
    { kind: 'b', x: 300, y: 100 },
    { kind: 'a', x: 100, y: 250 },
];
const flat = (marks) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
    schema: { kind: { type: 'categorical' }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
    data: rows,
    marks,
});
const indexes = (el, mark) => [...new Set(el.scene({ mark }).map((v) => v.index))].sort();

describe('where on a mark', async () => {
    it('draws only the rows it takes, each node at its dataset index', async () => {
        const el = await show(flat([
            plot.rect({ id: 'box', width: 40, height: 20, where: (d) => d.kind === 'a', channels: at }),
            plot.text({ id: 'label', where: (d) => d.kind === 'b', channels: { ...at, text: { field: 'kind' } } }),
        ]));
        expect(indexes(el, 'box')).toEqual([0, 2]);
        expect(indexes(el, 'label')).toEqual([1]);
    });

    it('is called with the row, its index and the table', async () => {
        const seen = [];
        await show(flat([plot.point({ id: 'p', where: (d, i, all) => { seen.push([d.kind, i, all.length]); return true; }, channels: at })]));
        expect(seen).toContainEqual(['b', 1, 3]);
    });

    it('answers a pointer only for its rows', async () => {
        const el = await show(flat([
            plot.rect({ id: 'box', width: 40, height: 20, where: (d) => d.kind === 'a', channels: at, edits: [edit.move()] }),
        ]));
        expect(el.hit({ x: 100, y: 100 })).toMatchObject({ mark: 'box', index: 0 });
        expect(el.hit({ x: 300, y: 100 })).toBe(null);
    });

    it('reaches every part of a composite', async () => {
        const el = await show(flat([
            plot.composite({
                id: 'g', where: (d) => d.kind === 'b', channels: at,
                parts: [plot.rect({ width: 40, height: 20 }), plot.text({ channels: { text: { field: 'kind' } } })],
            }),
        ]));
        expect(indexes(el, 'g/0')).toEqual([1]);
        expect(indexes(el, 'g/1')).toEqual([1]);
    });

    it('lets a part keep its own where inside a composite', async () => {
        const el = await show(flat([
            plot.composite({
                id: 'g', where: (d) => d.kind === 'a', channels: at,
                parts: [plot.rect({ width: 40, height: 20 }), plot.text({ where: () => true, channels: { text: { field: 'kind' } } })],
            }),
        ]));
        expect(indexes(el, 'g/0')).toEqual([0, 2]);
        expect(indexes(el, 'g/1')).toEqual([0, 1, 2]);
    });

    it('warns and draws every row on a series mark', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = await show(flat([plot.line({ id: 'l', where: (d) => d.kind === 'a', channels: at })]));
        });
        expect(lines.some((m) => m.includes('ignored-option') && m.includes('one path'))).toBe(true);
        expect(el.scene({ mark: 'l' }).length).toBeGreaterThan(0);
    });

    it('warns on a where that is not a function', async () => {
        const lines = await captureWarnings(async () => {
            await show(flat([plot.point({ id: 'p', where: 'a', channels: at })]));
        });
        expect(lines.some((m) => m.includes('invalid-value') && m.includes('`where` takes a function'))).toBe(true);
    });

    it('compiles from JSON', async () => {
        const spec = compile({
            ...flat([]),
            marks: [{ type: 'rect', id: 'box', width: 40, height: 20, where: { expr: "datum.kind === 'a'" }, channels: at }],
        });
        expect(indexes(await show(spec), 'box')).toEqual([0, 2]);
    });
});

describe('where on node marks', async () => {
    const schema = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, kind: { type: 'categorical' }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
            links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    };
    const net = (marks) => ({
        width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
        schema,
        data: {
            nodes: [{ id: 'A', kind: 'a', x: 100, y: 100 }, { id: 'B', kind: 'b', x: 300, y: 100 }],
            links: [{ source: 'A', target: 'B' }],
        },
        marks: [plot.link({ id: 'link', inset: 0, arrow: false }), ...marks],
    });

    it('gives each row the box of the first mark that takes it', async () => {
        const el = await show(net([
            plot.rect({ id: 'wide', width: 100, height: 20, where: (d) => d.kind === 'a', channels: at }),
            plot.point({ id: 'dot', size: 5, where: (d) => d.kind === 'b', channels: at }),
        ]));
        const xs = el.scene({ mark: 'link' }).filter((v) => v.type === 'path' && v.box).flatMap((v) => [v.box.x, v.box.x + v.box.width]);
        expect(xs.length).toBeGreaterThan(0);
        // A's end on the wide box's edge, B's on the dot's, not on a 100px box round B.
        expect(Math.min(...xs)).toBeCloseTo(150, 0);
        expect(Math.max(...xs)).toBeGreaterThan(290);
    });

    it('gives a row no mark takes no box, so the link meets its centre', async () => {
        for (const curve of ['line', 'bezier']) {
            const el = await show({
                ...net([plot.point({ id: 'dot', size: 15, where: (d) => d.kind === 'a', channels: at })]),
                marks: [plot.link({ id: 'link', inset: 0, arrow: false, curve }), plot.point({ id: 'dot', size: 15, where: (d) => d.kind === 'a', channels: at })],
            });
            const [route] = el.scene({ mark: 'link' }).filter((v) => v.route).map((v) => v.route);
            // A's end on the dot's edge; B, which no mark draws, at its centre.
            expect(route[0][0]).toBeCloseTo(115, 0);
            expect(route[route.length - 1][0]).toBeCloseTo(300, 0);
        }
    });

    it('draws a loop on a row no mark takes as on a node with no box', async () => {
        const loopOn = async (where) => {
            const el = await show({
                ...net([]),
                schema: { ...schema, tables: { ...schema.tables, links: { ...schema.tables.links, selfLoops: true } } },
                data: { nodes: [{ id: 'A', kind: 'a', x: 100, y: 100 }, { id: 'B', kind: 'b', x: 300, y: 100 }], links: [{ source: 'B', target: 'B' }] },
                marks: [plot.link({ id: 'link', inset: 0, arrow: false }), plot.point({ id: 'dot', size: 15, where, channels: at })],
            });
            return el.scene({ mark: 'link' }).filter((v) => v.route).map((v) => v.route)[0];
        };
        // B is drawn by no mark: its loop is the one a node with no box gets, not one
        // docked on a stand-in box.
        const none = await loopOn((d) => d.kind === 'a');
        const boxed = await loopOn(() => true);
        expect(none).toBeTruthy();
        expect(none).not.toEqual(boxed);
        // The loop starts at B's centre.
        expect(none[0][0]).toBeCloseTo(300, 0);
        expect(none[0][1]).toBeCloseTo(100, 0);
    });

    it('puts each mark\'s ports on its own rows, with no overlap warning', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = await show(net([
                plot.rect({ id: 'wide', width: 100, height: 20, where: (d) => d.kind === 'a', channels: { ...at, ports: { value: true } } }),
                plot.point({ id: 'dot', size: 5, where: (d) => d.kind === 'b', channels: { ...at, ports: { value: true } } }),
            ]));
        });
        expect(lines.some((m) => m.includes('ports'))).toBe(false);
        expect(indexes(el, 'wide/ports')).toEqual([0]);
        expect(indexes(el, 'dot/ports')).toEqual([1]);
    });

    it('still warns when two port hosts take the same row', async () => {
        const lines = await captureWarnings(async () => {
            await show(net([
                plot.rect({ id: 'wide', width: 100, height: 20, channels: { ...at, ports: { value: true } } }),
                plot.point({ id: 'dot', size: 5, where: (d) => d.kind === 'b', channels: { ...at, ports: { value: true } } }),
            ]));
        });
        expect(lines.some((m) => m.includes('edit-conflict') && m.includes('ports'))).toBe(true);
    });
});

describe('two marks over parts of the rows', () => {
    it('a drag moves a row the edited mark takes, and not one only the inert mark takes', async () => {
        // The /concepts "marks take rows" example. Inner plot 330x196 over n in [0, 60].
        const el = await show({
            width: 380, height: 240, motion: false, margins: { top: 16, right: 16, bottom: 28, left: 34 },
            data: [
                { year: 2020, n: 22, kind: 'known' }, { year: 2021, n: 30, kind: 'known' },
                { year: 2022, n: 27, kind: 'known' }, { year: 2023, n: 36, kind: 'known' },
                { year: 2024, n: 40, kind: 'guess' }, { year: 2025, n: 44, kind: 'guess' },
            ],
            schema: {
                year: { type: 'ordinal', domain: [2020, 2021, 2022, 2023, 2024, 2025] },
                n: { type: 'quantitative', domain: [0, 60] },
                kind: { type: 'categorical', domain: ['known', 'guess'] },
            },
            marks: [
                plot.point({ id: 'known', where: (d) => d.kind === 'known', channels: { x: { field: 'year' }, y: { field: 'n' } } }),
                plot.point({ id: 'guess', where: (d) => d.kind === 'guess', channels: { x: { field: 'year' }, y: { field: 'n', edit: edit.move() } } }),
            ],
        });
        const drag = (i) => {
            const v = el.scene({ index: i }).find((s) => s.center);
            const { x, y } = v.center;
            el.emit({ type: 'dragstart', x, y });
            el.emit({ type: 'drag', x, y: y - 40 });
            el.emit({ type: 'dragend', x, y: y - 40 });
        };
        drag(5);
        expect(el.getData()[5].n).toBeGreaterThan(44);
        drag(3);
        expect(el.getData()[3].n).toBe(36);
    });
});
