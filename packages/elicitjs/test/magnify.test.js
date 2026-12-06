// @vitest-environment jsdom
// Size zoom: `edit.view.zoom({ mode: 'magnify' })` scales every pixel length with
// the view. Marks build at the declared domain and are mapped to the view, so a
// size edit writes the same value at any zoom and a layout places rows the same.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, layout, setWarnings } from '../src/index.js';
import { magnifyPath } from '../src/core/magnify.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
setWarnings(false);

const nodes = (el, sel) => [...el.dom().querySelectorAll(sel)].map((n) => n.__data__);
// One notch in: the view draws twice as large.
const zoomIn = (el, x = 200, y = 200) => el.emit({ type: 'wheel', x, y, deltaY: -100, rawEvent: {} });

function points(extra = {}, channels = {}, mode = 'magnify') {
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: [{ x: 50, y: 50, s: 16 }, { x: 60, y: 50, s: 16 }],
        view: { edits: [edit.view.zoom({ factor: 2, mode }), edit.view.pan()] },
        marks: [plot.point({
            stroke: '#000', strokeWidth: 2,
            channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels },
        })],
        ...extra,
    });
    document.body.appendChild(el.dom());
    return el;
}

describe('magnify', () => {
    it('scales radius and stroke with the view, about the pointer', async () => {
        const el = points();
        await tick();
        const [a0, b0] = nodes(el, 'circle.mark');
        const r = a0.r;
        expect(b0.cx - a0.cx).toBeCloseTo(40, 6);
        zoomIn(el);
        const [a1, b1] = nodes(el, 'circle.mark');
        expect(a1.r).toBeCloseTo(r * 2, 6);
        expect(a1.strokeWidth).toBeCloseTo(4, 6);
        // The point under the pointer stays; its neighbour is twice as far.
        expect(a1.cx).toBeCloseTo(200, 6);
        expect(b1.cx - a1.cx).toBeCloseTo(80, 6);
    });

    it('leaves sizes alone in the default mode, and after a pan alone', async () => {
        const plain = points({}, {}, 'domain');
        await tick();
        const r = nodes(plain, 'circle.mark')[0].r;
        zoomIn(plain);
        expect(nodes(plain, 'circle.mark')[0].r).toBeCloseTo(r, 6);

        const el = points();
        await tick();
        zoomIn(el);
        el.undo();
        expect(nodes(el, 'circle.mark')[0].r).toBeCloseTo(r, 6);
    });

    it('a size edit writes the same value at any zoom', async () => {
        const el = points({}, { size: { field: 's', edit: edit.resize() } });
        await tick();
        const [a] = nodes(el, 'circle.mark');
        // The pixel radius of s = 23 before zooming: a quarter along [3, 18] from 16.
        const r23 = a.r + (18 - 3) * (7 / 28);
        zoomIn(el);
        const node = nodes(el, 'circle.mark')[0];
        // At twice the size, twice the pixel distance is the same value.
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy, rawEvent: {} });
        el.emit({ type: 'drag', node, x: node.cx + r23 * 2, y: node.cy, rawEvent: {} });
        el.emit({ type: 'dragend', node, x: node.cx + r23 * 2, y: node.cy, rawEvent: {} });
        expect(el.getData()[0].s).toBeCloseTo(23, 6);
        expect(nodes(el, 'circle.mark')[0].r).toBeCloseTo(r23 * 2, 6);
    });

    it('a position edit still lands under the pointer', async () => {
        const el = points({}, { x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) } });
        await tick();
        zoomIn(el);
        const node = nodes(el, 'circle.mark')[0];
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy, rawEvent: {} });
        el.emit({ type: 'drag', node, x: 240, y: 160, rawEvent: {} });
        el.emit({ type: 'dragend', node, x: 240, y: 160, rawEvent: {} });
        const moved = nodes(el, 'circle.mark')[0];
        expect(moved.cx).toBeCloseTo(240, 6);
        expect(moved.cy).toBeCloseTo(160, 6);
        expect(el.getData()[0].x).toBeCloseTo(55, 6);
    });
});

