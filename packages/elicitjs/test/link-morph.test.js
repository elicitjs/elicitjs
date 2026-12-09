// @vitest-environment jsdom
// A route that changes form (a side flips, a Z becomes an L) eases from the old
// polyline to the new one under `motion: true`; a route that only follows its node
// is drawn where it is, with no lag.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { blendRoutes, shiftRoute, endMove, moveBy, fractionNear, easeOut } from '../src/core/morph.js';
import { createMotion, morphNodes } from '../src/core/motion.js';
import { attach } from './helpers.js';

setWarnings(false);

describe('blendRoutes', () => {
    const Z = [[0, 0], [50, 0], [50, 40], [100, 40]];
    const L = [[0, 0], [100, 0], [100, 40]];

    it('is the old route at 0 and the goal itself at 1', () => {
        const at0 = blendRoutes(Z, L, L, 0);
        // Every vertex of the old route is drawn.
        for (const p of Z) expect(at0.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9)).toBe(true);
        expect(at0[0]).toEqual([0, 0]);
        expect(at0[at0.length - 1]).toEqual([100, 40]);
        expect(blendRoutes(Z, L, L, 1)).toBe(L);
    });

    it('goes between the two by fraction of length, keeping both routes\' corners', () => {
        const mid = blendRoutes(Z, L, L, 0.5);
        // Both are 140 long. The Z's second corner (50, 40) is at 90 along it, where
        // the L is at (90, 0): halfway is (70, 20).
        expect(mid.some((q) => Math.hypot(q[0] - 70, q[1] - 20) < 1e-6)).toBe(true);
        // The L's corner (100, 0) is at 100 along it, where the Z is at (60, 40).
        expect(mid.some((q) => Math.hypot(q[0] - 80, q[1] - 20) < 1e-6)).toBe(true);
    });

    it('follows a goal that moved since the change, offset by what is left of the change', () => {
        const moved = L.map(([x, y]) => [x + 10, y + 5]);
        const at0 = blendRoutes(Z, L, moved, 0);
        expect(at0[0][0]).toBeCloseTo(10, 9);
        expect(at0[0][1]).toBeCloseTo(5, 9);
        const at1 = blendRoutes(Z, L, moved, 1);
        expect(at1).toBe(moved);
    });
});

describe('the morph helpers', () => {
    it('shiftRoute moves each end by its own shift, the inside by its fraction', () => {
        const out = shiftRoute([[0, 0], [10, 0], [20, 0]], { x: 0, y: 10 }, null);
        expect(out).toEqual([[0, 10], [10, 5], [20, 0]]);
    });

    it('endMove turns what sits at an end with that end\'s last leg', () => {
        const goal = [[0, 0], [100, 0]];
        const drawn = [[0, 0], [100, 0], [100, 50]];
        const m = endMove(goal, drawn, 'target');
        // A marker point 10 px before the goal's tip, along the leg.
        const [x, y] = moveBy(m, 90, 0);
        expect(x).toBeCloseTo(100, 6);
        expect(y).toBeCloseTo(40, 6);
    });

    it('fractionNear and easeOut', () => {
        expect(fractionNear([[0, 0], [100, 0]], { x: 25, y: 7 })).toBeCloseTo(0.25, 9);
        expect(easeOut(0)).toBe(0);
        expect(easeOut(1)).toBe(1);
        expect(easeOut(0.5)).toBeGreaterThan(0.5);
    });
});

