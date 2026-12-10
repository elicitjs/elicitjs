// @vitest-environment jsdom
// An arrow key on a bar whose move has pick: 'nearest' (/marks/bar#editing).
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

describe('a nearest-pick bar and the arrow keys', () => {
    it('the bar takes focus, and ArrowUp moves it one step and nothing else', async () => {
        const el = Elicit({
            width: 380, height: 260, margins: { top: 14, right: 14, bottom: 26, left: 30 }, motion: false,
            data: [{ x: 'A', y: 20 }, { x: 'B', y: 45 }, { x: 'C', y: 30 }, { x: 'D', y: 60 }],
            schema: {
                x: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            marks: [plot.barY({ fill: '#50AEB7', channels: {
                x: { field: 'x' },
                y: { field: 'y', edit: edit.move({ pick: 'nearest', threshold: 40, guide: true }) },
            } })],
        });
        attach(el);
        await tick();
        const bar = el.dom().querySelectorAll('rect.mark')[1];
        expect(bar.getAttribute('tabindex')).toBe('0');
        el.emit({ type: 'nudge', node: { ...bar.__data__ }, dx: 0, dy: -1 });
        const rows = el.getData();
        expect(rows[1].y).toBeCloseTo(46, 2);
        expect([0, 2, 3].map((i) => rows[i].y)).toEqual([20, 30, 60]);
    });
});
