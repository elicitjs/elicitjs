// @vitest-environment jsdom
// The cursor over an editable mark is read from its edits, not from its shape.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit } from '../src/index.ts';
import { tick, attach } from './helpers.js';

const schema = {
    cat: { type: 'nominal', domain: ['a', 'b'] },
    x: { type: 'quantitative', domain: [0, 10] },
    y: { type: 'quantitative', domain: [0, 10] },
};
const data = [{ cat: 'a', x: 5, y: 5 }, { cat: 'b', x: 2, y: 8 }];

async function mount(marks) {
    const el = Elicit({ width: 200, height: 100, schema, data, marks });
    attach(el);
    await tick();
    return el;
}
const cursorOf = (el, sel) => el.dom().querySelector(sel).style.cursor;

describe('cursor heuristic', () => {
    it('a horizontal bar dragged along x shows ew-resize', async () => {
        const el = await mount([plot.bar({ channels: { y: { field: 'cat' }, x: { field: 'x', edit: edit.move() } } })]);
        expect(cursorOf(el, 'rect.mark')).toBe('ew-resize');
    });

    it('a vertical bar dragged along y shows ns-resize', async () => {
        const el = await mount([plot.bar({ channels: { x: { field: 'cat' }, y: { field: 'y', edit: edit.move() } } })]);
        expect(cursorOf(el, 'rect.mark')).toBe('ns-resize');
    });

    it('a point moved on both axes shows move; on one, that axis', async () => {
        const channels = { x: { field: 'x' }, y: { field: 'y' } };
        let el = await mount([plot.point({ channels, edits: [edit.move({ channels: ['x', 'y'] })] })]);
        expect(cursorOf(el, 'circle.mark')).toBe('move');
        el = await mount([plot.point({ channels, edits: [edit.move({ channel: 'x' })] })]);
        expect(cursorOf(el, 'circle.mark')).toBe('ew-resize');
    });

    it('a slide follows its travel axis, not its channel', async () => {
        const channels = { x: { field: 'x' }, y: { field: 'y' } };
        const el = await mount([plot.point({ channels, edits: [edit.slide({ channel: 'x', axis: 'y' })] })]);
        expect(cursorOf(el, 'circle.mark')).toBe('ns-resize');
    });

    it('a click edit shows pointer', async () => {
        const channels = { x: { field: 'x' }, y: { field: 'y' } };
        const el = await mount([plot.point({ channels, edits: [edit.remove({ pick: 'direct' })] })]);
        expect(cursorOf(el, 'circle.mark')).toBe('pointer');
    });

    it('an edit\'s own cursor wins', async () => {
        const el = await mount([plot.bar({ channels: { y: { field: 'cat' }, x: { field: 'x', edit: edit.move({ cursor: 'grab' }) } } })]);
        expect(cursorOf(el, 'rect.mark')).toBe('grab');
    });
});

const point = (edits, more = {}) => plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits, ...more });
const planeCursor = (el) => el.dom().querySelector('rect.plane').style.cursor;
const circle = (el) => el.dom().querySelector('circle.mark');
/** Hover the first point, with `keys` held. */
const hover = (el, keys = {}) => el.emit({ type: 'pointerover', node: circle(el).__data__, rawEvent: keys });

describe('the plane cursor', () => {
    it('an edit that places a row shows crosshair on empty space', async () => {
        for (const e of [edit.create(), edit.create({ gesture: 'dblclick' }), edit.toggle(), edit.create({ pick: 'probe' })]) {
            const el = await mount([point([e])]);
            expect(planeCursor(el)).toBe('crosshair');
        }
    });

    it('a placing edit that only picks band slots shows pointer', async () => {
        const bands = (e) => plot.point({ channels: { x: { field: 'cat' }, y: { field: 'cat' } }, edits: [e] });
        for (const e of [edit.create({ pick: 'probe', channels: ['x'] }), edit.toggle({ slot: true })]) {
            const el = await mount([bands(e)]);
            expect(planeCursor(el)).toBe('pointer');
        }
        // One continuous position is enough for the crosshair.
        const el = await mount([plot.point({ channels: { x: { field: 'cat' }, y: { field: 'y' } }, edits: [edit.create()] })]);
        expect(planeCursor(el)).toBe('crosshair');
    });

    it('a drag on the plane itself shows grab', async () => {
        const el = await mount([point([edit.rotate()])]);
        expect(planeCursor(el)).toBe('grab');
    });

    it('an edit no pointer fires shows none', async () => {
        const el = Elicit({ width: 200, height: 100, schema, data, marks: [point([])], view: { zoom: true } });
        attach(el);
        await tick();
        expect(planeCursor(el)).toBe('');
    });

    it('a placing edit with a `when` shows only while it accepts', async () => {
        const el = await mount([point([edit.create({ when: edit.when.alt })])]);
        expect(planeCursor(el)).toBe('');
        el.emit({ type: 'hover', x: 20, y: 20, rawEvent: { altKey: true } });
        expect(planeCursor(el)).toBe('crosshair');
        el.emit({ type: 'hover', x: 20, y: 20, rawEvent: { altKey: false } });
        expect(planeCursor(el)).toBe('');
    });
});

