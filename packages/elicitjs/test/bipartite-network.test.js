// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, layout, elements } from '../src/index.ts';
import { neighboursOf } from '../src/core/neighbours.ts';
import { normalizeSchema } from '../src/core/schema.ts';
import { mount, tick, captureWarnings } from './helpers.js';

const bipartiteSchema = () => ({
    structure: 'network',
    tables: {
        evidence: {
            id: { type: 'categorical', key: true, open: true },
            title: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
        },
        claims: {
            id: { type: 'categorical', key: true, open: true },
            text: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
        },
        supports: {
            directed: true,
            fields: {
                from: { type: 'source', to: 'evidence' },
                to: { type: 'target', to: 'claims' },
                strength: { type: 'quantitative', domain: [0, 1], default: 0.7 },
            },
        },
    },
});

const bipartiteSpec = (extra = {}) => ({
    width: 480,
    height: 300,
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    axes: false,
    motion: false,
    schema: bipartiteSchema(),
    data: {
        evidence: [
            { id: 'e1', title: 'Study 1', x: 20, y: 75 },
            { id: 'e2', title: 'Study 2', x: 20, y: 25 },
        ],
        claims: [
            { id: 'c1', text: 'Claim A', x: 80, y: 75 },
            { id: 'c2', text: 'Claim B', x: 80, y: 25 },
        ],
        supports: [
            { from: 'e1', to: 'c1', strength: 0.8 },
        ],
    },
    marks: [
        plot.link({
            table: 'supports',
            edits: [
                edit.network.rewire({ name: 'rewire' }),
                edit.network.reverse({ name: 'reverse' }),
            ],
        }),
        plot.sticker({
            id: 'evidence',
            table: 'evidence',
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) },
                y: 'y',
                text: 'title',
                ports: { value: { out: ['right'] }, edit: edit.network.connect({ name: 'connect', table: 'supports' }) },
            },
        }),
        plot.sticker({
            id: 'claims',
            table: 'claims',
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) },
                y: 'y',
                text: 'text',
                ports: { value: { in: ['left'] } },
            },
        }),
    ],
    ...extra,
});

