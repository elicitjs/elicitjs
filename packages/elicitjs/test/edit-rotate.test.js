// @vitest-environment jsdom
// edit.rotate(): a gesture on a row turns that row; a plane gesture turns every row.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

const nodeOf = (el, sel, i = 0) => ({ ...el.dom().querySelectorAll(sel)[i].__data__ });

describe('rotate writes the row it targeted', () => {
    const dial = (pick) => {
        const el = Elicit({
            width: 200, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { a: { type: 'quantitative', domain: [-90, 90] }, x: { type: 'quantitative', domain: [0, 10] } },
            data: [{ a: 0, x: 2 }, { a: 0, x: 8 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, angle: { field: 'a', scale: { range: [-90, 90] } } }, edits: [edit.rotate({ channels: ['angle'], pick, name: 'turn' })] })],
        });
        attach(el);
        return el;
    };
    it('a row-targeted gesture turns one row', async () => {
        const el = dial('direct');
        await tick();
        const node = nodeOf(el, 'circle.mark', 1);
        el.emit({ type: 'dragstart', node, x: 200, y: 0 });
        el.emit({ type: 'drag', node, x: 200, y: 0 });
        el.emit({ type: 'dragend', node, x: 200, y: 0 });
        const [a, b] = el.getData();
        expect(a.a).toBe(0);
        expect(b.a).not.toBe(0);
    });
    it('a plane gesture with no row turns every row', async () => {
        const el = dial('plane');
        await tick();
        el.emit({ type: 'dragstart', x: 200, y: 0 });
        el.emit({ type: 'drag', x: 200, y: 0 });
        el.emit({ type: 'dragend', x: 200, y: 0 });
        const [a, b] = el.getData();
        expect(a.a).not.toBe(0);
        expect(b.a).toBe(a.a);
    });
});
