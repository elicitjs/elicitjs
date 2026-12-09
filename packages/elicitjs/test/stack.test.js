// @vitest-environment jsdom
// Stacked bars: a negative part warns, and a value channel that is not a field still
// stacks, or says why it cannot. The stack edits (cut, edge, merge) on a bar, a pie
// and a grid of donuts.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, onWarning, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

describe('a stacked bar with a negative value', () => {
    beforeEach(() => { setWarnings(false); });
    // Inner plot 300x200.
    const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    /** Mount a chart and wait for its first render. */
    async function mount(spec) {
        const el = Elicit({ ...frame, ...spec });
        attach(el);
        await tick();
        return el;
    }
    /** Mount with warnings on; returns the chart and what was warned. */
    async function mountWarned(spec) {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(true);
        try {
            const el = await mount(spec);
            return { el, seen };
        } finally {
            console.warn = orig;
            setWarnings(false);
        }
    }

    const schema = { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q', 'r'] }, v: { type: 'quantitative', domain: [-50, 100] } };
    const mark = () => plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } } });
    it('warns once', async () => {
        const { el, seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -20 }, { c: 'a', k: 'r', v: 10 }], marks: [mark()] });
        el.setData([{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -25 }]);
        expect(seen.filter((w) => /stacked bar has a negative value/.test(w)).length).toBe(1);
    });
    it('is quiet when every part is positive', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }], marks: [mark()] });
        expect(seen).toEqual([]);
    });
});

describe('stacked bar with a value channel that is not a field', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    function mount(spec) {
        const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
        attach(c);
        return c;
    }
    const all = (c, sel) => [...c.dom().querySelectorAll(sel)];

    const schema = {
        g: { type: 'categorical', domain: ['a', 'b'] },
        s: { type: 'categorical', domain: ['p', 'q'] },
        v: { type: 'quantitative', domain: [0, 100] },
    };
    const data = [{ g: 'a', s: 'p', v: 20 }, { g: 'a', s: 'q', v: 30 }];
    const stacked = (y) => mount({
        schema, data,
        marks: [plot.barY({ channels: { x: { field: 'g' }, y, stack: { field: 's' }, fill: { field: 's' } } })],
    });
    const rects = (c) => all(c, 'rect.mark')
        .map((r) => ({ y: Number(r.getAttribute('y')), h: Number(r.getAttribute('height')) }));

    it('stacks a { datum } value: each part is that tall, one on top of the other', async () => {
        const c = stackedDatum();
        await tick();
        // The plot is 250 tall over the domain [0, 100]: a datum of 25 is 62.5px.
        const r = rects(c).sort((p, q) => q.y - p.y);
        expect(r).toHaveLength(2);
        expect(r[0].h).toBeCloseTo(62.5);
        expect(r[1].h).toBeCloseTo(62.5);
        expect(r[0].y).toBeCloseTo(250 - 62.5);
        expect(r[1].y).toBeCloseTo(250 - 125);
    });

    it('does not draw zero-height parts for { fn }, and says why', async () => {
        const codes = [];
        const off = onWarning((w) => codes.push(w.code));
        const c = stacked({ fn: (d) => 300 - d.v * 3 });
        await tick();
        off();
        expect(rects(c).filter((x) => x.h > 0).length).toBeGreaterThan(0);
        expect(codes).toContain('channel-form');
    });

    function stackedDatum() {
        return mount({
            schema, data,
            marks: [
                plot.barY({ channels: { x: { field: 'g' }, y: { datum: 25 }, stack: { field: 's' }, fill: { field: 's' } } }),
                plot.point({ channels: { x: { field: 'g' }, y: { field: 'v' } } }),
            ],
        });
    }
});

