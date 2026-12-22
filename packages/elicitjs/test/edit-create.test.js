// @vitest-environment jsdom
// edit.create() where a click cannot place a row: on a chart element, on a rect drawn
// only from spans, and the extent guard that reads the channels the click places.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, elements, setWarnings } from '../src/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

setWarnings(false);
afterEach(() => { setWarnings(false); });

// Inner plot 300x200; an emitted event is in plot pixels.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = {
    x: { type: 'quantitative', domain: [0, 10] },
    y: { type: 'quantitative', domain: [0, 10] },
};

describe('create on a chart element', () => {
    const spec = () => ({
        ...frame,
        schema: xy,
        data: [{ x: 2, y: 2 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        elements: [elements.axisX({ edits: [edit.create()] })],
    });

    it('warns edit-never-fires', async () => {
        const lines = await captureWarnings(async () => { mount(spec()); await tick(); });
        expect(lines.some((l) => l.includes('edit-never-fires') && l.includes('chart element'))).toBe(true);
    });

    it('mints no row on a click', async () => {
        const el = mount(spec());
        await tick();
        el.emit({ type: 'click', x: 150, y: 100, rawEvent: {} });
        expect(el.getData()).toEqual([{ x: 2, y: 2 }]);
    });
});

describe('create on a rect drawn only from spans', () => {
    const schema = {
        x0: { type: 'quantitative', domain: [0, 10] },
        x1: { type: 'quantitative', domain: [0, 10] },
        y0: { type: 'quantitative', domain: [0, 10] },
        y1: { type: 'quantitative', domain: [0, 10] },
    };
    const spans = { x1: { field: 'x0' }, x2: { field: 'x1' }, y1: { field: 'y0' }, y2: { field: 'y1' } };
    const data = [{ x0: 1, x1: 2, y0: 1, y1: 2 }];

    it('warns that a click places nothing and names the span channels', async () => {
        const lines = await captureWarnings(async () => {
            mount({ ...frame, schema, data, marks: [plot.rect({ channels: spans, edits: [edit.create({ defaults: { x1: 3, y1: 3 } })] })] });
            await tick();
        });
        const line = lines.find((l) => l.includes('edit-never-fires'));
        expect(line).toBeDefined();
        expect(line).toContain("channels: ['x1', 'y1']");
    });

    it('stays quiet when the create names the span channels it places', async () => {
        const lines = await captureWarnings(async () => {
            mount({
                ...frame, schema, data,
                marks: [plot.rect({ channels: spans, edits: [edit.create({ channels: ['x1', 'y1'], defaults: { x0: 0, x1: 1, y0: 0, y1: 1 } })] })],
            });
            await tick();
        });
        expect(lines).toEqual([]);
    });
});

describe('the extent guard', () => {
    const schema = {
        a: { type: 'quantitative', domain: [0, 10] },
        b: { type: 'quantitative', domain: [0, 10] },
        c: { type: 'quantitative', domain: [0, 10] },
        d: { type: 'quantitative', domain: [0, 10] },
    };
    const spans = { x1: { field: 'a' }, x2: { field: 'b' }, y1: { field: 'c' }, y2: { field: 'd' } };

    it('counts the fields the click places as seeded', async () => {
        let el;
        const lines = await captureWarnings(async () => {
            el = mount({
                ...frame, schema, data: [],
                marks: [plot.rect({ channels: spans, edits: [edit.create({ channels: ['x1', 'y1'], defaults: { b: 9, d: 9 } })] })],
            });
            await tick();
        });
        expect(lines.filter((l) => l.includes('schema-incomplete'))).toEqual([]);
        el.emit({ type: 'click', x: 150, y: 100, rawEvent: {} });
        const [row] = el.getData();
        expect(row.a).toBeCloseTo(5, 5);
        expect(row.c).toBeCloseTo(5, 5);
        expect(row).toMatchObject({ b: 9, d: 9 });
    });

    it('still warns about an endpoint nothing seeds', async () => {
        const lines = await captureWarnings(async () => {
            mount({
                ...frame, schema, data: [],
                marks: [plot.rect({ channels: spans, edits: [edit.create({ channels: ['x1', 'y1'], defaults: { b: 9 } })] })],
            });
            await tick();
        });
        const line = lines.find((l) => l.includes('schema-incomplete'));
        expect(line).toBeDefined();
        expect(line).toContain('doesn\'t seed d,');
    });
});
