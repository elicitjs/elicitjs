// @vitest-environment jsdom
// A symlog position drags like any invertible scale, and a diverging fill turns at its pivot.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

describe('a symlog x with a diverging fill', () => {
    it('drags, and re-colours the point when its value crosses the pivot', async () => {
        // The /scales zero-crossing example, one row.
        const el = mount({
            width: 440, height: 220, motion: false,
            margins: { top: 16, right: 24, bottom: 34, left: 88 },
            schema: {
                metric: { type: 'categorical', domain: ['Signups'] },
                delta: { type: 'quantitative', domain: [-100, 1000] },
            },
            data: [{ metric: 'Signups', delta: 400 }],
            marks: [plot.point({
                size: 9,
                channels: {
                    y: { field: 'metric' },
                    x: { field: 'delta', scale: { type: 'symlog', constant: 10 }, edit: edit.move() },
                    fill: { field: 'delta', scale: { type: 'diverging', pivot: 0, range: ['#EE7B5E', '#EAF0F4', '#50AEB7'] } },
                },
            })],
        });
        await tick();
        const dot = () => el.dom().querySelector('circle.mark');
        const fill0 = dot().getAttribute('fill');
        const node = { ...dot().__data__ };
        // To the plot's left edge, the domain's -100.
        el.emit({ type: 'dragstart', node, x: node.cx, y: node.cy });
        el.emit({ type: 'drag', node, x: 0, y: node.cy });
        el.emit({ type: 'dragend', node, x: 0, y: node.cy });
        await tick();
        expect(el.getData()[0].delta).toBeLessThan(0);
        expect(dot().getAttribute('fill')).not.toBe(fill0);
    });
});
