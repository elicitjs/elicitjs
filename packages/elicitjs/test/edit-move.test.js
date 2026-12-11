// @vitest-environment jsdom
// edit.move(): a move names the channels it writes and leaves the others alone.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings, compile, recorder } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200: value v sits at y = 200 - 2v; column x sits at x = 100·x.
const yOf = (v) => 200 - 2 * v;
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('area span edits', () => {
    it('a mark-level edit on one edge does not move the other', async () => {
        const el = await mount({
            schema: { ...xy, lo: { type: 'quantitative', domain: [0, 100] }, hi: { type: 'quantitative', domain: [0, 100] } },
            data: [0, 1, 2, 3].map((x) => ({ x, lo: 30, hi: 70 })),
            marks: [plot.areaY({
                channels: { x: { field: 'x' }, y1: { field: 'lo' }, y2: { field: 'hi' } },
                edits: [edit.move({ channels: ['y1'] }), edit.move({ channels: ['y2'] })],
            })],
        });
        const node = { ...nodesOf(el, 'circle').find((n) => n.channel === 'y1' && n.index === 1) };
        el.emit({ type: 'dragstart', node, x: 100, y: yOf(30) });
        el.emit({ type: 'drag', node, x: 100, y: yOf(20) });
        el.emit({ type: 'dragend', node, x: 100, y: yOf(20) });
        const row = el.getData()[1];
        expect(row.lo).toBeCloseTo(20);
        expect(row.hi).toBe(70);
    });
});

describe('a relative move on a band scale', () => {
    it('re-files a card in the category it is dropped on, and leaves the others', async () => {
        // The /marks/sticker lanes example. Inner plot 448 wide: a lane is about 149px.
        const el = await mount({
            width: 480, height: 320, motion: false,
            margins: { top: 24, right: 16, bottom: 30, left: 16 },
            schema: {
                note: { type: 'categorical', open: true },
                lane: { type: 'categorical', domain: ['Now', 'Next', 'Later'] },
                rank: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { note: 'Measure the text', lane: 'Now', rank: 80 },
                { note: 'Wrap long notes', lane: 'Now', rank: 40 },
                { note: 'Resize a note by its edge', lane: 'Next', rank: 65 },
                { note: 'Wire notes together', lane: 'Later', rank: 55 },
            ],
            marks: [plot.sticker({
                maxWidth: 120,
                channels: {
                    x: { field: 'lane', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                    y: { field: 'rank' },
                    text: { field: 'note' },
                },
            })],
        });
        const node = { ...nodesOf(el, 'rect.mark')[0] };
        const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
        el.emit({ type: 'dragstart', node, x: cx, y: cy });
        el.emit({ type: 'drag', node, x: cx + 150, y: cy });
        el.emit({ type: 'dragend', node, x: cx + 150, y: cy });
        expect(el.getData().map((d) => d.lane)).toEqual(['Next', 'Now', 'Next', 'Later']);
    });
});

describe('a drag reads the scales from its press', () => {
    it('an axis drawn from the rows does not run the largest bar away as it shrinks', async () => {
        // No domain declared: the y axis is the rows' own range, so it shrinks
        // with the largest bar.
        const ds = Elicit.dataset({
            schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative' } },
            data: [{ k: 'a', v: 5 }, { k: 'b', v: 20 }],
        });
        const el = attach(ds.chart({
            width: 200, height: 100, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false,
            marks: [plot.bar({ channels: { x: { field: 'k' }, y: { field: 'v' } }, edits: [edit.move({ name: 'v', channels: ['y'], pick: 'direct' })] })],
        }));
        await tick();
        const x = el.scale('x').encode('b') + 5;
        const y = el.scale('y').encode(15);
        el.emit({ type: 'dragstart', x, y: el.scale('y').encode(20) });
        for (let i = 0; i < 4; i++) el.emit({ type: 'drag', x, y });
        el.emit({ type: 'dragend', x, y });
        expect(ds.getData()[1].v).toBeCloseTo(15, 6);
    });
});

describe('move channel shorthand', () => {
    it('uses the same channel list as named options', () => {
        expect(edit.move('y').channels).toEqual(['y']);
        expect(edit.move(['x', 'y']).channels).toEqual(['x', 'y']);
        expect(edit.move().channels).toBeNull();
    });

    it('records ordinary edit options for JSON and writes just the named channel', async () => {
        const r = recorder();
        const { json } = r.toJSON({ schema: xy, data: [{ x: 1, y: 30 }], marks: [
            r.plot.point({ channels: { x: 'x', y: 'y' }, edits: [r.edit.move('y')] }),
            r.plot.point({ channels: { x: 'x', y: 'y' }, edits: [r.edit.move(['x', 'y'])] }),
        ] });
        expect(json.marks[0].edits).toEqual([{ type: 'move', channel: 'y' }]);
        expect(json.marks[1].edits).toEqual([{ type: 'move', channels: ['x', 'y'] }]);
        json.marks.pop();
        const el = await mount(compile(json));
        const node = nodesOf(el, 'circle.mark')[0];
        el.emit({ type: 'drag', node, x: 250, y: yOf(50), nudge: true });
        expect(el.getData()).toEqual([{ x: 1, y: 50 }]);
        expect(el.undo()).toBe(true);
    });
});
