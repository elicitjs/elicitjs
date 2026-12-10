// @vitest-environment jsdom
// Aborting a gesture in flight. An undo, a redo or new data mid-stroke aborts it,
// and a cancelled pointer (pointercancel) aborts it: the rest of that stroke's
// events do nothing until the next press, and its release never commits.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach, mount } from './helpers.js';
import { bindPointerEvents } from '../src/renderers/pointer.js';

afterEach(() => { setWarnings(true); });

const pointSpec = {
    width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
    schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
};
const nearestMark = () => plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move({ pick: 'nearest' }) } } });

describe('undo or redo mid-stroke', () => {
    it('undo aborts the stroke: its later drags write nothing and redo survives', async () => {
        setWarnings(false);
        const el = attach(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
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
        const el = attach(Elicit({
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
        const el = attach(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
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
        const a = attach(ds.chart({ ...pointSpec, schema: undefined, marks: [nearestMark()] }));
        const b = attach(ds.chart({ ...pointSpec, schema: undefined, marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] }));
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
        const el = attach(Elicit({ ...pointSpec, data: [{ x: 50, y: 50 }], marks: [nearestMark()] }));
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
            const el = attach(Elicit(flowSpec()));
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
        const el = attach(Elicit(flowSpec()));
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

describe('plane stroke after a lost dragend', () => {
    it('does not route the next stroke to the mark the lost one grabbed', async () => {
        const el = mount({
            width: 300, height: 200, margins: { top: 10, right: 10, bottom: 10, left: 10 }, axes: false,
            schema: { x: { type: 'categorical', domain: ['A', 'B', 'C'] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 'A', y: 50 }, { x: 'B', y: 50 }, { x: 'C', y: 50 }],
            marks: [
                plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.line.sweep() } } }),
                plot.barY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } }),
            ],
        });
        await tick();
        const rect = (n) => el.dom().querySelectorAll('rect.mark')[n];
        const midX = (n) => +rect(n).getAttribute('x') + +rect(n).getAttribute('width') / 2;
        const raw = {};
        // A direct grab of bar B whose dragend never arrives.
        const y1 = +rect(1).getAttribute('y') + 2;
        el.emit({ type: 'dragstart', x: midX(1), y: y1, rawEvent: raw });
        el.emit({ type: 'drag', x: midX(1), y: y1 - 20, rawEvent: raw });
        const heldB = el.getData()[1].y;
        expect(heldB).toBeGreaterThan(50);
        // The next stroke starts on empty plot above bar A: it is the sweep's.
        const x0 = midX(0);
        el.emit({ type: 'dragstart', x: x0, y: 30, rawEvent: raw });
        el.emit({ type: 'drag', x: x0 + 1, y: 20, rawEvent: raw });
        el.emit({ type: 'dragend', x: x0 + 1, y: 20, rawEvent: raw });
        const rows = el.getData();
        expect(rows[1].y).toBe(heldB);
        expect(rows[0].y).toBeGreaterThan(50);
    });
});

describe('a lost release', () => {
    const node = { type: 'circle', cx: 50, cy: 50, r: 10, featureId: 'f', index: 0, editable: true };
    /** A bound surface and the events it emitted. */
    const bound = (more = {}) => {
        const surface = document.createElement('canvas');
        const events = [];
        const ctx = { scene: { children: [node] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: (e) => events.push(e), ...more };
        bindPointerEvents(surface, () => ctx);
        const fire = (type, x, y, init = {}) => {
            const { pointerId = 1, pointerType = 'touch', ...rest } = init;
            const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, ...rest });
            Object.defineProperty(e, 'pointerId', { value: pointerId });
            Object.defineProperty(e, 'pointerType', { value: pointerType });
            surface.dispatchEvent(e);
        };
        return { fire, types: () => events.map((e) => e.type), events };
    };

    it('a lost release ends the stroke without a click', () => {
        const { fire, types } = bound();
        fire('pointerdown', 50, 50, { pointerType: 'mouse', buttons: 1 });
        // The button came up outside the window: the next move has none held.
        fire('pointermove', 51, 51, { pointerType: 'mouse', buttons: 0 });
        expect(types()).toEqual(['dragstart', 'dragend']);
    });
});
