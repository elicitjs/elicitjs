// Link labels are placed by pure geometry: paths, sizes and boxes in, centres out.
import { describe, it, expect } from 'vitest';
import { placeLabels } from '../src/plot/linkLabels.ts';
import { plot } from '../src/index.ts';
import { normalizeSchema } from '../src/core/schema.ts';

const box = (id, cx, cy, hw, hh) => ({ id, cx, cy, hw, hh });
const size = { w: 40, h: 16 };
const overlaps = (a, b) =>
    Math.abs(a.cx - b.cx) < a.hw + b.hw && Math.abs(a.cy - b.cy) < a.hh + b.hh;
const plate = (p, s = size) => ({ cx: p.x, cy: p.y, hw: s.w / 2, hh: s.h / 2 });

describe('placeLabels', () => {
    it('centres a label on the longest straight run, horizontal first', () => {
        // Up 60, right 200, down 60: the horizontal run wins.
        const path = [[0, 100], [0, 40], [200, 40], [200, 100]];
        const [p] = placeLabels([path], [size], []);
        expect(p).toEqual({ x: 100, y: 40 });
    });

    it('prefers a horizontal run to a longer vertical one', () => {
        // Down 170 (counts half) then right 160.
        const [p] = placeLabels([[[0, 0], [0, 170], [160, 170]]], [size], []);
        expect(p).toEqual({ x: 80, y: 170 });
    });

    it('never sits on a corner when a run has room', () => {
        const path = [[0, 0], [60, 0], [60, 30], [160, 30]];
        const [p] = placeLabels([path], [size], []);
        const a = plate(p);
        // The plate lies on one run, clear of both of its ends.
        expect(p.y).toBe(30);
        expect(a.cx - a.hw).toBeGreaterThan(60);
        expect(a.cx + a.hw).toBeLessThan(160);
    });

    it('slides along its run past a box', () => {
        const path = [[0, 0], [300, 0]];
        const blocker = box(1, 150, 0, 20, 10);
        const [p] = placeLabels([path], [size], [blocker]);
        expect(p.y).toBe(0);
        expect(overlaps(plate(p), { ...blocker, hw: blocker.hw + 4, hh: blocker.hh + 4 })).toBe(false);
    });

    it('keeps labels off each other and off boxes when there is room', () => {
        // Six parallel links whose midpoints line up, with boxes between them.
        const paths = [];
        const boxes = [];
        for (let i = 0; i < 6; i++) {
            paths.push([[0, i * 12], [400, i * 12]]);
            boxes.push(box(i + 1, 200 + (i % 2 ? 60 : -60), i * 12, 10, 4));
        }
        const out = placeLabels(paths, paths.map(() => size), boxes);
        const plates = out.map((p) => plate(p));
        for (let i = 0; i < plates.length; i++) {
            for (let k = i + 1; k < plates.length; k++) expect(overlaps(plates[i], plates[k])).toBe(false);
            for (const b of boxes) expect(overlaps(plates[i], b)).toBe(false);
        }
    });

    it('tries the other runs, then the whole path', () => {
        const path = [[0, 0], [100, 0], [100, 200]];
        // The horizontal run is covered; the vertical one is free.
        const [p] = placeLabels([path], [size], [box(1, 50, 0, 60, 12)]);
        expect(p.x).toBe(100);
        expect(p.y).toBeGreaterThan(12 + 8 + 4);
    });

    it('places on a curve and falls back to the midpoint', () => {
        const arc = [];
        for (let k = 0; k <= 40; k++) {
            const t = (k / 40) * Math.PI;
            arc.push([100 - Math.cos(t) * 100, -Math.sin(t) * 60]);
        }
        const [p] = placeLabels([arc], [size], []);
        expect(p.x).toBeCloseTo(100, 0);
        expect(p.y).toBeCloseTo(-60, 0);
        // Nowhere is clear: the midpoint still gets the label.
        const [q] = placeLabels([arc], [size], [box(1, 100, -30, 300, 300), box(2, 0, 0, 1, 1)]);
        expect(q).not.toBeNull();
    });

    it('answers null for no label or no path', () => {
        expect(placeLabels([[[0, 0], [10, 0]], null], [null, size], [])).toEqual([null, null]);
    });

    it('may sit inside a container but not across its edge', () => {
        const group = box(1, 200, 0, 150, 60);
        const inner = box(2, 300, 0, 20, 10);
        const [p] = placeLabels([[[60, 0], [260, 0]]], [size], [group, inner]);
        expect(p).toEqual({ x: 160, y: 0 });
        // A path running out across the edge keeps its label wholly inside or outside.
        const [q] = placeLabels([[[300, 50], [300, 90]]], [{ w: 20, h: 16 }], [group, inner]);
        const a = plate(q, { w: 20, h: 16 });
        const inside = a.cy + a.hh + 4 <= 60;
        const outside = a.cy - a.hh - 4 >= 60;
        expect(inside || outside).toBe(true);
    });

    it('keeps its run while a near-equal run grows past it', () => {
        // Two horizontal runs: the first 100, the second 100 + d.
        const at = (d) => placeLabels([[[0, 0], [100, 0], [100, 40], [200 + d, 40]]], [size], [])[0];
        for (const d of [0, 5, 10, 15]) expect(at(d).y).toBe(0);
        expect(at(60).y).toBe(40);
    });

    it('is deterministic: labels claim room in index order', () => {
        const paths = [[[0, 0], [100, 0]], [[0, 0], [100, 0]]];
        const a = placeLabels(paths, [size, size], []);
        const b = placeLabels(paths, [size, size], []);
        expect(a).toEqual(b);
        expect(a[0]).toEqual({ x: 50, y: 0 });
        expect(overlaps(plate(a[0]), plate(a[1]))).toBe(false);
    });
});