describe('bipartite and multi-entity networks', () => {
    it('normalizes a bipartite network schema without requiring role: "nodes"', () => {
        const spec = normalizeSchema(bipartiteSchema());
        expect(spec.primary).toBe('evidence');
        expect(spec.links[0]).toMatchObject({
            table: 'supports',
            nodes: null,
            key: null,
            sourceEnd: { field: 'from', table: 'evidence', key: 'id' },
            targetEnd: { field: 'to', table: 'claims', key: 'id' },
            directed: true,
        });
    });

    it('draws links docked to both entity tables boxes and ports with zero warnings', async () => {
        let el;
        const warnings = await captureWarnings(async () => {
            el = mount(bipartiteSpec());
            await tick();
        });
        expect(warnings).toEqual([]);

        const evBox = el.scene({ table: 'evidence', index: 0 }).find((v) => v.type === 'rect').box;
        const clBox = el.scene({ table: 'claims', index: 0 }).find((v) => v.type === 'rect').box;
        const link = el.scene({ table: 'supports', index: 0 }).find((v) => v.route);
        expect(link).toBeTruthy();
        const first = link.route[0];
        const last = link.route[link.route.length - 1];
        expect(first[0]).toBeCloseTo(evBox.x + evBox.width, 0);
        expect(last[0]).toBeLessThanOrEqual(clBox.x + 1);
    });

    it('connects from an evidence port to a claim and ignores dropping on another evidence card', async () => {
        const el = mount(bipartiteSpec());
        await tick();

        const port = el.scene({ table: 'evidence', index: 1, channel: 'port', side: 'right' })[0];
        const otherEvidence = el.scene({ table: 'evidence', index: 0 }).find((v) => v.type === 'rect').center;
        const claim2 = el.scene({ table: 'claims', index: 1 }).find((v) => v.type === 'rect').center;

        // Dropping onto another evidence node creates nothing.
        el.emit({ type: 'dragstart', node: port, x: port.center.x, y: port.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: port, x: otherEvidence.x, y: otherEvidence.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: port, x: otherEvidence.x, y: otherEvidence.y, rawEvent: {} });
        expect(el.getData().supports).toHaveLength(1);

        // Dropping onto claim 2 creates a link e2 -> c2.
        el.emit({ type: 'dragstart', node: port, x: port.center.x, y: port.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: port, x: claim2.x, y: claim2.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: port, x: claim2.x, y: claim2.y, rawEvent: {} });
        expect(el.getData().supports).toHaveLength(2);
        expect(el.getData().supports[1]).toMatchObject({ from: 'e2', to: 'c2' });
    });

    it('rewires source onto evidence and target onto claims, and warns on reverse', async () => {
        const el = mount(bipartiteSpec());
        await tick();

        const targetHandle = el.scene({ table: 'supports', index: 0, channel: 'target' })[0];
        const claim2 = el.scene({ table: 'claims', index: 1 }).find((v) => v.type === 'rect').center;
        el.emit({ type: 'dragstart', node: targetHandle, x: targetHandle.center.x, y: targetHandle.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: targetHandle, x: claim2.x, y: claim2.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: targetHandle, x: claim2.x, y: claim2.y, rawEvent: {} });
        expect(el.getData().supports[0]).toMatchObject({ from: 'e1', to: 'c2' });

        const warnings = captureWarnings(() => {
            el.control('reverse', 0).fire();
        });
        expect(warnings.some((w) => w.includes('cannot swap ends'))).toBe(true);
        expect(el.getData().supports[0]).toMatchObject({ from: 'e1', to: 'c2' });
    });

    it('settles bipartite nodes across both tables with layout.network.layered', async () => {
        const el = mount(bipartiteSpec({
            data: {
                evidence: [
                    { id: 'e1', title: 'Study 1', x: null, y: null },
                    { id: 'e2', title: 'Study 2', x: null, y: null },
                ],
                claims: [
                    { id: 'c1', text: 'Claim A', x: null, y: null },
                ],
                supports: [
                    { from: 'e1', to: 'c1', strength: 0.8 },
                    { from: 'e2', to: 'c1', strength: 0.6 },
                ],
            },
            layout: [layout.network.layered({ table: 'supports', direction: 'right', place: 'all' })],
        }));
        await tick();
        const data = el.getData();
        expect(data.evidence.every((r) => typeof r.x === 'number' && typeof r.y === 'number')).toBe(true);
        expect(data.claims.every((r) => typeof r.x === 'number' && typeof r.y === 'number')).toBe(true);
        // Layered right: evidence sits to the left of the claim it supports.
        expect(data.evidence[0].x).toBeLessThan(data.claims[0].x);
        expect(data.evidence[1].x).toBeLessThan(data.claims[0].x);
    });

    it('edit.axis.scale updates domains on every table sharing the positional axis', async () => {
        const el = mount({
            width: 400, height: 240, motion: false,
            schema: bipartiteSchema(),
            data: {
                evidence: [{ id: 'e1', title: 'S1', x: 20, y: 50 }],
                claims: [{ id: 'c1', text: 'C1', x: 80, y: 50 }],
                supports: [{ from: 'e1', to: 'c1', strength: 0.5 }],
            },
            elements: [elements.axisX({ edit: edit.axis.scale({ name: 'scaleX' }) })],
            marks: [
                plot.point({ table: 'evidence', channels: { x: 'x', y: 'y' } }),
                plot.point({ table: 'claims', channels: { x: 'x', y: 'y' } }),
            ],
        });
        await tick();
        const hi = el.scene({ mark: 'axis-x' }).find((v) => v.channel === 'max');
        if (hi) {
            el.emit({ type: 'dragstart', node: hi, x: hi.center.x, y: hi.center.y, rawEvent: {} });
            el.emit({ type: 'drag', node: hi, x: hi.center.x - 60, y: hi.center.y, rawEvent: {} });
            el.emit({ type: 'dragend', node: hi, x: hi.center.x - 60, y: hi.center.y, rawEvent: {} });
            const schema = el.getSchema();
            expect(schema.tables.evidence.x.domain).toEqual(schema.tables.claims.x.domain);
            expect(schema.tables.evidence.x.domain[1]).toBeGreaterThan(100);
        }
    });

    it('expands sets members in neighboursOf', () => {
        const spec = normalizeSchema({
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true } },
                memberships: { sets: true, fields: { set: 'set', member: 'member' } },
            },
        });
        const tables = {
            nodes: [{ id: 's1' }, { id: 'i1' }, { id: 'i2' }],
            memberships: [{ set: 's1', member: 'i1' }, { set: 's1', member: 'i2' }],
        };
        const near = neighboursOf(spec, tables, 'nodes', 0);
        expect(near.filter((n) => n.table === 'nodes').map((n) => n.index).sort()).toEqual([1, 2]);
    });
});

