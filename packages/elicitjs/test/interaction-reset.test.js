// @vitest-environment jsdom
// One reset for an interrupted gesture (`resetInteraction` in engine/dispatch.js).
// A stage change mid-stroke drops the plane stroke's latches, as another chart's
// commit does: an edit of the old stage writes nothing more.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

afterEach(() => { setWarnings(true); });

const lineSpec = (yEdit, xEdit) => ({
    width: 300, height: 200, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 4] }, y: { type: 'quantitative', domain: [0, 100] } },
    data: [0, 1, 2, 3, 4].map((x) => ({ x, y: 50 })),
    marks: [plot.lineY({ channels: { x: { field: 'x', ...(xEdit ? { edit: xEdit } : {}) }, y: { field: 'y', edit: yEdit } } })],
});

describe('a stage change mid-stroke', () => {
    // The new stage has a plane edit of its own on the mark, so the stroke's
    // latched edits were what decided where its drags went.
    it('a sweep of the old stage paints nothing after setStage', async () => {
        setWarnings(false);
        const el = mount(lineSpec(edit.move({ pick: 'sweep', stage: 0 }), edit.move({ pick: 'nearest', stage: 1 })));
        await tick();
        el.emit({ type: 'dragstart', x: 150, y: 100 });
        el.emit({ type: 'drag', x: 150, y: 60 });
        const mid = el.getData().map((d) => d.y);
        expect(mid[2]).not.toBe(50);
        el.setStage(1);
        el.emit({ type: 'drag', x: 300, y: 20 });
        el.emit({ type: 'dragend', x: 300, y: 20 });
        expect(el.getData().map((d) => d.y)).toEqual(mid);
    });

    it('the next press in the stage it came back to sweeps again', async () => {
        setWarnings(false);
        const el = mount(lineSpec(edit.move({ pick: 'sweep', stage: 0 })));
        await tick();
        el.emit({ type: 'dragstart', x: 150, y: 100 });
        el.setStage(1);
        el.setStage(0);
        el.emit({ type: 'dragend', x: 150, y: 100 });
        await tick();
        el.emit({ type: 'dragstart', x: 150, y: 100 });
        el.emit({ type: 'drag', x: 150, y: 40 });
        el.emit({ type: 'dragend', x: 150, y: 40 });
        expect(el.getData()[2].y).toBeGreaterThan(50);
    });
});
