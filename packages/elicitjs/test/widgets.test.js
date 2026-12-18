// @vitest-environment jsdom
// The widgets: one vocabulary (`options`, `value`, `domain`, `question`), the rows they
// seed, and the old option names that now warn.
import { describe, it, expect } from 'vitest';
import { widgets, setWarnings } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';
// Each widget's specs as the old names built them, before the rename (ser, in this environment).
import before from './widgets-renamed.before.json';

/** A spec as text, each function as `fn`: the renames change options, not code, and a
 * function's source changes with any edit to the library. A glyph's key counts glyphs
 * made, so it is left out. */
const ser = (spec) => JSON.stringify(spec, (k, v) => (typeof v === 'function' ? 'fn' : v))
    .replace(/glyph#\d+/g, 'glyph#');

// The option sets `before` was built from, under the new names.
const SETS = {
    ranking: [
        { options: ['Price', 'Quality', 'Speed'] },
        { question: 'Rank these', options: ['A long label that should wrap across the card width maybe', 'B', 'C', 'D', 'E'], width: 500 },
        { options: ['x', 'y'], height: 200, stage: 1 },
    ],
    allocation: [
        { options: ['Health', 'Education', 'Defense'] },
        { question: 'Split', options: ['A', 'B'], total: 10, value: [3] },
        { options: ['P', 'Q', 'R', 'S', 'T'], total: 1, value: [0.1, 0.2, 0.3, 0.2, 0.2], stage: 2, width: 600 },
    ],
    lineCone: [
        { xTitle: 'Exercise', yTitle: 'Body weight' },
        { question: 'Correlate', xTitle: 'Hours studied', yTitle: 'Grade', value: { r: 0.4, spread: 0.1 }, render: 'region' },
        { yTitle: 'Only y', width: 500, height: 300, samples: 20, seed: 3 },
    ],
};

/** Build quietly: a test of the spec, not the warnings. */
const quiet = (fn) => { setWarnings(false); try { return fn(); } finally { setWarnings(true); } };

/** The text a mounted chart draws. */
const texts = (chart) => [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('widgets take one vocabulary', () => {
    it('seed every widget with `value` and bound it with `domain`', () => {
        expect(widgets.allocation({ options: ['a', 'b'], value: [70, 30] }).data.map((d) => d.share)).toEqual([70, 30]);
        const hist = widgets.histogram({ bins: ['x', 'y'], domain: [0, 10], value: [4] });
        expect(hist.data.map((d) => d.n)).toEqual([4, 0]);
        expect(hist.schema.n.domain).toEqual([0, 10]);
        expect(widgets.region({ value: { x1: 1 } }).data[0]).toEqual({ x1: 1, x2: 7, y1: 3, y2: 7 });
        expect(widgets.lineCone({ value: { r: 0.5 } }).data).toEqual([{ r: 0.5, spread: 0 }]);
        expect(widgets.slider().schema.value.domain).toEqual([0, 100]);
    });

    it('warns once for a key a board\'s item does not read, naming the ones it does', async () => {
        const w = await captureWarnings(() => {
            widgets.whiteboard({ notes: [{ text: 'a', colour: 'pink' }, { text: 'b' }, 'c'] });
            widgets.decisionTree({ tree: { label: 'Go?', children: [{ name: 'Yes' }] } });
        });
        expect(w).toHaveLength(3);
        expect(w[0]).toContain('notes[0] has "text"');
        expect(w[0]).toContain('It reads: id, label, x, y, kind, color');
        expect(w[1]).toContain('"colour"');
        expect(w[2]).toContain('tree.children[0] has "name"');
        expect(await captureWarnings(() => {
            widgets.whiteboard({ notes: [{ id: 'a', label: 'A', kind: 'box', color: 'blue', x: 10, y: 20 }], links: [{ source: 'a', target: 'a', label: '' }] });
            widgets.kanban({ columns: ['To do', { name: 'Done', cards: ['x'] }] });
        })).toEqual([]);
    });

    it('multipleChoice caps the picks with maxChoices', () => {
        const spec = widgets.multipleChoice({ options: ['a', 'b', 'c'], maxChoices: 1 });
        expect(spec.constraints.map((c) => c.type)).toEqual(['unique', 'count']);
    });

    it('warns once for an option a widget does not read, naming the ones it does', async () => {
        const w = await captureWarnings(() => {
            widgets.multipleChoice({ max: 2 });
            widgets.histogram({ values: [1], max: 10 });
            widgets.region({ xDomain: [0, 1] });
            widgets.lineCone({ stage: 1 });
        });
        expect(w).toHaveLength(5);
        expect(w[0]).toContain('widgets.multipleChoice({ max: … })');
        expect(w[0]).toContain('maxChoices');
        expect(w.some((m) => m.includes('widgets.lineCone({ stage: … })'))).toBe(true);
        expect(await captureWarnings(() => { widgets.likert({ options: ['a'], value: 'a', stage: 0 }); })).toEqual([]);
    });

    it('probabilityTokens removes a token on Alt-click only', () => {
        const remove = widgets.probabilityTokens().marks[0].edits.find((e) => e.type === 'remove');
        expect(remove.when({ event: { altKey: true } })).toBe(true);
        expect(remove.when({ event: {} })).toBe(false);
        // An Alt-click must not also drop a new token.
        const create = widgets.probabilityTokens().marks[0].edits.find((e) => e.type === 'create');
        expect(create.when({ event: { altKey: true } })).toBe(false);
        expect(create.when({ event: {} })).toBe(true);
    });
});

describe('a widget seeds inside its domain and gates by stage', () => {
    it('interval and region seed inside the domain they are given', async () => {
        expect(widgets.interval().data).toEqual([{ cat: 'estimate', mean: 50, lo: 30, hi: 70 }]);
        expect(widgets.region().data).toEqual([{ x1: 3, x2: 7, y1: 3, y2: 7 }]);
        const w = await captureWarnings(async () => {
            const a = mount(widgets.interval({ domain: [0, 1] }));
            const b = mount(widgets.region({ domain: { x: [0, 1], y: [100, 200] } }));
            await tick();
            expect(a.getData()[0]).toMatchObject({ mean: 0.5, lo: 0.3, hi: 0.7 });
            expect(b.getData()[0]).toEqual({ x1: 0.3, x2: 0.7, y1: 130, y2: 170 });
        });
        expect(w).toEqual([]);
        // A value the author states is kept.
        expect(widgets.interval({ domain: [0, 10], value: { mean: 4 } }).data[0]).toMatchObject({ mean: 4, lo: 3, hi: 7 });
    });

    it('labeledValue gates retyping with the same stage as dragging', async () => {
        const el = mount(widgets.labeledValue({ input: 'text', stage: 1 }));
        await tick();
        expect(el.edits().map((e) => [e.type, e.available])).toEqual([['editText', false], ['move', false]]);
        el.setStage(1);
        expect(el.edits().every((e) => e.available)).toBe(true);
    });
});

describe('the renamed options build the spec the old names did', () => {
    for (const [name, sets] of Object.entries(SETS)) {
        it(`${name}`, () => {
            sets.forEach((opts, i) => {
                const { accessibility, ...spec } = quiet(() => widgets[name](opts));
                expect(accessibility?.label).toBe(opts.question);
                if (name === 'ranking') expect(accessibility.tables.data).toEqual({ labelField: 'item', orderBy: 'rank' });
                expect(ser(spec)).toBe(before[name][i]);
            });
        });
    }

    it('the rows keep their columns: ranking item/rank, allocation cat/share, lineCone r/spread', () => {
        expect(widgets.ranking({ options: ['a', 'b'] }).data).toEqual([{ item: 'a', rank: 1 }, { item: 'b', rank: 2 }]);
        expect(widgets.allocation({ options: ['a', 'b'], total: 10 }).data).toEqual([{ cat: 'a', share: 5 }, { cat: 'b', share: 5 }]);
        expect(widgets.lineCone({ value: { r: 0.3 } }).data).toEqual([{ r: 0.3, spread: 0 }]);
    });

    it('lineCone draws its axis titles from xTitle and yTitle', async () => {
        const chart = mount(widgets.lineCone({ xTitle: 'Exercise', yTitle: 'Weight' }));
        await tick();
        const drawn = texts(chart);
        expect(drawn).toContain('Exercise');
        expect(drawn).toContain('Weight (high)');
        expect(drawn).toContain('Weight (low)');
    });
});

describe('an old name warns with the fix and is not read', () => {
    const OLD = [
        ['ranking', { items: ['X', 'Y'] }, 'items', '`items` is now `options`'],
        ['allocation', { categories: ['X', 'Y'] }, 'categories', '`categories` is now `options`'],
        ['lineCone', { x: 'Exercise' }, 'x', 'the x axis title is now `xTitle`'],
        ['lineCone', { y: 'Weight' }, 'y', 'the y axis title is now `yTitle`'],
    ];
    for (const [name, opts, key, fix] of OLD) {
        it(`${name}({ ${key} })`, () => {
            let spec;
            const lines = captureWarnings(() => { spec = widgets[name](opts); });
            expect(lines.length).toBe(1);
            expect(lines[0]).toContain('unknown-option');
            expect(lines[0]).toContain(`widgets.${name}({ ${key}: … })`);
            expect(lines[0]).toContain(fix);
            // The widget is built as if the old name were not there.
            expect(ser(spec)).toBe(ser(quiet(() => widgets[name]({}))));
        });
    }

    it('ranking({ items }) draws the default cards', async () => {
        const chart = quiet(() => mount(widgets.ranking({ items: ['X', 'Y'] })));
        await tick();
        expect(chart.getData().map((d) => d.item)).toEqual(['A', 'B', 'C', 'D']);
    });

    it('allocation({ categories }) draws the default bars', async () => {
        const chart = quiet(() => mount(widgets.allocation({ categories: ['X', 'Y'] })));
        await tick();
        expect(chart.getData().map((d) => d.cat)).toEqual(['A', 'B', 'C', 'D']);
    });
});

describe("question defaults to '' on every widget", () => {
    // The sentences eight widgets used to draw when `question` was unset.
    const OLD_DEFAULTS = ['Allocate the budget', 'Set your interval', 'How often?', 'Set the value',
        'Drag the region', 'Rank these items', 'Place tokens to express probability'];
    const OPTIONS = { matrix: { questions: ['q1', 'q2'] } };
    const NAMES = Object.keys(widgets);

    it('there are 27 widgets', () => expect(NAMES.length).toBe(27));

    for (const name of NAMES) {
        it(`${name} draws no prompt, and keeps its margins`, async () => {
            const opts = OPTIONS[name] || {};
            const unset = widgets[name](opts);
            const asked = widgets[name]({ ...opts, question: 'QQ' });
            // No room is taken or given back: the prompt sits in the margin either way.
            expect(unset.margins).toEqual(asked.margins);
            expect(unset.height).toBe(asked.height);

            const a = mount(unset);
            const b = mount(asked);
            await tick();
            const without = texts(a);
            const withQ = texts(b);
            for (const old of OLD_DEFAULTS) expect(without).not.toContain(old);
            // The one text the question adds is the prompt; unset, there is none.
            expect(withQ.filter((t) => t === 'QQ').length).toBe(1);
            expect(withQ.length - without.length).toBe(1);
        });
    }
});

describe('lineCone asks in two clicks', () => {
    // The docs' example: 460 x 400, so the square inner plot is 276 px a side.
    const spec = () => widgets.lineCone({ question: 'What is the relationship?', xTitle: 'Exercise amount', yTitle: 'Body weight' });
    // Upper right of the plot, then 40 px lower for the cone.
    const aim = { x: 239, y: 64 };
    const lines = (chart) => chart.dom().querySelectorAll('svg line[data-ghost]').length;

    it('the first click sets r and moves to the cone; the second sets the spread and freezes r', async () => {
        const chart = mount(spec());
        await tick();
        expect(chart.getStage()).toBe(0);
        chart.emit({ type: 'hover', ...aim });
        chart.emit({ type: 'click', ...aim });
        await tick();
        const r = chart.getData()[0].r;
        expect(r).not.toBe(0);
        expect(chart.getStage()).toBe(1);

        // The gesture is on the line, but the band shows it: a hover ghosts the band's lines.
        const open = { x: aim.x, y: aim.y + 40 };
        chart.emit({ type: 'hover', ...open });
        await tick();
        expect(lines(chart)).toBeGreaterThan(1);
        expect(chart.getData()[0].spread).toBe(0);

        chart.emit({ type: 'click', ...open });
        await tick();
        const row = chart.getData()[0];
        expect(row.spread).toBeGreaterThan(0);
        expect(row.r).toBe(r);
        // The pinned intercept writes no column.
        expect('intercept' in row).toBe(false);
        expect(chart.getStage()).toBe(2);
    });
});

describe('probabilityTokens', () => {
    // The docs' example: three bins, a 420 x 300 chart with a 356 x 224 inner plot.
    const spec = () => widgets.probabilityTokens({ question: 'Spread 20 tokens over the outcomes you expect', bins: ['Low', 'Med', 'High'], maxTokens: 20 });
    const mid = { x: 178, y: 224 * 0.6 };

    it('a click in a bin drops a token, and a plain click on a token removes nothing', async () => {
        const chart = mount(spec());
        await tick();
        chart.emit({ type: 'hover', ...mid });
        chart.emit({ type: 'click', ...mid });
        chart.emit({ type: 'click', ...mid });
        await tick();
        expect(chart.getData()).toEqual([{ bin: 'Med' }, { bin: 'Med' }]);
        const token = chart.scene({ mark: 'tokens' }).find((v) => v.index != null);
        chart.emit({ type: 'click', node: token, ...token.center, rawEvent: { altKey: false } });
        await tick();
        expect(chart.getData().length).toBeGreaterThanOrEqual(2);
    });
});