describe('magnify on a board of notes', () => {
    const board = (layouts) => {
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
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
                steps: [{ id: 'a', x: 30, y: 70 }, { id: 'b', x: 70, y: 70 }, { id: 'c', x: 50, y: 30 }],
                flows: [{ source: 'a', target: 'b' }, { source: 'a', target: 'c' }],
            },
            view: { edits: [edit.view.zoom({ factor: 2, mode: 'magnify' }), edit.view.pan()] },
            marks: [
                plot.link({ stroke: '#333', strokeWidth: 1.5 }),
                plot.sticker({
                    padding: 10, maxWidth: 120,
                    channels: {
                        x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                        y: { field: 'y' },
                        text: { field: 'id' },
                        fontSize: { value: 13 },
                    },
                }),
            ],
            ...(layouts ? { layout: layouts } : {}),
        });
        document.body.appendChild(el.dom());
        return el;
    };

    it('scales the box and its text together', async () => {
        const el = board();
        await tick();
        const box = nodes(el, 'rect.mark').find((n) => n.index === 0);
        const label = nodes(el, 'text.mark').find((n) => n.index === 0);
        zoomIn(el);
        const box2 = nodes(el, 'rect.mark').find((n) => n.index === 0);
        const label2 = nodes(el, 'text.mark').find((n) => n.index === 0);
        expect(box2.width).toBeCloseTo(box.width * 2, 6);
        expect(box2.height).toBeCloseTo(box.height * 2, 6);
        expect(label2.fontSize).toBeCloseTo(label.fontSize * 2, 6);
        // The label stays centred on its box.
        expect(label2.x - (box2.x + box2.width / 2)).toBeCloseTo((label.x - (box.x + box.width / 2)) * 2, 6);
    });

    it('a link still meets the edge of its node', async () => {
        const el = board();
        await tick();
        zoomIn(el);
        const box = nodes(el, 'rect.mark').find((n) => n.index === 0);
        const link = nodes(el, 'path').find((n) => n && n.index === 0 && Array.isArray(n.points) && n.points.length > 1 && n.stroke === '#333');
        const [sx, sy] = link.points[0];
        // The first point of a → b sits on a's right edge.
        expect(sx).toBeCloseTo(box.x + box.width, 0);
        expect(sy).toBeGreaterThan(box.y - 1);
        expect(sy).toBeLessThan(box.y + box.height + 1);
    });

    it('a layout places the rows the same at any zoom', async () => {
        const el = board([layout.network.layered({ direction: 'down', gap: 20, rankGap: 28, place: 'all' })]);
        await tick();
        const before = JSON.parse(JSON.stringify(el.getData().steps));
        zoomIn(el);
        zoomIn(el, 120, 90);
        await tick();
        expect(el.getData().steps).toEqual(before);
    });

    it('a drag at zoom moves the note with the pointer', async () => {
        const el = board();
        await tick();
        const at = (i) => { const n = nodes(el, 'rect.mark').find((r) => r.index === i); return { n, cx: n.x + n.width / 2, cy: n.y + n.height / 2 }; };
        // Zoom twice about the note, so it stays in view.
        zoomIn(el, at(1).cx, at(1).cy);
        zoomIn(el, at(1).cx, at(1).cy);
        const { n: node, cx, cy } = at(1);
        el.emit({ type: 'dragstart', node, x: cx, y: cy, rawEvent: {} });
        el.emit({ type: 'drag', node, x: cx + 40, y: cy, rawEvent: {} });
        el.emit({ type: 'dragend', node, x: cx + 40, y: cy, rawEvent: {} });
        // 40 px at four times the size is 2.5 units.
        expect(el.getData().steps[1].x).toBeCloseTo(72.5, 6);
        expect(at(1).cx).toBeCloseTo(cx + 40, 6);
    });
});

describe('magnifyPath', () => {
    const m = { ax: 2, bx: 10, ay: 3, by: -5, k: 2 };
    it('moves absolute commands and only scales relative ones', () => {
        expect(magnifyPath('M0,0L10,10h5v-5z', m)).toBe('M10,-5L30,25h10v-15z');
        expect(magnifyPath('M1 2 3 4', m)).toBe('M12,1L16,7');
        expect(magnifyPath('M0,0A5,5 0 0 1 10,0', m)).toBe('M10,-5A10,15,0,0,1,30,-5');
    });
});
