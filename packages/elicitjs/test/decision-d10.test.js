// @vitest-environment jsdom
// D10: every guide reads its options each frame, and every guide label falls
// back to one size, the theme's `font.size` + 1.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, guides, setWarnings } from '../src/index.js';
import { resolveGuideOptions, guideLabelSize } from '../src/guides/shared.js';
import { resolveTheme } from '../src/core/theme.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const base = (extra = {}) => ({
    width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
    schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } },
    data: [{ k: 'a', v: 40 }, { k: 'b', v: 80 }],
    marks: [plot.barY({ id: 'bars', channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
    ...extra,
});
const mountChart = async (extra) => {
    const el = attach(Elicit(base(extra)));
    await tick();
    return el;
};
/** The rendered font size of the guide text whose content matches `re`. */
const sizeOf = (el, re) => {
    const t = [...el.dom().querySelectorAll('text')].find((n) => re.test(n.textContent));
    return t ? Number(t.getAttribute('font-size')) : null;
};
const sum = (data) => data.reduce((s, d) => s + d.v, 0);

describe('D10: guide options are read each frame', () => {
    it('a tip option given as a function sees the data after chart.set', async () => {
        const el = await mountChart({
            guides: [guides.tip({ mark: 'bars', text: ['v'], fontSize: ({ data }) => sum(data) / 10 })],
        });
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(sizeOf(el, /^v: 80$/)).toBe(12);
        el.set('v', 100, { index: 1 });
        await tick();
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(sizeOf(el, /^v: 100$/)).toBe(14);
    });

    it('a crosshair option given as a function sees the data after a drag', async () => {
        const el = await mountChart({
            guides: [guides.crosshair({ x: false, stroke: ({ data }) => (data[1].v >= 80 ? 'red' : 'blue') })],
        });
        const ruleInk = () => el.dom().querySelector('.guide-front-layer line').getAttribute('stroke');
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(ruleInk()).toBe('red');
        const node = { ...el.dom().querySelectorAll('rect.mark')[1].__data__ };
        el.emit({ type: 'dragstart', node, x: 210, y: 36 });
        el.emit({ type: 'drag', node, x: 210, y: 120 });
        el.emit({ type: 'dragend', node, x: 210, y: 120 });
        expect(el.getData()[1].v).toBeLessThan(80);
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(ruleInk()).toBe('blue');
    });

    it('a crosshair readout given as a function turns the labels off', async () => {
        const el = await mountChart({
            guides: [guides.crosshair({ readout: ({ data }) => data.length > 5 })],
        });
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        expect(el.dom().querySelectorAll('.guide-front-layer line').length).toBe(2);
        expect([...el.dom().querySelectorAll('.guide-front-layer text')].length).toBe(0);
    });

    it('proximity paint given as a function is called with the current context', () => {
        const g = guides.proximity({ mark: 'm', stroke: ({ data }) => (data.length ? 'red' : 'blue'), strokeWidth: () => 3 });
        const ctx = (data) => ({ data, theme: resolveTheme(), ui: { session: { m: { px: 5, py: 5, threshold: 20 } } } });
        expect(g.build([], {}, 100, 100, ctx([{ v: 1 }]))[0]).toMatchObject({ stroke: 'red', strokeWidth: 3 });
        expect(g.build([], {}, 100, 100, ctx([]))[0]).toMatchObject({ stroke: 'blue', strokeWidth: 3 });
    });

    it('image fit, position and repeat given as functions are called each frame', () => {
        const g = guides.image({
            src: 'a.png',
            fit: ({ data }) => (data.length ? 'contain' : 'cover'),
            position: () => 'left top',
            repeat: () => 'repeat-x',
        });
        const ctx = (data) => ({ data, scales: {}, width: 100, height: 50 });
        expect(g.build([], {}, 100, 50, ctx([1]))[0].fillImage).toMatchObject({ fit: 'contain', position: [0, 0], repeat: 'repeat-x' });
        expect(g.build([], {}, 100, 50, ctx([]))[0].fillImage).toMatchObject({ fit: 'cover' });
    });

    it('resolveGuideOptions returns constant options as given, and leaves kept functions alone', () => {
        const constant = { x: 1, stroke: 'red' };
        expect(resolveGuideOptions(constant, {})).toBe(constant);
        const format = (v) => `${v}%`;
        const options = { format, y: ({ data }) => data.length };
        const out = resolveGuideOptions(options, { data: [1, 2] }, ['format']);
        expect(out).toEqual({ format, y: 2 });
        expect(options.y).toBeTypeOf('function');
    });
});

describe('D10: one fallback label size for every guide', () => {
    it('is the theme font size + 1, or the theme\'s font.labelSize', () => {
        expect(guideLabelSize(resolveTheme())).toBe(11);
        expect(guideLabelSize(resolveTheme('survey'))).toBe(13);
        expect(guideLabelSize(resolveTheme({ font: { size: 14 } }))).toBe(15);
        expect(guideLabelSize(undefined)).toBe(11);
    });

    // survey sets font.size 11 and font.labelSize 13.
    for (const [theme, size] of [[undefined, 11], ['survey', 13]]) {
        it(`rule, region, remaining, tip and crosshair labels draw at ${size}px under ${theme || 'the default theme'}`, async () => {
            const el = await mountChart({
                ...(theme ? { theme } : {}),
                marks: [plot.barY({ id: 'bars', tip: ['v'], channels: { x: { field: 'k' }, y: { field: 'v' } } })],
                guides: [
                    guides.rule({ y: 50, label: 'RULE' }),
                    guides.region({ y: [10, 20], label: 'REGION' }),
                    guides.remaining({ field: 'v', total: 200 }),
                    guides.crosshair({ x: false }),
                ],
            });
            el.emit({ type: 'pointermove', x: 210, y: 100 });
            expect(sizeOf(el, /^RULE$/)).toBe(size);
            expect(sizeOf(el, /^REGION$/)).toBe(size);
            expect(sizeOf(el, /left$/)).toBe(size);
            expect(sizeOf(el, /^v: 80$/)).toBe(size);
            // The crosshair's y readout: the value under the pointer.
            expect(sizeOf(el, /^\d+(\.\d+)?$/)).toBe(size);
        });
    }

    it('a guide fontSize option still wins', async () => {
        const el = await mountChart({
            guides: [guides.remaining({ field: 'v', total: 200, fontSize: 20 })],
        });
        expect(sizeOf(el, /left$/)).toBe(20);
    });
});
