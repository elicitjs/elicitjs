// placeRow: point, ellipse, shape and image read x, y, size and angle once, so the
// box a network docks to is the one build() draws, missing values included.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';

const linear = (k) => ({ encode: (v, fb) => (v == null || Number.isNaN(+v) ? fb : +v * k), invertible: true, kind: 'continuous' });
const scales = { x: linear(10), y: linear(10) };
const channels = { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's', scale: null }, angle: { field: 'a' } };
const W = 200, H = 100;

const marks = {
    point: () => plot.point({ channels }),
    ellipse: () => plot.ellipse({ channels }),
    shape: () => plot.shape({ channels }),
    image: () => plot.image({ src: 'pic.png', channels }),
};

describe('point-like marks: build and nodeBox agree', () => {
    for (const [name, make] of Object.entries(marks)) {
        it(`${name}: a row with no x or y value is neither drawn nor boxed`, () => {
            const m = make();
            for (const row of [{ x: null, y: 2, s: 4 }, { x: 1, y: NaN, s: 4 }]) {
                expect(m.build([row], scales, W, H)).toEqual([]);
                expect(m.nodeBox(row, 0, [row], scales, W, H)).toBe(null);
            }
        });

        it(`${name}: a row with no size or angle value has the box it is drawn in`, () => {
            const m = make();
            const row = { x: 3, y: 4, s: null, a: null };
            const [node] = m.build([row], scales, W, H);
            const box = m.nodeBox(row, 0, [row], scales, W, H);
            expect(box).toMatchObject({ cx: 30, cy: 40, angle: 0 });
            expect(node.angle).toBeUndefined();
            const drawn = node.type === 'circle' ? node.r
                : node.type === 'ellipse' ? node.rx
                    : node.type === 'rect' ? node.width / 2
                        : node.placed.r;
            expect(box.hw).toBe(drawn);
            expect(box.hh).toBe(node.type === 'ellipse' ? node.ry : drawn);
        });
    }
});
