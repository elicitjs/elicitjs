// @vitest-environment jsdom
// A title, subtitle or caption reserves its band of layout space like a legend:
// the chart keeps its declared size and the plot shrinks. A gradient fill rides
// on the node and is painted through <defs>.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

setWarnings(false);

function chart(extra = {}) {
    const el = Elicit({
        width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
        schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 10] } },
        data: [{ k: 'a', v: 4 }, { k: 'b', v: 8 }],
        marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        ...extra,
    });
    attach(el);
    return el;
}
const sceneTransform = (el) => el.dom().querySelector('g.scene-container').getAttribute('transform');

describe('titles', () => {
    it('reserve space at the top and bottom, leaving the svg size alone', async () => {
        const plain = chart();
        const titled = chart({ title: 'Sales', subtitle: 'by region', caption: 'Source: survey' });
        await tick();
        expect(titled.dom().querySelector('svg').getAttribute('height')).toBe(plain.dom().querySelector('svg').getAttribute('height'));
        expect(sceneTransform(plain)).toBe('translate(10,10)');
        const m = sceneTransform(titled).match(/translate\(([\d.]+),([\d.]+)\)/);
        expect(+m[2]).toBeGreaterThan(10);
        const texts = [...titled.dom().querySelectorAll('text')].map((t) => t.textContent);
        expect(texts).toContain('Sales');
        expect(texts).toContain('by region');
        expect(texts).toContain('Source: survey');
        const title = [...titled.dom().querySelectorAll('text')].find((t) => t.textContent === 'Sales');
        expect(title.getAttribute('font-weight')).toBe('600');
        // The caption sits at the chart's bottom edge, below the author's margin (where an axis draws).
        const caption = [...titled.dom().querySelectorAll('text')].find((t) => t.textContent === 'Source: survey');
        const top = +m[2];
        const plotBottom = 200 - top - 10; // outer height − effective top − author bottom margin... (scene y of the margin's end)
        expect(+caption.getAttribute('y')).toBeGreaterThan(plotBottom);
    });
    it('do not warn as unknown spec keys', async () => {
        const warned = await captureWarnings(async () => {
            chart({ title: 'T' });
            await tick();
        });
        expect(warned).toEqual([]);
    });
});

describe('gradient', () => {
    it('paints a bar through a <linearGradient> in <defs>', async () => {
        const el = chart({ marks: [plot.barY({ gradient: { stops: [[0, '#fff'], [1, '#00f']] }, channels: { x: { field: 'k' }, y: { field: 'v' } } })] });
        await tick();
        const rects = [...el.dom().querySelectorAll('rect.mark')];
        expect(rects[0].getAttribute('fill')).toMatch(/^url\(#/);
        expect(el.dom().querySelectorAll('defs linearGradient').length).toBe(1);
        expect(el.dom().querySelectorAll('defs linearGradient stop').length).toBe(2);
    });
    it('an area band takes one too', async () => {
        const el = chart({
            schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 0, y: 2 }, { x: 1, y: 6 }, { x: 2, y: 4 }],
            marks: [plot.areaY({ gradient: { stops: [[0, '#fff'], [1, '#f00']], direction: 'horizontal' }, channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        await tick();
        expect(el.dom().querySelector('path.mark-line').getAttribute('fill')).toMatch(/^url\(#/);
    });
});

describe('a long caption', () => {
    it('wraps to the chart width and reserves a band per line', async () => {
        const short = chart({ caption: 'Short.' });
        const long = chart({ caption: 'A much longer caption that will not fit on one line of a three hundred pixel wide chart, so it wraps.' });
        await tick();
        const node = [...long.dom().querySelectorAll('text')].find((t) => /much longer/.test(t.textContent));
        expect(node.querySelectorAll('tspan').length).toBeGreaterThan(1);
        const top = (el) => +el.dom().querySelector('rect.plane').getAttribute('height');
        expect(top(long)).toBeLessThan(top(short));
    });
});

describe('chart title', () => {
    it('reserves its band at the width it is drawn at, beside a left legend', async () => {
        const el = mount({
            width: 300, height: 240, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            title: 'aaaa bbbb cccc dddd eeee ffff gggg',
            schema: { k: { type: 'categorical', domain: ['alpha', 'beta'] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [{ k: 'alpha', v: 4 }, { k: 'beta', v: 8 }],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' }, fill: { field: 'k', legend: { anchor: 'left' } } } })],
        });
        await tick();
        const m = el.dom().querySelector('g.scene-container').getAttribute('transform').match(/translate\(([\d.]+),([\d.]+)\)/);
        expect(+m[1]).toBeGreaterThan(10); // the legend took room on the left
        const title = [...el.dom().querySelectorAll('text')].find((t) => t.textContent.startsWith('aaaa'));
        const drawn = Math.max(1, title.querySelectorAll('tspan').length);
        expect(drawn).toBeGreaterThan(1);
        expect(+m[2]).toBeCloseTo(10 + 16 * 1.3 * drawn + 6, 3);
    });
});
