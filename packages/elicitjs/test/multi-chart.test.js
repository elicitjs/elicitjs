// @vitest-environment jsdom
// One spec, or one mark, built into several charts: each chart gets its own copy and
// its own table, and the author's objects stay as written.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount, captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const xy = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 100] } };

describe('one spec, several charts', () => {
    const network = {
        structure: 'network',
        tables: {
            nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 400] }, y: { type: 'quantitative', domain: [0, 300] } },
            links: { source: { type: 'source' }, target: { type: 'target' } },
        },
    };

    it('draws a `ports` channel in each chart built from the same spec', async () => {
        const spec = {
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: network,
            data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }], links: [] },
            marks: [
                plot.link(),
                plot.point({ size: 12, channels: { x: { field: 'x' }, y: { field: 'y' }, ports: { value: ['left', 'right'], edit: edit.network.connect() } } }),
            ],
        };
        const ports = (c) => c.dom().querySelectorAll('circle[data-channel="port"]').length;
        const a = mount(spec);
        const b = mount(spec);
        await tick();
        expect([ports(a), ports(b)]).toEqual([4, 4]);
    });

    it('leaves the author\'s marks as written', () => {
        const mark = plot.rect({ channels: { x: { field: 'x' }, y: { field: 'y' }, ports: { value: true } }, contains: { fit: true } });
        const before = { keys: Object.keys(mark).sort(), channels: Object.keys(mark.channels), contains: mark.contains };
        mount({
            width: 400, height: 300, axes: false,
            schema: {
                structure: 'network',
                tables: { ...network.tables, nesting: { nesting: true, fields: { child: { type: 'child' }, parent: { type: 'parent' } } } },
            },
            data: { nodes: [{ id: 'a', x: 1, y: 1 }], nesting: [] },
            marks: [mark],
        });
        expect(Object.keys(mark).sort()).toEqual(before.keys);
        expect(Object.keys(mark.channels)).toEqual(before.channels);
        expect(mark.contains).toBe(before.contains);
        expect(mark.id).toBeUndefined();
    });

    it('binds one mark to each dataset\'s own table', () => {
        const mark = plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } });
        const warnings = captureWarnings(() => {
            mount({ schema: xy, data: [{ x: 1, y: 1 }], marks: [mark] });
            mount({ schema: network, marks: [mark] });
        });
        expect(warnings.filter((w) => w.includes('draws table'))).toEqual([]);
    });
});
