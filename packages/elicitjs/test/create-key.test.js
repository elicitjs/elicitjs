// @vitest-environment jsdom
// A `key` is a schema feature, not a network one: create() on a flat table mints one.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { mount, tick } from './helpers.js';

// The schema page's keyed table.
const spec = () => ({
    width: 380, height: 240, margins: { top: 20, right: 16, bottom: 34, left: 44 },
    data: [{ id: 'r1', effort: 30, value: 70 }, { id: 'r2', effort: 65, value: 40 }],
    schema: {
        id: { type: 'categorical', key: true, open: true },
        effort: { type: 'quantitative', domain: [0, 100] },
        value: { type: 'quantitative', domain: [0, 100] },
    },
    marks: [
        plot.node({
            size: 9,
            edits: [edit.create(), edit.remove({ when: edit.when.alt })],
            channels: {
                x: { field: 'effort', edit: edit.move({ channels: ['effort', 'value'] }) },
                y: { field: 'value' },
                text: { field: 'id' },
            },
        }),
    ],
});

describe('create on a flat keyed table', () => {
    it('appends a row with a new, unique identity', async () => {
        const el = mount(spec());
        await tick();
        el.emit({ type: 'click', x: 160, y: 93, rawEvent: {} });
        const rows = el.getData();
        expect(rows).toHaveLength(3);
        expect(rows[2].id).not.toBeNull();
        expect(rows[2].id).toBeDefined();
        expect(new Set(rows.map((d) => d.id)).size).toBe(3);
    });
});
