// @vitest-environment jsdom
// The grabbed effect: a filter on the dragged mark, from the press to the release.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

describe('the grabbed effect', () => {
    it('is on the dragged mark mid-drag and clears on release', async () => {
        const el = mount({
            width: 380, height: 260, motion: false,
            margins: { top: 14, right: 14, bottom: 26, left: 30 },
            data: [{ x: 20, y: 30, theta: -20 }],
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                theta: { type: 'quantitative', domain: [-180, 180] },
            },
            marks: [plot.point({
                shape: 'square', size: 10,
                channels: {
                    x: { field: 'x' }, y: { field: 'y' },
                    angle: { field: 'theta', scale: { range: [-180, 180] }, edit: edit.rotate({ pivot: 'mark', fold: false, pick: 'direct' }) },
                },
            })],
        });
        await tick();
        const filter = () => el.dom().querySelector('rect.mark').style.filter || '';
        expect(filter()).toBe('');
        const node = { ...el.dom().querySelector('rect.mark').__data__ };
        const cx = node.x + node.width / 2, cy = node.y + node.height / 2;
        el.emit({ type: 'dragstart', node, x: cx, y: cy });
        el.emit({ type: 'drag', node, x: cx + 12, y: cy + 8 });
        await tick();
        expect(filter()).not.toBe('');
        el.emit({ type: 'dragend', node, x: cx + 12, y: cy + 8 });
        await tick();
        expect(filter()).toBe('');
    });
});
