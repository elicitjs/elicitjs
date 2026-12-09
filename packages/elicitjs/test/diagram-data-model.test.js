// @vitest-environment jsdom
// The Diagrams page's data model: a relationship draws, at each end, the crow's foot
// its column names (sourceArrow / targetArrow), each of several parts.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { mount, tick } from './helpers.js';

const spec = () => ({
    width: 600, height: 300, margins: { top: 16, right: 16, bottom: 16, left: 16 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            links: {
                directed: true,
                fields: {
                    source: { type: 'source' },
                    target: { type: 'target' },
                    sourceEnd: { type: 'categorical', domain: ['one', 'onlyOne', 'zeroOrOne'] },
                    targetEnd: { type: 'categorical', domain: ['many', 'oneOrMany', 'zeroOrMany'] },
                },
            },
        },
    },
    data: {
        nodes: [{ id: 'users.id', x: 15, y: 80 }, { id: 'orders.user_id', x: 80, y: 60 }, { id: 'products.seller_id', x: 20, y: 20 }],
        links: [
            { source: 'users.id', target: 'orders.user_id', sourceEnd: 'onlyOne', targetEnd: 'zeroOrMany' },
            { source: 'users.id', target: 'products.seller_id', sourceEnd: 'onlyOne', targetEnd: 'zeroOrMany' },
        ],
    },
    marks: [
        plot.rect({ width: 150, height: 22, channels: { x: { field: 'x' }, y: { field: 'y' } } }),
        plot.link({
            id: 'relationship', table: 'links', curve: 'orthogonal', arrow: 'both',
            channels: { sourceArrow: { field: 'sourceEnd' }, targetArrow: { field: 'targetEnd' } },
        }),
    ],
});

describe('a data model relationship', () => {
    it('draws a crow\'s foot of several parts at both ends', async () => {
        const el = mount(spec());
        await tick();
        el.getData().links.forEach((l, i) => {
            const paths = el.scene({ table: 'links', index: i }).filter((v) => v.type === 'path');
            // The line, its hit path, and two or more parts at each end.
            expect(paths.length).toBeGreaterThanOrEqual(6);
        });
    });
});
