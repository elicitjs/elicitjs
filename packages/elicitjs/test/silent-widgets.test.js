// @vitest-environment jsdom
// A widget option of a fixed shape or set that gets a value it cannot use warns
// (`invalid-value`) and the widget builds as it would without it. A design that
// extends an unknown design warns (`unknown-name`).
import { describe, it, expect } from 'vitest';
import { widgets, guides, authoring, compile } from '../src/index.js';
import { designOf } from '../src/widgets/designs.js';
import { mount, captureWarnings, tick } from './helpers.js';

/** The parts of a spec a bad value could change: what it seeds and declares. @param {any} s */
const shape = (s) => JSON.stringify({ schema: s.schema, data: s.data, width: s.width, height: s.height, scales: s.scales, constraints: (s.constraints || []).map((c) => [c.type, c.options]) });

/** Build `name` with `bad`, check it warns once with `code` and builds as `fallback` does. */
function expectFallback(name, bad, fallback, code = 'invalid-value') {
    let built;
    const lines = captureWarnings(() => { built = widgets[name](bad); });
    expect(lines.length, `${name} ${JSON.stringify(bad)}: ${lines.join('\n')}`).toBe(1);
    expect(lines[0]).toContain(`[elicit] ${code}: widgets.${name}(`);
    let expected;
    captureWarnings(() => { expected = widgets[name](fallback); });
    expect(shape(built)).toBe(shape(expected));
    return lines[0];
}

describe('widget domain', () => {
    for (const name of ['slider', 'thermometer', 'histogram', 'interval', 'labeledValue']) {
        for (const domain of [5, [10], ['a', 'b'], [100, 0], [5, 5], [0, 'x'], [0, NaN], [0, 50, 100], null]) {
            it(`${name} warns on domain ${JSON.stringify(domain)} and uses its default`, () => {
                expectFallback(name, { domain }, {});
            });
        }
    }

    it('says what it takes, what it got and what it uses', () => {
        const line = expectFallback('slider', { domain: [100, 0] }, {});
        expect(line).toBe('[elicit] invalid-value: widgets.slider({ domain }) is [lo, hi], two numbers with lo below hi, got [100,0]. Using [0, 100].');
    });

    it('interval no longer throws on a domain that is not an array', () => {
        expect(() => captureWarnings(() => mount(widgets.interval({ domain: 5 })))).not.toThrow();
    });

    it('carries the JSON path', () => {
        const lines = captureWarnings(() => compile({ widget: { type: 'slider', domain: [1] } }));
        expect(lines.some((l) => l.includes('widgets.slider({ domain })'))).toBe(true);
    });

    it('region: a domain that is not { x, y }, a bad axis, an unknown key', () => {
        expectFallback('region', { domain: [0, 10] }, {});
        expectFallback('region', { domain: { x: [0, 5], y: [3] } }, { domain: { x: [0, 5] } });
        expectFallback('region', { domain: { x: [0, 5], z: [0, 1] } }, { domain: { x: [0, 5] } }, 'unknown-option');
    });
});

