// @vitest-environment jsdom
// Several charts on one dataset, as the /dataset examples build them: a gesture in
// one chart writes the shared rows and redraws the others.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, compile, recorder, setWarnings } from '../src/index.ts';
import { tick, attach, captureWarnings } from './helpers.js';

setWarnings(false);

const nodes = (chart, sel) => [...chart.dom().querySelectorAll(sel)].filter((e) => e.__data__ && !e.__data__.ghost);
const attrs = (chart, sel, name) => nodes(chart, sel).map((e) => e.getAttribute(name));
const nodeOf = (chart, sel, index) => ({ ...nodes(chart, sel).find((e) => e.__data__.index === index).__data__ });
const drag = (chart, node, from, to, steps = 8) => {
    chart.emit({ type: 'dragstart', node, ...from });
    for (let i = 1; i <= steps; i++) {
        chart.emit({ type: 'drag', node, x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps });
    }
    chart.emit({ type: 'dragend', node, ...to });
};
const sum = (rows) => rows.reduce((s, d) => s + d.count, 0);

describe('a stacked bar and a waffle over four counts', () => {
    async function linked() {
        const ds = Elicit.dataset({
            schema: {
                cohort: { type: 'categorical', domain: ['100 patients'] },
                outcome: { type: 'categorical', domain: ['Recovers', 'Improves', 'No change', 'Worse'] },
                count: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { cohort: '100 patients', outcome: 'Recovers', count: 40 },
                { cohort: '100 patients', outcome: 'Improves', count: 30 },
                { cohort: '100 patients', outcome: 'No change', count: 20 },
                { cohort: '100 patients', outcome: 'Worse', count: 10 },
            ],
            constraints: [
                constraints.clamp({ min: 0, field: 'count' }),
                constraints.maintainSum({ total: 100, field: 'count', strategy: 'redistribute' }),
            ],
        });
        const split = attach(ds.chart({
            width: 440, height: 140, motion: false, axes: false, margins: { top: 8, right: 16, bottom: 26, left: 16 },
            marks: [plot.barX({
                channels: { y: { field: 'cohort' }, x: { field: 'count' }, stack: { field: 'outcome' }, fill: { field: 'outcome' } },
                edits: [edit.stack.edge()],
            })],
        }));
        const people = attach(ds.chart({
            width: 440, height: 170, motion: false, margins: { top: 8, right: 16, bottom: 26, left: 16 },
            marks: [plot.waffleY({
                multiple: 10,
                channels: { x: { field: 'outcome' }, count: { field: 'count', edit: edit.waffle.fill() }, fill: { field: 'outcome' } },
            })],
        }));
        await tick();
        return { ds, split, people };
    }

    it('dragging the first edge trades Improves for Recovers, keeps the total and repaints the waffle', async () => {
        const { ds, split, people } = await linked();
        const before = ds.getData();
        const cells = attrs(people, 'rect.mark', 'fill');
        const edge = nodes(split, 'circle.mark')[0].__data__;
        const at = { x: edge.cx, y: edge.cy };
        drag(split, { ...edge }, at, { x: at.x + 40, y: at.y });
        await tick();
        const after = ds.getData();
        expect(after[0].count).toBeGreaterThan(before[0].count + 3);
        expect(after[1].count).toBeLessThan(before[1].count - 3);
        expect(after[2].count).toBe(before[2].count);
        expect(after[3].count).toBe(before[3].count);
        expect(Math.abs(sum(after) - 100)).toBeLessThan(1e-6);
        expect(attrs(people, 'rect.mark', 'fill').some((f, i) => f !== cells[i])).toBe(true);
    });

    it('painting the waffle up raises Worse, keeps the total, resizes the stack, and undoes from the waffle', async () => {
        const { ds, split, people } = await linked();
        const before = ds.getData();
        const widths = attrs(split, 'rect.mark', 'width');
        // The top filled cell of the Worse column: filled cells take the row's colour.
        const cells = nodes(people, 'rect.mark').filter((e) => e.__data__.index === 3);
        const colour = cells.find((e) => e.__data__.y === Math.max(...cells.map((c) => c.__data__.y))).getAttribute('fill');
        const worse = cells.filter((e) => e.getAttribute('fill') === colour).map((e) => e.__data__);
        const top = worse.reduce((a, b) => (b.y < a.y ? b : a));
        const at = { x: top.x + top.width / 2, y: top.y + top.height / 2 };
        drag(people, { ...top }, at, { x: at.x, y: at.y - 40 });
        await tick();
        const after = ds.getData();
        expect(after[3].count).toBeGreaterThan(before[3].count + 10);
        expect(Math.abs(sum(after) - 100)).toBeLessThan(1e-6);
        expect(attrs(split, 'rect.mark', 'width').some((w, i) => w !== widths[i])).toBe(true);
        people.undo();
        expect(ds.getData()).toEqual(before);
    });
});

