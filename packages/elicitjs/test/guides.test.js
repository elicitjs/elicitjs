// @vitest-environment jsdom
// The guides: the options each reads, rules and regions, the survey guides, the
// maintainSum caps, options given as functions and the label size they fall back to.
import { describe, it, expect, vi } from 'vitest';
import { Elicit, plot, edit, constraints, guides, setWarnings } from '../src/index.js';
import { GUIDE_OPTIONS } from '../src/vocabulary.js';
import { resolveTheme } from '../src/core/theme.js';
import { resolveGuideOptions, guideLabelSize } from '../src/guides/shared.js';
import { tick, attach, mount as mountSpec, captureWarnings } from './helpers.js';

setWarnings(false);

const groups = ['north', 'south', 'east', 'west', 'centre'];
const schema = {
    k: { type: 'categorical', domain: ['a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
    g: { type: 'categorical', domain: groups },
};
const data = [{ k: 'a', v: 40, g: 'north' }, { k: 'b', v: 80, g: 'south' }, { k: 'c', v: 20, g: 'east' }];
const bar = (more = {}) => plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' }, ...more } });

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, schema, data, ...spec });
    attach(c);
    return c;
}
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

/** The text a mounted chart draws. */
const texts = (chart) => [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);

// 'h' is history: context, drawn and locked, not part of the answer.
const answerSchema = {
    k: { type: 'categorical', domain: ['h', 'a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
};
const seed = () => [{ k: 'h', v: 40 }, { k: 'a', v: 20 }, { k: 'b', v: 30 }, { k: 'c', v: 10 }];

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

describe('survey guides validate their options', () => {
    const cases = {
        options: () => guides.options({ raduis: 4 }),
        cellGrid: () => guides.cellGrid({ pad: 2 }),
        sliderTrack: () => guides.sliderTrack({ fromat: String }),
        prompt: () => guides.prompt('q', { dy: 4 }),
        quadrants: () => guides.quadrants({ z: 'depth' }),
    };
    for (const [name, make] of Object.entries(cases)) {
        it(name, () => {
            setWarnings(true);
            const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
            make();
            const hits = warned.mock.calls.map((c) => c.join(' ')).filter((m) => m.includes(`guides.${name}(`));
            warned.mockRestore();
            setWarnings(false);
            expect(hits.length).toBe(1);
        });
    }
});

describe('guide option vocabularies', () => {
    it('custom declares tracksPointer', () => {
        expect(GUIDE_OPTIONS.custom).toContain('tracksPointer');
    });
});

describe('a guide warns on an option it does not read', () => {
    it('guides.custom warns on an option it does not read', async () => {
        const seen = await warned(() => { guides.custom(() => [], { trackPointer: true }); });
        expect(seen.some((m) => /guides\.custom\(\{ trackPointer: … \}\)/.test(m))).toBe(true);
        const fine = await warned(() => { guides.custom(() => [], { tracksPointer: true, id: 'g' }); guides.custom(() => []); });
        expect(fine).toEqual([]);
    });

    it('guides.options warns on an unknown control and draws radios', () => {
        const lines = captureWarnings(() => { guides.options({ control: 'checkbox' }); });
        expect(lines).toEqual(['[elicit] invalid-value: guides.options({ control }) is "radio" or "check", got "checkbox". Using "radio".']);
    });
});

describe('guides.rule and guides.region', () => {
    const lines = (c) => [...c.dom().querySelectorAll('line.guide-line')];

    it('a rule with no finite position draws nothing, quietly', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.rule({ y: NaN, label: 'x' }), guides.rule({ y: null }), guides.rule({ y: () => undefined }), guides.rule({ y: 50 })] });
            await tick();
        });
        expect(lines(c)).toHaveLength(1);
        expect(c.dom().querySelectorAll('text.guide-label')).toHaveLength(0);
        expect(seen).toEqual([]);
    });

    it('a rule at a category outside the domain warns and draws nothing', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.rule({ x: 'zzz' }), guides.rule({ x: 'b' })] });
            await tick();
        });
        expect(lines(c)).toHaveLength(1);
        expect(seen.filter((m) => /"zzz" is not in the x scale's domain/.test(m))).toHaveLength(1);
    });

    it('a region on a band scale covers the named bands whole', async () => {
        const c = mount({ marks: [bar()], guides: [guides.region({ x: ['a', 'b'] })] });
        await tick();
        const bars = [...c.dom().querySelectorAll('rect.mark')];
        const region = c.dom().querySelector('rect.guide-region');
        expect(num(region, 'x')).toBeCloseTo(num(bars[0], 'x'), 5);
        expect(num(region, 'x') + num(region, 'width')).toBeCloseTo(num(bars[1], 'x') + num(bars[1], 'width'), 5);
    });

    it('a region with an end outside the domain warns and draws nothing', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.region({ x: ['a', 'nope'] }), guides.region({ y: [10, NaN] })] });
            await tick();
        });
        expect(c.dom().querySelectorAll('rect.guide-region')).toHaveLength(0);
        expect(seen.filter((m) => /"nope" is not in the x scale's domain/.test(m))).toHaveLength(1);
    });

    it('region draws its label and stroke; remaining accepts a d3 format and a unit pair', async () => {
        const el = Elicit({
            width: 300, height: 200,
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 30 }],
            guides: [
                guides.region({ y: [20, 40], stroke: 'red', label: 'target' }),
                guides.remaining({ field: 'v', total: 100, format: '.1f', unit: ['person', 'people'] }),
            ],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        });
        attach(el);
        await tick();
        const texts = [...el.dom().querySelectorAll('text')].map((t) => t.textContent);
        expect(texts).toContain('target');
        expect(texts).toContain('70.0 people left');
        const outlined = [...el.dom().querySelectorAll('rect')].some((r) => r.getAttribute('stroke') === 'red');
        expect(outlined).toBe(true);
    });
});

