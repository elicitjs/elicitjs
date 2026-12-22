// Link end markers are pure geometry: a name, a tip, a direction and a size in,
// polylines out. The triangle must match today's arrowhead; every marker must
// turn rigidly with the link and stay within its declared reach.
import { describe, it, expect } from 'vitest';
import {
    LINK_MARKERS, LINK_MARKER_NAMES, markerFor, markerShape, placeMarker, markerNodes,
} from '../src/plot/linkMarkers.ts';

// The arrowhead `link.ts` draws today, as its three vertices.
function arrowVertices(x, y, dir, size) {
    const w = size * 0.5;
    return [
        [x + dir.x * size, y + dir.y * size],
        [x - dir.y * w, y + dir.x * w],
        [x + dir.y * w, y - dir.x * w],
    ];
}

const unit = (deg) => {
    const a = (deg * Math.PI) / 180;
    return { x: Math.cos(a), y: Math.sin(a) };
};
const ANGLES = [0, 30, 90, 135, 180, 247, 315];
const close = (a, b) => a.forEach((p, i) => {
    expect(p[0]).toBeCloseTo(b[i][0], 9);
    expect(p[1]).toBeCloseTo(b[i][1], 9);
});

describe('link markers', () => {
    it('triangle at size 6 is the arrowhead link draws today', () => {
        for (const deg of ANGLES) {
            const dir = unit(deg);
            const end = { x: 40, y: -12 };
            // Today the link stops `size` short and the tip sits `size` beyond.
            const tip = { x: end.x + dir.x * 6, y: end.y + dir.y * 6 };
            for (const sw of [1, 1.5, 2]) {
                const m = markerFor('triangle', tip, dir, 6, sw);
                expect(m.parts).toHaveLength(1);
                expect(m.parts[0].closed).toBe(true);
                expect(m.parts[0].paint).toBe('fill');
                close(m.parts[0].points, arrowVertices(end.x, end.y, dir, 6));
                expect(m.inset).toBe(6);
            }
        }
    });

    it('the names list matches the table', () => {
        expect(LINK_MARKER_NAMES).toEqual(Object.keys(LINK_MARKERS));
        expect(LINK_MARKER_NAMES).toEqual([
            'triangle', 'open', 'dot', 'circle', 'diamond', 'hollowTriangle', 'hollowDiamond', 'bar',
            'one', 'onlyOne', 'zeroOrOne', 'many', 'oneOrMany', 'zeroOrMany',
        ]);
    });

    it('an unknown name gives null', () => {
        expect(markerFor('arrowhead', { x: 0, y: 0 }, { x: 1, y: 0 }, 8)).toBeNull();
        expect(markerFor('toString', { x: 0, y: 0 }, { x: 1, y: 0 }, 8)).toBeNull();
        expect(markerShape('constructor', 8)).toBeNull();
    });

    for (const name of LINK_MARKER_NAMES) {
        describe(name, () => {
            for (const [size, sw] of [[6, 1], [8, 1.5], [12, 2], [16, 4]]) {
                it(`is finite, in bounds and behind the tip at size ${size}, stroke ${sw}`, () => {
                    const m = markerShape(name, size, sw);
                    expect(m.parts.length).toBeGreaterThan(0);
                    for (const p of m.parts) {
                        expect(p.points.length).toBeGreaterThan(1);
                        expect(['fill', 'stroke', 'hollow']).toContain(p.paint);
                        for (const [u, v] of p.points) {
                            expect(Number.isFinite(u) && Number.isFinite(v)).toBe(true);
                            // Nothing past the tip, nothing beyond the reach.
                            expect(u).toBeLessThanOrEqual(1e-9);
                            expect(-u).toBeLessThanOrEqual(m.reach + 1e-9);
                        }
                    }
                    expect(m.inset).toBeGreaterThanOrEqual(0);
                    expect(m.inset).toBeLessThanOrEqual(2 * size);
                    expect(m.reach).toBeGreaterThanOrEqual(0);
                    expect(m.reach).toBeLessThanOrEqual(2 * size);
                    expect(m.inset).toBeLessThanOrEqual(m.reach);
                });
            }

            it('turns rigidly with the direction', () => {
                const tip = { x: 100, y: 50 };
                const base = markerFor(name, tip, { x: 1, y: 0 }, 10, 1.5);
                for (const deg of ANGLES) {
                    const dir = unit(deg);
                    const m = markerFor(name, tip, dir, 10, 1.5);
                    expect(m.inset).toBe(base.inset);
                    expect(m.reach).toBe(base.reach);
                    m.parts.forEach((p, i) => {
                        // The +x shape turned about the tip by the same angle.
                        const turned = base.parts[i].points.map(([x, y]) => {
                            const dx = x - tip.x, dy = y - tip.y;
                            return [tip.x + dx * dir.x - dy * dir.y, tip.y + dx * dir.y + dy * dir.x];
                        });
                        close(p.points, turned);
                        expect(p.paint).toBe(base.parts[i].paint);
                    });
                }
            });

            it('touches the tip, or sits half a stroke behind it', () => {
                const m = markerShape(name, 10, 2);
                const front = Math.max(...m.parts.flatMap((p) => p.points.map(([u]) => u)));
                if (name === 'one' || name === 'onlyOne' || name === 'zeroOrOne') {
                    // ER bars stand off the entity; the line runs to the tip.
                    expect(m.inset).toBe(0);
                } else {
                    expect(front).toBeGreaterThanOrEqual(-1 - 1e-9);
                }
            });
        });
    }

    it('the stroke width sets a floor on the size', () => {
        expect(markerShape('many', 6, 4).reach).toBeCloseTo(markerShape('many', 12, 4).reach, 9);
        expect(markerShape('many', 6, 1).reach).toBeLessThan(markerShape('many', 12, 1).reach);
    });

    it('ER markers leave the line running to the tip; arrowheads stop it', () => {
        for (const n of ['one', 'onlyOne', 'zeroOrOne', 'many', 'oneOrMany', 'zeroOrMany']) {
            expect(markerShape(n, 8, 1.5).inset).toBe(0);
        }
        expect(markerShape('triangle', 8, 1.5).inset).toBe(8);
        expect(markerShape('circle', 8, 1.5).inset).toBeGreaterThan(0);
    });

    it('the nearer symbol is the maximum: the foot sits at the tip, the ring beyond', () => {
        const m = markerShape('zeroOrMany', 10, 1);
        const foot = m.parts.find((p) => p.paint === 'stroke');
        const ring = m.parts.find((p) => p.paint === 'hollow');
        expect(Math.max(...foot.points.map(([u]) => u))).toBe(0);
        expect(Math.max(...ring.points.map(([u]) => u))).toBeLessThan(Math.min(...foot.points.map(([u]) => u)));
    });

    it('markerNodes paints each part by its role', () => {
        const m = placeMarker(markerShape('zeroOrMany', 8, 1.5), { x: 0, y: 0 }, { x: 0, y: 1 });
        const nodes = markerNodes(m, { color: '#333', background: '#fff', strokeWidth: 1.5 });
        expect(nodes.every((n) => n.type === 'path' && Array.isArray(n.points))).toBe(true);
        const hollow = nodes.find((n) => n.closed);
        expect(hollow).toMatchObject({ fill: '#fff', stroke: '#333', strokeWidth: 1.5 });
        expect(nodes[0]).toMatchObject({ fill: 'none', stroke: '#333' });
        const tri = markerNodes(markerShape('triangle', 8, 1), { color: 'red', background: '#fff', strokeWidth: 1 });
        expect(tri[0]).toMatchObject({ fill: 'red', stroke: 'none', closed: true });
    });
});
