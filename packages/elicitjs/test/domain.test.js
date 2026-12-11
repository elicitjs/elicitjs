// @vitest-environment jsdom
// A field's domain: inferred from the rows, the limit on a write, and a declared
// domain written high-to-low (`[10, 0]`), which reverses its axis.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { resolveScales } from '../src/core/resolve.js';
import { inferDomainFromValues, unionDomains } from '../src/core/encoding.js';
import { createScale } from '../src/core/scales.js';
import { normalizeSchema } from '../src/core/schema.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const dims = { width: 200, height: 100 };
const point = (channels, extra = {}) => ({ channels, table: 'data', ...extra });
const specOf = (schema) => {
    const schemaSpec = normalizeSchema(schema);
    return { schema: schemaSpec.tables[schemaSpec.primary].fields, schemaSpec };
};

describe('inferred domains', () => {
    it('skip a NaN value', () => {
        expect(inferDomainFromValues('linear', [3, NaN, 7])).toEqual([3, 7]);
        expect(inferDomainFromValues('linear', [NaN])).toEqual([0, 1]);
    });

    it('read ISO-string dates on a time scale', () => {
        const d = inferDomainFromValues('time', ['2020-01-01', '2021-06-01', new Date('2019-03-01')]);
        expect(d.map(Number)).toEqual([+new Date('2019-03-01'), +new Date('2021-06-01')]);
    });

    it('union ISO-string temporal domains', () => {
        const d = unionDomains('temporal', [['2020-01-01', '2021-01-01'], ['2019-01-01', '2020-06-01']]);
        expect(d.map(Number)).toEqual([+new Date('2019-01-01'), +new Date('2021-01-01')]);
    });

    it('give a finite temporal axis from string dates with no declared domain', () => {
        const features = [point({ x: { field: 't' } })];
        const s = resolveScales(features, { data: [{ t: '2020-01-01' }, { t: '2022-01-01' }] }, specOf({ t: { type: 'temporal' } }), dims).x;
        expect(s.domain().map(Number).every(Number.isFinite)).toBe(true);
        expect(s.encode('2021-01-01')).toBeGreaterThan(0);
    });
});

describe('writes outside a field domain: one rule', () => {
    const schema = {
        g: { type: 'categorical', domain: ['a', 'b'] },
        o: { type: 'categorical', domain: ['a'], open: true },
        y: { type: 'quantitative', domain: [0, 100] },
    };
    const seed = () => [{ g: 'a', o: 'a', y: 10 }];

    it('ds.set refuses a closed category and warns, clamps a range, grows an open domain', () => {
        const ds = Elicit.dataset({ schema, data: seed() });
        const w = captureWarnings(() => { expect(ds.set('g', 'z')).toBe(false); });
        expect(w.some((m) => m.includes('not in the field\'s domain'))).toBe(true);
        expect(ds.getData()[0].g).toBe('a');
        expect(ds.set('y', 250)).toBe(true);
        expect(ds.getData()[0].y).toBe(100);
        expect(ds.set('o', 'new')).toBe(true);
        expect(ds.getData()[0].o).toBe('new');
    });

    it('the set() edit follows the same rule', async () => {
        const chart = mount({
            schema, data: seed(),
            marks: [plot.point({
                channels: { x: { field: 'g' }, y: { field: 'y' } },
                edits: [edit.set({ name: 'g', channels: ['x'] }), edit.set({ name: 'y', channels: ['y'] })],
            })],
        });
        await tick();
        const w = captureWarnings(() => chart.control('g', 0).set('z'));
        expect(chart.getData()[0].g).toBe('a');
        expect(w.some((m) => m.includes('not in the domain'))).toBe(true);
        chart.control('y', 0).set(-40);
        expect(chart.getData()[0].y).toBe(0);
    });

    it('setDomain checks the shape against the field type', () => {
        const ds = Elicit.dataset({ schema, data: seed() });
        const w = captureWarnings(() => {
            expect(ds.setDomain('y', [0, 50, 100])).toBe(false);
            expect(ds.setDomain('y', ['lo', 'hi'])).toBe(false);
            expect(ds.setDomain('g', ['a', 'a'])).toBe(false);
        });
        // Deduped per field: one for y, one for g.
        expect(w.filter((m) => m.includes('setDomain'))).toHaveLength(2);
        expect(ds.setDomain('y', [0, 50])).toBe(true);
        expect(ds.setDomain('g', ['a', 'b', 'c'])).toBe(true);
    });
});