describe('two swept lines and a connected scatter over one column each', () => {
    async function economy() {
        const ds = Elicit.dataset({
            schema: {
                year: { type: 'quantitative', domain: [2026, 2032] },
                unemployment: { type: 'quantitative', domain: [3, 8] },
                inflation: { type: 'quantitative', domain: [1, 6] },
            },
            data: [
                { year: 2026, unemployment: 7.4, inflation: 1.6 },
                { year: 2027, unemployment: 6.6, inflation: 1.9 },
                { year: 2028, unemployment: 5.8, inflation: 2.4 },
                { year: 2029, unemployment: 5.1, inflation: 3.0 },
                { year: 2030, unemployment: 4.6, inflation: 3.7 },
                { year: 2031, unemployment: 4.3, inflation: 4.4 },
                { year: 2032, unemployment: 4.1, inflation: 5.0 },
            ],
        });
        const frame = { width: 400, height: 100, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 } };
        const overTime = (field) => attach(ds.chart({
            ...frame,
            marks: [plot.lineY({ channels: { x: { field: 'year' }, y: { field, edit: edit.move({ pick: 'sweep' }) } } })],
        }));
        const unemployment = overTime('unemployment');
        const inflation = overTime('inflation');
        const tradeOff = attach(ds.chart({
            width: 440, height: 260, axes: false, motion: false, margins: { top: 14, right: 16, bottom: 34, left: 44 },
            marks: [plot.point({ size: 6, channels: { x: { field: 'unemployment' }, y: { field: 'inflation' } }, edits: [edit.move({ channels: ['x', 'y'] })] })],
        }));
        await tick();
        return { ds, unemployment, inflation, tradeOff };
    }

    it('a sweep over one line moves every scatter dot sideways only', async () => {
        const { ds, unemployment, tradeOff } = await economy();
        const before = ds.getData();
        const cx0 = attrs(tradeOff, 'circle.mark', 'cx'), cy0 = attrs(tradeOff, 'circle.mark', 'cy');
        // A value of 7 sits at y = 100 - 100 * (7 - 3) / 5 = 20.
        drag(unemployment, undefined, { x: 2, y: 20 }, { x: 398, y: 20 }, 30);
        await tick();
        const after = ds.getData();
        expect(after.every((d, i) => d.unemployment > 6.5 && d.inflation === before[i].inflation)).toBe(true);
        const cx1 = attrs(tradeOff, 'circle.mark', 'cx'), cy1 = attrs(tradeOff, 'circle.mark', 'cy');
        expect(cx1.every((x, i) => x !== cx0[i])).toBe(true);
        expect(cy1).toEqual(cy0);
    });

    it('a scatter drag writes both columns of one year and moves one point of the other line', async () => {
        const { ds, inflation, tradeOff } = await economy();
        const before = ds.getData();
        const line0 = attrs(inflation, 'circle.mark', 'cy');
        const dot = nodeOf(tradeOff, 'circle.mark', 3);
        drag(tradeOff, dot, { x: dot.cx, y: dot.cy }, { x: dot.cx - 40, y: dot.cy - 30 });
        await tick();
        const after = ds.getData();
        expect(after[3].unemployment).toBeLessThan(before[3].unemployment - 0.3);
        expect(after[3].inflation).toBeGreaterThan(before[3].inflation + 0.3);
        expect(after.every((d, i) => i === 3 || JSON.stringify(d) === JSON.stringify(before[i]))).toBe(true);
        const line1 = attrs(inflation, 'circle.mark', 'cy');
        expect(line1.filter((y, i) => y !== line0[i]).length).toBe(1);
    });
});

