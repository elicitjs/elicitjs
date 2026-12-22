// @vitest-environment jsdom
// axisRadial: where it puts its labels, the theme tokens it takes, and the options it refuses.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, elements, edit, setWarnings } from '../src/index.ts';
import { tick, attach } from './helpers.js';

setWarnings(false);

const num = (el, a) => +el.getAttribute(a);

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('axisRadial', () => {
    const needleData = [{ n: 0 }];
    const needleSchema = { n: { type: 'quantitative', domain: [0, 100] } };
    const gauge = (opts = {}, spec = {}) => {
        const c = Elicit({
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: needleSchema, data: needleData,
            marks: [
                elements.axisRadial({ ticks: 2, channels: { theta: { field: 'n' } }, ...opts }),
                plot.needle({ channels: { theta: { field: 'n' } } }),
            ],
            ...spec,
        });
        attach(c);
        return c;
    };
    const label = (c, text) => [...c.dom().querySelectorAll('text')].find((t) => t.textContent === text);

    it('outerRadius and tickPadding place the labels; fill colours them', async () => {
        const c = gauge({ outerRadius: 80, tickPadding: 20, fill: '#ff0000' });
        await tick();
        // 0 sits at 180°: left of the centre (200, 150) by outerRadius + tickPadding.
        const zero = label(c, '0');
        expect(num(zero, 'x')).toBeCloseTo(100, 0);
        expect(zero.getAttribute('fill')).toBe('#ff0000');
    });

    it('takes the theme axis tokens, as axis does', async () => {
        const c = gauge({ outerRadius: 80, title: 'Value' }, { theme: { axis: { titleFill: '#abcdef', labelFill: '#00aa00', continuous: { stroke: '#0000ff' } } } });
        await tick();
        expect(label(c, '0').getAttribute('fill')).toBe('#00aa00');
        expect(label(c, 'Value').getAttribute('fill')).toBe('#abcdef');
        const spine = [...c.dom().querySelectorAll('path')].find((p) => p.getAttribute('stroke') === '#0000ff');
        expect(spine).toBeTruthy();
    });

    it('the span is the theta scale range', async () => {
        const c = gauge({ outerRadius: 80, tickPadding: 20, channels: { theta: { field: 'n', scale: { range: [-90, 90] } } } });
        await tick();
        // 0 at -90°: straight below the centre.
        const zero = label(c, '0');
        expect(num(zero, 'x')).toBeCloseTo(200, 0);
        expect(num(zero, 'y')).toBeCloseTo(250, 0);
    });

    it('the removed options and the edit options warn', async () => {
        let el;
        const seen = await warned(() => {
            el = elements.axisRadial({ radius: 80, orient: 'top', arc: 'full', start: 0, end: 90, labelFill: 'red', labelOffset: 3, edit: edit.move(), field: 'n', table: 'data' });
        });
        for (const k of ['radius', 'orient', 'arc', 'start', 'end', 'labelFill', 'labelOffset', 'edit', 'field', 'table']) {
            expect(seen.some((m) => m.includes(`axisRadial({ ${k}: … })`)), k).toBe(true);
        }
        expect(el.edits).toBeUndefined();
    });
});

describe('axisRadial title', () => {
    const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
    /** Mount a chart and wait for its first render. */
    async function mount(spec) {
        const el = Elicit({ ...frame, ...spec });
        attach(el);
        await tick();
        return el;
    }
    /** The scene nodes bound to the drawn elements matching `selector`. */
    const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

    it('takes the theme label colour', async () => {
        const el = await mount({
            theme: { axis: { labelFill: '#123456' } },
            schema: { v: { type: 'quantitative', domain: [0, 100] } }, data: [{ v: 40 }],
            elements: [elements.axisRadial({ title: 'Speed' })],
            marks: [plot.needle({ channels: { theta: { field: 'v' } } })],
        });
        const title = nodesOf(el, 'text').find((n) => n.text === 'Speed');
        expect(title.fill).toBe('#123456');
    });
});