// The stack edits on the docs' charts: /marks/bar#slice and /marks/arc.
describe('edit.stack.* on a stacked bar', () => {
    beforeEach(() => { setWarnings(false); });
    const nodes = (el, sel) => [...el.dom().querySelectorAll(sel)].map((n) => n.__data__).filter(Boolean);
    const handles = (el) => nodes(el, 'circle').filter((n) => n.edge);
    const segment = (el, year) => nodes(el, 'rect.mark').find((n) => n.data && n.data.year === year);
    const band = (rows, y) => rows.filter((r) => r.year === y);
    const sum = (rows) => rows.reduce((a, r) => a + Number(r.pct), 0);
    // Click the middle of the first segment of a band.
    const cut = async (el, year = '2023') => {
        const s = segment(el, year);
        el.emit({ type: 'click', node: { ...s }, x: s.x + s.width / 2, y: s.y + s.height / 2 });
        await tick();
    };
    const sliced = (holding) => {
        const el = Elicit({
            width: 380, height: 260, margins: { top: 16, right: 16, bottom: 28, left: 40 }, motion: false,
            data: holding
                ? [{ year: '2024', holding: 'VTI', pct: 100 }]
                : [{ year: '2023', asset: 'stocks', pct: 100 }, { year: '2024', asset: 'stocks', pct: 100 }],
            schema: holding
                ? {
                    year: { type: 'categorical', domain: ['2024'] },
                    holding: { type: 'categorical', domain: ['VTI'], open: true },
                    pct: { type: 'quantitative', domain: [0, 100] },
                }
                : {
                    year: { type: 'categorical', domain: ['2023', '2024'] },
                    asset: { type: 'categorical', domain: ['stocks', 'bonds', 'cash', 'gold'] },
                    pct: { type: 'quantitative', domain: [0, 100] },
                },
            marks: [plot.barY({
                channels: { x: { field: 'year' }, y: { field: 'pct' }, stack: { field: holding ? 'holding' : 'asset' } },
                edits: [edit.stack.cut(holding ? { label: 'Holding' } : {}), edit.stack.edge(), edit.stack.merge()],
            })],
        });
        attach(el);
        return el;
    };

    it('a cut splits a segment in place, keeps the totals and adds a boundary', async () => {
        const el = sliced();
        await tick();
        const seed = el.getData();
        expect(seed).toHaveLength(2);
        expect(handles(el)).toHaveLength(0);
        await cut(el);
        const rows = el.getData();
        expect(rows).toHaveLength(3);
        // Spliced beside its sibling, not appended.
        expect(rows.map((r) => r.year)).toEqual(['2023', '2023', '2024']);
        expect(sum(band(rows, '2023'))).toBeCloseTo(100, 6);
        expect(band(rows, '2024')).toEqual(band(seed, '2024'));
        expect(['stocks', 'bonds', 'cash', 'gold']).toContain(rows[1].asset);
        expect(handles(el)).toHaveLength(1);
    });

    it('a closed domain gives each cut its own category, then refuses', async () => {
        const el = sliced();
        await tick();
        for (let k = 0; k < 4; k++) await cut(el);
        const full = el.getData();
        expect(band(full, '2023')).toHaveLength(4);
        expect(new Set(band(full, '2023').map((r) => r.asset)).size).toBe(4);
        await cut(el);
        const refused = el.getData();
        expect(refused).toHaveLength(full.length);
        expect(refused.every((r) => r.asset != null)).toBe(true);
        expect(sum(band(refused, '2023'))).toBeCloseTo(100, 6);
    });

    it('an edge drag moves the two rows it separates; a merge drops one row; undo brings it back', async () => {
        const el = sliced();
        await tick();
        for (let k = 0; k < 4; k++) await cut(el);
        const before = el.getData();
        const h = { ...handles(el)[0] };
        el.emit({ type: 'dragstart', node: h, x: h.cx, y: h.cy });
        el.emit({ type: 'drag', node: h, x: h.cx, y: h.cy - 32 });
        el.emit({ type: 'dragend', node: h, x: h.cx, y: h.cy - 32 });
        await tick();
        const dragged = el.getData();
        expect(dragged.filter((r, i) => r.pct !== before[i].pct)).toHaveLength(2);
        expect(sum(band(dragged, '2023'))).toBeCloseTo(sum(band(before, '2023')), 6);
        expect(band(dragged, '2024')).toEqual(band(before, '2024'));

        const m = { ...handles(el)[0] };
        el.emit({ type: 'dblclick', node: m, x: m.cx, y: m.cy });
        await tick();
        const merged = el.getData();
        expect(merged).toHaveLength(dragged.length - 1);
        expect(sum(band(merged, '2023'))).toBeCloseTo(sum(band(dragged, '2023')), 6);
        el.undo();
        expect(el.getData()).toHaveLength(dragged.length);
    });

    it('an open domain mints a category for every cut, named by `label`', async () => {
        const el = sliced(true);
        await tick();
        for (let k = 0; k < 3; k++) await cut(el, '2024');
        const rows = el.getData();
        expect(rows).toHaveLength(4);
        expect(new Set(rows.map((r) => r.holding)).size).toBe(4);
        expect(rows.filter((r) => String(r.holding).startsWith('Holding '))).toHaveLength(3);
        expect(sum(rows)).toBeCloseTo(100, 6);
    });

    it('two cuts give two boundaries, and each takes focus', async () => {
        const el = sliced();
        await tick();
        await cut(el);
        await cut(el);
        const circles = [...el.dom().querySelectorAll('circle')].filter((c) => c.__data__ && c.__data__.edge);
        expect(circles).toHaveLength(2);
        expect(circles.every((c) => c.getAttribute('tabindex') === '0')).toBe(true);
    });
});

