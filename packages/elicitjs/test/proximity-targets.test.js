// @vitest-environment jsdom
// Which nodes a proximity search may take: a locked row is never a target, in
// every search (`targetable` in edit/pick.js), brushRect's box search included.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { nearestNode, nearestMarkOnAxis, rectAt } from '../src/edit/pick.js';
import { tick, mount } from './helpers.js';

describe('a locked row is not a proximity target', () => {
    const rects = [
        { type: 'rect', index: 0, x: 0, y: 0, width: 100, height: 100 },
        { type: 'rect', index: 1, x: 50, y: 50, width: 100, height: 100, locked: true },
    ];

    it('rectAt passes over a locked rect drawn on top to the one beneath', () => {
        expect(rectAt(rects, 75, 75, 0)).toBe(0);
        expect(rectAt(rects, 140, 140, 0)).toBe(null);
    });

    it('nearestNode and nearestMarkOnAxis skip it too', () => {
        const dots = [
            { type: 'circle', index: 0, cx: 0, cy: 0, r: 5 },
            { type: 'circle', index: 1, cx: 10, cy: 10, r: 5, locked: true },
        ];
        expect(nearestNode(dots, 10, 10, 100).index).toBe(0);
        expect(nearestMarkOnAxis(dots, 10, 10, 100, 'x')).toBe(0);
    });

    it('a brushRect drag in the overlap moves the free box, not the locked one above it', async () => {
        const el = mount({
            width: 200, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
            schema: {
                x1: { type: 'quantitative', domain: [0, 100] }, x2: { type: 'quantitative', domain: [0, 100] },
                y1: { type: 'quantitative', domain: [0, 100] }, y2: { type: 'quantitative', domain: [0, 100] },
            },
            data: [{ x1: 10, x2: 50, y1: 10, y2: 50 }, { x1: 30, x2: 70, y1: 30, y2: 70 }],
            lock: (_d, i) => i === 1,
            marks: [plot.rect({
                channels: { x1: { field: 'x1' }, x2: { field: 'x2' }, y1: { field: 'y1' }, y2: { field: 'y2' } },
                edits: [edit.brushRect()],
            })],
        });
        await tick();
        // (40, 40) in data is (80, 120) in px, inside both boxes, away from their edges.
        el.emit({ type: 'dragstart', x: 80, y: 120 });
        el.emit({ type: 'drag', x: 100, y: 120 });
        el.emit({ type: 'dragend', x: 100, y: 120 });
        const [free, locked] = el.getData();
        expect(locked).toEqual({ x1: 30, x2: 70, y1: 30, y2: 70 });
        // A body drag centres the free box on the pointer (x = 50).
        expect(free.x1).toBeCloseTo(30, 6);
        expect(free.x2).toBeCloseTo(70, 6);
    });
});