describe('a morph track', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date'] }); });
    afterEach(() => { vi.useRealTimers(); });

    const goal = (points, form, ends = [points[0], points.at(-1)]) => new Map([['a', { points, form, ends, label: null }]]);
    const Z = [[0, 0], [50, 0], [50, 40], [100, 40]];
    const L = [[0, 0], [100, 0], [100, 40]];

    it('draws a route that keeps its form at its goal, however far it moved', () => {
        const motion = createMotion(220);
        const morph = motion.morph('m');
        motion.begin();
        expect(morph.step(goal(Z, ['right', 'RDR', 'left'])).size).toBe(0);
        vi.advanceTimersByTime(16); motion.begin();
        const far = Z.map(([x, y]) => [x + 80, y]);
        expect(morph.step(goal(far, ['right', 'RDR', 'left'])).size).toBe(0);
        expect(motion.moving()).toBe(false);
    });

    it('eases a change of form, and ends exactly on the new route', () => {
        const motion = createMotion(220);
        const morph = motion.morph('m');
        motion.begin();
        morph.step(goal(Z, ['right', 'RDR', 'left']));
        const frames = [];
        for (let k = 0; k < 30; k++) {
            vi.advanceTimersByTime(16); motion.begin();
            const out = morph.step(goal(L, ['right', 'RD', 'top']));
            frames.push(out.get('a') ? out.get('a').points : null);
        }
        // The first frames are between the two, and they stop within about 140 ms.
        expect(frames[0]).not.toBeNull();
        expect(frames[1]).not.toBeNull();
        const done = frames.findIndex((f) => f === null);
        expect(done).toBeGreaterThan(3);
        expect(done).toBeLessThanOrEqual(11);
        // The far end moved from the Z's end to the L's: in between on the way.
        const ends = frames.slice(0, done).map((f) => f[f.length - 1]);
        ends.forEach((p) => { expect(p[0]).toBeCloseTo(100, 6); expect(p[1]).toBeCloseTo(40, 6); });
        // The start never moves: that end kept its side.
        frames.slice(0, done).forEach((f) => expect(f[0]).toEqual([0, 0]));
        // Each frame is closer to the L than the last (the Z's first corner, at x 50, fades).
        const bend = frames.slice(0, done).map((f) => Math.min(...f.filter((p) => p[1] > 1e-6 && p[1] < 39).map((p) => Math.abs(p[0] - 100)), 50));
        bend.forEach((d, i) => { if (i) expect(d).toBeLessThanOrEqual(bend[i - 1] + 1e-9); });
        expect(motion.moving()).toBe(false);
    });

    it('keeps each end on its node while the node moves, whether or not it changed side', () => {
        const motion = createMotion(220);
        const morph = motion.morph('m');
        motion.begin();
        morph.step(goal(Z, ['right', 'RDR', 'left']));
        // The target node moves by 6 px a frame, and the form changes on the first.
        for (let k = 1; k < 6; k++) {
            vi.advanceTimersByTime(16); motion.begin();
            const L2 = L.map(([x, y]) => [x, y + 6 * k]);
            L2[0] = [0, 0];
            // The node at the far end sits at (110, 40 + 6k).
            const out = morph.step(goal(L2, ['right', 'RD', 'top'], [[0, 0], [110, 40 + 6 * k]]));
            const p = out.get('a').points;
            // The end eases from where the Z ended, moved with its node: never left behind.
            expect(p[p.length - 1][1]).toBeCloseTo(40 + 6 * k, 6);
            expect(p[0]).toEqual([0, 0]);
        }
    });

    it('draws at once when the row is held or the goals snap', () => {
        const motion = createMotion(220);
        const morph = motion.morph('m');
        motion.begin();
        morph.step(goal(Z, ['right', 'RDR', 'left']));
        vi.advanceTimersByTime(16); motion.begin();
        expect(morph.step(goal(L, ['right', 'RD', 'top']), { fixed: () => true }).size).toBe(0);
        vi.advanceTimersByTime(16); motion.begin();
        expect(morph.step(goal(Z, ['right', 'RDR', 'left']), { snap: true }).size).toBe(0);
    });
});

