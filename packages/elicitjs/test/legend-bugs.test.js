// @vitest-environment jsdom
// A legend's first category, date ramps, and options a composed legend takes from the channel.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, elements, edit, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); }); setWarnings(true); });

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, axes: false, motion: false, ...spec });
    document.body.appendChild(c.dom());
    mounted.push(c);
    return c;
}
const texts = (c) => [...c.dom().querySelectorAll('text')].map((t) => t.textContent);

describe('a legend with no categories yet', () => {
    it('draws the plus that adds the first one', async () => {
        const c = mount({
            schema: { g: { type: 'categorical', domain: [] }, v: { type: 'quantitative', domain: [0, 10] } },
            data: [],
            marks: [
                plot.barY({ channels: { x: { field: 'g' }, y: { field: 'v' }, fill: { field: 'g' } } }),
                elements.legendColor({ edit: edit.scale.categories() }),
            ],
        });
        await tick();
        expect(texts(c)).toContain('＋');
    });
});