describe('a network and bars over its nodes table', () => {
    async function causal() {
        const ds = Elicit.dataset({
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        id: { type: 'categorical', key: true, open: true },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                        importance: { type: 'quantitative', domain: [0, 10], default: 5 },
                    },
                    links: { role: 'links', directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
                },
            },
            data: {
                nodes: [
                    { id: 'Interest rates', x: 16, y: 80, importance: 8 },
                    { id: 'Migration', x: 16, y: 20, importance: 5 },
                    { id: 'New supply', x: 50, y: 88, importance: 6 },
                    { id: 'Speculation', x: 50, y: 12, importance: 3 },
                    { id: 'House prices', x: 84, y: 50, importance: 9 },
                ],
                links: [
                    { source: 'Interest rates', target: 'House prices' },
                    { source: 'Migration', target: 'House prices' },
                ],
            },
        });
        const graph = attach(ds.chart({
            width: 400, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            marks: [
                plot.link({ inset: 3 }),
                plot.node({
                    channels: {
                        x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) },
                        y: { field: 'y' },
                        size: { field: 'importance', scale: { range: [4, 16] } },
                        text: { field: 'id' },
                    },
                    edits: [edit.create()],
                }),
            ],
        }));
        const weights = attach(ds.chart({
            width: 440, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            marks: [plot.barX({ table: 'nodes', channels: { y: { field: 'id' }, x: { field: 'importance', edit: edit.move() } } })],
        }));
        await tick();
        return { ds, graph, weights };
    }

    it('a bar drag writes one node\'s importance and grows that node\'s circle alone', async () => {
        const { ds, graph, weights } = await causal();
        const before = ds.getData().nodes;
        const r0 = attrs(graph, 'circle.mark', 'r');
        const bar = nodeOf(weights, 'rect.mark', 3);
        const end = { x: bar.x + bar.width - 2, y: bar.y + bar.height / 2 };
        drag(weights, bar, end, { x: end.x + 60, y: end.y });
        await tick();
        const after = ds.getData().nodes;
        expect(after[3].importance).toBeGreaterThan(before[3].importance + 1);
        expect(after.every((d, i) => i === 3 || d.importance === before[i].importance)).toBe(true);
        const r1 = attrs(graph, 'circle.mark', 'r');
        expect(Number(r1[3])).toBeGreaterThan(Number(r0[3]));
        expect(r1.filter((r, i) => r !== r0[i]).length).toBe(1);
    });

    it('a click on empty space mints a node with the declared default, and it gets a bar', async () => {
        const { ds, graph, weights } = await causal();
        graph.emit({ type: 'click', x: 200, y: 100 });
        await tick();
        const after = ds.getData().nodes;
        expect(after.length).toBe(6);
        expect(after[5]).toMatchObject({ id: 'Item 1', importance: 5 });
        expect(nodes(weights, 'rect.mark').length).toBe(6);
    });
});

describe('bars that edit and a map that only shows', () => {
    // Two squares side by side: a stand-in for the city's areas.
    const square = (x0) => ({ type: 'Polygon', coordinates: [[[x0, 0], [x0, 1], [x0 + 1, 1], [x0 + 1, 0], [x0, 0]]] });
    async function rent() {
        const ds = Elicit.dataset({
            schema: {
                area: { type: 'categorical' },
                geometry: { type: 'categorical' },
                change: { type: 'quantitative', domain: [-10, 10] },
            },
            data: [
                { area: 'East', geometry: square(1), change: -4 },
                { area: 'West', geometry: square(0), change: 3 },
            ],
        });
        const colour = { field: 'change', scale: { type: 'diverging', scheme: 'dddiverging' } };
        const map = attach(ds.chart({
            width: 300, height: 200, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            projection: { type: 'mercator', domain: { type: 'FeatureCollection', features: [square(0), square(1)].map((g) => ({ type: 'Feature', geometry: g, properties: {} })) } },
            marks: [plot.geoPolygon({ channels: { geometry: { field: 'geometry', scale: null }, fill: colour } })],
        }));
        const bars = attach(ds.chart({
            width: 400, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            marks: [plot.barX({ channels: { y: { field: 'area' }, x: { field: 'change', edit: edit.move() }, fill: colour } })],
        }));
        await tick();
        return { ds, map, bars };
    }

    it('the map has no editable node', async () => {
        const { map } = await rent();
        const shapes = nodes(map, 'path.mark-line');
        expect(shapes.length).toBe(2);
        expect(shapes.every((p) => !p.__data__.editable)).toBe(true);
    });

    it('a bar drag writes one area\'s change and recolours that area alone', async () => {
        const { ds, map, bars } = await rent();
        const before = ds.getData();
        const fills = attrs(map, 'path.mark-line', 'fill');
        // A negative bar's far end is its left side.
        const bar = nodeOf(bars, 'rect.mark', 0);
        const end = { x: bar.x + 2, y: bar.y + bar.height / 2 };
        drag(bars, bar, end, { x: end.x + 60, y: end.y });
        await tick();
        const after = ds.getData();
        expect(after[0].change).toBeGreaterThan(before[0].change + 1);
        expect(after[1].change).toBe(before[1].change);
        expect(attrs(map, 'path.mark-line', 'fill').filter((f, i) => f !== fills[i]).length).toBe(1);
    });
});

