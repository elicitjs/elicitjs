// @vitest-environment jsdom
// edit.toggle(): a click on an empty slot adds a row, a second click takes it back.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

describe('toggle on a temporal slot', () => {
    it('a second click on the slot takes the row back', async () => {
        const el = Elicit({
            width: 400, height: 100, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { d: { type: 'temporal', domain: [new Date(2020, 0, 1), new Date(2020, 0, 5)] } },
            data: [],
            marks: [plot.point({ channels: { x: { field: 'd' }, y: { value: 50 } }, edits: [edit.toggle({ channels: ['x'] })] })],
        });
        attach(el);
        await tick();
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(1);
        el.emit({ type: 'click', x: 200, y: 50 });
        expect(el.getData().length).toBe(0);
    });
});
