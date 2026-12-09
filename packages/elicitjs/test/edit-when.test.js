// @vitest-environment jsdom
// An edit's `when`: asked about the row under the pointer, and latched for the stroke.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('a direct edit\'s `when` under a raised plane', () => {
    // The nearest move raises the plane, so a press on a mark arrives with no node.
    // The create keeps a plane edit live, so nothing falls back to the mark.
    const mount = (when) => scatter([
        edit.move({ channels: ['x', 'y'], when }),
        edit.create({ gesture: 'dblclick' }),
        edit.move({ channels: ['x', 'y'], pick: 'nearest', when: edit.when.shift }),
    ]);

    it('is asked about the row under the pointer', async () => {
        const { el } = mount((ctx) => ctx.datum.x > 20);
        await tick();
        expect(() => {
            el.emit({ type: 'hover', x: 200, y: 200 });
            el.emit({ type: 'dragstart', x: 200, y: 200 });
            el.emit({ type: 'drag', x: 240, y: 200 });
            el.emit({ type: 'dragend', x: 240, y: 200 });
            el.emit({ type: 'click', x: 200, y: 200 });
        }).not.toThrow();
        expect(el.getData()[0].x).toBe(60);
    });

    it('sees the row\'s index', async () => {
        const { el } = mount((ctx) => ctx.index === 0);
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 200 });
        el.emit({ type: 'drag', x: 240, y: 200 });
        el.emit({ type: 'dragend', x: 240, y: 200 });
        expect(el.getData()[0].x).toBe(60);
    });
});

describe('a direct edit\'s when is latched for the stroke', () => {
    it('a modifier pressed mid-drag neither starts nor stops an edit', async () => {
        const { el } = scatter([
            edit.move({ channels: ['x', 'y'], when: edit.when.noShift }),
            edit.resize({ channels: ['size'], when: edit.when.shift }),
        ]);
        await tick();
        const node = nodeOf(el, 'circle.mark', 0);
        el.emit({ type: 'dragstart', node, x: 200, y: 200, rawEvent: { shiftKey: false } });
        el.emit({ type: 'drag', node, x: 240, y: 200, rawEvent: { shiftKey: true } });
        el.emit({ type: 'dragend', node, x: 240, y: 200, rawEvent: { shiftKey: true } });
        expect(el.getData()[0]).toMatchObject({ x: 60, y: 50, s: 12 });
    });
});
