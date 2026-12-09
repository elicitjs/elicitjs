// @vitest-environment jsdom
// A link's own columns drive its paint, and its label: a filled label on a
// translucent plate painted beneath it.
import { describe, it, expect } from 'vitest';
import { plot, edit } from '../src/index.js';
import { mount, tick } from './helpers.js';

// The links page's link attributes.
const attributes = () => ({
    width: 460, height: 290, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false,
    schema: {
        structure: 'network',
        tables: {
            people: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    name: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                },
            },
            ties: {
                role: 'links',
                fields: {
                    source: { type: 'source' },
                    target: { type: 'target' },
                    note: { type: 'categorical', open: true },
                    trust: { type: 'quantitative', domain: [0, 1] },
                },
            },
        },
    },
    data: {
        people: [
            { id: 'a', name: 'Ana', x: 18, y: 70 },
            { id: 'b', name: 'Ben', x: 80, y: 72 },
            { id: 'c', name: 'Cleo', x: 50, y: 20 },
        ],
        ties: [
            { source: 'a', target: 'b', note: 'worked together', trust: 0.9 },
            { source: 'b', target: 'c', note: 'met once', trust: 0.25 },
        ],
    },
    marks: [
        plot.link({
            inset: 3,
            fontSize: 11,
            channels: {
                strokeWidth: { field: 'trust', scale: { range: [1, 6] } },
                stroke: { field: 'trust', scale: { scheme: 'ddramp' } },
                text: { field: 'note' },
            },
            edits: [edit.editText()],
        }),
        plot.node({
            size: 10,
            fill: '#20555A',
            channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'name' } },
        }),
    ],
});

const bodies = (el) => [...el.dom().querySelectorAll('path')].filter((p) => {
    const s = p.getAttribute('stroke');
    return s && s !== 'none' && s !== 'transparent';
});

describe('link attributes', () => {
    it('a link column drives the stroke width', async () => {
        const el = mount(attributes());
        await tick();
        const widths = bodies(el).map((p) => +p.getAttribute('stroke-width'));
        expect(widths).toHaveLength(2);
        expect(widths[0]).not.toBe(widths[1]);
    });

    it('a link label is filled, not stroked, on one translucent plate painted beneath it', async () => {
        const el = mount(attributes());
        await tick();
        const labels = [...el.dom().querySelectorAll('text.mark')]
            .filter((t) => /worked together|met once/.test(t.textContent || ''));
        expect(labels).toHaveLength(2);
        for (const t of labels) {
            expect(t.getAttribute('stroke-width')).toBeNull();
            expect([null, 'none']).toContain(t.getAttribute('stroke'));
        }
        const plates = [...el.dom().querySelectorAll('rect.mark')];
        expect(plates).toHaveLength(2);
        for (const p of plates) {
            expect(+p.getAttribute('width')).toBeGreaterThan(0);
            expect(+p.getAttribute('height')).toBeGreaterThan(0);
            const op = +p.getAttribute('fill-opacity');
            expect(op).toBeGreaterThan(0);
            expect(op).toBeLessThan(1);
        }
        const order = [...el.dom().querySelectorAll('rect.mark, text.mark')].map((n) => n.tagName.toLowerCase());
        expect(order.indexOf('rect')).toBeLessThan(order.indexOf('text'));
    });
});

// The links page's connector styles.
const curves = () => ({
    width: 460, height: 330, margins: { top: 18, right: 34, bottom: 18, left: 34 }, axes: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            links: {
                source: { type: 'source' },
                target: { type: 'target' },
                kind: { type: 'categorical', domain: ['line', 'step', 'stepBefore', 'stepAfter', 'orthogonal', 'arc', 'bezier'] },
            },
        },
    },
    data: {
        nodes: [
            { id: 'l1', x: 6, y: 92 }, { id: 'r1', x: 94, y: 82 },
            { id: 'l2', x: 6, y: 73 }, { id: 'r2', x: 94, y: 63 },
            { id: 'l3', x: 6, y: 54 }, { id: 'r3', x: 94, y: 44 },
            { id: 'l4', x: 6, y: 35 }, { id: 'r4', x: 94, y: 25 },
            { id: 'l5', x: 6, y: 16 }, { id: 'r5', x: 94, y: 6 },
        ],
        links: [
            { source: 'l1', target: 'r1', kind: 'step' },
            { source: 'l2', target: 'r2', kind: 'stepBefore' },
            { source: 'l3', target: 'r3', kind: 'stepAfter' },
            { source: 'l4', target: 'r4', kind: 'arc' },
            { source: 'l5', target: 'r5', kind: 'bezier' },
        ],
    },
    marks: [
        plot.link({
            inset: 4,
            curvature: 0.1,
            fontSize: 11,
            channels: { curve: { field: 'kind' }, text: { field: 'kind' } },
            edits: [edit.cycle({ channels: ['curve'] })],
        }),
        plot.point({ size: 4, channels: { x: { field: 'x' }, y: { field: 'y' } } }),
    ],
});

describe('a link labelled from its curve column', () => {
    it('labels each connector with its own curve kind', async () => {
        const el = mount(curves());
        await tick();
        const labels = [...el.dom().querySelectorAll('text.mark')].map((t) => t.textContent);
        expect(labels).toEqual(['step', 'stepBefore', 'stepAfter', 'arc', 'bezier']);
    });
});
