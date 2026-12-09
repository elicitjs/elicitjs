// @vitest-environment jsdom
// Editing through a legend: a picker writes the target rows, pinned legends write their own
// column, an edit declared on a channel mints its legend, selection decides the target, and
// edit.scale.categories renames and removes categories across tables.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, elements, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const regions = ['North', 'South', 'East', 'West'];
const frame = { width: 380, height: 220, margins: { top: 20, right: 16, bottom: 30, left: 40 } };
/** Four bars A..D whose `group` is `groups`, over the categories `domain`. */
const fourBars = (groups, domain = regions) => ({
    ...frame,
    data: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, value: [12, 8, 15, 6][i], group: groups[i] })),
    schema: {
        name: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
        group: { type: 'categorical', domain },
        value: { type: 'quantitative', domain: [0, 16] },
    },
});
const bars = (fill, edits) => plot.barY({ channels: { x: { field: 'name' }, y: { field: 'value' }, fill }, ...(edits ? { edits } : {}) });

async function make(spec) {
    const c = attach(Elicit(spec));
    await tick();
    return c;
}
const marks = (c, sel = 'rect.mark') => [...c.dom().querySelectorAll(sel)];
const texts = (c) => [...c.dom().querySelectorAll('text')].map((t) => t.textContent);
/** A click on a drawn element, through the renderer's own listener. */
function click(el, opts = {}) {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...opts }));
}
const groups = (c) => c.getData().map((d) => d.group);
/** The current-value rings a picker draws round a swatch. */
const rings = (c) => c.dom().querySelectorAll('rect[stroke-width="2"][fill="none"]').length;

/** Double-click a chip, type `value` into the editor that opens, press Enter. Returns the seed. */
function rename(c, chip, value) {
    chip.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const field = c.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
    expect(field).toBeTruthy();
    const seed = field.value;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return seed;
}

describe('a category picker', () => {
    it('draws one live swatch per category', async () => {
        const c = await make({
            width: 320, height: 170,
            margins: { top: 20, right: 16, bottom: 20, left: 20 },
            data: [{ group: 'A' }],
            schema: { group: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] } },
            axes: false,
            marks: [
                plot.point({ size: 26, channels: { x: { value: 90 }, y: { value: 65 }, fill: { field: 'group' } } }),
                elements.legendColor({ anchor: 'right', edit: edit.legend.category() }),
            ],
        });
        // The point is a circle; the swatches are the rect marks.
        expect(marks(c)).toHaveLength(4);
    });
});

describe('two legends on one channel', () => {
    const spec = () => ({
        width: 340, height: 190,
        margins: { top: 20, right: 16, bottom: 20, left: 20 },
        data: [{ now: 'low', goal: 'mid' }],
        schema: {
            now: { type: 'categorical', domain: ['low', 'mid', 'high'] },
            goal: { type: 'categorical', domain: ['low', 'mid', 'high'] },
        },
        axes: false,
        marks: [
            plot.point({ size: 22, channels: { x: { value: 60 }, y: { value: 70 }, fill: { field: 'now' } } }),
            plot.point({ size: 22, channels: { x: { value: 60 }, y: { value: 115 }, fill: { field: 'goal' } } }),
            elements.legendColor({ anchor: 'right', field: 'now', edit: edit.legend.category() }),
            elements.legendColor({ anchor: 'right', field: 'goal', edit: edit.legend.category() }),
        ],
    });

    it('each pinned legend writes its own column, not the first field of the channel', async () => {
        const c = await make(spec());
        expect(c.getData()[0]).toEqual({ now: 'low', goal: 'mid' });
        // Three swatches per legend, in domain order: `now` first, then `goal`.
        const swatches = marks(c);
        expect(swatches).toHaveLength(6);
        click(swatches[2]);
        await tick();
        expect(c.getData()[0]).toEqual({ now: 'high', goal: 'mid' });
        click(marks(c)[3]);
        await tick();
        expect(c.getData()[0]).toEqual({ now: 'high', goal: 'low' });
    });
});

describe('a legend edit declared on the channel', () => {
    const spec = () => ({
        ...fourBars(regions),
        marks: [bars({ field: 'group', edit: edit.legend.category() }, [edit.select()])],
    });

    it('mints a legend whose swatches arm once a row is selected', async () => {
        const c = await make(spec());
        const inert = [...c.dom().querySelectorAll('rect.bg-rect')].filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none');
        expect(inert).toHaveLength(4);
        expect(marks(c)).toHaveLength(4);
        click(marks(c)[1]);
        await tick();
        expect(marks(c)).toHaveLength(8);
    });

    it('a click on a bar only selects it; a swatch writes the selected row', async () => {
        const c = await make(spec());
        click(marks(c)[1]);
        await tick();
        expect(c.getSelection()).toBe(1);
        expect(c.getData()[1].group).toBe('South');
        // Swatches follow the bars, in domain order: index 6 is East.
        click(marks(c)[6]);
        await tick();
        expect(groups(c)).toEqual(['North', 'East', 'East', 'West']);
    });
});