describe('morphNodes', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date'] }); });
    afterEach(() => { vi.useRealTimers(); });

    const row = (route, form, label) => [
        { type: 'path', points: route, rides: 'route', index: 0 },
        { type: 'path', points: route, rides: 'route', routeForm: form, d: 'M0,0', index: 0 },
        { type: 'path', points: [[route.at(-1)[0] - 8, route.at(-1)[1] - 4], [route.at(-1)[0], route.at(-1)[1]], [route.at(-1)[0] - 8, route.at(-1)[1] + 4]], rides: 'target', index: 0 },
        { type: 'circle', cx: route[0][0], cy: route[0][1], r: 4, rides: 'source', index: 0 },
        { type: 'text', x: label.x, y: label.y, rides: 'label', index: 0 },
    ];

    it('redraws the line, turns the marker and moves the label while a row morphs', () => {
        const motion = createMotion(220);
        const morph = motion.morph('m');
        motion.begin();
        morphNodes(morph, row([[0, 0], [100, 0]], ['right', 'R', 'left'], { x: 50, y: -8 }), {});
        vi.advanceTimersByTime(16); motion.begin();
        const nodes = row([[0, 0], [0, 100]], ['bottom', 'D', 'top'], { x: 8, y: 50 });
        morphNodes(morph, nodes, {});
        const [hit, line, marker, handle, text] = nodes;
        expect(line.d).toBeUndefined();
        expect(line.points).toBe(hit.points);
        // Still near the old route: the end is near (100, 0), not (0, 100).
        const end = line.points.at(-1);
        expect(end[0]).toBeGreaterThan(50);
        // The marker's tip sits on the drawn end.
        expect(marker.points[1][0]).toBeCloseTo(end[0], 6);
        expect(marker.points[1][1]).toBeCloseTo(end[1], 6);
        expect(handle.cx).toBeCloseTo(line.points[0][0], 6);
        // The label left its new place toward its old one.
        expect(text.x).toBeGreaterThan(8);
    });
});

describe('a link with motion in a chart', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
    });
    afterEach(() => { vi.useRealTimers(); });

    const chart = () => {
        const el = Elicit({
            width: 600, height: 400, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        id: { type: 'categorical', key: true },
                        x: { type: 'quantitative', domain: [0, 600] },
                        y: { type: 'quantitative', domain: [400, 0] },
                    },
                    links: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
            data: { nodes: [{ id: 'a', x: 100, y: 200 }, { id: 'b', x: 400, y: 200 }], links: [{ source: 'a', target: 'b' }] },
            marks: [
                plot.link({ id: 'links', curve: 'orthogonal', motion: true, cornerRadius: 0 }),
                plot.rect({ id: 'boxes', edits: [edit.move({ channels: ['x', 'y'], mode: 'relative' })], channels: { x: { field: 'x' }, y: { field: 'y' }, width: { value: 80 }, height: { value: 40 } } }),
            ],
        });
        attach(el);
        vi.advanceTimersByTime(1);
        return el;
    };
    const drawn = (el) => el.scene({ mark: 'links', index: 0 }).find((v) => v.type === 'path' && !v.hit);
    const lineD = (el) => [...el.dom().querySelectorAll('path')].map((p) => p.getAttribute('d')).filter(Boolean);

    it('follows its node at once, and eases only when its form changes', () => {
        const el = chart();
        const node = { index: 1, featureId: 'boxes' };
        const b = el.scene({ mark: 'boxes', index: 1 })[0].center;
        const drawnPoints = () => [...el.dom().querySelectorAll('path')]
            .map((p) => p.__data__).find((d) => d && d.rides === 'route' && !d.hit).points;
        el.emit({ type: 'dragstart', node, x: b.x, y: b.y });
        // Along x only: the same form, drawn at once.
        el.emit({ type: 'drag', node, x: b.x - 40, y: b.y });
        vi.advanceTimersByTime(1);
        expect(el.getData().nodes[1].x).not.toBe(400);
        expect(drawnPoints()).toEqual(drawn(el).route);
        // Below and left of a: the sides flip, and the route eases into the new one.
        el.emit({ type: 'drag', node, x: 110, y: 360 });
        vi.advanceTimersByTime(1);
        const goal = drawn(el).route;
        expect(drawnPoints()).not.toEqual(goal);
        const seen = [];
        for (let k = 0; k < 30; k++) {
            vi.advanceTimersByTime(16);
            seen.push(JSON.stringify(drawnPoints()));
        }
        // Several frames in between, then still, exactly on the route the chart reports.
        expect(new Set(seen).size).toBeGreaterThan(3);
        expect(drawnPoints()).toEqual(goal);
        el.emit({ type: 'dragend', node, x: 110, y: 360 });
        el.destroy();
    });
});
