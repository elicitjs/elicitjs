// @vitest-environment jsdom
// widgets.allocation: `strategy`, `step` and `labels`.
import { describe, it, expect } from 'vitest';
import { widgets } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const shares = (chart) => chart.getData().map((d) => d.share);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
/** The text a mounted chart draws. */
const texts = (chart) => [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('allocation', () => {
    it('keeps today\'s defaults: equal shares that always sum to the total', () => {
        const spec = widgets.allocation({ options: ['a', 'b', 'c', 'd'] });
        expect(spec.data.map((d) => d.share)).toEqual([25, 25, 25, 25]);
        const chart = mount(spec);
        chart.set('share', 40, { index: 0 });
        expect(shares(chart)[0]).toBe(40);
        expect(sum(shares(chart))).toBeCloseTo(100);
    });

    it('strategy "cap" starts at zero, keeps the sum at or under the total and cuts a share at what is left', async () => {
        const spec = widgets.allocation({ options: ['a', 'b', 'c'], strategy: 'cap' });
        expect(spec.data.map((d) => d.share)).toEqual([0, 0, 0]);
        const chart = mount(spec);
        chart.set('share', 70, { index: 0 });
        chart.set('share', 50, { index: 1 });
        expect(shares(chart)).toEqual([70, 30, 0]);
        await tick();
        expect(texts(chart)).toContain('0 of 100 left');
    });

    it('strategy "cap" takes a seed from `value`', () => {
        expect(widgets.allocation({ options: ['a', 'b'], strategy: 'cap', value: [10, 20] }).data.map((d) => d.share)).toEqual([10, 20]);
    });

    it('`step` snaps a capped share to a whole step', () => {
        const chart = mount(widgets.allocation({ options: ['a', 'b'], strategy: 'cap', step: 5 }));
        chart.set('share', 42, { index: 0 });
        expect(shares(chart)).toEqual([40, 0]);
    });

    it('`step` keeps a redistributed sum whole: every share lands on a step', () => {
        const spec = widgets.allocation({ options: ['a', 'b', 'c'], step: 1 });
        // 100 split three ways in whole points.
        expect(spec.data.map((d) => d.share)).toEqual([34, 33, 33]);
        const chart = mount(spec);
        chart.set('share', 50.4, { index: 0 });
        const now = shares(chart);
        expect(now[0]).toBe(50);
        expect(now.every((v) => Number.isInteger(v))).toBe(true);
        expect(sum(now)).toBe(100);
    });

    it('`labels` writes each bar\'s value above it, in whole numbers with a whole step', async () => {
        const chart = mount(widgets.allocation({ options: ['a', 'b'], strategy: 'cap', step: 1, labels: true, value: [12, 30] }));
        await tick();
        expect(texts(chart)).toEqual(expect.arrayContaining(['12', '30', '58 of 100 left']));
        chart.set('share', 20, { index: 0 });
        await tick();
        expect(texts(chart)).toContain('20');
    });

    it('warns on a strategy or step it cannot use and keeps the default', async () => {
        const w = await captureWarnings(() => {
            const spec = widgets.allocation({ options: ['a', 'b'], strategy: 'normalize', step: -1, labels: 'yes' });
            expect(spec.data.map((d) => d.share)).toEqual([50, 50]);
        });
        expect(w.join('\n')).toContain('strategy');
        expect(w.join('\n')).toContain('step');
        expect(w.join('\n')).toContain('labels');
    });
});
