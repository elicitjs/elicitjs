// @vitest-environment jsdom
// plot.track: a value drawn as a length along a route. Only lanes hold value;
// joins are drawn but never counted. `move` on `length` follows the route.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings, compile } from '../src/index.js';
import { routeOf, alongRoute, trackFraction, walkOfTrack, followWalk, lengthAtWalk } from '../src/plot/trackGeometry.js';
import { tick, attach } from './helpers.js';

setWarnings(false);
afterEach(() => setWarnings(false));

// Two lanes 300px long, 10px apart: right along y=50, back left along y=60.
const TWO_LANES = 'M0,50 L300,50 M300,60 L0,60';

describe('trackGeometry', () => {
    it('reads lanes and counts only them', () => {
        const route = routeOf(TWO_LANES);
        expect(route.lanes.length).toBe(2);
        expect(route.total).toBeCloseTo(600);
        // A closed subpath runs back to its start.
        expect(routeOf('M0,0 L10,0 L10,10 Z').total).toBeCloseTo(10 + 10 + Math.hypot(10, 10));
        expect(routeOf('nonsense')).toBeNull();
    });

    it('draws the first fraction, with joins drawn but not counted', () => {
        const route = routeOf(TWO_LANES);
        const [half] = alongRoute(route, 0.25, 'round');
        expect(half[half.length - 1]).toEqual([150, 50]);
        // Into the second lane: one stretch through a round join that bulges right.
        const round = alongRoute(route, 0.75, 'round');
        expect(round.length).toBe(1);
        const end = round[0][round[0].length - 1];
        expect(end[0]).toBeCloseTo(150);
        expect(end[1]).toBeCloseTo(60);
        expect(Math.max(...round[0].map((p) => p[0]))).toBeGreaterThan(300);
        // 'none' draws each lane as its own stretch.
        expect(alongRoute(route, 0.75, 'none').length).toBe(2);
        // At exactly the end of a lane the next join is not drawn.
        const atTurn = alongRoute(route, 0.5, 'round');
        expect(Math.max(...atTurn[0].map((p) => p[0]))).toBeCloseTo(300);
        expect(alongRoute(route, 0, 'round')).toEqual([]);
    });

    it('takes the nearest fraction with no current value', () => {
        const route = routeOf(TWO_LANES);
        const t = { lanes: route.lanes.map((l) => l.pts), total: route.total };
        expect(trackFraction(t, { x: 150, y: 48 })).toBeCloseTo(0.25);
        expect(trackFraction(t, { x: 150, y: 62 })).toBeCloseTo(0.75);
    });

    it('follows the route from the current value instead of jumping lanes', () => {
        const route = routeOf(TWO_LANES);
        const t = { lanes: route.lanes.map((l) => l.pts), total: route.total };
        // Nearer the second lane, but the bar ends on the first: stay on it.
        expect(trackFraction(t, { x: 200, y: 56 }, 100 / 600, 16)).toBeCloseTo(200 / 600);
        // At the turn, the walk crosses into the second lane.
        expect(trackFraction(t, { x: 290, y: 60 }, 299 / 600, 16)).toBeCloseTo(310 / 600, 1);
        // Ending exactly at a lane's end, the bar can carry on into the next lane.
        expect(trackFraction(t, { x: 280, y: 60 }, 0.5, 16)).toBeCloseTo(320 / 600, 1);
        // Clearly on another part of the route (by more than the slack): jump.
        expect(trackFraction(t, { x: 100, y: 60 }, 10 / 600, 0)).toBeCloseTo(500 / 600);
    });
});

describe('a walk along the route', () => {
    const route = routeOf(TWO_LANES);
    const walk = walkOfTrack({ lanes: route.lanes.map((l) => l.pts), join: 'round' });

    it('runs through the joins, which hold no length', () => {
        expect(walk.total).toBeCloseTo(600);
        // Longer than the lanes: the half circle between them.
        expect(walk.w[walk.w.length - 1]).toBeGreaterThan(600 + 10);
        const turn = followWalk(walk, { x: 306, y: 55 });
        expect(lengthAtWalk(walk, turn)).toBeCloseTo(300);
    });

    it('follows the pointer from where it is, never leaving for another lane', () => {
        let at = followWalk(walk, { x: 150, y: 50 });
        expect(lengthAtWalk(walk, at)).toBeCloseTo(150);
        // Straight down onto the other lane: it stays on this one.
        expect(lengthAtWalk(walk, followWalk(walk, { x: 150, y: 60 }, at))).toBeCloseTo(150);
        // Along the lane, round the turn and back along the next.
        for (const p of [{ x: 300, y: 50 }, { x: 305, y: 53 }, { x: 305, y: 57 }, { x: 290, y: 60 }]) at = followWalk(walk, p, at);
        expect(lengthAtWalk(walk, at)).toBeCloseTo(310);
    });
});