// Alone or shared, a reversed domain reverses its axis. Fields that disagree on the
// direction take the first one and warn.
describe('a reversed declared domain', () => {
    // A 200 x 100 plot with no margins: on y, pixel 0 is the top and 100 the bottom.
    const base = (schema, extra = {}) => ({
        width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        axes: false, motion: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, ...schema },
        ...extra,
    });

    it('reverses the axis for one field', async () => {
        const el = mount(base({ lo: { type: 'quantitative', domain: [10, 0] } }, {
            data: [{ x: 5, lo: 2 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'lo' } } })],
        }));
        await tick();
        expect(el.scale('y').domain).toEqual([10, 0]);
    });

    it('reverses a shared axis when every field declares it reversed', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [20, 5] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
        }));
        await tick();
        expect(el.scale('y').domain).toEqual([20, 0]);
        // 20 is at the bottom of the plot, 0 at the top.
        expect(el.scale('y').encode(20)).toBeCloseTo(100, 6);
        expect(el.scale('y').encode(0)).toBeCloseTo(0, 6);
    });

    it('takes the first direction and warns when the fields disagree', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = mount(base({
                lo: { type: 'quantitative', domain: [10, 0] },
                hi: { type: 'quantitative', domain: [0, 20] },
            }, {
                data: [{ x: 5, lo: 2, hi: 8 }],
                marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
            }));
            await tick();
        });
        expect(el.scale('y').domain).toEqual([20, 0]);
        expect(lines.some((l) => /invalid-value/.test(l) && /reversed/.test(l))).toBe(true);
    });

    it('a drag on a reversed shared axis writes the value under the pointer, clamped to its ends', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [10, 0] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            marks: [
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'lo' } }, edits: [edit.move({ channels: ['y'], pick: 'nearest' })] }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'hi' } } }),
            ],
        }));
        await tick();
        // y = 2 sits at pixel 20 on [10, 0] over 100 px (0 at the top).
        expect(el.scale('y').encode(2)).toBeCloseTo(20, 6);
        el.emit({ type: 'dragstart', x: 100, y: 20 });
        el.emit({ type: 'drag', x: 100, y: 70 });
        el.emit({ type: 'dragend', x: 100, y: 70 });
        expect(el.getData()[0].lo).toBeCloseTo(7, 6);
        // Past the bottom of the plot: clamped to 10, the bottom end.
        el.emit({ type: 'dragstart', x: 100, y: 70 });
        el.emit({ type: 'drag', x: 100, y: 140 });
        el.emit({ type: 'dragend', x: 100, y: 140 });
        expect(el.getData()[0].lo).toBe(10);
        // The other field is untouched.
        expect(el.getData()[0].hi).toBe(8);
    });

    it('a zoom keeps a reversed axis reversed', async () => {
        const el = mount(base({
            lo: { type: 'quantitative', domain: [10, 0] },
            hi: { type: 'quantitative', domain: [10, 0] },
        }, {
            data: [{ x: 5, lo: 2, hi: 8 }],
            view: { edits: [edit.view.zoom({ channels: ['y'] })] },
            marks: [plot.ruleX({ channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } } })],
        }));
        await tick();
        el.emit({ type: 'wheel', x: 100, y: 50, deltaY: -100, rawEvent: {} });
        const [a, b] = el.scale('y').domain;
        expect(a).toBeGreaterThan(b);
        expect(b - a).toBeGreaterThan(-10);
    });

    it('an axis end drag keeps a reversed axis reversed', () => {
        const scale = createScale({ type: 'linear', domain: [10, 0] }, [0, 100]);
        scale.fields = ['v'];
        // The max handle (value 0, pixel 100), anchored at 10 (pixel 0), dragged to 50 px.
        const r = edit.axis.scale().apply({
            session: { axis: 'x', grabEnd: 'max', anchorPixel: 0, anchorValue: 10, grabPixel: 100, grabValue: 0 },
            channels: [{ name: 'x', field: 'v', scale }],
            pointer: { x: 50, y: 0 },
        });
        expect(r.domains.v).toEqual([10, -10]);
    });
});

it('equal normalised domains preserve history, redo and change listeners', () => {
    const ds = Elicit.dataset({ schema: {
        x: { type: 'quantitative', domain: [0, null] },
        t: { type: 'temporal', domain: ['2020-01-01', '2021-01-01'] },
        g: { type: 'categorical', domain: ['a', 'b'] },
    } });
    let changes = 0;
    ds.on('change', () => changes++);
    expect(ds.setDomain('x', [0, null])).toBe(false);
    expect(ds.setDomain('t', ['2020-01-01', '2021-01-01'])).toBe(false);
    expect(ds.setDomain('g', null)).toBe(false);
    expect(ds.canUndo()).toBe(false);
    expect(changes).toBe(0);
    expect(ds.setDomain('g', ['b', 'a'])).toBe(true);
    ds.undo();
    expect(ds.setDomain('g', ['a', 'b'])).toBe(false);
    expect(ds.canRedo()).toBe(true);
    expect(changes).toBe(2);
});

it('refuses missing domains and inherited field or table names without a write', () => {
    const ds = Elicit.dataset({ schema: { x: { type: 'quantitative' } }, data: [{ x: 1 }] });
    ds.setDomain('x', [1, 2]);
    expect(ds.setDomain('x', undefined)).toBe(false);
    expect(ds.setDomain('constructor', [0, 1])).toBe(false);
    expect(ds.set('toString', 3)).toBe(false);
    expect(ds.set('x', 3, { table: 'constructor' })).toBe(false);
    expect(ds.getSchema().x.domain).toEqual([1, 2]);
    expect(ds.getData()).toEqual([{ x: 1 }]);
});
