// @vitest-environment jsdom
// One wheel burst is one undo step, even when the pointer moves between ticks:
// the hover a small move reports does not close the burst's transaction.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';

const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function chart() {
    const el = Elicit({
        width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 },
        schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 50, y: 5 }],
        view: { edits: [edit.view.zoom({ channels: ['x'] })] },
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}

describe('wheel zoom undo', () => {
    it('undoes a burst with hovers between its ticks in one step', async () => {
        const el = chart();
        await tick();
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        el.emit({ type: 'hover', x: 142, y: 91, rawEvent: {} });
        el.emit({ type: 'wheel', x: 142, y: 91, deltaY: -100, rawEvent: {} });
        el.emit({ type: 'hoverout', x: 143, y: 91, rawEvent: {} });
        el.emit({ type: 'wheel', x: 143, y: 91, deltaY: -100, rawEvent: {} });
        await tick(400);
        el.undo();
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });

    it('still keeps two bursts apart when the wheel went quiet between them', async () => {
        const el = chart();
        await tick();
        el.emit({ type: 'wheel', x: 140, y: 90, deltaY: -100, rawEvent: {} });
        await tick(400);
        el.emit({ type: 'hover', x: 150, y: 90, rawEvent: {} });
        el.emit({ type: 'wheel', x: 150, y: 90, deltaY: -100, rawEvent: {} });
        await tick(400);
        const once = el.getSchema().x.domain;
        el.undo();
        const back = el.getSchema().x.domain;
        expect(back).not.toEqual(once);
        expect(back).not.toEqual([0, 100]);
        el.undo();
        expect(el.getSchema().x.domain).toEqual([0, 100]);
    });
});
