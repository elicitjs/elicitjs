// @vitest-environment jsdom
// D2: one name for a widget's list of choices (`options`), `xTitle` / `yTitle` for
// lineCone's axis titles, and `question` defaults to '' on every widget.
import { describe, it, expect } from 'vitest';
import { widgets, guides, setWarnings } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';
// Each widget's specs as the old names built them, before the rename (ser, in this environment).
import before from './decision-d2.before.json';

/** A spec as text, with each function as its source. A glyph's key counts glyphs made, so it is left out. */
const ser = (spec) => JSON.stringify(spec, (k, v) => (typeof v === 'function' ? `fn:${String(v)}` : v))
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

describe('D2: the renamed options build the spec the old names did', () => {
    for (const [name, sets] of Object.entries(SETS)) {
        it(`${name}`, () => {
            sets.forEach((opts, i) => {
                expect(ser(quiet(() => widgets[name](opts)))).toBe(before[name][i]);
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

describe('D2: an old name warns with the fix and is not read', () => {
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

describe("D2: question defaults to '' on all 13 widgets", () => {
    // The sentences eight widgets used to draw when `question` was unset.
    const OLD_DEFAULTS = ['Allocate the budget', 'Set your interval', 'How often?', 'Set the value',
        'Drag the region', 'Rank these items', 'Place tokens to express probability'];
    const OPTIONS = { matrix: { questions: ['q1', 'q2'] } };
    const NAMES = Object.keys(widgets);

    it('there are 13 widgets', () => expect(NAMES.length).toBe(13));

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

describe('D2: guides.quadrants names its axis titles as lineCone does', () => {
    const framed = (guide) => mount({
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
