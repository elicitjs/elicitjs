// @vitest-environment jsdom
// area and trend: the single series is named like line's, a handle draws only for a channel
// an edit reaches, a trend follows its scales, and its default colours follow the theme.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); }); setWarnings(true); });

// Inner plot 300x200: value v sits at y = 200 - 2v; column x sits at x = 100·x.
const frame = { width: 320, height: 220, axes: false, motion: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };

async function mount(spec) {
    const c = Elicit({ ...frame, ...spec });
    document.body.appendChild(c.dom());
    mounted.push(c);
    await tick();
    return c;
}
const nodesOf = (c, selector) => [...c.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);
/** Handle circles: not the effect overlays. */
const circles = (c) => nodesOf(c, 'circle').filter((n) => n.channel);

describe('a plain area', () => {
    const data = () => [0, 1, 2, 3].map((x) => ({ x, y: 40 }));
    const chart = (edits) => mount({
        schema: xy, data: data(),
        marks: [plot.areaY({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits })],
    });

    it('names its one series like a line does', async () => {
        const area = await chart([edit.line.moveSeries()]);
        const line = await mount({ schema: xy, data: data(), marks: [plot.line({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] });
        const seriesOf = (c) => nodesOf(c, 'path').map((n) => n.series).filter((s) => s !== undefined);
        expect(seriesOf(area)).toEqual(seriesOf(line));
        expect(seriesOf(area)).toHaveLength(1);
    });

    it('is moved as a whole by line.moveSeries', async () => {
        const c = await chart([edit.line.moveSeries()]);
        // Press on the top edge (y = 40 -> 120 px) and drag up by 10 units (20 px).
        c.emit({ type: 'dragstart', x: 150, y: 120 });
        c.emit({ type: 'drag', x: 150, y: 100 });
        c.emit({ type: 'dragend', x: 150, y: 100 });
        expect(c.getData().map((d) => d.y)).toEqual([50, 50, 50, 50]);
    });
});
