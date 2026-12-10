// @vitest-environment jsdom
// `null` at an end of a quantitative or temporal domain means "no limit on this
// side", in JS and JSON alike: [0, null] is [0, Infinity]. The other end still
// clamps writes and checks seed rows, and the recorder writes an infinite end as
// null, so a spec survives JS -> JSON -> compile.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, elements, edit, constraints, compile, recorder, onWarning } from '../src/index.js';
import { attach, tick } from './helpers.js';

/** @type {any[]} */
let seen = [];
onWarning((w) => seen.push(w));
afterEach(() => { seen = []; });

const q = (domain, n = 5) => Elicit.dataset({
    schema: { n: { type: 'quantitative', domain } },
    data: [{ n }],
});
const written = (ds, v) => { ds.set('n', v, { index: 0 }); return ds.getData()[0].n; };

describe('an open end of a quantitative domain', () => {
    for (const domain of [[0, null], [0, Infinity]]) {
        it(`[0, ${domain[1]}] clamps only below`, () => {
            const ds = q(domain);
            expect(written(ds, 50)).toBe(50);
            expect(written(ds, -5)).toBe(0);
            expect(seen.filter((w) => w.code === 'out-of-domain')).toEqual([]);
        });
    }

    it('[null, 0] clamps only above', () => {
        const ds = q([null, 0], -5);
        expect(written(ds, -50)).toBe(-50);
        expect(written(ds, 5)).toBe(0);
    });

    it('reports a seed row past the closed end', () => {
        q([0, null], -5);
        expect(seen.some((w) => w.code === 'out-of-domain' && /"n"/.test(w.message))).toBe(true);
    });

    it('is stored as an infinite end', () => {
        expect(q([0, null]).getSchema().n.domain).toEqual([0, Infinity]);
        expect(q([null, 0]).getSchema().n.domain).toEqual([-Infinity, 0]);
    });

    it('is taken by setDomain, and restored by setDomain(null)', () => {
        const ds = q([0, 10]);
        expect(ds.setDomain('n', [0, null])).toBe(true);
        expect(ds.getSchema().n.domain).toEqual([0, Infinity]);
        // A domain grown past the declared one widens the limit on values.
        expect(written(ds, 50)).toBe(50);
        expect(ds.setDomain('n', null)).toBe(true);
        expect(ds.getSchema().n.domain).toEqual([0, 10]);
        expect(written(ds, 50)).toBe(10);
        expect(ds.setDomain('n', [null, 3])).toBe(true);
        expect(ds.getSchema().n.domain).toEqual([-Infinity, 3]);
        expect(written(ds, -50)).toBe(-50);
        expect(seen.filter((w) => w.code === 'bad-call')).toEqual([]);
    });
});