describe('edit.stack.* on a pie', () => {
    beforeEach(() => { setWarnings(false); });
    const nodes = (el, sel) => [...el.dom().querySelectorAll(sel)].map((n) => n.__data__).filter(Boolean);
    const handles = (el) => nodes(el, 'circle').filter((n) => n.edge);
    const total = (rows) => rows.reduce((a, r) => a + Number(r.share), 0);
    // Inner plot 260 x 260: the centre is (130, 130).
    const pie = (data, edits, extra = {}) => {
        const el = Elicit({
            width: 300, height: 300, margins: { top: 20, right: 20, bottom: 20, left: 20 }, axes: false, motion: false,
            data,
            schema: {
                category: { type: 'categorical', domain: ['housing', 'food', 'transport', 'savings', 'other'] },
                party: { type: 'categorical' },
                share: { type: 'quantitative', domain: [0, 100] },
            },
            marks: [plot.arc({ outerRadius: 100, channels: { theta: { field: 'share' }, ...extra }, edits })],
        });
        attach(el);
        return el;
    };
    const drag = (el, node, pts) => {
        el.emit({ type: 'dragstart', node, ...pts[0] });
        for (const p of pts.slice(1)) el.emit({ type: 'drag', node, ...p });
        el.emit({ type: 'dragend', node, ...pts[pts.length - 1] });
    };
    // Points that swing `from` about `pivot` by up to `deg` degrees.
    const swing = (from, pivot, deg, steps = 12) => Array.from({ length: steps + 1 }, (_, i) => {
        const a = (deg * i / steps) * Math.PI / 180;
        const dx = from.x - pivot.x, dy = from.y - pivot.y;
        return { x: pivot.x + dx * Math.cos(a) - dy * Math.sin(a), y: pivot.y + dx * Math.sin(a) + dy * Math.cos(a) };
    });

    it('an edge drag around the ring changes the shares and keeps the total', async () => {
        const seed = [{ party: 'D', share: 40 }, { party: 'R', share: 35 }, { party: 'O', share: 25 }];
        const el = pie(seed, [edit.stack.edge()], { fill: { field: 'party' } });
        await tick();
        const h = { ...handles(el)[0] };
        drag(el, h, swing({ x: h.cx, y: h.cy }, { x: 130, y: 130 }, 18));
        await tick();
        const rows = el.getData();
        expect(rows.map((r) => r.share)).not.toEqual(seed.map((r) => r.share));
        expect(total(rows)).toBeCloseTo(100, 2);
    });

    it('cuts land by direction, take categories from the domain, and a rim handle merges', async () => {
        const el = pie([{ category: 'housing', share: 100 }], [edit.stack.cut(), edit.stack.edge(), edit.stack.merge()],
            { stack: { field: 'category' }, fill: { field: 'category' } });
        await tick();
        for (let k = 0; k < 4; k++) {
            const ang = ((-60 - k * 25) * Math.PI) / 180;
            const at = { x: 130 + Math.cos(ang) * 55, y: 130 + Math.sin(ang) * 55 };
            const hit = el.hit(at);
            const slice = nodes(el, 'path').find((n) => n.sector && n.index === hit.index);
            el.emit({ type: 'click', node: { ...slice }, ...at });
            await tick();
        }
        const cut = el.getData();
        expect(cut).toHaveLength(5);
        expect(new Set(cut.map((r) => r.category)).size).toBe(5);
        expect(total(cut)).toBeCloseTo(100, 6);
        expect(handles(el)).toHaveLength(4);

        const h = { ...handles(el)[0] };
        el.emit({ type: 'dblclick', node: h, x: h.cx, y: h.cy });
        await tick();
        const merged = el.getData();
        expect(merged).toHaveLength(4);
        expect(total(merged)).toBeCloseTo(100, 6);
    });
});