describe('a picker over a multi-row selection', () => {
    const spec = () => ({
        ...fourBars(regions),
        marks: [bars({ field: 'group', edit: edit.legend.category() }, [edit.select({ multi: true })])],
    });

    it('stays a full-strength key with no ring while nothing is selected', async () => {
        const c = await make(spec());
        const svg = c.dom().querySelector('svg');
        const swatches = [...svg.querySelectorAll('rect.bg-rect')].filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none');
        const barFills = marks(c).map((r) => r.getAttribute('fill'));
        expect(swatches).toHaveLength(4);
        for (const [i, s] of swatches.entries()) {
            const o = s.getAttribute('opacity');
            expect(o == null || Number(o) === 1).toBe(true);
            expect(s.getAttribute('fill')).toBe(barFills[i]);
        }
        expect(rings(c)).toBe(0);
    });

    it('rings each value the selection holds, and one swatch click writes every selected row', async () => {
        const c = await make(spec());
        click(marks(c)[0]);
        await tick();
        click(marks(c)[2], { shiftKey: true });
        await tick();
        expect(c.getSelectionAll()).toEqual([0, 2]);
        // A and C hold North and East.
        expect(rings(c)).toBe(2);
        // Swatches follow the bars: index 7 is West.
        click(marks(c)[7]);
        await tick();
        expect(groups(c)).toEqual(['West', 'South', 'West', 'West']);
        expect(rings(c)).toBe(1);
        // Shift-click on a selected row takes it out.
        click(marks(c)[2], { shiftKey: true });
        await tick();
        expect(c.getSelectionAll()).toEqual([0]);
    });
});

describe('a picker targets the selection', () => {
    const spec = () => ({
        ...fourBars(regions),
        marks: [
            bars({ field: 'group' }, [edit.select()]),
            elements.legendColor({ anchor: 'right', edit: edit.legend.category() }),
        ],
    });
    // Bars are tall; the swatches are 14 px chips.
    const barsOf = (c) => marks(c).filter((r) => +r.getAttribute('height') > 20);
    const swatchesOf = (c) => marks(c).filter((r) => Math.abs(+r.getAttribute('height') - 14) < 1);

    it('a click selects, another moves the selection, a second click deselects', async () => {
        const c = await make(spec());
        expect(barsOf(c)).toHaveLength(4);
        click(barsOf(c)[0]);
        await tick();
        expect(c.getSelection()).toBe(0);
        click(barsOf(c)[1]);
        await tick();
        expect(c.getSelection()).toBe(1);
        click(barsOf(c)[1]);
        await tick();
        expect(c.getSelection()).toBe(null);
    });

    it('the swatches go live with a selection and write the selected row, with no selected column', async () => {
        const c = await make(spec());
        expect(c.getData().every((d) => !('selected' in d))).toBe(true);
        click(barsOf(c)[2]);
        await tick();
        expect(c.getSelection()).toBe(2);
        const swatches = swatchesOf(c);
        expect(swatches).toHaveLength(4);
        click(swatches[1]);
        await tick();
        expect(groups(c)).toEqual(['North', 'South', 'South', 'West']);
        expect(c.getData().every((d) => !('selected' in d))).toBe(true);
    });
});

describe('editing the categories from a legend', () => {
    const spec = () => ({
        ...fourBars(['North', 'South', 'North', 'South'], ['North', 'South']),
        marks: [bars({ field: 'group' }), elements.legendColor({ anchor: 'right', edit: edit.scale.categories() })],
    });

    it('draws × per category and a ＋, and its swatches are live with nothing selected', async () => {
        const c = await make(spec());
        expect(texts(c).filter((t) => t === '×')).toHaveLength(2);
        expect(texts(c)).toContain('＋');
        expect(marks(c)).toHaveLength(4 + 2);
    });

    it('a rename relabels every row and the legend; × removes a category and its rows', async () => {
        const c = await make(spec());
        expect(rename(c, marks(c)[4], 'Up')).toBe('North');
        await tick();
        expect(groups(c)).toEqual(['Up', 'South', 'Up', 'South']);
        expect(texts(c)).toContain('Up');
        const remove = [...c.dom().querySelectorAll('text')].filter((t) => t.textContent === '×')[1];
        click(remove);
        await tick();
        expect(groups(c)).toEqual(['Up', 'Up']);
    });

    it('a rename on a scale over two tables writes both tables', async () => {
        const team = { type: 'categorical', domain: ['#EE7B5E', '#50AEB7'] };
        const c = await make({
            width: 420, height: 260,
            margins: { top: 20, right: 20, bottom: 20, left: 20 },
            axes: false,
            schema: {
                structure: 'network',
                tables: {
                    people: {
                        role: 'nodes',
                        fields: {
                            id: { type: 'categorical', key: true, open: true },
                            x: { type: 'quantitative', domain: [0, 100] },
                            y: { type: 'quantitative', domain: [0, 100] },
                            team,
                        },
                    },
                    ties: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' }, team } },
                },
            },
            data: {
                people: [
                    { id: 'a', x: 20, y: 75, team: '#EE7B5E' },
                    { id: 'b', x: 75, y: 78, team: '#50AEB7' },
                    { id: 'c', x: 48, y: 22, team: '#EE7B5E' },
                ],
                ties: [{ source: 'a', target: 'c', team: '#EE7B5E' }, { source: 'b', target: 'c', team: '#50AEB7' }],
            },
            marks: [
                plot.link({ strokeWidth: 3, channels: { stroke: { field: 'team' } } }),
                plot.point({ size: 12, fill: '#fff', channels: { x: { field: 'x' }, y: { field: 'y' }, stroke: { field: 'team' } } }),
                elements.legendColor({ channel: 'stroke', anchor: 'right', edit: edit.scale.categories() }),
            ],
        });
        const chip = marks(c).find((r) => r.__data__ && r.__data__.category === '#EE7B5E');
        rename(c, chip, 'crimson');
        await tick();
        const { people, ties } = c.getData();
        expect(people.map((d) => d.team)).toEqual(['crimson', '#50AEB7', 'crimson']);
        expect(ties.map((d) => d.team)).toEqual(['crimson', '#50AEB7']);
    });
});
