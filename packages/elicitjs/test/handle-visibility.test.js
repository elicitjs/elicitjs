// @vitest-environment jsdom
// When a mark draws its handles: for a channel an edit reaches, for `handles: true`,
// never on a locked row or for an edit staged for later. Two ways a handle used to
// lie about what a gesture would do:
//   · a band sweep's HOVER outlined the row's first node (the lower edge) while
//     the press then locked the upper one — the highlight must name the edge the
//     stroke will paint;
//   · a line drew its vertex handles on LOCKED and CONTEXT rows, which no drag can
//     move — a row handle draws only where a live edit can reach the row.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200: value v sits at y = 200 - 2v; column x sits at x = 100·x.
const yOf = (v) => 200 - 2 * v;
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const schema = { x: { type: 'quantitative', domain: [0, 3] }, lo: { type: 'quantitative', domain: [0, 100] }, hi: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } };

/** The hovered effect's solid outline (the catchment ring is dashed). */
const hoverOutline = (el) => [...el.dom().querySelectorAll('circle.effect')].find((c) => !c.getAttribute('stroke-dasharray'));
/** The handle circles a mark drew (not the effect overlays, not the hit plane). */
const handles = (el) => [...el.dom().querySelectorAll('circle')].filter((c) => !c.classList.contains('effect'));

function band() {
    const el = Elicit({
        ...frame, schema,
        data: [0, 1, 2, 3].map((x) => ({ x, lo: 30, hi: 70 })),
        marks: [plot.areaY({ channels: {
            x: { field: 'x' },
            y1: { field: 'lo', edit: edit.line.sweep() },
            y2: { field: 'hi', edit: edit.line.sweep() },
        } })],
    });
    attach(el);
    return el;
}

describe('a band sweep\'s hover', () => {
    it('outlines the upper edge when the pointer is nearer it', async () => {
        const el = band();
        await tick();
        el.emit({ type: 'hover', x: 100, y: yOf(75) });
        await tick();
        expect(Number(hoverOutline(el).getAttribute('cy'))).toBeCloseTo(yOf(70));
    });
    it('outlines the lower edge when the pointer is nearer it', async () => {
        const el = band();
        await tick();
        el.emit({ type: 'hover', x: 100, y: yOf(25) });
        await tick();
        expect(Number(hoverOutline(el).getAttribute('cy'))).toBeCloseTo(yOf(30));
    });
});

function line(extra) {
    const el = Elicit({
        ...frame, schema,
        data: [0, 1, 2, 3].map((x) => ({ x, y: 50 })),
        marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.line.sweep() } } })],
        ...extra,
    });
    attach(el);
    return el;
}

describe('row handles', () => {
    it('draw on every row of an editable line', async () => {
        const el = line({});
        await tick();
        expect(handles(el).length).toBe(4);
    });
    it('do not draw on locked rows', async () => {
        const el = line({ lock: (d) => d.x < 2 });
        await tick();
        expect(handles(el).map((c) => Number(c.getAttribute('cx')))).toEqual([200, 300]);
    });
    it('do not draw on context rows', async () => {
        const el = line({ context: (d) => d.x === 0 });
        await tick();
        expect(handles(el).length).toBe(3);
    });
    it('draw as ink on every row when an inert line states handles: true', async () => {
        const el = Elicit({
            ...frame, schema,
            data: [0, 1, 2, 3].map((x) => ({ x, y: 50 })),
            context: (d) => d.x < 2,
            marks: [plot.lineY({ handles: true, channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(el);
        await tick();
        expect(handles(el).length).toBe(4);
    });
    it('do not draw while every edit waits for a later stage', async () => {
        const el = Elicit({
            ...frame, schema,
            data: [0, 1, 2, 3].map((x) => ({ x, y: 50 })),
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.line.sweep({ stage: 1 }) } } })],
        });
        attach(el);
        await tick();
        expect(handles(el).length).toBe(0);
        el.setStage(1);
        await tick();
        expect(handles(el).length).toBe(4);
    });
});

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('line and area handles', () => {
    it('draw no handles when nothing can grab them, and do with an edit', async () => {
        setWarnings(false);
        const base = {
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 0, y: 2 }, { x: 1, y: 4 }, { x: 2, y: 3 }],
        };
        const plain = Elicit({ ...base, marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y' } } }), plot.areaY({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] });
        attach(plain);
        await tick();
        expect(plain.dom().querySelectorAll('circle.mark').length).toBe(0);
        const live = Elicit({ ...base, marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })] });
        attach(live);
        await tick();
        expect(live.dom().querySelectorAll('circle.mark').length).toBe(3);
    });
});

describe('handles for a channel with an edit', () => {
    beforeEach(() => { setWarnings(true); });
    // setWarnings also forgets which warnings were already printed.
    afterEach(() => { setWarnings(true); });

    const frame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
    async function mount(spec) {
        const c = Elicit({ ...frame, ...spec });
        attach(c);
        await tick();
        return c;
    }
    /** Handle circles: not the effect overlays. */
    const circles = (c) => nodesOf(c, 'circle').filter((n) => n.channel);
    const trendSchema = {
        x: { type: 'quantitative', domain: [-10, 10] }, y: { type: 'quantitative', domain: [-10, 10] },
        intercept: { type: 'quantitative' }, slope: { type: 'quantitative' },
    };

    it('an area band draws the edge handle of the edited channel only', async () => {
        const c = await mount({
            schema: { ...xy, lo: xy.y, hi: xy.y },
            data: [0, 1, 2, 3].map((x) => ({ x, lo: 30, hi: 70 })),
            marks: [plot.areaY({ channels: {
                x: { field: 'x' },
                y1: { field: 'lo' },
                y2: { field: 'hi', edit: edit.line.sweep() },
            } })],
        });
        expect([...new Set(circles(c).map((n) => n.channel))]).toEqual(['y2']);
    });

    it('a trend draws the intercept grip only when the intercept has an edit', async () => {
        const c = await mount({
            schema: trendSchema,
            data: [{ intercept: 0, slope: 1 }],
            marks: [plot.trend({ channels: {
                intercept: { field: 'intercept' },
                slope: { field: 'slope', edit: edit.trend.slope() },
            } })],
        });
        expect([...new Set(circles(c).map((n) => n.channel))]).toEqual(['slope']);
    });

    it('a trend draws the slope grips only when the slope has an edit', async () => {
        const c = await mount({
            schema: trendSchema,
            data: [{ intercept: 0, slope: 1 }],
            marks: [plot.trend({ channels: {
                intercept: { field: 'intercept', edit: edit.trend.intercept() },
                slope: { field: 'slope' },
            } })],
        });
        expect([...new Set(circles(c).map((n) => n.channel))]).toEqual(['intercept']);
    });
});