describe('edit.stack.edge on a grid of donuts', () => {
    beforeEach(() => { setWarnings(false); });
    it('draws a donut per band and keeps a drag inside the donut it grabbed', async () => {
        const el = Elicit({
            width: 520, height: 260, margins: { top: 20, right: 20, bottom: 30, left: 20 }, motion: false,
            data: [
                { state: 'IL', party: 'D', share: 55 }, { state: 'IL', party: 'R', share: 38 }, { state: 'IL', party: 'O', share: 7 },
                { state: 'NY', party: 'D', share: 60 }, { state: 'NY', party: 'R', share: 33 }, { state: 'NY', party: 'O', share: 7 },
                { state: 'NC', party: 'D', share: 47 }, { state: 'NC', party: 'R', share: 48 }, { state: 'NC', party: 'O', share: 5 },
            ],
            schema: {
                party: { type: 'categorical' },
                share: { type: 'quantitative', domain: [0, 100] },
                state: { type: 'categorical', domain: ['IL', 'NY', 'NC'] },
            },
            marks: [plot.donut({ edits: [edit.stack.edge()], handleSize: 6, channels: { x: { field: 'state' }, theta: { field: 'share' }, fill: { field: 'party' } } })],
        });
        attach(el);
        await tick();
        const drawn = [...el.dom().querySelectorAll('path')].map((n) => n.__data__).filter((n) => n && n.sector);
        expect(drawn.length).toBeGreaterThanOrEqual(9);
        const edges = [...el.dom().querySelectorAll('circle')].map((n) => n.__data__).filter((n) => n && n.edge);
        expect(edges.length).toBeGreaterThanOrEqual(6);

        const share = (st) => el.getData().filter((r) => r.state === st).map((r) => r.share);
        const il = share('IL'), nc = share('NC');
        // The first handle is IL's; swing it about IL's centre.
        const h = { ...edges[0] };
        const ilSlice = drawn.find((n) => el.getData()[n.index].state === 'IL');
        const pivot = { x: ilSlice.sector.cx ?? ilSlice.cx, y: ilSlice.sector.cy ?? ilSlice.cy };
        const pts = Array.from({ length: 13 }, (_, i) => {
            const a = (28 * i / 12) * Math.PI / 180;
            const dx = h.cx - pivot.x, dy = h.cy - pivot.y;
            return { x: pivot.x + dx * Math.cos(a) - dy * Math.sin(a), y: pivot.y + dx * Math.sin(a) + dy * Math.cos(a) };
        });
        el.emit({ type: 'dragstart', node: h, ...pts[0] });
        for (const p of pts.slice(1)) el.emit({ type: 'drag', node: h, ...p });
        el.emit({ type: 'dragend', node: h, ...pts[12] });
        await tick();
        const sum = (a) => a.reduce((x, y) => x + y, 0);
        expect(share('IL')).not.toEqual(il);
        expect(sum(share('IL'))).toBeCloseTo(sum(il), 2);
        expect(share('NC')).toEqual(nc);
    });
});