describe('a map of pins and bars over the same places', () => {
    it('a click on the map mints a place with the default depth; its bar drags; undo takes both back', async () => {
        const area = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-123.27, 49.20], [-123.27, 49.32], [-123.02, 49.32], [-123.02, 49.20], [-123.27, 49.20]]] } };
        const ds = Elicit.dataset({
            schema: {
                id: { type: 'categorical', key: true },
                lon: { type: 'quantitative', domain: [-123.27, -123.02] },
                lat: { type: 'quantitative', domain: [49.20, 49.32] },
                depth: { type: 'quantitative', domain: [0, 3], default: 0.5 },
            },
            data: [
                { id: 'Item 1', lon: -123.115, lat: 49.272, depth: 1.2 },
                { id: 'Item 2', lon: -123.130, lat: 49.206, depth: 0.8 },
            ],
            constraints: [constraints.count({ max: 8 })],
        });
        const map = attach(ds.chart({
            width: 440, height: 300, motion: false, margins: { top: 8, right: 8, bottom: 8, left: 8 },
            projection: { type: 'mercator', domain: area, inset: 6 },
            marks: [plot.geoPoint({
                channels: { lon: { field: 'lon' }, lat: { field: 'lat' }, size: { field: 'depth', scale: { range: [3, 18] } } },
                edits: [edit.geo.move(), edit.geo.create()],
            })],
        }));
        const depths = attach(ds.chart({
            width: 440, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            marks: [plot.barX({ channels: { y: { field: 'id' }, x: { field: 'depth', edit: edit.move() } } })],
        }));
        await tick();
        const start = ds.getData();
        map.emit({ type: 'click', x: 330, y: 140 });
        await tick();
        const minted = ds.getData();
        expect(minted.length).toBe(3);
        expect(minted[2]).toMatchObject({ id: 'Item 3', depth: 0.5 });
        expect(nodes(depths, 'rect.mark').length).toBe(3);
        const pins = attrs(map, 'circle.mark', 'r');
        expect(pins.length).toBe(3);

        const bar = nodeOf(depths, 'rect.mark', 2);
        const end = { x: bar.x + bar.width - 2, y: bar.y + bar.height / 2 };
        drag(depths, bar, end, { x: end.x + 80, y: end.y });
        await tick();
        expect(ds.getData()[2].depth).toBeGreaterThan(1);
        expect(Number(attrs(map, 'circle.mark', 'r')[2])).toBeGreaterThan(Number(pins[2]));

        ds.undo();
        await tick();
        expect(ds.getData()).toEqual(minted);
        ds.undo();
        await tick();
        expect(ds.getData()).toEqual(start);
        expect(nodes(depths, 'rect.mark').length).toBe(2);
        expect(attrs(map, 'circle.mark', 'r').length).toBe(2);
    });
});