describe('an open end of a temporal domain', () => {
    it('[date, null] clamps only before the date', () => {
        const ds = Elicit.dataset({
            schema: { t: { type: 'temporal', domain: ['2020-01-01', null] } },
            data: [{ t: new Date('2020-06-01') }],
        });
        ds.set('t', new Date('2090-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(new Date('2090-01-01').getTime());
        ds.set('t', new Date('1990-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(new Date('2020-01-01').getTime());
    });
});

describe('JS -> JSON -> compile', () => {
    it('records an infinite end as null and reads it back as open', () => {
        const rec = recorder();
        const { json } = rec.toJSON({ schema: { n: { type: 'quantitative', domain: [0, Infinity] } }, data: [{ n: 5 }] });
        expect(json.schema.n.domain).toEqual([0, null]);
        const ds = Elicit.dataset(compile(JSON.parse(JSON.stringify(json))));
        expect(written(ds, 50)).toBe(50);
        expect(written(ds, -5)).toBe(0);
        expect(seen.filter((w) => w.code === 'out-of-domain')).toEqual([]);
    });
});

describe('the axis', () => {
    const draw = (domain) => {
        const chart = Elicit({
            width: 300, height: 200,
            schema: { x: { type: 'quantitative', domain }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 5, y: 2 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
            elements: [elements.axis({ channel: 'x' })],
        });
        attach(chart);
        const html = chart.dom().innerHTML;
        chart.destroy();
        return html;
    };
    it('draws [0, null] as it draws [0, Infinity]', () => {
        expect(draw([0, null])).toBe(draw([0, Infinity]));
    });

    // An open end has no pixel, so the scale spans the rows on that side.
    const span = (schemaX, xs) => {
        const chart = Elicit({
            width: 300, height: 200,
            schema: { x: schemaX, y: { type: 'quantitative', domain: [0, 10] } },
            data: xs.map((x) => ({ x, y: 2 })),
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        attach(chart);
        const scale = chart.scale('x');
        const out = { domain: scale.domain.map(Number), at: xs.map((x) => scale.encode(x)) };
        chart.destroy();
        return out;
    };
    it('spans the closed end to the furthest row', () => {
        const { domain, at } = span({ type: 'quantitative', domain: [0, null] }, [5, 20]);
        expect(domain).toEqual([0, 20]);
        expect(at.every(Number.isFinite)).toBe(true);
        expect(at[1]).toBeGreaterThan(at[0]);
    });
    it('spans from the nearest row to a closed upper end', () => {
        expect(span({ type: 'quantitative', domain: [null, 0] }, [-8, -2]).domain).toEqual([-8, 0]);
    });
    it('spans one unit when no row is past the closed end', () => {
        expect(span({ type: 'quantitative', domain: [3, null] }, []).domain).toEqual([3, 4]);
    });
    it('spans a temporal open end to the latest row', () => {
        const t = (iso) => +new Date(iso);
        const { domain, at } = span({ type: 'temporal', domain: ['2020-01-01', null] }, [new Date('2020-03-01'), new Date('2021-06-01')]);
        expect(domain).toEqual([t('2020-01-01'), t('2021-06-01')]);
        expect(at.every(Number.isFinite)).toBe(true);
    });
});

describe('a discrete domain', () => {
    it('keeps null as a value, not an open end', () => {
        const ds = Elicit.dataset({ schema: { k: { type: 'categorical', domain: ['a', null] } }, data: [{ k: 'a' }] });
        expect(ds.getSchema().k.domain).toEqual(['a', null]);
    });
});

describe('a write on an axis with an open end', () => {
    // A bar chart on [0, null]: the axis reaches the largest bar, 20.
    const bars = (domain = [0, null], options = {}) => {
        const ds = Elicit.dataset({
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain } },
            data: [{ k: 'a', v: 5 }, { k: 'b', v: 20 }],
            ...options,
        });
        const el = attach(ds.chart({
            width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            marks: [plot.bar({ channels: { x: { field: 'k' }, y: { field: 'v' } }, edits: [edit.move({ name: 'v', channels: ['y'], pick: 'direct' })] })],
        }));
        return { ds, el };
    };
    const dragTo = (el, k, from, value) => {
        const x = el.scale('x').encode(k) + 5;
        el.emit({ type: 'dragstart', x, y: el.scale('y').encode(from) });
        el.emit({ type: 'drag', x, y: el.scale('y').encode(value) });
        el.emit({ type: 'dragend', x, y: el.scale('y').encode(value) });
    };

    it('a drag takes the largest bar past the furthest row, and the axis grows', async () => {
        const { ds, el } = bars();
        await tick();
        dragTo(el, 'b', 20, 30);
        expect(ds.getData()[1].v).toBeCloseTo(30, 6);
        await tick();
        expect(el.scale('y').domain.map(Number)).toEqual([0, 30]);
    });

    it('a pointer held past the edge keeps one value while the axis grows', async () => {
        const { ds, el } = bars();
        await tick();
        const x = el.scale('x').encode('b') + 5;
        const y = el.scale('y').encode(30);
        el.emit({ type: 'dragstart', x, y: el.scale('y').encode(20) });
        for (let i = 0; i < 4; i++) el.emit({ type: 'drag', x, y });
        el.emit({ type: 'dragend', x, y });
        expect(ds.getData()[1].v).toBeCloseTo(30, 6);
    });

    it('a drag still clamps at the closed end', async () => {
        const { ds, el } = bars();
        await tick();
        dragTo(el, 'a', 5, -10);
        expect(ds.getData()[0].v).toBe(0);
    });

    it('control().set() writes past the furthest row', async () => {
        const { ds, el } = bars();
        await tick();
        el.control('v', 1).set(40);
        expect(ds.getData()[1].v).toBeCloseTo(40, 6);
    });

    it('an arrow key steps past the furthest row', async () => {
        const { ds, el } = bars();
        await tick();
        const bar = el.dom().querySelectorAll('rect.mark')[1];
        for (let i = 0; i < 4; i++) {
            bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
        }
        expect(ds.getData()[1].v).toBeGreaterThan(20);
    });

    it('a clamp constraint bounds only the closed end', async () => {
        const { ds, el } = bars([0, null], { constraints: [constraints.clamp({ field: 'v' })] });
        await tick();
        dragTo(el, 'b', 20, 30);
        expect(ds.getData()[1].v).toBeCloseTo(30, 6);
        dragTo(el, 'a', 5, -10);
        expect(ds.getData()[0].v).toBe(0);
    });

    it('accepts() reports the open end', async () => {
        const { el } = bars();
        await tick();
        expect(el.control('v', 1).accepts().domain).toEqual([0, Infinity]);
    });

    it('a temporal drag passes the latest row', async () => {
        const t = (iso) => new Date(iso);
        const ds = Elicit.dataset({
            schema: { t: { type: 'temporal', domain: ['2020-01-01', null] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ t: t('2020-03-01'), y: 5 }, { t: t('2021-01-01'), y: 5 }],
        });
        const el = attach(ds.chart({
            width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            marks: [plot.point({ channels: { x: { field: 't' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['x'], pick: 'nearest' })] })],
        }));
        await tick();
        const x0 = el.scale('x').encode(t('2021-01-01'));
        el.emit({ type: 'dragstart', x: x0, y: 50 });
        el.emit({ type: 'drag', x: x0 + 40, y: 50 });
        el.emit({ type: 'dragend', x: x0 + 40, y: 50 });
        expect(ds.getData()[1].t.getTime()).toBeGreaterThan(t('2021-01-01').getTime());
    });
});
