// @vitest-environment jsdom
// Links between the same two nodes fan apart under `curvature: 'auto'`, whichever
// way each row runs: a reciprocal pair (a→b, b→a) never draws on top of itself,
// on an undirected table or a directed one.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

/** A chart with two nodes and the given links; returns the centre of each link's path. */
async function linkCenters(links, facts = {}) {
    const el = Elicit({
        width: 400, height: 200, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true },
                        x: { type: 'quantitative', domain: [0, 400] },
                        y: { type: 'quantitative', domain: [0, 200] },
                    },
                },
                links: { role: 'links', ...facts, fields: { source: { type: 'source' }, target: { type: 'target' } } },
            },
        },
        data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }], links },
        marks: [
            plot.link({ id: 'flow' }),
            plot.point({ id: 'dot', channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null } } }),
        ],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    await tick();
    return links.map((_, i) => {
        const line = el.scene({ mark: 'flow', index: i }).find((v) => v.type === 'path' && !v.channel);
        return line.center;
    });
}

const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

describe('links sharing a pair of nodes', () => {
    it('undirected: a→b and b→a bow to opposite sides', async () => {
        const [ab, ba] = await linkCenters([{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }]);
        expect(apart(ab, ba)).toBeGreaterThan(5);
    });

    it('undirected: a mixed group of three draws three paths', async () => {
        const c = await linkCenters([
            { source: 'a', target: 'b' }, { source: 'b', target: 'a' }, { source: 'a', target: 'b' },
        ]);
        expect(apart(c[0], c[1])).toBeGreaterThan(5);
        expect(apart(c[1], c[2])).toBeGreaterThan(5);
        expect(apart(c[0], c[2])).toBeGreaterThan(5);
    });

    it('undirected: two a→b links still fan apart', async () => {
        const [p, q] = await linkCenters([{ source: 'a', target: 'b' }, { source: 'a', target: 'b' }]);
        expect(apart(p, q)).toBeGreaterThan(5);
    });

    it('directed: a→b and b→a bow to opposite sides', async () => {
        const [ab, ba] = await linkCenters([{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }], { directed: true });
        expect(apart(ab, ba)).toBeGreaterThan(5);
    });

    it('a lone link stays straight', async () => {
        const [only] = await linkCenters([{ source: 'a', target: 'b' }]);
        expect(only.y).toBeCloseTo(100, 6);
    });
});