describe('stack handles follow lock and stage', () => {
    beforeEach(() => { setWarnings(false); });
    const base = {
        schema: { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q', 'r'] }, v: { type: 'quantitative', domain: [0, 100] } },
        data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }, { c: 'a', k: 'r', v: 10 }],
    };
    const bar = (e) => plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } }, edits: [e] });
    const arc = (e) => plot.arc({ channels: { theta: { field: 'v' } }, edits: [e] });
    const edges = (el) => nodesOf(el, 'circle').filter((n) => n.edge).length;

    it('a live edit draws them', async () => {
        expect(edges(await mount({ ...base, marks: [bar(edit.stack.edge())] }))).toBe(2);
        expect(edges(await mount({ ...base, marks: [arc(edit.stack.edge())] }))).toBe(2);
    });
    it('locked rows draw none', async () => {
        expect(edges(await mount({ ...base, lock: 'seed', marks: [bar(edit.stack.edge())] }))).toBe(0);
        expect(edges(await mount({ ...base, lock: 'seed', marks: [arc(edit.stack.edge())] }))).toBe(0);
    });
    it('an edit staged for later draws none yet', async () => {
        expect(edges(await mount({ ...base, marks: [bar(edit.stack.edge({ stage: 1 }))] }))).toBe(0);
        expect(edges(await mount({ ...base, marks: [arc(edit.stack.edge({ stage: 1 }))] }))).toBe(0);
    });
});

// A handle draws for an edit, and for `handles: true` as ink; `false` draws none.
describe('one handles rule', () => {
    beforeEach(() => { setWarnings(false); });
    const tschema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, intercept: { type: 'quantitative' }, slope: { type: 'quantitative' }, s: { type: 'quantitative' } };
    const tdata = [{ intercept: 2, slope: 0.5, s: 1 }];
    const line = { intercept: { field: 'intercept' }, slope: { field: 'slope' } };
    const circles = (el) => nodesOf(el, 'circle').filter((n) => n.stroke !== 'transparent' || n.fill !== 'transparent');

    it('needle: the hub is ink, always drawn and never a row handle', async () => {
        const schema = { v: { type: 'quantitative', domain: [0, 100] } };
        const data = [{ v: 40 }];
        const hubs = async (o) => nodesOf(await mount({ schema, data, marks: [plot.needle(o)] }), 'circle');
        const inert = await hubs({ channels: { theta: { field: 'v' } } });
        const edited = await hubs({ channels: { theta: { field: 'v', edit: edit.rotate() } } });
        expect(inert.length).toBe(1);
        expect(edited.length).toBe(1);
        expect(inert[0].rowHandle).toBeUndefined();
        expect(edited[0].rowHandle).toBeUndefined();
        // Default: handle paint, as before. `false` and 'hit' paint it in the needle's ink.
        expect(inert[0].fill).toBe(edited[0].fill);
        const plain = await hubs({ handles: false, fill: 'red', channels: { theta: { field: 'v' } } });
        expect(plain.length).toBe(1);
        expect(plain[0].fill).toBe('red');
    });
    it('trendBand: grips show with an edit unless handles is false', async () => {
        const band = (o) => plot.trendBand({ ...o, channels: { ...line, interceptSpread: { field: 's', edit: edit.trend.interceptSpread() } } });
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [band({})] })).length).toBeGreaterThan(0);
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [band({ handles: false })] })).length).toBe(0);
    });
    it('trend: an inert trend draws grips only for handles: true', async () => {
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [plot.trend({ channels: line })] })).length).toBe(0);
        const ink = circles(await mount({ schema: tschema, data: tdata, marks: [plot.trend({ handles: true, channels: line })] }));
        expect(ink.length).toBeGreaterThan(0);
        expect(ink.every((n) => n.rowHandle === false)).toBe(true);
    });
    it('a stacked bar and a pie draw boundary dots for handles: true without an edit', async () => {
        const schema = { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q'] }, v: { type: 'quantitative', domain: [0, 100] } };
        const data = [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }];
        const stacked = (o) => plot.barY({ ...o, channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } } });
        expect(circles(await mount({ schema, data, marks: [stacked({})] })).length).toBe(0);
        expect(circles(await mount({ schema, data, marks: [stacked({ handles: true })] })).length).toBe(1);
        expect(circles(await mount({ schema, data, marks: [stacked({ edits: [edit.stack.edge()] })] })).length).toBe(1);
        const pie = (o) => plot.arc({ ...o, channels: { theta: { field: 'v' }, stack: { field: 'k' } } });
        expect(circles(await mount({ schema, data, marks: [pie({})] })).length).toBe(0);
        expect(circles(await mount({ schema, data, marks: [pie({ handles: true })] })).length).toBe(1);
    });
});
