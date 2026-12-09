// @vitest-environment jsdom
// A sticker draws one rounded box and one label node per row, and paints each note
// whole: box, label, box, label.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

describe('a sticker', () => {
    it('draws a rounded box and one label per row, each note painted whole', async () => {
        // The /marks/sticker sticky notes example.
        const el = mount({
            width: 460, height: 300, axes: false, motion: false,
            margins: { top: 20, right: 20, bottom: 20, left: 20 },
            schema: {
                note: { type: 'categorical', open: true },
                tone: { type: 'categorical', domain: ['#EBD6AD', '#C2DEBA', '#EDF7F8'] },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            data: [
                { note: 'Drag me', tone: '#EBD6AD', x: 25, y: 75 },
                { note: 'Double-click to rewrite. Long notes wrap and the box grows.', tone: '#C2DEBA', x: 70, y: 45 },
                { note: 'Click empty space for a new one', tone: '#EDF7F8', x: 25, y: 22 },
            ],
            marks: [plot.sticker({
                maxWidth: 140,
                edits: [edit.editText({ multiline: true })],
                channels: {
                    x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                    y: { field: 'y' },
                    text: { field: 'note' },
                    fill: { field: 'tone', scale: null, edit: edit.cycle() },
                },
            })],
        });
        await tick();
        const svg = el.dom().querySelector('svg');
        const boxes = [...svg.querySelectorAll('rect.mark')];
        expect(boxes.length).toBe(3);
        for (const b of boxes) expect(Number(b.getAttribute('rx'))).toBeGreaterThan(0);
        expect(svg.querySelectorAll('text.mark').length).toBe(3);
        const order = [...svg.querySelectorAll('g.mark-layer > *')].map((n) => n.tagName.toLowerCase()).join(',');
        expect(order).toBe('rect,text,rect,text,rect,text');
    });
});