describe('plot.track', () => {
    function chart(channels = {}, extra = {}) {
        const el = Elicit({
            width: 400, height: 120, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { name: { type: 'categorical' }, v: { type: 'quantitative', domain: [0, 600] } },
            data: [{ name: 'a', v: 150 }],
            marks: [plot.track({
                path: TWO_LANES, join: 'round',
                channels: { length: { field: 'v', edit: edit.move({ mode: 'absolute' }) }, strokeWidth: { value: 6 }, ...channels },
            })],
            ...extra,
        });
        attach(el);
        return el;
    }
    const nodes = (el) => [...el.dom().querySelectorAll('path')].map((p) => p.__data__).filter((n) => n && n.track);

    it('draws a hit path over the whole route and the bar from the value', async () => {
        const el = chart();
        await tick();
        const [hit, bar] = nodes(el);
        expect(hit.hit).toBe(true);
        expect(Math.max(...hit.points.map((p) => p[0]))).toBeGreaterThan(300);
        expect(bar.d).toMatch(/^M0,50L150,50$/);
        expect(bar.fill).toBe('none');
        expect(bar.track.total).toBeCloseTo(600);
    });

    it('an absolute move drags the end of the bar along the route and round the turn', async () => {
        const el = chart();
        await tick();
        const [, bar] = nodes(el);
        const path = [[150, 50], [250, 50], [298, 52], [306, 55], [298, 60], [200, 60]];
        el.emit({ type: 'dragstart', node: bar, x: path[0][0], y: path[0][1] });
        for (const [x, y] of path.slice(1)) el.emit({ type: 'drag', node: bar, x, y });
        el.emit({ type: 'dragend', node: bar, x: 200, y: 60 });
        // 300 along the first lane, then 100 back along the second.
        expect(el.getData()[0].v).toBeCloseTo(400, 0);
    });

    it('a drag past a nearby lane does not jump onto it', async () => {
        const el = chart();
        await tick();
        const [, bar] = nodes(el);
        el.emit({ type: 'dragstart', node: bar, x: 150, y: 50 });
        el.emit({ type: 'drag', node: bar, x: 100, y: 58 });
        el.emit({ type: 'dragend', node: bar, x: 100, y: 58 });
        expect(el.getData()[0].v).toBeCloseTo(100, 0);
    });

    it('move with no mode is relative: the point grabbed walks along the route, and the end moves as far', async () => {
        const el = chart({ length: { field: 'v', edit: edit.move() } });
        await tick();
        const [, bar] = nodes(el);
        // Grab the middle of the bar: the press writes nothing.
        el.emit({ type: 'dragstart', node: bar, x: 50, y: 50 });
        expect(el.getData()[0].v).toBe(150);
        // 50px along: the end moves 50px, not to the pointer.
        el.emit({ type: 'drag', node: bar, x: 100, y: 50 });
        expect(el.getData()[0].v).toBeCloseTo(200, 0);
        // Straight down onto the next lane: the grabbed point stays on its own.
        el.emit({ type: 'drag', node: bar, x: 100, y: 60 });
        expect(el.getData()[0].v).toBeCloseTo(200, 0);
        // Along, round the turn and 50 back: 300 walked in all.
        for (const [x, y] of [[250, 50], [300, 50], [305, 53], [305, 57], [250, 60]]) el.emit({ type: 'drag', node: bar, x, y });
        el.emit({ type: 'dragend', node: bar, x: 250, y: 60 });
        expect(el.getData()[0].v).toBeCloseTo(450, 0);
    });

    it('a grab inside the bar can still empty it and fill it, by pushing past the ends of the route', async () => {
        const el = chart({ length: { field: 'v', edit: edit.move() } });
        await tick();
        const [, bar] = nodes(el);
        // Grabbed 100 in from the start of a 150 bar: back to the start leaves 50.
        el.emit({ type: 'dragstart', node: bar, x: 100, y: 50 });
        el.emit({ type: 'drag', node: bar, x: 0, y: 50 });
        expect(el.getData()[0].v).toBeCloseTo(50, 0);
        // Pushing on past the start empties it.
        el.emit({ type: 'drag', node: bar, x: -60, y: 50 });
        el.emit({ type: 'dragend', node: bar, x: -60, y: 50 });
        expect(el.getData()[0].v).toBe(0);
        // Grabbed on the empty route ahead of the end: pushing past the far end fills it.
        el.emit({ type: 'dragstart', node: bar, x: 200, y: 50 });
        for (const [x, y] of [[300, 50], [305, 53], [305, 57], [250, 60], [100, 60], [0, 60], [-100, 60], [-250, 60]]) el.emit({ type: 'drag', node: bar, x, y });
        el.emit({ type: 'dragend', node: bar, x: -250, y: 60 });
        expect(el.getData()[0].v).toBe(600);
    });

    it('guide: { track: true } draws the whole route faintly beneath the bar', async () => {
        const el = chart({ length: { field: 'v', edit: edit.move({ guide: { track: true } }) } });
        await tick();
        const route = [...el.dom().querySelectorAll('path')].map((p) => p.__data__).find((n) => n && n.guide && n.background);
        expect(route).toBeTruthy();
        // The whole route, round the turn, in the bar's ink.
        expect(Math.max(...route.points.map((p) => p[0]))).toBeGreaterThan(300);
        expect(route.points[route.points.length - 1]).toEqual([0, 60]);
        expect(route.strokeWidth).toBe(6);
        expect(route.opacity).toBeLessThan(0.5);
        expect(route.pointerEvents).toBe('none');
    });

    it('a press on the empty route ahead of the end writes nothing; a drag from there moves the end as far', async () => {
        const el = chart({ length: { field: 'v', edit: edit.move() } });
        await tick();
        const [, bar] = nodes(el);
        el.emit({ type: 'dragstart', node: bar, x: 250, y: 50 });
        el.emit({ type: 'dragend', node: bar, x: 250, y: 50 });
        expect(el.getData()[0].v).toBe(150);
        el.emit({ type: 'dragstart', node: bar, x: 250, y: 50 });
        el.emit({ type: 'drag', node: bar, x: 290, y: 50 });
        el.emit({ type: 'dragend', node: bar, x: 290, y: 50 });
        expect(el.getData()[0].v).toBeCloseTo(190, 0);
    });

    it('a route guide draws one faint ring per row, each painted before the bars', async () => {
        // The /marks/track progress rings: one unit-form circle per row.
        const el = Elicit({
            width: 460, height: 200, axes: false, motion: false,
            margins: { top: 10, right: 10, bottom: 40, left: 10 },
            schema: { project: { type: 'categorical' }, done: { type: 'quantitative', domain: [0, 100] } },
            data: [{ project: 'Survey', done: 80 }, { project: 'Interviews', done: 35 }, { project: 'Report', done: 10 }],
            marks: [plot.track({
                path: 'M0,-1 A1,1 0 1 1 -0.001,-1',
                channels: {
                    x: { field: 'project' }, size: { value: 50 }, y: { value: 75 },
                    length: { field: 'done', edit: edit.move({ guide: { track: true } }) },
                    stroke: { value: '#50AEB7' }, strokeWidth: { value: 12 },
                },
            })],
        });
        attach(el);
        await tick();
        const paths = [...el.dom().querySelectorAll('path')];
        const faint = paths.filter((p) => p.__data__ && p.__data__.guide && p.__data__.background);
        const bars = paths.filter((p) => p.__data__ && p.__data__.track && !p.__data__.hit && !p.__data__.guide);
        expect(faint.length).toBe(3);
        expect(bars.length).toBe(3);
        for (const f of faint) expect(f.__data__.opacity).toBeLessThan(0.5);
        expect(faint[0].compareDocumentPosition(bars[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('slide still adds to the value', async () => {
        const el = chart({ length: { field: 'v', edit: edit.slide({ axis: 'y', increase: 'down', extent: 100 }) } });
        await tick();
        const [, bar] = nodes(el);
        el.emit({ type: 'dragstart', node: bar, x: 100, y: 50 });
        el.emit({ type: 'drag', node: bar, x: 100, y: 60 });
        el.emit({ type: 'dragend', node: bar, x: 100, y: 60 });
        expect(el.getData()[0].v).toBeCloseTo(210, 0);
    });

    it('places a unit-form path when x, y or size is bound', async () => {
        const el = Elicit({
            width: 200, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { v: { type: 'quantitative', domain: [0, 1] } },
            data: [{ v: 1 }],
            marks: [plot.track({ path: 'M-1,0 L1,0', channels: { length: { field: 'v' }, x: { value: 100 }, y: { value: 40 }, size: { value: 50 } } })],
        });
        attach(el);
        await tick();
        const bar = nodes(el)[1];
        expect(bar.d).toBe('M50,40L150,40');
    });

    it('compiles from JSON', async () => {
        const spec = compile({
            width: 400, height: 120, axes: false,
            schema: { v: { type: 'quantitative', domain: [0, 600] } },
            data: [{ v: 300 }],
            marks: [{ type: 'track', path: TWO_LANES, join: 'straight', channels: { length: { field: 'v', edit: { type: 'move' } } } }],
        });
        const el = Elicit(spec);
        attach(el);
        await tick();
        expect(nodes(el).length).toBe(2);
    });

    it('warns when move on length has no route to read', async () => {
        const seen = [];
        const orig = console.warn;
        console.warn = (m) => seen.push(String(m));
        setWarnings(true);
        try {
            const el = Elicit({
                width: 200, height: 200, axes: false,
                schema: { v: { type: 'quantitative', domain: [0, 10] } },
                data: [{ v: 5 }],
                marks: [plot.shape({ channels: { x: { value: 100 }, y: { value: 100 }, length: { field: 'v', edit: edit.move() } } })],
            });
            attach(el);
            await tick();
            const node = el.dom().querySelector('path').__data__;
            el.emit({ type: 'dragstart', node, x: 100, y: 100 });
            el.emit({ type: 'drag', node, x: 120, y: 100 });
            el.emit({ type: 'dragend', node, x: 120, y: 100 });
        } finally {
            console.warn = orig;
        }
        expect(seen.some((m) => m.includes('length') && m.includes('plot.track'))).toBe(true);
    });
});
