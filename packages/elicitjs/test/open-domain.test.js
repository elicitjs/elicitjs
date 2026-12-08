// @vitest-environment jsdom
// An `open` domain is a starting set: the scale's domain is the declared list
// followed by every other value the rows hold, in order of first appearance. It
// holds on every path that puts rows in the table (seed, ds.set, setData, undo),
// in every chart on the dataset. A closed domain stays the declared list.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach, captureWarnings } from './helpers.js';

const fruitSchema = (extra = {}) => ({
    fruit: { type: 'categorical', domain: ['apple', 'pear'], ...extra },
    n: { type: 'quantitative', domain: [0, 10] },
});
const seed = () => [{ fruit: 'apple', n: 3 }, { fruit: 'pear', n: 5 }, { fruit: 'kiwi', n: 7 }];
const bars = () => ({
    width: 300, height: 200,
    marks: [plot.bar({ channels: { x: { field: 'fruit' }, y: { field: 'n' } } })],
});
const xDomain = (chart) => chart.scale('x').domain;

describe('an open domain takes the values found in the rows', () => {
    setWarnings(false);

    it('gives a seeded category outside the list its own band', async () => {
        const chart = attach(Elicit({ ...bars(), schema: fruitSchema({ open: true }), data: seed() }));
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'kiwi']);
        const x = chart.scale('x').encode;
        expect(x('kiwi')).not.toBe(x('apple'));
        expect(new Set(seed().map((d) => x(d.fruit))).size).toBe(3);
    });

    it('grows on ds.set, setData and redo, and shrinks when no row holds the value', async () => {
        const ds = Elicit.dataset({ schema: fruitSchema({ open: true }), data: seed() });
        const chart = attach(ds.chart(bars()));
        await tick();
        expect(ds.set('fruit', 'fig', { index: 1 })).toBe(true);
        await tick();
        // Row order, not write order: fig now comes before kiwi in the rows.
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'fig', 'kiwi']);
        ds.undo();
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'kiwi']);
        ds.redo();
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'fig', 'kiwi']);
        ds.setData([{ fruit: 'plum', n: 1 }]);
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'plum']);
    });

    it('is the same domain in every chart on the dataset', async () => {
        const ds = Elicit.dataset({ schema: fruitSchema({ open: true }), data: seed() });
        const a = attach(ds.chart(bars()));
        const b = attach(ds.chart({
            width: 300, height: 200,
            marks: [plot.point({ channels: { x: { field: 'n' }, y: { field: 'fruit' } } })],
        }));
        await tick();
        ds.set('fruit', 'fig', { index: 0 });
        await tick();
        expect(xDomain(a)).toEqual(['apple', 'pear', 'fig', 'kiwi']);
        expect(b.scale('y').domain).toEqual(['apple', 'pear', 'fig', 'kiwi']);
    });

    it('counts context rows, which every mark draws', async () => {
        const chart = attach(Elicit({
            ...bars(), schema: fruitSchema({ open: true }), data: seed(),
            context: (d) => d.fruit === 'kiwi',
        }));
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'kiwi']);
    });

    it('reads the rows of the table the field belongs to', async () => {
        const chart = attach(Elicit({
            width: 300, height: 200,
            schema: {
                structure: 'table',
                tables: {
                    data: { n: { type: 'quantitative', domain: [0, 10] } },
                    notes: fruitSchema({ open: true }),
                },
            },
            data: { data: [{ n: 1 }], notes: seed() },
            marks: [plot.bar({ table: 'notes', channels: { x: { field: 'fruit' }, y: { field: 'n' } } })],
        }));
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear', 'kiwi']);
    });

    it('leaves a closed domain as declared, with the out-of-domain warning', async () => {
        let chart;
        const w = captureWarnings(() => {
            chart = attach(Elicit({ ...bars(), schema: fruitSchema(), data: seed() }));
        });
        await tick();
        expect(xDomain(chart)).toEqual(['apple', 'pear']);
        expect(w.some((m) => m.includes('out-of-domain') && m.includes('kiwi'))).toBe(true);
    });
});
