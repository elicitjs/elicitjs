// @vitest-environment jsdom
// What sits on a node's outline (a port dot, a link's end handle) paints above the
// node, a raised node and the effect overlays, in both renderers.
import { describe, it, expect } from 'vitest';
import { paintOrder } from '../src/core/scene.js';
import { partitionScene } from '../src/renderers/shared.js';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { attach, tick } from './helpers.js';

setWarnings(false);

describe('atop nodes', () => {
    it('paint last, and a raised atop node above a plain one', () => {
        const body = { type: 'rect', id: 'body' };
        const port = { type: 'circle', id: 'port', atop: true };
        const carried = { type: 'rect', id: 'carried', raise: true };
        const handle = { type: 'circle', id: 'handle', atop: true, raise: true };
        const after = { type: 'rect', id: 'after' };
        const out = paintOrder([{ nodes: [body, port, handle, carried, after] }]);
        expect(out.map((n) => n.id)).toEqual(['body', 'after', 'carried', 'port', 'handle']);
    });

    it('go to the top layer, above the effects', () => {
        const port = { type: 'circle', atop: true };
        const free = { type: 'circle', atop: true, unclipped: true };
        const outline = { type: 'rect', effect: true, guide: true };
        const p = partitionScene([{ type: 'rect' }, port, free, outline], { clip: true });
        expect(p.top).toEqual([port]);
        expect(p.topChrome).toEqual([free]);
        expect(p.marks).toHaveLength(1);
        expect(p.effects).toEqual([outline]);
    });

    it('a hovered node with ports draws its outline beneath the dots (SVG)', async () => {
        const el = Elicit({
            width: 300, height: 200,
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
                    links: { source: { type: 'source' }, target: { type: 'target' } },
                },
            },
            data: { nodes: [{ id: 'a', x: 2, y: 5 }, { id: 'b', x: 8, y: 5 }], links: [] },
            marks: [
                plot.rect({ table: 'nodes', width: 40, height: 24, channels: { x: { field: 'x' }, y: { field: 'y' }, ports: { value: true, edit: edit.network.connect() } } }),
            ],
            motion: false,
        });
        attach(el);
        await tick();
        el.hover({ table: 'nodes', index: 0 });
        await tick();
        const svg = el.dom().querySelector('svg');
        const layers = [...svg.querySelector('.scene-container').children].map((g) => g.getAttribute('class'));
        expect(layers.indexOf('top-layer')).toBeGreaterThan(layers.indexOf('effects-layer'));
        expect(svg.querySelectorAll('.top-layer circle').length).toBe(8);
        expect(svg.querySelectorAll('.mark-layer circle').length).toBe(0);
    });
});