describe('bars and a view-only scatter with a linked hover', () => {
    it('a hover from the scatter leaves the bars draggable', async () => {
        const ds = Elicit.dataset({
            schema: {
                district: { type: 'categorical', domain: ['Ash', 'Birch', 'Cedar'] },
                rent: { type: 'quantitative', domain: [0, 3000] },
                income: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { district: 'Ash', rent: 2400, income: 82 },
                { district: 'Birch', rent: 1500, income: 48 },
                { district: 'Cedar', rent: 1900, income: 71 },
            ],
        });
        const bars = attach(ds.chart({
            width: 300, height: 300, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            marks: [plot.bar({ channels: { x: { field: 'district' }, y: { field: 'rent', edit: edit.move() } } })],
        }));
        const scatter = attach(ds.chart({
            width: 300, height: 200, axes: false, motion: false,
            marks: [plot.point({ channels: { x: { field: 'income' }, y: { field: 'rent' } } })],
        }));
        await tick();
        scatter.emit({ type: 'pointerover', node: nodeOf(scatter, 'circle.mark', 1) });
        expect(ds.getHover()).toBe(1);
        scatter.emit({ type: 'pointerout', node: nodeOf(scatter, 'circle.mark', 1) });
        const bar = nodeOf(bars, 'rect.mark', 0);
        drag(bars, bar, { x: bar.x + bar.width / 2, y: bar.y + 2 }, { x: bar.x + bar.width / 2, y: bar.y + 42 });
        expect(ds.getData()[0].rent).toBeLessThan(2400 - 100);
    });
});

