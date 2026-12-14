// @vitest-environment jsdom
// widgets.classDiagram: the rows it seeds, how each kind is drawn, and its menu.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, captureWarnings } from './helpers.js';

const classes = [
    { id: 'animal', label: 'Animal', stereotype: 'abstract', attributes: ['- name: string'], methods: ['+ speak(): void'] },
    { id: 'dog', label: 'Dog' },
    { id: 'kennel', label: 'Kennel', attributes: '- size: number' },
];
const relations = [
    { source: 'dog', target: 'animal', kind: 'inheritance' },
    { source: 'kennel', target: 'dog', kind: 'aggregation', sourceMultiplicity: '1', targetMultiplicity: '0..*' },
];

describe('widgets.classDiagram', () => {
    it('seeds classes with their members as lines, and relations, with no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.classDiagram({ question: 'How are the classes related?', classes, relations }));
            ui.attach(chart, widgets.classDiagram.ui(chart));
            await tick();
            const data = chart.getData();
            expect(data.classes[0]).toMatchObject({ id: 'animal', stereotype: 'abstract', attributes: '- name: string', methods: '+ speak(): void' });
            expect(data.classes[1]).toMatchObject({ stereotype: '', attributes: '', methods: '' });
            expect(data.relations[1]).toEqual({ source: 'kennel', target: 'dog', kind: 'aggregation', label: '', sourceMultiplicity: '1', targetMultiplicity: '0..*' });
        });
        expect(lines).toEqual([]);
    });

    it('puts a parent above the class that inherits from it', async () => {
        const chart = mount(widgets.classDiagram({ classes, relations }));
        await tick();
        const y = (id) => chart.getData().classes.find((d) => d.id === id).y;
        // y runs up.
        expect(y('animal')).toBeGreaterThan(y('dog'));
    });

    it('draws each multiplicity by its end', async () => {
        const chart = mount(widgets.classDiagram({ classes, relations }));
        await tick();
        const texts = [...chart.dom().querySelectorAll('text')].map((t) => t.textContent);
        expect(texts).toContain('0..*');
        expect(texts).toContain('1');
        expect(texts).toContain('«abstract»');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'classDiagram', classes, relations } });
        expect(spec.data.classes).toHaveLength(3);
    });
});
