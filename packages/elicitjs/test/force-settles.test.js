// @vitest-environment jsdom
// layout.network.force run again on its own drawing moves nothing: the engine
// settles layouts on every commit, so a drawing that moved by itself would show.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, layout, onWarning, setWarnings } from '../src/index.js';
import { placeNetwork } from '../src/core/graph/index.js';

const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

/** A connected graph of `n` nodes: a random tree plus `n / 5` more links, the same every run. */
function graph(n, w, h) {
    let seed = 11;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    /** @type {[number, number][]} */
    const edges = [];
    for (let i = 1; i < n; i++) edges.push([Math.floor(rand() * i), i]);
    for (let k = 0; k < Math.floor(n / 5); k++) {
        const a = Math.floor(rand() * n), b = Math.floor(rand() * n);
        if (a !== b) edges.push([a, b]);
    }
    const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, x: 30 + rand() * (w - 60), y: 15 + rand() * (h - 30) }));
    return { nodes, edges };
}

/** The furthest any node moved between two drawings. */
const furthest = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));

/** Pairs of 60 x 30 boxes closer than the 8 px gap, past a rounding allowance. */
function overlapping(rows) {
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
            if (Math.abs(rows[i].x - rows[j].x) < 68 - 0.5 && Math.abs(rows[i].y - rows[j].y) < 38 - 0.5) n++;
        }
    }
    return n;
}

describe('layout.network.force settles for good', () => {
    const schema = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
            links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    };
    /** A chart of `nodes` placed by force, its settled nodes, and the warning codes it raised. */
    function chart(nodes, links) {
        const codes = [];
        const off = onWarning((x) => codes.push(x.code));
        const el = Elicit({
            width: 900, height: 700, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            schema,
            data: { nodes, links },
            marks: [
                plot.link({ id: 'links' }),
                plot.rect({ id: 'nodes', channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } } }),
            ],
            layout: [layout.network.force({ place: 'all' })],
        });
        document.body.appendChild(el.dom());
        mounted.push(el);
        const rows = el.getData().nodes;
        off();
        return { rows, codes };
    }

    for (const n of [50, 100]) {
        it(`writes nothing when run on its own drawing of ${n} nodes`, () => {
            const { nodes, edges } = graph(n, 900, 700);
            const links = edges.map(([s, t]) => ({ source: nodes[s].id, target: nodes[t].id }));
            const first = chart(nodes, links);
            expect(overlapping(first.rows)).toBe(0);
            expect(first.codes).toEqual([]);
            const second = chart(first.rows, links);
            expect(second.rows).toEqual(first.rows);
        });
    }

    it('moves nothing when run on its own drawing of 300 nodes', () => {
        const { nodes, edges } = graph(300, 3000, 2400);
        const run = (pts) => {
            const out = placeNetwork(
                { type: 'network.force', algorithm: 'force', options: { length: 100, gap: 8, place: 'all' } },
                { boxes: pts.map((p) => ({ cx: p.x, cy: p.y, hw: 30, hh: 15 })), edges, unplaced: new Set(), locked: new Set(), held: new Set(), width: 3000, height: 2400 },
            );
            return pts.map((p, i) => out.get(i) || p);
        };
        const first = run(nodes);
        expect(furthest(first, run(first))).toBeLessThan(0.01);
    });
});