describe('declarative multi-chart specs (`Elicit.charts`)', () => {
    const multiJson = () => ({
        schema: {
            cat: { type: 'categorical', key: true, domain: ['Alpha', 'Beta', 'Gamma'] },
            cost: { type: 'quantitative', domain: [0, 100] },
            impact: { type: 'quantitative', domain: [0, 100] },
        },
        data: [
            { cat: 'Alpha', cost: 40, impact: 70 },
            { cat: 'Beta', cost: 35, impact: 45 },
            { cat: 'Gamma', cost: 25, impact: 80 },
        ],
        constraints: [
            { type: 'clamp', field: 'cost', min: 0, max: 100 },
            { type: 'maintainSum', field: 'cost', total: 100, strategy: 'redistribute' },
        ],
        charts: [
            {
                id: 'budget',
                width: 320,
                height: 200,
                motion: false,
                marks: [{
                    type: 'bar',
                    channels: {
                        x: { field: 'cat' },
                        y: { field: 'cost', edit: { type: 'move', name: 'editCost' } },
                    },
                }],
            },
            {
                id: 'tradeoff',
                width: 320,
                height: 200,
                responsive: 'reflow',
                motion: false,
                marks: [{
                    type: 'point',
                    channels: {
                        x: { field: 'cost', edit: { type: 'move', name: 'editScatterCost' } },
                        y: { field: 'impact', edit: { type: 'move', name: 'editImpact' } },
                    },
                }],
            },
        ],
    });

    it('compiles and builds linked charts via Elicit.charts() while keeping Dataset pure', async () => {
        const group = Elicit.charts(compile(multiJson()));
        const { dataset, charts, destroy } = group;
        for (const c of Object.values(charts)) attach(c);
        await tick();

        // Dataset stays pure data (no DOM methods attached).
        expect('doms' in dataset).toBe(false);
        expect('charts' in dataset).toBe(false);

        expect(Object.keys(charts)).toEqual(['budget', 'tradeoff']);
        expect(charts.budget.id).toBe('budget');
        expect(charts.tradeoff.id).toBe('tradeoff');
        expect(charts.budget.dom().dataset.elicitChart).toBe('budget');
        expect(charts.tradeoff.dom().dataset.elicitChart).toBe('tradeoff');
        expect(charts.budget.dataset).toBe(dataset);
        expect(charts.tradeoff.dataset).toBe(dataset);

        // Per-chart responsiveness: first stays fixed px, second is reflow (100% width).
        expect(charts.budget.dom().style.width).toBe('320px');
        expect(charts.tradeoff.dom().style.width).toBe('100%');

        // Editing through one chart updates the shared dataset and respects maintainSum.
        charts.budget.control('editCost', 0).set(60);
        await tick();
        const rows = dataset.getData();
        expect(rows[0].cost).toBeCloseTo(60, 5);
        expect(rows.reduce((s, r) => s + r.cost, 0)).toBeCloseTo(100, 5);

        // Editing the second chart writes impact and shares one undo stack.
        charts.tradeoff.control('editImpact', 1).set(90);
        await tick();
        expect(dataset.getData()[1].impact).toBeCloseTo(90, 5);
        dataset.undo();
        expect(dataset.getData()[1].impact).toBe(45);
        dataset.undo();
        expect(dataset.getData()[0].cost).toBe(40);

        destroy();
        expect(charts.budget.destroyed).toBe(true);
        expect(charts.tradeoff.destroyed).toBe(true);
    });

    it('accepts a single-chart or widget spec uniformly with the same { dataset, charts, destroy } shape', async () => {
        const single = Elicit.charts(compile({
            id: 'only',
            schema: { cat: ['A', 'B'], n: [0, 100] },
            data: [{ cat: 'A', n: 40 }, { cat: 'B', n: 60 }],
            marks: [{ type: 'bar', channels: { x: 'cat', y: { field: 'n', edit: { type: 'move', name: 'editN' } } } }],
        }));
        attach(single.charts.only);
        await tick();

        expect(Object.keys(single.charts)).toEqual(['only']);
        expect(single.charts.only.id).toBe('only');
        expect(single.charts.only.dom().dataset.elicitChart).toBe('only');
        single.charts.only.control('editN', 0).set(75);
        expect(single.dataset.getData()[0].n).toBeCloseTo(75, 5);
        single.destroy();
        expect(single.charts.only.destroyed).toBe(true);

        const widgetGroup = Elicit.charts(compile({ widget: { type: 'slider', question: 'Score?', domain: [0, 10], value: 5 } }));
        expect(Object.keys(widgetGroup.charts)).toEqual(['chart-0']);
        widgetGroup.destroy();
    });

    it('auto-assigns chart-0 / chart-1 ids when omitted and warns on duplicate ids or wrong constructors', async () => {
        const spec = multiJson();
        delete spec.charts[0].id;
        delete spec.charts[1].id;
        const group = Elicit.charts(compile(spec));
        for (const c of Object.values(group.charts)) attach(c);
        await tick();
        expect(Object.keys(group.charts)).toEqual(['chart-0', 'chart-1']);
        expect(group.charts['chart-0'].id).toBe('chart-0');
        group.destroy();

        const dup = multiJson();
        dup.charts[1].id = 'budget';
        const dupWarnings = captureWarnings(() => {
            const g2 = Elicit.charts(compile(dup));
            expect(Object.keys(g2.charts)).toEqual(['budget', 'budget-2']);
            g2.destroy();
        });
        expect(dupWarnings.some((w) => /duplicate chart id "budget"/.test(w))).toBe(true);

        const elicitWarnings = captureWarnings(() => {
            const c = Elicit(compile(multiJson()));
            c.destroy();
        });
        expect(elicitWarnings.some((w) => /Elicit\.charts\(spec\)/.test(w))).toBe(true);

        const dsWarnings = captureWarnings(() => {
            Elicit.dataset(compile(multiJson()));
        });
        expect(dsWarnings.some((w) => /Elicit\.charts\(spec\)/.test(w))).toBe(true);
        setWarnings(false);
    });

    it('records and round-trips a multi-chart spec with recorder()', () => {
        const rec = recorder();
        const { json } = rec.toJSON({
            schema: { cat: ['A', 'B'], n: [0, 100] },
            data: [{ cat: 'A', n: 40 }, { cat: 'B', n: 60 }],
            charts: [
                { id: 'bars', marks: [rec.plot.bar({ channels: { x: { field: 'cat' }, y: { field: 'n', edit: rec.edit.move() } } })] },
                { id: 'dots', marks: [rec.plot.point({ channels: { x: { field: 'cat' }, y: { field: 'n' } } })] },
            ],
        });
        expect(json.charts).toHaveLength(2);
        expect(json.charts[0].id).toBe('bars');
        expect(json.charts[0].marks[0].type).toBe('bar');
        const group = Elicit.charts(compile(json));
        expect(Object.keys(group.charts)).toEqual(['bars', 'dots']);
        group.destroy();
    });
});
