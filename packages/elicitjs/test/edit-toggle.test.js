// @vitest-environment jsdom
// edit.toggle(): a click on an empty slot adds a row, a second click takes it back.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach, mount, captureWarnings } from './helpers.js';

setWarnings(false);

describe('toggle on a temporal slot', () => {
    it('a second click on the slot takes the row back', async () => {
        const el = Elicit({
            width: 400, height: 100, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { d: { type: 'temporal', domain: [new Date(2020, 0, 1), new Date(2020, 0, 5)] } },
            data: [],
            marks: [plot.point({ channels: { x: { field: 'd' }, y: { value: 50 } }, edits: [edit.toggle({ channels: ['x'] })] })],
        });
        attach(el);
        await tick();
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(1);
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(0);
    });
});

// The default slot is the category channels the mark encodes, on either axis.
const schema = {
    cat: { type: 'categorical', domain: ['A', 'B'] },
    grp: { type: 'categorical', domain: ['g1', 'g2'] },
    v: { type: 'quantitative', domain: [0, 100], default: 10 },
};
const frame = { width: 400, height: 400, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 } };

/** The middle of the bar drawn for `row`. */
function barMiddle(el, row) {
    const rect = [...el.dom().querySelectorAll('rect.mark')].find((r) => r.__data__.index === row);
    const n = rect.__data__;
    return { x: n.x + n.width / 2, y: n.y + n.height / 2 };
}

describe('toggle with no channels named', () => {
    it('writes the category and group on a grouped barY', async () => {
        const el = mount({
            ...frame, schema, data: [{ cat: 'A', grp: 'g1', v: 50 }, { cat: 'B', grp: 'g2', v: 50 }],
            marks: [plot.barY({ channels: { x: { field: 'cat' }, xOffset: { field: 'grp' }, y: { field: 'v' } }, edits: [edit.toggle()] })],
        });
        await tick();
        const { x, y } = barMiddle(el, 1);
        el.emit({ type: 'click', x, y });
        expect(el.getData()).toEqual([{ cat: 'A', grp: 'g1', v: 50 }]);
        el.emit({ type: 'click', x, y });
        expect(el.getData()).toEqual([{ cat: 'A', grp: 'g1', v: 50 }, { cat: 'B', grp: 'g2', v: 10 }]);
    });

    it('writes the category and group on a grouped barX', async () => {
        const el = mount({
            ...frame, schema, data: [{ cat: 'A', grp: 'g1', v: 50 }, { cat: 'B', grp: 'g2', v: 50 }],
            marks: [plot.barX({ channels: { y: { field: 'cat' }, yOffset: { field: 'grp' }, x: { field: 'v' } }, edits: [edit.toggle()] })],
        });
        await tick();
        const { x, y } = barMiddle(el, 1);
        el.emit({ type: 'click', x, y });
        expect(el.getData()).toEqual([{ cat: 'A', grp: 'g1', v: 50 }]);
        el.emit({ type: 'click', x, y });
        expect(el.getData()).toEqual([{ cat: 'A', grp: 'g1', v: 50 }, { cat: 'B', grp: 'g2', v: 10 }]);
    });

    it('writes the category of a dot plot and leaves its value to the schema', async () => {
        const el = mount({
            ...frame, schema, data: [],
            marks: [plot.point({ channels: { x: { field: 'cat' }, y: { field: 'v' } }, edits: [edit.toggle()] })],
        });
        await tick();
        const x = el.scale('x').encode('A');
        el.emit({ type: 'click', x, y: 100 });
        expect(el.getData()).toEqual([{ cat: 'A', grp: null, v: 10 }]);
        el.emit({ type: 'click', x, y: 300 });
        expect(el.getData()).toEqual([]);
    });

    it('reads the channel it is placed on', async () => {
        const el = mount({
            ...frame, schema, data: [],
            marks: [plot.point({ channels: { x: { field: 'v' }, y: { field: 'cat', edit: edit.toggle() } } })],
        });
        await tick();
        el.emit({ type: 'click', x: 200, y: el.scale('y').encode('B') });
        expect(el.getData()).toEqual([{ cat: 'B', grp: null, v: 10 }]);
    });

    it('fires through chart.control at a point', async () => {
        const el = mount({
            ...frame, schema, data: [{ cat: 'A', grp: 'g1', v: 50 }],
            marks: [plot.barX({ channels: { y: { field: 'cat' }, yOffset: { field: 'grp' }, x: { field: 'v' } }, edits: [edit.toggle({ name: 'pick' })] })],
        });
        await tick();
        const at = barMiddle(el, 0);
        const warnings = captureWarnings(() => {
            el.control('pick').emit({ type: 'click', x: at.x + 60, y: at.y });
        });
        expect(warnings).toEqual([]);
        expect(el.getData()).toEqual([]);
    });
});

describe('toggle with channels named', () => {
    it('reads only the channels given', async () => {
        const el = mount({
            ...frame, schema, data: [{ cat: 'A', grp: 'g1', v: 50 }],
            marks: [plot.barX({ channels: { y: { field: 'cat' }, yOffset: { field: 'grp' }, x: { field: 'v' } }, edits: [edit.toggle({ channels: ['y'] })] })],
        });
        await tick();
        // The slot is the category alone, so a click on the other group of A takes the row.
        const at = barMiddle(el, 0);
        const span = el.scale('yOffset').range;
        el.emit({ type: 'click', x: 20, y: at.y + (span[0] - span[1]) / 2 * (at.y > 200 ? -1 : 1) });
        expect(el.getData()).toEqual([]);
    });
});

describe('toggle with no channels on the read surface', () => {
    it('reports the position fields of the mark it sits on', async () => {
        const el = mount({
            ...frame, schema, data: [{ cat: 'A', grp: 'g1', v: 50 }],
            marks: [plot.barX({ channels: { y: { field: 'cat' }, yOffset: { field: 'grp' }, x: { field: 'v' } }, edits: [edit.toggle({ name: 'pick' })] })],
        });
        await tick();
        const info = el.edits().find((e) => e.name === 'pick');
        expect(info.fields).toEqual(expect.arrayContaining(['cat', 'grp']));
    });
});