describe('other widget options of a fixed shape', () => {
    const cases = [
        ['slider', { step: -5 }, {}],
        ['slider', { step: 'big' }, {}],
        ['thermometer', { step: 0 }, {}],
        ['labeledValue', { input: 'string' }, {}],
        ['multipleChoice', { options: ['a', 'b'], maxChoices: 0 }, { options: ['a', 'b'] }],
        ['multipleChoice', { options: ['a', 'b'], maxChoices: 1.5 }, { options: ['a', 'b'] }],
        ['multipleChoice', { options: ['a', 'b'], value: 'a' }, { options: ['a', 'b'] }],
        ['multipleChoice', { options: 'ab' }, {}],
        ['likert', { options: 'abc' }, {}],
        ['matrix', { questions: 'q', options: ['x'] }, { options: ['x'] }],
        ['ranking', { options: 'ABCD' }, {}],
        ['allocation', { total: -10 }, {}],
        ['allocation', { options: 'AB' }, {}],
        ['allocation', { value: 50 }, {}],
        ['probabilityTokens', { maxTokens: 0 }, {}],
        ['probabilityTokens', { bins: 'LMH' }, {}],
        ['histogram', { bins: 3 }, {}],
        ['histogram', { value: 3 }, {}],
        ['interval', { value: 50 }, {}],
        ['region', { value: [1, 2, 3, 4] }, {}],
        ['lineCone', { samples: 'many' }, {}],
        ['lineCone', { samples: 0 }, {}],
        ['lineCone', { seed: 'abc' }, {}],
        ['lineCone', { value: 0.5 }, {}],
    ];
    for (const [name, bad, fallback] of cases) {
        it(`${name} warns on ${JSON.stringify(bad)}`, () => { expectFallback(name, bad, fallback); });
    }

    it('lineCone keeps drawing the region for an unknown render, as it always has', () => {
        let spec;
        const lines = captureWarnings(() => { spec = widgets.lineCone({ render: 'dots' }); });
        expect(lines).toEqual(['[elicit] invalid-value: widgets.lineCone({ render }) is "samples", "region" or "gradient", got "dots". Using "region".']);
        expect(() => mount(spec)).not.toThrow();
    });

    it('labeledValue with an unknown input draws the number readout', () => {
        let spec;
        captureWarnings(() => { spec = widgets.labeledValue({ input: 'string' }); });
        expect(spec.marks[0].id).toBe('readout');
    });

    it('guides.options warns on an unknown control and draws radios', () => {
        const lines = captureWarnings(() => { guides.options({ control: 'checkbox' }); });
        expect(lines).toEqual(['[elicit] invalid-value: guides.options({ control }) is "radio" or "check", got "checkbox". Using "radio".']);
    });
});

describe('valid values', () => {
    it('no widget warns on the values it takes', async () => {
        const lines = await captureWarnings(async () => {
            mount(widgets.slider({ domain: [0, 10], step: 0.5, value: 3 }));
            mount(widgets.thermometer({ domain: [-5, 5], step: 1 }));
            mount(widgets.histogram({ bins: ['a', 'b'], domain: [0, 10], value: [1, 2] }));
            mount(widgets.interval({ domain: [0, 1], value: { mean: 0.5 } }));
            mount(widgets.labeledValue({ input: 'text', value: 'hi' }));
            mount(widgets.labeledValue({ input: 'number', domain: [0, 5] }));
            mount(widgets.region({ domain: { x: [0, 1], y: [0, 2] }, value: { x1: 0.2 } }));
            mount(widgets.multipleChoice({ options: ['a', 'b'], maxChoices: 1, value: ['a'] }));
            mount(widgets.multipleChoice({ options: ['a', 'b'], maxChoices: Infinity }));
            mount(widgets.likert({ options: ['a', 'b'] }));
            mount(widgets.matrix({ questions: ['q'], options: ['x', 'y'], value: [] }));
            mount(widgets.ranking({ options: ['a', 'b'] }));
            mount(widgets.allocation({ options: ['a', 'b'], total: 10, value: [4, 6] }));
            mount(widgets.probabilityTokens({ bins: ['a'], maxTokens: 5 }));
            mount(widgets.lineCone({ samples: 10, seed: 3, render: 'gradient', value: { r: 0.2 } }));
            guides.options({ control: 'check' });
            await tick();
        });
        expect(lines).toEqual([]);
    });
});

describe('design extends', () => {
    it('warns on a design that extends an unknown one, and takes the rest from ring', () => {
        const option = () => [];
        authoring.registerDesign('test-silent-orphan', { extends: 'no-such-base', option });
        let design;
        const lines = captureWarnings(() => { design = designOf('test-silent-orphan'); });
        expect(lines.length).toBe(1);
        expect(lines[0]).toContain('[elicit] unknown-name: registerDesign("test-silent-orphan", { extends: "no-such-base" })');
        expect(design.option).toBe(option);
        expect(design.thumb).toBe(designOf('ring').thumb);
    });

    it('does not warn on a design that extends a registered one', () => {
        authoring.registerDesign('test-silent-child', { extends: 'box', bar: () => ({ fillOpacity: 1 }) });
        const lines = captureWarnings(() => { designOf('test-silent-child'); });
        expect(lines).toEqual([]);
    });

    it('an unknown design named by a theme already warns', () => {
        const lines = captureWarnings(() => widgets.likert({ options: ['a'], theme: { widget: { design: 'test-silent-none' } } }));
        expect(lines.some((l) => l.startsWith('[elicit] unknown-name: theme.widget.design "test-silent-none"'))).toBe(true);
    });
});
