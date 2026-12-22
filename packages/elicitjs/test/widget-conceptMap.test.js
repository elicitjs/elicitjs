// @vitest-environment jsdom
// widgets.conceptMap: the rows it seeds, where it places concepts, and the edits its UI preset fires.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

const concepts = ['Plants', 'Sunlight', 'Water', { id: 'co2', label: 'Carbon dioxide' }, 'Photosynthesis', 'Sugar', 'Oxygen'];
const links = [
    { source: 'plants', target: 'photosynthesis', label: 'carry out' },
    { source: 'photosynthesis', target: 'sunlight', label: 'is powered by' },
    { source: 'photosynthesis', target: 'water', label: 'uses' },
    { source: 'photosynthesis', target: 'co2', label: 'uses' },
    { source: 'photosynthesis', target: 'sugar', label: 'makes' },
    { source: 'photosynthesis', target: 'oxygen' },
];

/** Each concept's box: the largest node the concept mark draws for its row. */
const boxesOf = (chart) => {
    const out = new Map();
    for (const v of chart.scene({ mark: 'concept' })) {
        const b = out.get(v.datum.id);
        if (!b || v.box.width * v.box.height > b.width * b.height) out.set(v.datum.id, { ...v.box });
    }
    return out;
};
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('widgets.conceptMap', () => {
    it('builds with its preset attached and no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.conceptMap({ question: 'How do plants make their food?', concepts, links }));
            ui.attach(chart, widgets.conceptMap.ui(chart));
            await tick();
            expect(chart.dom().querySelector('svg')).toBeTruthy();
        });
        expect(lines).toEqual([]);
    });

    it('seeds a row for each concept and each link, in the option names', async () => {
        const chart = mount(widgets.conceptMap({ concepts: ['Plants', 'Plants', { label: 'Sugar', x: 10, y: 20 }], links: [{ source: 'plants', target: 'sugar', label: 'make' }, { source: 'plants-2', target: 'plants' }] }));
        await tick();
        const { concepts: rows, links: rel } = chart.getData();
        expect(rows.map((d) => [d.id, d.label])).toEqual([['plants', 'Plants'], ['plants-2', 'Plants'], ['sugar', 'Sugar']]);
        expect(rows[2]).toMatchObject({ x: 10, y: 20 });
        expect(rel).toEqual([{ source: 'plants', target: 'sugar', label: 'make' }, { source: 'plants-2', target: 'plants', label: '' }]);
    });

    it('places every concept by its links, apart from the others and inside the plot', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.conceptMap({ concepts, links }));
            await tick();
            for (const d of chart.getData().concepts) expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
            const boxes = [...boxesOf(chart).values()];
            const { innerWidth, innerHeight } = chart.metrics();
            for (const b of boxes) {
                expect(b.x).toBeGreaterThanOrEqual(-1);
                expect(b.y).toBeGreaterThanOrEqual(-1);
                expect(b.x + b.width).toBeLessThanOrEqual(innerWidth + 1);
                expect(b.y + b.height).toBeLessThanOrEqual(innerHeight + 1);
            }
            for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
        });
        expect(lines).toEqual([]);
    });

    it('grows taller with more concepts, and keeps a dozen apart with no warning', async () => {
        const many = Array.from({ length: 12 }, (_, i) => `Concept ${i + 1}`);
        const ring = many.map((_, i) => ({ source: `concept-${i + 1}`, target: `concept-${((i + 1) % 12) + 1}`, label: 'leads to' }));
        const small = widgets.conceptMap({ concepts: many.slice(0, 3), links: ring.slice(0, 2) });
        const big = widgets.conceptMap({ concepts: many, links: ring });
        expect(big.height).toBeGreaterThan(small.height);
        const lines = await captureWarnings(async () => {
            const chart = mount(big);
            await tick();
            const boxes = [...boxesOf(chart).values()];
            for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
        });
        expect(lines).toEqual([]);
    });

    it('keeps the positions it is given', async () => {
        const placed = [{ label: 'A', x: 20, y: 80 }, { label: 'B', x: 50, y: 50 }, { label: 'C', x: 80, y: 20 }];
        const chart = mount(widgets.conceptMap({ concepts: placed, links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] }));
        await tick();
        expect(chart.getData().concepts.map((d) => [d.x, d.y])).toEqual([[20, 80], [50, 50], [80, 20]]);
    });

    it('adds a concept and links it, then removes the link and the concept', async () => {
        const chart = mount(widgets.conceptMap({ concepts: ['Plants', 'Sugar'], links: [{ source: 'plants', target: 'sugar', label: 'make' }] }));
        await tick();
        // Add a concept where the menu was opened.
        const { innerWidth, innerHeight } = chart.metrics();
        chart.control('addConcept').emit({ type: 'commit', x: innerWidth / 2, y: innerHeight - 30 });
        await tick();
        let { concepts: rows, links: rel } = chart.getData();
        const added = rows.find((d) => d.label === 'New concept');
        expect(added).toBeTruthy();
        expect(rows).toHaveLength(3);
        const at = rows.indexOf(added);

        // Connect Plants to it from Plants' port: the link starts with an empty phrase.
        const to = boxesOf(chart).get(added.id);
        const port = chart.scene({ mark: 'concept', index: 0, channel: 'port' })[0];
        const control = chart.control('link', { index: 0, channel: 'port', side: port.side });
        control.begin();
        control.emit({ type: 'drag', x: to.x + to.width / 2, y: to.y + to.height / 2 });
        control.end();
        await tick();
        ({ links: rel } = chart.getData());
        expect(rel).toContainEqual({ source: 'plants', target: added.id, label: '' });

        // Reverse the first link, then remove it.
        chart.control('reverse', 0).fire();
        await tick();
        expect(chart.getData().links[0]).toMatchObject({ source: 'sugar', target: 'plants', label: 'make' });
        chart.control('unlink', 0).fire();
        await tick();
        expect(chart.getData().links).toEqual([{ source: 'plants', target: added.id, label: '' }]);

        // Remove the new concept: its link goes with it.
        chart.control('removeConcept', at).fire();
        await tick();
        ({ concepts: rows, links: rel } = chart.getData());
        expect(rows.map((d) => d.id)).toEqual(['plants', 'sugar']);
        expect(rel).toEqual([]);
    });

    it('adds a concept from the Add a concept button', async () => {
        const chart = mount(widgets.conceptMap({ concepts, links }));
        await tick();
        ui.attach(chart, widgets.conceptMap.ui(chart));
        await tick();
        const before = chart.getData().concepts.length;
        chart.dom().querySelector('[data-add-bar] [data-add="addConcept"]').click();
        await tick();
        const rows = chart.getData().concepts;
        expect(rows).toHaveLength(before + 1);
        expect(rows[before].label).toBe('New concept');
        expect(chart.getSelection()).toBe(before);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'conceptMap', question: 'Q', concepts, links } });
        expect(spec.data.concepts).toHaveLength(7);
        expect(spec.data.links).toHaveLength(6);
        expect(spec.marks).toHaveLength(2);
    });
});
