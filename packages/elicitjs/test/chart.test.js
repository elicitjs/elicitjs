// @vitest-environment jsdom
// The chart object: margins, setStage, theme, emit, control, hover and the edits it reports.
import { describe, it, expect } from 'vitest';
import { plot, edit, elements, ui } from '../src/index.js';
import { flowSpec } from './ui-fixtures.js';
import { tick, mount, captureWarnings } from './helpers.js';

const barSpec = (extra = {}) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        cat: { type: 'categorical', domain: ['a', 'b', 'c'] },
        n: { type: 'quantitative', domain: [0, 100] },
        g: { type: 'categorical', domain: ['p', 'q', 'r'] },
    },
    data: [{ cat: 'a', n: 10, g: 'p' }, { cat: 'b', n: 20, g: 'q' }, { cat: 'c', n: 30, g: 'r' }],
    marks: [plot.barY({
        id: 'bars',
        channels: {
            x: { field: 'cat' },
            y: { field: 'n', edit: edit.move({ name: 'drag' }) },
            fill: { field: 'g', edit: edit.cycle({ name: 'cyc' }) },
        },
        edits: [edit.select({ name: 'sel' }), edit.remove({ name: 'rm', gesture: 'dblclick', stage: 1 })],
    })],
    ...extra,
});

const networkSchema = {
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative', domain: [0, 10] },
            y: { type: 'quantitative', domain: [0, 10] },
            w: { type: 'categorical', domain: ['lo', 'hi'] },
        },
        links: {
            role: 'links',
            fields: {
                source: { type: 'source' }, target: { type: 'target' },
                w: { type: 'quantitative', domain: [0, 10] },
                a: { type: 'quantitative', domain: [0, 10], default: 2 },
                b: { type: 'quantitative', domain: [0, 10], default: 4 },
            },
        },
    },
};
const networkData = {
    nodes: [{ id: 'n1', x: 2, y: 2, w: 'lo' }, { id: 'n2', x: 8, y: 8, w: 'hi' }],
    links: [{ source: 'n1', target: 'n2', w: 5, a: 1, b: 3 }],
};

describe('margins', () => {
    it('a side left out keeps its default', async () => {
        const el = mount(barSpec({ margins: { left: 60 } }));
        await tick();
        const m = el.metrics();
        expect(m.margins).toEqual({ top: 20, right: 20, bottom: 30, left: 60 });
        expect(m.innerWidth).toBe(400 - 60 - 20);
        expect(m.innerHeight).toBe(300 - 20 - 30);
    });
});

describe('chart.setStage', () => {
    it('refuses a stage that is not a whole number, 0 or more', async () => {
        const el = mount(barSpec());
        await tick();
        let fired = 0;
        el.on('stage', () => { fired++; });
        const w = await captureWarnings(() => { el.setStage('1'); el.setStage(NaN); el.setStage(-3); el.setStage(1.5); });
        expect(el.getStage()).toBe(0);
        expect(fired).toBe(0);
        expect(w.some((m) => m.includes('setStage("1")') && m.includes('whole number'))).toBe(true);
        el.setStage(1);
        expect(el.getStage()).toBe(1);
        expect(fired).toBe(1);
    });
});

describe('chart.theme', () => {
    it('is readable when the theme holds a function, and a copy on every read', async () => {
        const color = (c) => c;
        const el = mount(flowSpec({ extra: { theme: { effects: { hovered: { outline: { color } } } } } }));
        await tick();
        expect(el.theme.effects.hovered.outline.color).toBe(color);
        el.theme.ui.accent = 'hotpink';
        expect(el.theme.ui.accent).not.toBe('hotpink');
        ui.attach(el, [ui.contextMenu()]);
        expect(el.dom().querySelector('.elicit-ui')).not.toBeNull();
    });
});

describe('chart.emit', () => {
    it('warns for an event with no type, and does not throw', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await captureWarnings(() => {
            expect(() => el.emit(undefined)).not.toThrow();
            el.emit({});
            el.control('drag', 0).emit(null);
        });
        expect(w.some((m) => m.includes('chart.emit(event)') && m.includes('`type`'))).toBe(true);
    });

    it('takes a view from scene() as the node', async () => {
        const el = mount(barSpec());
        await tick();
        const view = el.scene({ mark: 'bars', index: 1 })[0];
        const w = await captureWarnings(() => { el.emit({ type: 'click', node: view }); });
        expect(w).toEqual([]);
        expect(el.getSelectionAll()).toEqual([1]);
    });

    it('warns for a view that is no longer drawn', async () => {
        const el = mount(barSpec());
        await tick();
        const view = el.scene({ mark: 'bars', index: 2 })[0];
        el.setData([{ cat: 'a', n: 10, g: 'p' }]);
        await tick();
        const w = await captureWarnings(() => { el.emit({ type: 'click', node: view }); });
        expect(w.some((m) => m.includes('drawn in this frame'))).toBe(true);
        expect(el.getSelectionAll()).toEqual([]);
    });
});