describe('bipartite layouts beside `where` and containers', () => {
    const key = { type: 'categorical', key: true, open: true };
    const q = { type: 'quantitative', domain: [0, 100] };
    const px = { type: 'quantitative', domain: [0, 500] };
    const boxed = (layouts, extra = {}) => ({
        width: 500, height: 400, axes: false, motion: false,
        schema: {
            structure: 'network',
            tables: {
                parts: { role: 'nodes', fields: { id: key, x: q, y: q, w: px, h: px } },
                claims: { id: key, x: q, y: q },
                nesting: { nesting: true, fields: { parent: { type: 'parent' }, child: { type: 'child' } } },
                supports: { directed: true, fields: { from: { type: 'source', to: 'parts' }, to: { type: 'target', to: 'claims' } } },
            },
        },
        data: {
            parts: [
                { id: 'box', x: 70, y: 50, w: 150, h: 160 },
                { id: 'a', x: 64, y: 40, w: 30, h: 30 },
                { id: 'b', x: 76, y: 60, w: 30, h: 30 },
            ],
            claims: [{ id: 'k', x: 10, y: 50 }, { id: 'm', x: 10, y: 20 }],
            nesting: [{ parent: 'box', child: 'a' }, { parent: 'box', child: 'b' }],
            supports: [{ from: 'a', to: 'k' }, { from: 'b', to: 'm' }],
        },
        layout: layouts,
        marks: [
            plot.link({ table: 'supports' }),
            plot.rect({ table: 'parts', channels: { x: 'x', y: 'y', width: { field: 'w', scale: null }, height: { field: 'h', scale: null } } }),
            plot.point({ table: 'claims', channels: { x: 'x', y: 'y' } }),
        ],
        ...extra,
    });
    const layered = (o = {}) => layout.network.layered({ table: 'supports', direction: 'right', place: 'all', ...o });

    it('leaves the rows `where` does not pick where they are', async () => {
        const spec = boxed([layered({ where: (d) => d.id === 'a' || d.id === 'k' })]);
        const el = mount(spec);
        await tick();
        const { parts, claims } = el.getData();
        expect(parts[0]).toEqual(spec.data.parts[0]);
        expect(parts[2]).toEqual(spec.data.parts[2]);
        expect(claims[1]).toEqual(spec.data.claims[1]);
        expect(parts[1].x).toBeLessThan(claims[0].x);
    });

    it('places a container as one block, with its contents where they were in it', async () => {
        const spec = boxed([layout.hierarchy.contain(), layered()]);
        const el = mount(spec);
        await tick();
        const { parts: [box, a, b], claims } = el.getData();
        const [box0, a0, b0] = spec.data.parts;
        for (const [now, was] of [[a, a0], [b, b0]]) {
            expect(now.x - box.x).toBeCloseTo(was.x - box0.x, 3);
            expect(now.y - box.y).toBeCloseTo(was.y - box0.y, 3);
        }
        // Links from inside the box count as links from the box.
        expect(box.x).toBeLessThan(Math.min(claims[0].x, claims[1].x));
        // Its own output is settled: laying it out again moves nothing.
        const again = mount({ ...spec, data: el.getData() });
        await tick();
        again.getData().parts.forEach((row, i) => {
            expect(row.x).toBeCloseTo([box, a, b][i].x, 1);
            expect(row.y).toBeCloseTo([box, a, b][i].y, 1);
        });
    });

    it('places only the new rows with place: "new"', async () => {
        const spec = boxed([layout.hierarchy.contain(), layered({ place: 'new' })]);
        spec.data.claims[1] = { id: 'm', x: null, y: null };
        const el = mount(spec);
        await tick();
        const { parts, claims } = el.getData();
        expect(parts).toEqual(spec.data.parts);
        expect(claims[0]).toEqual(spec.data.claims[0]);
        expect(Number.isFinite(claims[1].x) && Number.isFinite(claims[1].y)).toBe(true);
    });
});
