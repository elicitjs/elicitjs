// @vitest-environment jsdom
// widgets.classDiagram: the rows it seeds, how each kind is drawn, and its menu.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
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

    it('edits class name, attributes, and methods inline without hiding other compartments', async () => {
        const chart = mount(widgets.classDiagram({ classes, relations }));
        await tick();

        const editPath = (markId, index, nextValue, multiline = false) => {
            const view = chart.scene({ mark: markId }).find((v) => v.index === index);
            expect(view).toBeTruthy();
            const paths = [...chart.dom().querySelectorAll('path')];
            const el = paths.find((p) => p.__data__ && p.__data__.featureId === markId && p.__data__.index === index);
            expect(el).toBeTruthy();
            el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
            const field = chart.dom().querySelector('foreignObject.text-editor input, foreignObject.text-editor textarea');
            expect(field).toBeTruthy();
            // Other compartments stay visible while one compartment is edited.
            const hiddenTexts = [...chart.dom().querySelectorAll('text')].filter((t) => t.style.visibility === 'hidden');
            expect(hiddenTexts.length).toBeLessThanOrEqual(1);
            field.value = nextValue;
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: multiline, bubbles: true }));
        };

        // Add a new attribute line to Animal
        editPath('class/attrs', 0, '- name: string\n- age: number', true);
        await tick();
        expect(chart.getData().classes[0].attributes).toBe('- name: string\n- age: number');

        // Add a method to Dog (which starts with empty methods)
        editPath('class/meths', 1, '+ bark(): void', true);
        await tick();
        expect(chart.getData().classes[1].methods).toBe('+ bark(): void');

        // Rename Dog in the header compartment
        editPath('class/head', 1, 'Hound', false);
        await tick();
        expect(chart.getData().classes[1].label).toBe('Hound');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'classDiagram', classes, relations } });
        expect(spec.data.classes).toHaveLength(3);
    });
});