describe('chart.control warnings name the cause', () => {
    it('a click edit takes no value: .set() says to .fire()', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await captureWarnings(() => { el.control('cyc', 0).set('r'); el.control('sel', 1).set(1); });
        expect(el.getData()[0].g).toBe('p');
        expect(w.filter((m) => m.includes('.fire()') && m.includes('takes no value'))).toHaveLength(2);
        expect(w.some((m) => m.includes('begin()'))).toBe(false);
    });

    it('a value the scale has no place for is named, and nothing is written', async () => {
        const el = mount(barSpec());
        await tick();
        for (const bad of ['abc', NaN, null]) {
            const w = await captureWarnings(() => { el.control('drag', 2).set(bad); });
            expect(el.getData()[2].n).toBe(30);
            expect(w).toHaveLength(1);
            expect(w[0]).toContain('has no place for');
            expect(w[0]).toContain('[0, 100]');
        }
        const none = await captureWarnings(() => { el.control('drag', 2).set(); });
        expect(none[0]).toContain('no value was given');
        // A good value still writes, and one past the domain still clamps.
        const ok = await captureWarnings(() => { el.control('drag', 2).set(55); el.control('drag', 1).set(500); });
        expect(ok).toEqual([]);
        const n = el.getData().map((d) => d.n);
        expect(n[1]).toBe(100);
        expect(n[2]).toBeCloseTo(55, 6);
    });

    it('a string index is called a string, not a missing row', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await captureWarnings(() => { el.control('drag', '1').set(5); });
        expect(el.getData()[1].n).toBe(20);
        expect(w).toHaveLength(1);
        expect(w[0]).toContain('the string "1"');
        expect(w[0]).not.toContain('there is no row');
    });
});

describe('chart.control().accepts()', () => {
    it('accepts() reads the field from the mark\'s own table', async () => {
        const el = mount({
            width: 300, height: 200, axes: false, schema: networkSchema, data: networkData,
            marks: [
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
                plot.point({ table: 'links', channels: { x: { field: 'w', edit: edit.move({ name: 'lw' }) }, y: { datum: 5 } } }),
            ],
        });
        await tick();
        const a = el.control('lw', 0).accepts();
        expect(a.field).toBe('w');
        expect(a.type).toBe('quantitative');
        expect(a.values).toBe(null);
    });

    it('does not report a colour ramp\'s domain as a value set', async () => {
        const el = mount({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 5, v: 40 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, fill: { field: 'v', edit: edit.slide({ name: 'heat' }) } } })],
        });
        await tick();
        const a = el.control('heat', 0).accepts();
        expect(a.kind).toBe('discrete');
        expect(a.domain).toEqual([0, 100]);
        expect(a.values).toBe(null);
    });

    it('still reports an ordinal colour scale\'s categories', async () => {
        const el = mount({
            width: 300, height: 200, axes: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, g: { type: 'categorical', domain: ['a', 'b'] } },
            data: [{ x: 5, g: 'a' }],
            marks: [plot.point({ channels: { x: { field: 'x' }, fill: { field: 'g', edit: edit.cycle({ name: 'grp' }) } } })],
        });
        await tick();
        expect(el.control('grp', 0).accepts().values).toEqual(['a', 'b']);
    });
});

describe('hover names a row as the selection does', () => {
    it('a primary-table row is a bare index, another table\'s is { table, index }', async () => {
        const el = mount(flowSpec());
        await tick();
        const heard = [];
        el.on('hover', (h) => heard.push(h));
        expect(el.hover(1)).toBe(true);
        expect(el.getHover()).toBe(1);
        expect(el.hover({ table: 'flows', index: 0 })).toBe(true);
        expect(el.getHover()).toEqual({ table: 'flows', index: 0 });
        expect(el.hover({ table: 'steps', index: 2 })).toBe(true);
        expect(el.getHover()).toBe(2);
        expect(heard).toEqual([1, { table: 'flows', index: 0 }, 2]);
        const w = await captureWarnings(() => { el.hover({ table: 'nope', index: 0 }); });
        expect(el.getHover()).toBe(null);
        expect(w.some((m) => m.includes('no table "nope"'))).toBe(true);
    });
});

describe('chart.edits() reports an edit\'s action', () => {
    it('scale.categories edits carry add / rename / remove; others carry none', async () => {
        const spec = barSpec();
        spec.marks = [...spec.marks, elements.axisX({ id: 'xaxis', edits: edit.scale.categories() })];
        const el = mount(spec);
        await tick();
        const cats = el.edits({ mark: 'xaxis' }).filter((e) => e.type === 'scale.categories');
        expect(cats.map((e) => e.action)).toEqual(['add', 'rename', 'remove']);
        expect(el.edits({ mark: 'bars' }).every((e) => !('action' in e))).toBe(true);
    });
});

describe('responsive sizing on the svg', () => {
    // The /sizing examples: five bars at 480 x 300 that scale, and 320 x 240 fixed.
    const sized = (extra) => barSpec({ margins: { top: 16, right: 12, bottom: 28, left: 34 }, ...extra });

    it('responsive: "scale" draws in a viewBox, with no fixed width', async () => {
        const el = mount(sized({ width: 480, height: 300, responsive: 'scale' }));
        await tick();
        const svg = el.dom().querySelector('svg');
        expect(svg.getAttribute('viewBox')).toBe('0 0 480 300');
        expect(svg.getAttribute('width')).toBeNull();
    });

    it('a fixed chart takes its width in pixels, with no viewBox', async () => {
        const el = mount(sized({ width: 320, height: 240 }));
        await tick();
        const svg = el.dom().querySelector('svg');
        expect(svg.getAttribute('width')).toBe('320');
        expect(svg.getAttribute('viewBox')).toBeNull();
    });
});