describe('a label beside an end marker (plot.link)', () => {
    const schema = normalizeSchema({
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
            links: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' }, label: { type: 'categorical', open: true } } },
        },
    });
    const identity = { encode: (v, fallback) => (typeof v === 'number' ? v : fallback) };
    const nodeBox = (row) => ({ cx: row.x, cy: row.y, hw: 46, hh: 20 });

    it('keeps 4px more than the usual pad from a crow\'s foot along its line', () => {
        // A short run: centred, the plate would sit 6px from the marker.
        const nodes = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 295, y: 100 }];
        const links = [{ source: 'a', target: 'b', label: 'appears in' }];
        const mark = plot.link({
            curve: 'orthogonal', arrow: 'target', targetArrow: 'zeroOrMany',
            labelBackground: '#fff', labelPadding: 4, fontSize: 10, channels: { text: { field: 'label' } },
        });
        const out = mark.build(links, { x: identity, y: identity }, 600, 300, { tables: { nodes, links }, schema, table: 'links', nodeBox });
        const plateNode = out.find((n) => n.type === 'rect' && n.rides === 'label');
        const back = Math.min(...out.filter((n) => n.rides === 'target' && n.points).flatMap((n) => n.points.map((q) => q[0])));
        expect(plateNode.y + plateNode.height / 2).toBeCloseTo(100, 6);
        expect(back - (plateNode.x + plateNode.width)).toBeGreaterThanOrEqual(8);
    });
});

/** The same numbers on every run. */
const seeded = (s) => () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('a label memo', () => {
    it('gives the places a fresh pass gives, while nodes and sizes change', () => {
        const rand = seeded(7);
        for (let trial = 0; trial < 8; trial++) {
            const nodes = Array.from({ length: 24 }, (_, i) => box(i, rand() * 800, rand() * 800, 30, 14));
            if (trial % 2) nodes.push(box(24, 400, 400, 220, 180));
            const links = Array.from({ length: 45 }, () => [Math.floor(rand() * 24), Math.floor(rand() * 24)]).filter(([a, b]) => a !== b);
            const sizes = links.map(() => (rand() < 0.1 ? null : { w: 20 + rand() * 50, h: 14 }));
            const memo = {};
            for (let step = 0; step < 12; step++) {
                const paths = links.map(([a, b]) => {
                    const [A, B] = [nodes[a], nodes[b]];
                    const mid = (A.cx + B.cx) / 2;
                    return [[A.cx, A.cy], [mid, A.cy], [mid, B.cy], [B.cx, B.cy]];
                });
                const boxes = nodes.map((n) => ({ ...n }));
                expect(placeLabels(paths, [...sizes], boxes, {}, memo)).toEqual(placeLabels(paths, [...sizes], boxes));
                if (step % 4 === 3) sizes[Math.floor(rand() * sizes.length)] = { w: 30 + rand() * 40, h: 14 };
                if (step === 6) { links.pop(); sizes.pop(); }
                const n = nodes[Math.floor(rand() * nodes.length)];
                n.cx += rand() * 60 - 30;
                n.cy += rand() * 60 - 30;
            }
        }
    });
});
