// @vitest-environment jsdom
// A routed link moves with its nodes without jumping: in a mounted chart, one node
// orbiting another changes the link's shape only a few times, and a node far away
// moving changes no other link at all. Read through `chart.scene()`.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { mount, tick } from './helpers.js';

// 1 data unit = 1 px; y runs up.
const spec = () => ({
    width: 1200, height: 1200,
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    axes: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true },
                x: { type: 'quantitative', domain: [0, 1200] },
                y: { type: 'quantitative', domain: [0, 1200] },
            },
            links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        nodes: [
            { id: 'a', x: 300, y: 300 }, { id: 'b', x: 520, y: 300 },
            { id: 'c', x: 150, y: 1000 }, { id: 'd', x: 600, y: 1000 },
        ],
        links: [{ source: 'a', target: 'b' }, { source: 'c', target: 'd' }],
    },
    marks: [
        plot.link({ id: 'links', curve: 'orthogonal', cornerRadius: 0 }),
        plot.rect({
            channels: {
                x: { field: 'x' }, y: { field: 'y' },
                width: { value: 80 }, height: { value: 32 }, cornerRadius: { value: 6 },
            },
        }),
    ],
});

const routeOf = (chart, index) => chart.scene({ mark: 'links', index })[0].route;
// The route's shape: the headings of its legs, corners left out.
const shapeOf = (pts) => {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
        const dx = pts[i][0] - pts[i - 1][0];
        const dy = pts[i][1] - pts[i - 1][1];
        if (Math.abs(dx) > 1e-6 && Math.abs(dy) > 1e-6) continue;
        const h = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U');
        if (out[out.length - 1] !== h) out.push(h);
    }
    return out.join('');
};

describe('routed links move without jumping', () => {
    it('one node orbiting another changes the link\'s shape a few times, and nothing else', async () => {
        const chart = mount(spec());
        await tick();
        const far = routeOf(chart, 1);
        expect(far).toBeTruthy();
        let prev = shapeOf(routeOf(chart, 0));
        let changes = 0;
        const steps = 360;
        for (let k = 1; k <= steps; k++) {
            const t = (k / steps) * Math.PI * 2;
            chart.set('x', 300 + Math.cos(t) * 220, { index: 1, table: 'nodes' });
            chart.set('y', 300 + Math.sin(t) * 160, { index: 1, table: 'nodes' });
            const shape = shapeOf(routeOf(chart, 0));
            if (shape !== prev) changes++;
            prev = shape;
            expect(routeOf(chart, 1)).toEqual(far);
        }
        // Each end takes a new side four times round; each side change is one or two shape changes.
        expect(changes).toBeGreaterThanOrEqual(4);
        expect(changes).toBeLessThanOrEqual(12);
    });

    it('a node far away moving changes no other link\'s line', async () => {
        const chart = mount(spec());
        await tick();
        const near = routeOf(chart, 0);
        for (let k = 1; k <= 40; k++) {
            chart.set('x', 600 + k * 7, { index: 3, table: 'nodes' });
            chart.set('y', 1050 - k * 3, { index: 3, table: 'nodes' });
            expect(routeOf(chart, 0)).toEqual(near);
        }
    });

    it('dragging one node never changes the sides of a link between two other nodes', async () => {
        // a -> b is diagonal, with nothing else at a or b. Far away, e and f
        // join d side by side, then one above the other: the chart's links run
        // the other way, and a -> b keeps its sides.
        const s = spec();
        s.data.nodes = [
            { id: 'a', x: 200, y: 300 }, { id: 'b', x: 420, y: 160 },
            { id: 'd', x: 700, y: 900 }, { id: 'e', x: 900, y: 900 }, { id: 'f', x: 1100, y: 900 },
        ];
        s.data.links = [{ source: 'a', target: 'b' }, { source: 'd', target: 'e' }, { source: 'd', target: 'f' }];
        const chart = mount(s);
        await tick();
        const first = routeOf(chart, 0);
        for (let k = 1; k <= 40; k++) {
            // e and f swing from beside d to below it.
            const t = (k / 40) * (Math.PI / 2);
            chart.set('x', 700 + Math.cos(t) * 200, { index: 3, table: 'nodes' });
            chart.set('y', 900 - Math.sin(t) * 200, { index: 3, table: 'nodes' });
            chart.set('x', 700 + Math.cos(t) * 400, { index: 4, table: 'nodes' });
            chart.set('y', 900 - Math.sin(t) * 400, { index: 4, table: 'nodes' });
            expect(routeOf(chart, 0)).toEqual(first);
        }
    });

    it('reports a link\'s route from end to end and its label on it', async () => {
        const s = spec();
        s.schema.tables.links.fields.note = { type: 'categorical', open: true };
        s.data.links[0].note = 'ships';
        s.marks[0] = plot.link({ id: 'links', curve: 'orthogonal', channels: { text: { field: 'note' } } });
        const chart = mount(s);
        await tick();
        const views = chart.scene({ mark: 'links', index: 0 });
        // Every piece of the row says it: the line, the label, its plate.
        expect(new Set(views.map((v) => JSON.stringify(v.route))).size).toBe(1);
        const { route, labelPoint } = views[0];
        // a's right side (x 300 + 40) to b's left (520 - 40), at y 1200 - 300.
        expect(route[0]).toEqual([340, 900]);
        expect(route[route.length - 1]).toEqual([480, 900]);
        expect(labelPoint.y).toBeCloseTo(900, 6);
        expect(labelPoint.x).toBeGreaterThan(340);
        expect(labelPoint.x).toBeLessThan(480);
        const text = views.find((v) => v.type === 'text');
        expect(text.center.x).toBeCloseTo(labelPoint.x, 6);
        // A copy: changing it changes nothing.
        route[0][0] = -1;
        expect(chart.scene({ mark: 'links', index: 0 })[0].route[0]).toEqual([340, 900]);
        // Anything else reports none; a link with no label has no label point.
        expect(chart.scene({ mark: 'links', index: 1 })[0].labelPoint).toBeNull();
        const rect = chart.scene({ table: 'nodes', index: 0 })[0];
        expect(rect.route).toBeNull();
        expect(rect.labelPoint).toBeNull();
    });
});