describe('guides.options and guides.cellGrid', () => {
    it('guides.options({ size }) sets the ring radius', async () => {
        const c = mount({ axes: false, marks: [plot.point({ channels: { x: { field: 'k' }, y: { value: 10 } } })], guides: [guides.options({ size: 11 })] });
        await tick();
        const rings = [...c.dom().querySelectorAll('circle')].filter((n) => n.getAttribute('fill') === 'none');
        expect(rings.length).toBe(3);
        expect(rings.every((n) => num(n, 'r') === 11)).toBe(true);
    });

    it('guides.cellGrid({ padding }) insets each cell', async () => {
        const cells = async (padding) => {
            const c = mount({ axes: false, marks: [plot.point({ channels: { x: { field: 'k' }, y: { field: 'g' } } })], guides: [guides.cellGrid({ padding })] });
            await tick();
            return [...c.dom().querySelectorAll('circle, rect')].map((n) => [num(n, 'r'), num(n, 'width')]);
        };
        expect(JSON.stringify(await cells(0))).not.toBe(JSON.stringify(await cells(10)));
    });
});

describe('guides.quadrants names its axis titles as lineCone does', () => {
    const framed = (guide) => mountSpec({
        width: 200, height: 200, axes: false,
        schema: { v: { type: 'quantitative', domain: [0, 1] } }, data: [], marks: [], guides: [guide],
    });

    it('draws xTitle and yTitle at the ends', async () => {
        const chart = framed(guides.quadrants({ xTitle: 'Hours', yTitle: 'Grade' }));
        await tick();
        const drawn = texts(chart);
        expect(drawn).toEqual(expect.arrayContaining(['Hours', '(high)', '(low)', 'Grade (high)', 'Grade (low)']));
    });

    it('the old x and y warn with the new name and are not read', async () => {
        let guide;
        const lines = captureWarnings(() => { guide = guides.quadrants({ x: 'Hours', y: 'Grade' }); });
        expect(lines.some((l) => l.includes('unknown-option') && l.includes('now `xTitle`'))).toBe(true);
        expect(lines.some((l) => l.includes('now `yTitle`'))).toBe(true);
        const chart = framed(guide);
        await tick();
        expect(texts(chart)).not.toContain('Hours');
        expect(texts(chart)).toContain('y (high)');
    });
});

describe('the maintainSum guide', () => {
    it('draws no NaN cap when a row has no value yet', async () => {
        const el = Elicit({
            width: 320, height: 220,
            schema: { k: { type: 'categorical', domain: ['a', 'b', 'c'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 20 }, { k: 'b', v: 30 }, { k: 'c' }],
            constraints: [constraints.maintainSum({ total: 100, field: 'v' })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move({ guide: true }) } } })],
        });
        attach(el);
        await tick();
        // One cap per bar; a NaN position reaches the DOM as a missing attribute.
        const caps = [...el.dom().querySelectorAll('line.guide-line')];
        expect(caps.length).toBe(3);
        expect(caps.every((l) => Number.isFinite(parseFloat(l.getAttribute('y1'))))).toBe(true);
    });

    const capsOf = async (withContext) => {
        const el = attach(Elicit({
            width: 320, height: 220,
            schema: answerSchema,
            data: withContext ? seed() : seed().slice(1),
            ...(withContext ? { context: (d) => d.k === 'h' } : {}),
            constraints: [constraints.maintainSum({ total: 100, field: 'v' })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move({ guide: true }) } } })],
        }));
        await tick();
        return [...el.dom().querySelectorAll('line.guide-line')]
            .map((l) => [Math.round(parseFloat(l.getAttribute('x1'))), Math.round(parseFloat(l.getAttribute('y1')))]);
    };

    it('draws a cap over each answer only, at the room the answers leave', async () => {
        const withContext = await capsOf(true);
        const without = await capsOf(false);
        // No tick over the context bar; the answers' caps sit where they would with no context row.
        expect(withContext.length).toBe(3);
        expect(withContext).toEqual(without);
    });
});

describe('guide options are read each frame', () => {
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

describe('one fallback label size for every guide', () => {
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

    it('uses the UI surface behind floating labels on a transparent dark chart', async () => {
        const el = await mountChart({
            theme: { extends: 'dark', background: null, ui: { surface: '#142536' } },
            marks: [plot.barY({ id: 'bars', tip: ['v'], channels: { x: { field: 'k' }, y: { field: 'v' } } })],
            guides: [
                guides.annotate('Note', { side: 'inside', line: false, yield: false }),
                guides.crosshair({ x: false }),
            ],
        });
        el.emit({ type: 'pointermove', x: 210, y: 100 });
        const boxes = [...el.dom().querySelectorAll('rect.guide-region, rect.guide-rect')];
        expect(boxes.map((r) => r.getAttribute('fill'))).toEqual(Array(3).fill('#142536'));
    });

    it('a guide fontSize option still wins', async () => {
        const el = await mountChart({
            guides: [guides.remaining({ field: 'v', total: 200, fontSize: 20 })],
        });
        expect(sizeOf(el, /left$/)).toBe(20);
    });
});
