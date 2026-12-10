// @vitest-environment jsdom
// A mark's tip: hovering a bar shows its row in a box painted above the marks.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

describe('tip: true on a bar', () => {
    it('shows the hovered row in a box in the front layer', async () => {
        // The /guides "a tip on every bar" example.
        const el = mount({
            width: 400, height: 260, motion: false, margins: { top: 16, right: 16, bottom: 32, left: 40 },
            schema: { city: { type: 'categorical', domain: ['Lima', 'Oslo', 'Pune', 'Rome'] }, rain: { type: 'quantitative', domain: [0, 100] } },
            data: [{ city: 'Lima', rain: 12 }, { city: 'Oslo', rain: 64 }, { city: 'Pune', rain: 78 }, { city: 'Rome', rain: 41 }],
            marks: [plot.barY({ fill: '#50AEB7', tip: true, channels: { x: { field: 'city' }, y: { field: 'rain', edit: edit.move() } } })],
        });
        await tick();
        const bar = el.dom().querySelectorAll('rect.mark')[1].__data__;
        el.emit({ type: 'pointermove', x: bar.x + bar.width / 2, y: bar.y + bar.height * 0.75 });
        await tick();
        const front = el.dom().querySelector('.guide-front-layer');
        const texts = [...front.querySelectorAll('text')].map((t) => t.textContent);
        expect(texts.some((t) => /rain/.test(t))).toBe(true);
        expect(front.querySelectorAll('rect.guide-rect').length).toBe(1);
    });
});