describe('a cursor that follows `when`', () => {
    it('duplicate shows copy over a mark while Alt is held, else the move', async () => {
        const el = await mount([point([edit.move(), edit.duplicate()])]);
        expect(circle(el).style.cursor).toBe('move');
        hover(el, { altKey: true });
        expect(circle(el).style.cursor).toBe('copy');
        hover(el, { altKey: false });
        expect(circle(el).style.cursor).toBe('move');
    });

    it('a mark whose only edit is gated shows nothing until it accepts', async () => {
        const el = await mount([point([edit.duplicate()])]);
        expect(circle(el).style.cursor).toBe('default');
        hover(el, { altKey: true });
        expect(circle(el).style.cursor).toBe('copy');
        el.emit({ type: 'pointerout', node: circle(el).__data__ });
        expect(circle(el).style.cursor).toBe('default');
    });

    it('a gated click edit shows pointer only while it accepts', async () => {
        const el = await mount([point([edit.remove({ pick: 'direct', when: edit.when.shift })])]);
        expect(circle(el).style.cursor).toBe('default');
        hover(el, { shiftKey: true });
        expect(circle(el).style.cursor).toBe('pointer');
    });
});

describe('cursors drivers declare', () => {
    it('connect shows alias on the node it starts from', async () => {
        const el = Elicit({
            width: 200, height: 100, axes: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
                    links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
                },
            },
            data: { nodes: [{ id: 'a', x: 2, y: 5 }, { id: 'b', x: 8, y: 5 }], links: [] },
            marks: [point([edit.network.connect()], { table: 'nodes' })],
        });
        attach(el);
        await tick();
        expect(circle(el).style.cursor).toBe('alias');
    });

    it('a grab handle shows grabbing while it is held', async () => {
        const el = Elicit({
            width: 220, height: 220, axes: false, motion: false,
            schema: { v: { type: 'quantitative', domain: [0, 100] } }, data: [{ v: 40 }],
            marks: [plot.needle({ channels: { theta: { field: 'v', edit: edit.rotate({ pick: 'direct' }) } } })],
        });
        attach(el);
        await tick();
        const handle = () => [...el.dom().querySelectorAll('.mark, .mark-line')].find((n) => n.style.cursor === 'grab' || n.style.cursor === 'grabbing');
        expect(handle().style.cursor).toBe('grab');
        const node = handle().__data__;
        el.emit({ type: 'dragstart', node, x: node.cx ?? 110, y: node.cy ?? 110 });
        expect(handle().style.cursor).toBe('grabbing');
        el.emit({ type: 'dragend', node, x: node.cx ?? 110, y: node.cy ?? 110 });
        expect(handle().style.cursor).toBe('grab');
    });

    it('through a mark drag, the held mark\'s cursor shows over the whole chart', async () => {
        const el = await mount([plot.point({ channels: { x: { field: 'x', edit: edit.move() }, y: { field: 'y' } } })]);
        const svg = el.dom().querySelector('svg');
        const dot = circle(el);
        const send = (target, type) => {
            const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 100, clientY: 50, buttons: 1 });
            Object.defineProperty(e, 'view', { value: window }); // d3-drag reads it
            target.dispatchEvent(e);
        };
        send(dot, 'mousedown');
        send(window, 'mousemove');
        await tick();
        expect(svg.querySelector('style').textContent).toContain('ew-resize');
        send(window, 'mouseup');
        await tick();
        expect(svg.querySelector('style')).toBe(null);
        expect(svg.hasAttribute('data-held')).toBe(false);
    });
});
