// @vitest-environment jsdom
// Aborting a gesture in flight. An undo, a redo or new data mid-stroke aborts it,
// and a cancelled pointer (pointercancel) aborts it: the rest of that stroke's
// events do nothing until the next press, and its release never commits.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

function mount(el) {
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}

const pointSpec = {
    width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
};
const nearestMark = () => plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move({ pick: 'nearest' }) } } });

describe('undo or redo mid-stroke', () => {
    it('undo aborts the stroke: its later drags write nothing and redo survives', async () => {
        setWarnings(false);
        const el = mount(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
        await tick();
        el.emit({ type: 'dragstart', x: 140, y: 90 });
        el.emit({ type: 'drag', x: 140, y: 60 });
        const mid = el.getData()[0].y;
        expect(mid).not.toBe(50);
        expect(el.undo()).toBe(true);
        expect(el.getData()[0].y).toBe(50);
        el.emit({ type: 'drag', x: 140, y: 40 });
        el.emit({ type: 'dragend', x: 140, y: 40 });
        expect(el.getData()[0].y).toBe(50);
        expect(el.canRedo()).toBe(true);
        expect(el.redo()).toBe(true);
        expect(el.getData()[0].y).toBe(mid);
    });

    it('undo aborts a direct drag on a mark, and its trailing click', async () => {
        setWarnings(false);
        let clicks = 0;
        const el = mount(Elicit({
            ...pointSpec, data: [{ x: 50, y: 50 }],
            marks: [plot.point({
                channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } },
                edits: [edit.custom(() => { clicks++; return undefined; }, { gesture: 'click' })],
            })],
        }));
        await tick();
        const node = el.scene().find((v) => v.table != null && v.index === 0);
        el.emit({ type: 'dragstart', node, x: 140, y: 90 });
        el.emit({ type: 'drag', node, x: 140, y: 60 });
        el.undo();
        el.emit({ type: 'drag', node, x: 140, y: 40 });
        el.emit({ type: 'dragend', node, x: 140, y: 40 });
        el.emit({ type: 'click', node, x: 140, y: 40 });
        expect(el.getData()[0].y).toBe(50);
        expect(clicks).toBe(0);
        expect(el.canRedo()).toBe(true);
    });

    it('the next press is a stroke again', async () => {
        setWarnings(false);
        const el = mount(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
        await tick();
        el.emit({ type: 'dragstart', x: 140, y: 90 });
        el.emit({ type: 'drag', x: 140, y: 60 });
        el.undo();
        el.emit({ type: 'dragend', x: 140, y: 60 });
        await tick();
        el.emit({ type: 'dragstart', x: 140, y: 90 });
        el.emit({ type: 'drag', x: 140, y: 30 });
        el.emit({ type: 'dragend', x: 140, y: 30 });
        expect(el.getData()[0].y).toBeGreaterThan(60);
    });

    it('an undo on another chart of the dataset aborts this chart\'s stroke', async () => {
        setWarnings(false);
        const ds = Elicit.dataset({ schema: pointSpec.schema, data: [{ x: 50, y: 50 }] });
        const a = mount(ds.chart({ ...pointSpec, schema: undefined, marks: [nearestMark()] }));
        const b = mount(ds.chart({ ...pointSpec, schema: undefined, marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] }));
        await tick();
        a.emit({ type: 'dragstart', x: 140, y: 90 });
        a.emit({ type: 'drag', x: 140, y: 60 });
        b.undo();
        a.emit({ type: 'drag', x: 140, y: 40 });
        a.emit({ type: 'dragend', x: 140, y: 40 });
        expect(ds.getData()[0].y).toBe(50);
        expect(ds.canRedo()).toBe(true);
    });

    it('setData mid-stroke aborts it', async () => {
        setWarnings(false);
        const el = mount(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
        await tick();
        el.emit({ type: 'dragstart', x: 140, y: 90 });
        el.emit({ type: 'drag', x: 140, y: 60 });
        el.setData([{ x: 50, y: 20 }]);
        el.emit({ type: 'drag', x: 140, y: 40 });
        el.emit({ type: 'dragend', x: 140, y: 40 });
        expect(el.getData()).toEqual([{ x: 50, y: 20 }]);
    });
});

// Inner size 400 x 300, so a node's pixel is (x * 4, 300 - y * 3).
const flowSpec = () => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        structure: 'network',
        tables: {
            steps: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                },
            },
            flows: { role: 'links', directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        steps: [{ id: 's1', x: 20, y: 80 }, { id: 's2', x: 75, y: 60 }],
        flows: [{ source: 's1', target: 's2' }],
    },
    marks: [
        plot.link({ edits: [edit.network.rewire()] }),
        plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } }),
    ],
});

describe('a cancelled pointer', () => {
    it('a rewire released off every node removes the link; cancelled, it keeps it', async () => {
        setWarnings(false);
        for (const raw of ['pointerup', 'pointercancel', 'touchcancel']) {
            const el = mount(Elicit(flowSpec()));
            await tick();
            const end = el.scene().find((v) => v.table === 'flows' && v.channel === 'target');
            expect(end).toBeTruthy();
            el.emit({ type: 'dragstart', node: end, x: 300, y: 120 });
            el.emit({ type: 'drag', node: end, x: 390, y: 290 });
            el.emit({ type: 'dragend', node: end, x: 390, y: 290, rawEvent: { type: raw } });
            expect(el.getData().flows).toHaveLength(raw === 'pointerup' ? 0 : 1);
            if (raw !== 'pointerup') expect(el.canUndo()).toBe(false);
        }
    });

    it('drops the preview and leaves nothing latched for the next stroke', async () => {
        setWarnings(false);
        const el = mount(Elicit(flowSpec()));
        await tick();
        const end = el.scene().find((v) => v.table === 'flows' && v.channel === 'target');
        el.emit({ type: 'dragstart', node: end, x: 300, y: 120 });
        el.emit({ type: 'drag', node: end, x: 390, y: 290 });
        el.emit({ type: 'dragend', node: end, x: 390, y: 290, rawEvent: { type: 'pointercancel' } });
        // The drawn link ends where the committed row says, not at the pointer.
        const drawn = el.scene().find((v) => v.table === 'flows' && v.channel === 'target');
        expect(Math.hypot(drawn.center.x - 300, drawn.center.y - 120)).toBeLessThan(20);
    });
});
