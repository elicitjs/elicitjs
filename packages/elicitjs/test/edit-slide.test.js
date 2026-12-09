// @vitest-environment jsdom
// edit.slide(): which way a slide grows.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

const quiet = () => setWarnings(false);

describe('slide on x', () => {
    it('increases to the right by default', async () => {
        quiet();
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'a', v: 50 }],
            marks: [plot.point({ size: 10, channels: { x: { value: 140 }, y: { field: 'k' }, size: { field: 'v', edit: edit.slide({ axis: 'x', extent: 100, name: 's' }) } } })],
        });
        attach(el);
        await tick();
        const c = el.dom().querySelector('circle.mark');
        const x = +c.getAttribute('cx'), y = +c.getAttribute('cy');
        el.emit({ type: 'dragstart', node: null, x, y });
        // Drive through the node: a direct drag.
        const node = { ...c.__data__ };
        el.emit({ type: 'dragstart', node, x, y });
        el.emit({ type: 'drag', node, x: x + 50, y });
        el.emit({ type: 'dragend', node, x: x + 50, y });
        expect(el.getData()[0].v).toBeGreaterThan(50);
    });
});
