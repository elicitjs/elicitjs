// @vitest-environment jsdom
// An axis draws each category affordance only when one of its edits takes it.
import { describe, it, expect } from 'vitest';
import { plot, edit, elements } from '../src/index.js';
import { mount, tick } from './helpers.js';

const spec = (edits) => ({
    width: 400, height: 200, axes: false,
    schema: { k: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 10] } },
    data: [{ k: 'a', v: 3 }, { k: 'b', v: 6 }],
    marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } }), elements.axisX({ edits })],
});
const texts = (chart) => [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('axis category affordances', () => {
    it('draws + and × with all three category edits', async () => {
        const chart = mount(spec(edit.scale.categories()));
        await tick();
        expect(texts(chart).filter((t) => t === '＋')).toHaveLength(1);
        expect(texts(chart).filter((t) => t === '×')).toHaveLength(2);
    });

    it('draws neither when the axis only renames', async () => {
        const chart = mount(spec(edit.scale.categories().filter((e) => e.action === 'rename')));
        await tick();
        expect(texts(chart)).not.toContain('＋');
        expect(texts(chart)).not.toContain('×');
        expect(texts(chart)).toContain('a');
    });
});
