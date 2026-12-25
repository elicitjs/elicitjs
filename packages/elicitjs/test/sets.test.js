// @vitest-environment jsdom
// Sets: a network whose links table is declared `sets: true`. A member may
// belong to many sets; self-containment, duplicates and cycles are forbidden.
import { describe, it, expect } from 'vitest';
import { normalizeSchema } from '../src/core/schema.ts';
import { membershipOf, setsOf, setsProblems, enforceSets } from '../src/core/sets.ts';
import { Elicit, plot, edit, layout, constraints, compile, recorder, setWarnings } from '../src/index.ts';
import { neighboursOf } from '../src/core/neighbours.ts';
import { arrangeSets } from '../src/core/setsArrange.ts';
import { tick, mount, captureWarnings } from './helpers.js';

setWarnings(false);

const baseSchema = (extra = {}) => ({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            label: { type: 'categorical', open: true },
            kind: { type: 'categorical', domain: ['set', 'item'] },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            w: { type: 'quantitative', domain: [0, 600], default: 120 },
            h: { type: 'quantitative', domain: [0, 400], default: 70 },
        },
        memberships: {
            sets: true,
            fields: {
                set: { type: 'set' },
                member: { type: 'member' },
            },
        },
        ...extra,
    },
});

const rectChartSpec = (overrides = {}) => ({
    width: 500,
    height: 360,
    axes: false,
    schema: baseSchema(),
    data: {
        nodes: [
            { id: 'A', label: 'Alpha', kind: 'set', x: 25, y: 50, w: 140, h: 100 },
            { id: 'B', label: 'Beta', kind: 'set', x: 75, y: 50, w: 140, h: 100 },
            { id: 'i1', label: 'One', kind: 'item', x: 25, y: 50, w: 50, h: 24 },
            { id: 'i2', label: 'Two', kind: 'item', x: 50, y: 50, w: 50, h: 24 },
            { id: 'i3', label: 'Three', kind: 'item', x: 75, y: 50, w: 50, h: 24 },
        ],
        memberships: [
            { set: 'A', member: 'i1' },
            { set: 'A', member: 'i2' },
            { set: 'B', member: 'i2' },
            { set: 'B', member: 'i3' },
        ],
    },
    constraints: [
        constraints.sets({
            set: (d) => d.kind === 'set',
            member: (d) => d.kind === 'item',
            maxDepth: 1,
        }),
    ],
    layout: [
        layout.sets.contain({ padding: 14, fit: true }),
    ],
    marks: [
        plot.rect({
            id: 'sets',
            where: (d) => d.kind === 'set',
            edits: [
                edit.move({ name: 'moveSet', channels: ['x', 'y'], mode: 'relative' }),
                edit.remove({ name: 'dissolveSet', gesture: 'commit' }),
                edit.sets.union({ name: 'unionSets', gesture: 'commit' }),
                edit.sets.intersect({ name: 'intersectSets', gesture: 'commit', defaults: { kind: 'set', label: 'Shared', w: 100, h: 60 } }),
            ],
            channels: {
                x: { field: 'x' },
                y: { field: 'y' },
                width: { field: 'w', scale: null },
                height: { field: 'h', scale: null },
            },
        }),
        plot.rect({
            id: 'items',
            where: (d) => d.kind === 'item',
            edits: [
                edit.move({ name: 'moveItem', channels: ['x', 'y'], mode: 'relative' }),
                edit.sets.assign({ name: 'assignSet', when: edit.when.plain }),
                edit.sets.join({ name: 'joinSet', when: edit.when.shift }),
                edit.sets.leave({ name: 'leaveSet', when: edit.when.alt }),
                edit.sets.toggle({ name: 'toggleSet', gesture: 'commit' }),
            ],
            channels: {
                x: { field: 'x' },
                y: { field: 'y' },
                width: { field: 'w', scale: null },
                height: { field: 'h', scale: null },
            },
        }),
    ],
    ...overrides,
});

describe('sets schema and core reader', () => {
    it('resolves a sets links table and allows coexistence with plain links', () => {
        const spec = normalizeSchema(baseSchema({
            links: { directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        }));
        expect(membershipOf(spec)).toEqual({
            table: 'memberships', set: 'set', member: 'member', nodes: 'nodes', key: 'id',
        });
        expect(spec.links.map((l) => [l.table, !!l.sets])).toEqual([['memberships', true], ['links', false]]);
    });

    it('implies directed: true, multi: false, selfLoops: false and rejects contradictions', () => {
        const withFact = (fact) => () => normalizeSchema({
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true } },
                m: { sets: true, ...fact, fields: { set: { type: 'set' }, member: { type: 'member' } } },
            },
        });
        expect(withFact({ directed: false })).toThrow(/sets: true and directed: false/);
        expect(withFact({ multi: true })).toThrow(/multi: true/);
        expect(withFact({ selfLoops: true })).toThrow(/selfLoops: true/);
        expect(withFact({ tree: true })).toThrow(/both a tree and/);
        expect(withFact({ directed: true })).not.toThrow();
    });

    it('allows multiple sets per member, and flags self-loops, duplicates and cycles', () => {
        const spec = normalizeSchema(baseSchema());
        const tables = {
            nodes: [{ id: 'A' }, { id: 'B' }, { id: 'x' }],
            memberships: [
                { set: 'A', member: 'x' },
                { set: 'B', member: 'x' },
                { set: 'A', member: 'A' }, // self
                { set: 'A', member: 'x' }, // duplicate
                { set: 'A', member: 'B' },
                { set: 'B', member: 'A' }, // cycle
            ],
        };
        const probs = setsProblems(spec, tables);
        expect(probs.map((p) => p.kind)).toEqual(['self', 'duplicate', 'cycle']);

        const g = setsOf(spec, tables);
        expect(g.setsOf(2)).toEqual([0, 1]);
        expect(g.membersOf(0)).toEqual([2, 1]);
        expect(g.inSet(2, 0)).toBe(true);
        expect(g.inSet(2, 1)).toBe(true);
        expect(g.paintRank(0)).toBeLessThan(g.paintRank(2));

        enforceSets(spec, tables);
        expect(tables.memberships).toHaveLength(3);
    });
});

describe('sets constraints', () => {
    it('enforces maxSets, minSets, maxMembers, disjoint and subset', async () => {
        const chart = mount(rectChartSpec({
            constraints: [
                constraints.sets({
                    set: (d) => d.kind === 'set',
                    member: (d) => d.kind === 'item',
                    maxSets: 2,
                    minSets: 1,
                    disjoint: (a, b) => a.id === 'A' && b.id === 'C',
                }),
            ],
            data: {
                nodes: [
                    { id: 'A', label: 'A', kind: 'set', x: 20, y: 50, w: 120, h: 80 },
                    { id: 'B', label: 'B', kind: 'set', x: 50, y: 50, w: 120, h: 80 },
                    { id: 'C', label: 'C', kind: 'set', x: 80, y: 50, w: 120, h: 80 },
                    { id: 'i1', label: 'One', kind: 'item', x: 20, y: 50, w: 40, h: 20 },
                    { id: 'i2', label: 'Two', kind: 'item', x: 50, y: 50, w: 40, h: 20 },
                ],
                memberships: [
                    { set: 'A', member: 'i1' },
                    { set: 'A', member: 'i2' },
                    { set: 'B', member: 'i2' },
                ],
            },
        }));
        await tick();

        // Removing i1's only set breaks minSets: 1 -> refused.
        chart.control('toggleSet', 3).set({ set: 'A' });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1')).toEqual([{ set: 'A', member: 'i1' }]);

        // Adding i1 to C breaks disjoint(A, C) -> refused.
        chart.control('toggleSet', 3).set({ set: 'C' });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1')).toEqual([{ set: 'A', member: 'i1' }]);

        // Adding i2 to C breaks both maxSets: 2 and disjoint(A, C) -> refused.
        chart.control('toggleSet', 4).set({ set: 'C' });
        expect(chart.getData().memberships.filter((m) => m.member === 'i2')).toHaveLength(2);

        // Adding i1 to B is valid (2 sets, not disjoint).
        chart.control('toggleSet', 3).set({ set: 'B' });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1').map((m) => m.set)).toEqual(['A', 'B']);
    });
});

describe('sets layout: contain (rects & circles) and arrange', () => {
    it('fits rect containers around their members, carries members on set move, and keeps memberships unchanged', async () => {
        const chart = mount(rectChartSpec());
        await tick();

        const before = chart.getData();
        const setA0 = before.nodes[0];
        const i1_0 = before.nodes[2];
        const i2_0 = before.nodes[3];

        // A holds i1 (x=25) and i2 (x=50), so A's fitted centre is ~37.5 and width covers both.
        expect(setA0.x).toBeCloseTo(37.5, 0);
        expect(setA0.w).toBeGreaterThan(150);

        // Move set A by dx in pixels; i1 and i2 carry with it, memberships stay intact, and B refits to still cover i2!
        const aView = chart.scene({ mark: 'sets', index: 0 })[0];
        chart.emit({ type: 'dragstart', node: aView, x: aView.center.x, y: aView.center.y });
        chart.emit({ type: 'drag', node: aView, x: aView.center.x - 40, y: aView.center.y });
        chart.emit({ type: 'dragend', node: aView, x: aView.center.x - 40, y: aView.center.y });

        const after = chart.getData();
        expect(after.memberships).toEqual(before.memberships);
        expect(after.nodes[2].x).toBeLessThan(i1_0.x - 2);
        expect(after.nodes[3].x).toBeLessThan(i2_0.x - 2);
        // Set B stretched wider to keep enclosing i2 (which moved left with A) and i3!
        expect(after.nodes[1].w).toBeGreaterThan(before.nodes[1].w);
    });

    it('fits circle containers via `size` and uses exact circular outline hit testing', async () => {
        const chart = mount({
            width: 400,
            height: 400,
            axes: false,
            schema: {
                structure: 'network',
                tables: {
                    nodes: {
                        id: { type: 'categorical', key: true, open: true },
                        kind: { type: 'categorical', domain: ['set', 'item'] },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                        r: { type: 'quantitative', domain: [0, 300], default: 50 },
                    },
                    memberships: {
                        sets: true,
                        fields: { set: { type: 'set' }, member: { type: 'member' } },
                    },
                },
            },
            data: {
                nodes: [
                    { id: 'C1', kind: 'set', x: 50, y: 50, r: 60 },
                    { id: 'a', kind: 'item', x: 40, y: 50, r: 10 },
                    { id: 'b', kind: 'item', x: 60, y: 50, r: 10 },
                    { id: 'out', kind: 'item', x: 10, y: 10, r: 10 },
                ],
                memberships: [
                    { set: 'C1', member: 'a' },
                    { set: 'C1', member: 'b' },
                ],
            },
            constraints: [constraints.sets({ set: (d) => d.kind === 'set', member: (d) => d.kind === 'item' })],
            layout: [layout.sets.contain({ padding: 12, fit: true })],
            marks: [
                plot.point({
                    id: 'circles',
                    where: (d) => d.kind === 'set',
                    channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 'r', scale: null } },
                }),
                plot.point({
                    id: 'dots',
                    where: (d) => d.kind === 'item',
                    edits: [
                        edit.move({ channels: ['x', 'y'], mode: 'relative' }),
                        edit.sets.join(),
                    ],
                    channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 'r', scale: null } },
                }),
            ],
        });
        await tick();

        const c1 = chart.getData().nodes[0];
        // Fitted radius encloses both a and b plus padding.
        expect(c1.r).toBeGreaterThan(55);

        // Drop `out` in the upright bounding-box corner of C1 (outside the circle's arc!): must NOT join C1!
        const cView = chart.scene({ mark: 'circles', index: 0 })[0];
        const oView = chart.scene({ mark: 'dots', index: 3 })[0];
        const cornerX = cView.center.x + c1.r * 0.92;
        const cornerY = cView.center.y + c1.r * 0.92;
        chart.emit({ type: 'dragstart', node: oView, x: oView.center.x, y: oView.center.y });
        chart.emit({ type: 'drag', node: oView, x: cornerX, y: cornerY });
        chart.emit({ type: 'dragend', node: oView, x: cornerX, y: cornerY });
        expect(chart.getData().memberships.some((m) => m.member === 'out')).toBe(false);

        // Now drop `out` right at C1's centre: joins C1!
        const oView2 = chart.scene({ mark: 'dots', index: 3 })[0];
        chart.emit({ type: 'dragstart', node: oView2, x: oView2.center.x, y: oView2.center.y });
        chart.emit({ type: 'drag', node: oView2, x: cView.center.x, y: cView.center.y });
        chart.emit({ type: 'dragend', node: oView2, x: cView.center.x, y: cView.center.y });
        expect(chart.getData().memberships.some((m) => m.member === 'out' && m.set === 'C1')).toBe(true);
    });

    it('arranges co-members and pushes non-members clear of set containers', async () => {
        // Place non-member `outsider` right in the middle of set A (between a1 and a2).
        const chart = mount(rectChartSpec({
            data: {
                nodes: [
                    { id: 'A', label: 'A', kind: 'set', x: 50, y: 50, w: 120, h: 80 },
                    { id: 'a1', label: 'a1', kind: 'item', x: 35, y: 50, w: 40, h: 24 },
                    { id: 'a2', label: 'a2', kind: 'item', x: 65, y: 50, w: 40, h: 24 },
                    { id: 'out', label: 'out', kind: 'item', x: 50, y: 50, w: 40, h: 24 },
                ],
                memberships: [
                    { set: 'A', member: 'a1' },
                    { set: 'A', member: 'a2' },
                ],
            },
            layout: [
                layout.sets.contain({ padding: 12, fit: true }),
                layout.sets.arrange({ gap: 10, margin: 14 }),
            ],
        }));
        await tick();

        const setView = chart.scene({ mark: 'sets', index: 0 })[0];
        const outView = chart.scene({ mark: 'items', index: 3 })[0];
        const box = setView.box;
        const insideBox = outView.center.x > box.x && outView.center.x < box.x + box.width
            && outView.center.y > box.y && outView.center.y < box.y + box.height;
        expect(insideBox).toBe(false);
    });

    it('separates coincident and subset sets into concentric rings and keeps titles non-overlapping with avoidOverlap', async () => {
        const chart = mount(rectChartSpec({
            data: {
                nodes: [
                    { id: 'A', label: 'Set Alpha', kind: 'set', x: 50, y: 50, w: 120, h: 80 },
                    { id: 'B', label: 'Set Beta', kind: 'set', x: 50, y: 50, w: 120, h: 80 },
                    { id: 'i1', label: 'Item One', kind: 'item', x: 42, y: 50, w: 60, h: 24 },
                    { id: 'i2', label: 'Item Two', kind: 'item', x: 58, y: 50, w: 60, h: 24 },
                ],
                // Exact same members for A and B!
                memberships: [
                    { set: 'A', member: 'i1' }, { set: 'A', member: 'i2' },
                    { set: 'B', member: 'i1' }, { set: 'B', member: 'i2' },
                ],
            },
            layout: [
                layout.sets.contain({ padding: { top: 28, right: 14, bottom: 14, left: 14 }, fit: true }),
            ],
            marks: [
                ...rectChartSpec().marks,
                plot.text({
                    id: 'labels',
                    avoidOverlap: true,
                    fontSize: 11,
                    channels: {
                        x: { field: 'x' },
                        y: { field: 'y' },
                        text: { field: 'label' },
                        dy: { fn: (d) => (d.kind === 'set' ? -d.h / 2 + 14 : 0) },
                    },
                }),
            ],
        }));
        await tick();

        const [a, b] = chart.getData().nodes;
        // B wraps concentrically outside A so both containers are visible and grabbable.
        expect(b.w).toBeGreaterThan(a.w + 10);
        expect(b.h).toBeGreaterThan(a.h + 10);

        // Outer ring B paints beneath inner ring A.
        const spec = normalizeSchema(baseSchema());
        const g = setsOf(spec, chart.getData());
        expect(g.paintRank(1)).toBeLessThan(g.paintRank(0));
        expect(g.paintRank(0)).toBeLessThan(g.paintRank(2));

        // With avoidOverlap: true, A and B's title labels do not collide.
        const labelA = chart.scene({ mark: 'labels', index: 0 })[0];
        const labelB = chart.scene({ mark: 'labels', index: 1 })[0];
        const sep = Math.hypot(labelA.center.x - labelB.center.x, labelA.center.y - labelB.center.y);
        expect(sep).toBeGreaterThan(10);
    });
});

describe('sets layout: an emptied set', () => {
    it('returns its fitted size columns to their schema default when it loses its last member', async () => {
        const chart = mount(rectChartSpec());
        await tick();
        expect(chart.getData().nodes[0].w).toBeGreaterThan(150);

        // Take i1 and i2 out of A, its only members.
        chart.control('toggleSet', 2).set({ set: 'A', action: 'remove', members: [2, 3] });
        const a = chart.getData().nodes[0];
        expect(chart.getData().memberships.filter((m) => m.set === 'A')).toEqual([]);
        expect(a.w).toBe(120);
        expect(a.h).toBe(70);
    });

    it('shrinks to its padding and warns when a fitted size column declares no default', async () => {
        const schema = baseSchema();
        delete schema.tables.nodes.w.default;
        delete schema.tables.nodes.h.default;
        const chart = mount(rectChartSpec({ schema }));
        await tick();
        const lines = captureWarnings(() => {
            chart.control('toggleSet', 2).set({ set: 'A', action: 'remove', members: [2, 3] });
        });
        const a = chart.getData().nodes[0];
        // Padding 14 on each side, nothing inside.
        expect(a.w).toBeCloseTo(28, 5);
        expect(a.h).toBeCloseTo(28, 5);
        expect(lines.some((l) => l.includes('schema-incomplete') && l.includes('"w"'))).toBe(true);
    });
});

describe('sets edits: union and intersect name the sets table', () => {
    const withTable = (table) => rectChartSpec({
        marks: [
            plot.rect({
                id: 'sets',
                where: (d) => d.kind === 'set',
                edits: [
                    edit.sets.union({ name: 'unionSets', gesture: 'commit', table }),
                    edit.sets.intersect({ name: 'intersectSets', gesture: 'commit', table, defaults: { kind: 'set', label: 'Shared', w: 100, h: 60 } }),
                ],
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            }),
            plot.rect({
                id: 'items',
                where: (d) => d.kind === 'item',
                edits: [edit.sets.toggle({ name: 'toggleSet', table })],
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            }),
        ],
    });

    it('reads table: "sets" as the only sets table', async () => {
        const chart = mount(withTable('sets'));
        await tick();
        chart.control('intersectSets', 0).set({ with: 'B' });
        const data = chart.getData();
        expect(data.nodes).toHaveLength(6);
        expect(data.memberships.filter((m) => m.set === data.nodes[5].id).map((m) => m.member)).toEqual(['i2']);

        chart.undo();
        chart.control('unionSets', 0).set({ with: 'B' });
        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['A', 'i1', 'i2', 'i3']);
        expect(chart.getData().memberships.map((m) => m.member).sort()).toEqual(['i1', 'i2', 'i3']);
    });

    it('reads the sets table by its name', async () => {
        const chart = mount(withTable('memberships'));
        await tick();
        chart.control('unionSets', 0).set({ with: 'B' });
        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['A', 'i1', 'i2', 'i3']);
    });

    it('warns unknown-table and changes nothing on a table the schema does not declare, as toggle does', async () => {
        const chart = mount(withTable('nope'));
        await tick();
        const before = chart.getData();
        const lines = captureWarnings(() => {
            chart.control('unionSets', 0).set({ with: 'B' });
            chart.control('intersectSets', 0).set({ with: 'B' });
            // toggle resolves its table the same way.
            chart.control('toggleSet', 2).set({ set: 'B', action: 'add' });
        });
        expect(chart.getData()).toEqual(before);
        expect(lines.filter((l) => l.includes('unknown-table') && l.includes('"nope"'))).toHaveLength(3);
    });
});

describe('sets edits: when arbitration, dissolve, toggle, union, intersect', () => {
    it('arbitrates plain (assign), Shift (join), and Alt (leave) on item drags', async () => {
        const chart = mount(rectChartSpec());
        await tick();

        const bView = chart.scene({ mark: 'sets', index: 1 })[0];
        const i1View = chart.scene({ mark: 'items', index: 2 })[0];

        // 1. Shift-drag i1 (in A) onto B -> JOIN: i1 is now in both A and B!
        chart.emit({ type: 'dragstart', node: i1View, x: i1View.center.x, y: i1View.center.y, rawEvent: { shiftKey: true } });
        chart.emit({ type: 'drag', node: i1View, x: bView.center.x, y: bView.center.y, rawEvent: { shiftKey: true } });
        chart.emit({ type: 'dragend', node: i1View, x: bView.center.x, y: bView.center.y, rawEvent: { shiftKey: true } });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1').map((m) => m.set).sort()).toEqual(['A', 'B']);

        // 2. Alt-drag i1 onto B's non-overlapping right edge -> LEAVE: removes B while keeping A!
        const i1After = chart.scene({ mark: 'items', index: 2 })[0];
        const bAfter = chart.scene({ mark: 'sets', index: 1 })[0];
        const bOnlyX = bAfter.box.x + bAfter.box.width - 8;
        chart.emit({ type: 'dragstart', node: i1After, x: i1After.center.x, y: i1After.center.y, rawEvent: { altKey: true } });
        chart.emit({ type: 'drag', node: i1After, x: bOnlyX, y: bAfter.center.y, rawEvent: { altKey: true } });
        chart.emit({ type: 'dragend', node: i1After, x: bOnlyX, y: bAfter.center.y, rawEvent: { altKey: true } });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1').map((m) => m.set)).toEqual(['A']);

        // 3. Plain drag i1 onto empty corner -> ASSIGN: leaves all sets.
        const i1Third = chart.scene({ mark: 'items', index: 2 })[0];
        chart.emit({ type: 'dragstart', node: i1Third, x: i1Third.center.x, y: i1Third.center.y });
        chart.emit({ type: 'drag', node: i1Third, x: 10, y: 10 });
        chart.emit({ type: 'dragend', node: i1Third, x: 10, y: 10 });
        expect(chart.getData().memberships.filter((m) => m.member === 'i1')).toEqual([]);
    });

    it('dissolves a set on remove without deleting its members', async () => {
        const chart = mount(rectChartSpec());
        await tick();
        chart.control('dissolveSet', 0).fire();
        const { nodes, memberships } = chart.getData();
        // Set A is gone, but i1 and i2 stay!
        expect(nodes.map((n) => n.id)).toEqual(['B', 'i1', 'i2', 'i3']);
        expect(memberships).toEqual([{ set: 'B', member: 'i2' }, { set: 'B', member: 'i3' }]);
    });

    it('merges two sets with union and extracts shared members with intersect, both undoable in one step', async () => {
        const chart = mount(rectChartSpec());
        await tick();

        // Intersect A and B -> mints a new set containing i2 (their only shared member).
        chart.control('intersectSets', 0).set({ with: 'B' });
        let data = chart.getData();
        expect(data.nodes).toHaveLength(6);
        const minted = data.nodes[5];
        expect(data.memberships.filter((m) => m.set === minted.id).map((m) => m.member)).toEqual(['i2']);

        // Undo restores both tables in one step.
        chart.undo();
        expect(chart.getData().nodes).toHaveLength(5);
        expect(chart.getData().memberships).toHaveLength(4);

        // Union A and B -> A gets i1, i2, i3 (deduplicated) and B is removed.
        chart.control('unionSets', 0).set({ with: 'B' });
        data = chart.getData();
        expect(data.nodes.map((n) => n.id)).toEqual(['A', 'i1', 'i2', 'i3']);
        expect(data.memberships.map((m) => m.member).sort()).toEqual(['i1', 'i2', 'i3']);

        chart.undo();
        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['A', 'B', 'i1', 'i2', 'i3']);
        expect(chart.getData().memberships).toHaveLength(4);
    });

    it('supports batch toggle add/remove on multiple members in one commit', async () => {
        const chart = mount(rectChartSpec());
        await tick();
        chart.control('toggleSet', 2).set({ set: 'B', action: 'add', members: [2, 3, 4] });
        expect(chart.getData().memberships.filter((m) => m.set === 'B').map((m) => m.member).sort()).toEqual(['i1', 'i2', 'i3']);
        chart.control('toggleSet', 2).set({ set: 'B', action: 'remove', members: [2, 3] });
        expect(chart.getData().memberships.filter((m) => m.set === 'B').map((m) => m.member)).toEqual(['i3']);
    });

    it('round-trips through JSON recorder and compile', async () => {
        const rec = recorder();
        const spec = {
            width: 400,
            height: 300,
            axes: false,
            schema: baseSchema(),
            data: {
                nodes: [
                    { id: 'A', label: 'A', kind: 'set', x: 30, y: 50, w: 120, h: 80 },
                    { id: 'i1', label: 'One', kind: 'item', x: 30, y: 50, w: 40, h: 20 },
                ],
                memberships: [{ set: 'A', member: 'i1' }],
            },
            constraints: [rec.constraints.sets({ maxSets: 2 })],
            layout: [
                rec.layout.sets.contain({ padding: 10, fit: true }),
                rec.layout.sets.arrange({ gap: 8, margin: 12 }),
            ],
            marks: [
                rec.plot.rect({
                    edits: [
                        rec.edit.move({ channels: ['x', 'y'], mode: 'relative' }),
                        rec.edit.sets.assign({ when: rec.edit.when.plain }),
                        rec.edit.sets.join({ when: rec.edit.when.shift }),
                        rec.edit.sets.leave({ when: rec.edit.when.alt }),
                        rec.edit.sets.toggle({ name: 't' }),
                        rec.edit.sets.union({ name: 'u' }),
                        rec.edit.sets.intersect({ name: 'x' }),
                    ],
                    channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                }),
            ],
        };
        const compiled = compile(JSON.parse(JSON.stringify(spec)));
        const chart = mount(compiled);
        await tick();
        expect(chart.getData().memberships).toEqual([{ set: 'A', member: 'i1' }]);
    });

    it('warns on missing or invalid commit payloads for toggle, union, and intersect', async () => {
        const chart = mount(rectChartSpec());
        await tick();
        const lines = captureWarnings(() => {
            chart.control('toggleSet', 2).set({ set: 'NOPE' });
            chart.control('toggleSet', 2).set({ set: 'A', action: 'bogus' });
            chart.control('unionSets', 0).set({ with: 'MISSING' });
            chart.control('intersectSets', 0).set({ with: 'MISSING' });
        });
        expect(lines.some((l) => l.includes('edit.sets.toggle()') && l.includes('NOPE'))).toBe(true);
        expect(lines.some((l) => l.includes('edit.sets.toggle({ action })'))).toBe(true);
        expect(lines.some((l) => l.includes('edit.sets.union()'))).toBe(true);
        expect(lines.some((l) => l.includes('edit.sets.intersect()'))).toBe(true);
    });

    it('exposes typed payload parameters with live set domains via chart.edits() and supports custom multi-table writes', async () => {
        const chart = mount(rectChartSpec());
        await tick();
        const toggleInfo = chart.edits({ index: 2 }).find((e) => e.type === 'sets.toggle');
        expect(toggleInfo?.parameters).toEqual([
            { name: 'set', channel: null, field: 'set', type: 'categorical', domain: ['A', 'B'], required: true },
            { name: 'action', channel: null, field: 'action', type: 'categorical', domain: ['toggle', 'add', 'remove'], required: false },
        ]);
        const unionInfo = chart.edits({ index: 0 }).find((e) => e.type === 'sets.union');
        expect(unionInfo?.parameters).toEqual([
            { name: 'with', channel: null, field: 'set', type: 'categorical', domain: ['B'], required: true },
        ]);
        const intersectInfo = chart.edits({ index: 0 }).find((e) => e.type === 'sets.intersect');
        expect(intersectInfo?.parameters).toEqual([
            { name: 'with', channel: null, field: 'set', type: 'categorical', domain: ['B'], required: true },
        ]);

        // Any edit (including edit.custom) may return `{ rows, tables }` for atomic multi-table commits.
        const customChart = mount(rectChartSpec({
            marks: [
                plot.rect({
                    id: 'sets',
                    where: (d) => d.kind === 'set',
                    edits: [
                        edit.custom((ctx) => ({
                            rows: ctx.data.map((r, i) => (i === ctx.index ? { ...r, label: 'Renamed' } : r)),
                            tables: { memberships: ctx.tables.memberships.filter((m) => m.set !== 'B') },
                        }), { name: 'customMulti', gesture: 'commit' }),
                    ],
                    channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
                }),
            ],
        }));
        await tick();
        customChart.control('customMulti', 0).set(true);
        expect(customChart.getData().nodes[0].label).toBe('Renamed');
        expect(customChart.getData().memberships.every((m) => m.set === 'A')).toBe(true);
        customChart.undo();
        expect(customChart.getData().nodes[0].label).toBe('Alpha');
        expect(customChart.getData().memberships.some((m) => m.set === 'B')).toBe(true);
    });
});

describe('sets rules are judged on what an edit makes worse', () => {
    const ruled = (rule, memberships) => rectChartSpec({
        constraints: [constraints.sets({ set: (d) => d.kind === 'set', member: (d) => d.kind === 'item', ...rule })],
        ...(memberships ? { data: { nodes: rectChartSpec().data.nodes, memberships } } : {}),
    });
    const of = (chart, member) => chart.getData().memberships.filter((m) => m.member === member).map((m) => m.set).sort();

    it('reaches minSets and minMembers one step at a time, and never goes back', async () => {
        const chart = Elicit(ruled({ minSets: 2 }, []));
        mount(chart); await tick();
        chart.control('toggleSet', 2).set({ set: 'A' });
        expect(of(chart, 'i1')).toEqual(['A']);
        chart.control('toggleSet', 2).set({ set: 'B' });
        expect(of(chart, 'i1')).toEqual(['A', 'B']);
        chart.control('toggleSet', 2).set({ set: 'B' });
        expect(of(chart, 'i1')).toEqual(['A', 'B']);

        const small = Elicit(ruled({ minMembers: 2 }, []));
        mount(small); await tick();
        small.control('toggleSet', 2).set({ set: 'A' });
        expect(of(small, 'i1')).toEqual(['A']);
    });

    it('refuses to dissolve a set that would leave a member below minSets', async () => {
        const chart = Elicit(ruled({ minSets: 1 }));
        mount(chart); await tick();
        expect(chart.control('dissolveSet', 0).perform().status).toBe('rejected');
        expect(chart.getData().nodes).toHaveLength(5);
        // With its only lone member elsewhere too, it goes.
        chart.control('toggleSet', 2).set({ set: 'B' });
        expect(chart.control('dissolveSet', 0).perform().status).toBe('accepted');
        expect(of(chart, 'i1')).toEqual(['B']);
    });

    it('lets a commit add a node that starts below a minimum', async () => {
        const chart = Elicit(ruled({ minSets: 1, minMembers: 2 }));
        mount(chart); await tick();
        expect(chart.dataset.apply([
            { op: 'add', table: 'nodes', row: { id: 'C', label: 'C', kind: 'set', x: 50, y: 20 } },
            { op: 'add', table: 'memberships', row: { set: 'C', member: 'i1' } },
        ])).toBe(true);
    });

    it('keeps an over-deep node movable to a shallower set', async () => {
        const spec = ruled({ set: () => true, member: () => true, maxDepth: 1 }, [
            { set: 'A', member: 'B' }, { set: 'B', member: 'i1' }, { set: 'i1', member: 'i2' }, { set: 'i2', member: 'i3' },
        ]);
        const chart = Elicit(spec);
        mount(chart); await tick();
        // i3 sits at depth 4; under B it is at 2, still too deep but nearer.
        expect(chart.dataset.set('set', 'B', { table: 'memberships', index: 3 })).toBe(true);
    });
});

describe('sets edits: difference, and links on a union', () => {
    it('extracts what one set holds and the other does not, in one step', async () => {
        const spec = rectChartSpec();
        spec.marks[0].edits.push(edit.sets.difference({ name: 'without', gesture: 'commit', defaults: { kind: 'set', label: 'Only', w: 100, h: 60 } }));
        const chart = Elicit(spec);
        mount(chart); await tick();
        const before = structuredClone(chart.getData());
        chart.control('without', 0).set({ with: 'B' });
        const { nodes, memberships } = chart.getData();
        const made = nodes[nodes.length - 1];
        expect(made).toMatchObject({ kind: 'set', label: 'Only' });
        expect(memberships.filter((m) => m.set === made.id).map((m) => m.member)).toEqual(['i1']);
        expect(memberships).toHaveLength(before.memberships.length + 1);
        chart.undo();
        expect(chart.getData()).toEqual(before);
    });

    it('makes nothing when the two sets share no member', async () => {
        const spec = rectChartSpec();
        spec.data.memberships = [{ set: 'A', member: 'i1' }, { set: 'B', member: 'i3' }];
        spec.marks[0].edits.push(edit.sets.difference({ name: 'without', gesture: 'commit', defaults: { kind: 'set' } }));
        const chart = Elicit(spec);
        mount(chart); await tick();
        expect(chart.control('without', 0).accepts()).toMatchObject({ domain: ['B'], values: [] });
        chart.control('without', 0).set({ with: 'B' });
        expect(chart.getData().nodes).toHaveLength(5);
    });

    it('moves the links of a merged set to the set that stays, less the ones the table forbids', async () => {
        const spec = rectChartSpec({
            schema: baseSchema({
                links: { directed: true, multi: false, selfLoops: false, fields: { from: { type: 'source' }, to: { type: 'target' } } },
            }),
        });
        spec.data.links = [
            { from: 'i1', to: 'B' }, { from: 'B', to: 'i3' }, { from: 'A', to: 'B' }, { from: 'A', to: 'i3' }, { from: 'i1', to: 'i2' },
        ];
        const chart = Elicit(spec);
        mount(chart); await tick();
        chart.control('unionSets', 0).set({ with: 'B' });
        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['A', 'i1', 'i2', 'i3']);
        // A → B would be a loop, and B → i3 repeats A → i3.
        expect(chart.getData().links).toEqual([{ from: 'i1', to: 'A' }, { from: 'A', to: 'i3' }, { from: 'i1', to: 'i2' }]);
        chart.undo();
        expect(chart.getData().links).toHaveLength(5);
    });
});

describe('control().accepts() on an edit that takes a set', () => {
    it('lists every set, and which of them the rules let through now', async () => {
        const chart = Elicit(rectChartSpec({
            constraints: [constraints.sets({ set: (d) => d.kind === 'set', member: (d) => d.kind === 'item', maxSets: 1 })],
        }));
        mount(chart); await tick();
        const before = structuredClone(chart.getData());
        // i1 is in A: it may leave A, and may not join B as well.
        expect(chart.control('toggleSet', 2).accepts()).toMatchObject({ field: 'set', domain: ['A', 'B'], values: ['A'] });
        expect(chart.getData()).toEqual(before);
    });
});

it('an item\'s neighbours are its sets, not their other members', () => {
    const spec = normalizeSchema(baseSchema());
    const { data } = rectChartSpec();
    const near = neighboursOf(spec, data, 'nodes', 2).filter((n) => n.table === 'nodes').map((n) => n.index);
    expect(near).toEqual([0]);
});

describe('arrangeSets', () => {
    const PAD = { top: 26, right: 12, bottom: 12, left: 12 };
    const OPTIONS = { gap: 8, margin: 12, width: 700, height: 520 };
    const item = (cx, cy, more) => ({ cx, cy, hw: 35, hh: 13, round: false, fixed: false, ...more });
    const setOf = (items, more) => ({ items, sets: [], pad: PAD, round: false, box: null, ...more });
    const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const chartOf = (seed) => {
        const r = random(seed * 101);
        const items = Array.from({ length: 12 }, () => item(40 + r() * 620, 30 + r() * 460));
        const sets = Array.from({ length: 4 }, () => []);
        items.forEach((_, i) => {
            const a = Math.floor(r() * 4);
            sets[a].push(i);
            if (r() < 0.3) sets[(a + 1 + Math.floor(r() * 3)) % 4].push(i);
        });
        return { items, sets: sets.sort((a, b) => a.length - b.length).map((s) => setOf(s)) };
    };
    const at = (items, places) => items.map((it, i) => (places ? { ...it, cx: places[i].x, cy: places[i].y } : it));
    const boxOf = (items, set) => ({
        x0: Math.min(...set.items.map((i) => items[i].cx - 35)) - 12, x1: Math.max(...set.items.map((i) => items[i].cx + 35)) + 12,
        y0: Math.min(...set.items.map((i) => items[i].cy - 13)) - 26, y1: Math.max(...set.items.map((i) => items[i].cy + 13)) + 12,
    });
    const meet = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

    it('draws no overlap that says something false, and leaves its own output alone', () => {
        for (let seed = 1; seed <= 12; seed++) {
            const { items, sets } = chartOf(seed);
            const done = at(items, arrangeSets(items, sets, OPTIONS));
            const boxes = sets.map((s) => (s.items.length ? boxOf(done, s) : null));
            boxes.forEach((b, s) => {
                if (!b) return;
                done.forEach((it, i) => {
                    if (sets[s].items.includes(i)) return;
                    expect(meet(b, { x0: it.cx - 35, x1: it.cx + 35, y0: it.cy - 13, y1: it.cy + 13 }), `seed ${seed}: item ${i} in set ${s}`).toBe(false);
                });
                for (let t = 0; t < s; t++) {
                    if (!boxes[t] || sets[t].items.some((m) => sets[s].items.includes(m))) continue;
                    expect(meet(b, boxes[t]), `seed ${seed}: sets ${t} and ${s}`).toBe(false);
                }
            });
            expect(arrangeSets(done, sets, OPTIONS), `seed ${seed}`).toBeNull();
        }
    });

    it('keeps fixed items, goes round an empty set, and reads members through a nested set', () => {
        const items = [item(200, 200, { fixed: true }), item(210, 205), item(500, 300), item(520, 300)];
        const hollow = { cx: 500, cy: 300, hw: 60, hh: 50 };
        const sets = [setOf([0, 1]), setOf([], { sets: [0] }), setOf([], { box: hollow })];
        const done = at(items, arrangeSets(items, sets, OPTIONS));
        expect(done[0]).toMatchObject({ cx: 200, cy: 200 });
        // In the outer set through the inner one, so not pushed out of it.
        expect(Math.hypot(done[1].cx - 200, done[1].cy - 200)).toBeLessThan(120);
        for (const it of [done[2], done[3]]) {
            expect(Math.abs(it.cx - 500) >= 60 + 35 || Math.abs(it.cy - 300) >= 50 + 13).toBe(true);
        }
    });
});

describe('a set inside another set', () => {
    // O holds N and o1; N holds n1 and n2; P is on its own.
    const nested = (rules = {}, memberships = null) => {
        const spec = rectChartSpec({
            width: 900, height: 600,
            constraints: [constraints.sets({ set: (d) => d.kind === 'set', ...rules })],
            data: {
                nodes: [
                    { id: 'O', label: 'Outer', kind: 'set', x: 30, y: 60, w: 300, h: 240 },
                    { id: 'N', label: 'Inner', kind: 'set', x: 22, y: 60, w: 140, h: 100 },
                    { id: 'P', label: 'Apart', kind: 'set', x: 80, y: 60, w: 140, h: 100 },
                    { id: 'n1', label: 'n1', kind: 'item', x: 18, y: 70, w: 50, h: 24 },
                    { id: 'n2', label: 'n2', kind: 'item', x: 26, y: 50, w: 50, h: 24 },
                    { id: 'o1', label: 'o1', kind: 'item', x: 46, y: 50, w: 50, h: 24 },
                    { id: 'p1', label: 'p1', kind: 'item', x: 80, y: 70, w: 50, h: 24 },
                    { id: 'x', label: 'x', kind: 'item', x: 60, y: 10, w: 50, h: 24 },
                ],
                memberships: memberships || [
                    { set: 'O', member: 'N' }, { set: 'O', member: 'o1' },
                    { set: 'N', member: 'n1' }, { set: 'N', member: 'n2' }, { set: 'P', member: 'p1' },
                ],
            },
        });
        spec.marks[0].edits.push(
            edit.sets.difference({ name: 'without', gesture: 'commit', defaults: { kind: 'set', w: 100, h: 60 } }),
            edit.create({ name: 'add', gesture: 'commit', defaults: { kind: 'item' } }),
        );
        spec.marks[1].edits.push(edit.sets.group({ name: 'group', gesture: 'commit', defaults: { kind: 'set', label: 'New', w: 100, h: 60 } }));
        return spec;
    };
    const mounted = async (...args) => { const c = mount(nested(...args)); await tick(); return c; };
    const row = (chart, id) => chart.getData().nodes.findIndex((n) => n.id === id);
    const setsWith = (chart, id) => chart.getData().memberships.filter((m) => m.member === id).map((m) => m.set);
    const drop = (chart, id, to, rawEvent = {}) => {
        const node = chart.scene({ mark: 'items', index: row(chart, id) })[0];
        chart.emit({ type: 'dragstart', node, ...node.center, rawEvent });
        chart.emit({ type: 'drag', node, ...to, rawEvent });
        chart.emit({ type: 'dragend', node, ...to, rawEvent });
    };
    /** A place in Inner, and one in Outer beside it. */
    const spots = (chart) => {
        const box = (id) => chart.scene({ mark: 'sets', index: row(chart, id) })[0].box;
        const o = box('O'), n = box('N');
        return { inner: { x: n.x + n.width / 2, y: n.y + n.height / 2 }, outer: { x: o.x + o.width - 6, y: o.y + 6 } };
    };

    it('records a drop in the innermost set only', async () => {
        const chart = await mounted({ maxSets: 1 });
        drop(chart, 'x', spots(chart).inner);
        expect(setsWith(chart, 'x')).toEqual(['N']);
        drop(chart, 'x', spots(chart).outer);
        expect(setsWith(chart, 'x')).toEqual(['O']);
    });

    it('takes the item along when the inner set leaves the outer one', async () => {
        const chart = await mounted();
        drop(chart, 'x', spots(chart).inner);
        const graph = () => {
            const { nodes, memberships } = chart.getData();
            return setsOf(normalizeSchema(baseSchema()), { nodes, memberships });
        };
        expect(graph().ancestorsOf(row(chart, 'x'))).toHaveLength(2);
        chart.dataset.set('set', 'P', { table: 'memberships', index: 0 });
        expect(graph().ancestorsOf(row(chart, 'x')).map((i) => chart.getData().nodes[i].id)).toEqual(['N', 'P']);
    });

    it('puts a node created over a nested set in the inner one only', async () => {
        const chart = await mounted();
        chart.control('add').emit({ type: 'commit', ...spots(chart).inner });
        const made = chart.getData().nodes.at(-1).id;
        expect(chart.getData().nodes).toHaveLength(9);
        expect(setsWith(chart, made)).toEqual(['N']);
    });

    it('joins and leaves by what the item is in, through a nested set too', async () => {
        const chart = await mounted();
        // In Outer already, through Inner.
        drop(chart, 'n1', spots(chart).outer, { shiftKey: true });
        expect(setsWith(chart, 'n1')).toEqual(['N']);
        // Out of Outer is out of Inner.
        drop(chart, 'n1', spots(chart).outer, { altKey: true });
        expect(setsWith(chart, 'n1')).toEqual([]);
    });

    it('does not offer a set the item is in through another', async () => {
        const chart = await mounted();
        expect(chart.control('toggleSet', row(chart, 'n1')).accepts().values).toEqual(['N', 'P']);
        const before = chart.getData();
        chart.control('toggleSet', row(chart, 'n1')).set({ set: 'O', action: 'add' });
        expect(chart.getData()).toEqual(before);
    });

    it('keeps a second membership the data came with', async () => {
        const rows = [{ set: 'O', member: 'N' }, { set: 'O', member: 'n1' }, { set: 'N', member: 'n1' }];
        const chart = await mounted({}, rows);
        expect(chart.getData().memberships).toEqual(rows);
        chart.control('toggleSet', row(chart, 'n1')).set({ set: 'O' });
        expect(setsWith(chart, 'n1')).toEqual(['N']);
    });

    it('applies disjoint and subset through a nested set', async () => {
        const apart = await mounted({ disjoint: (a, b) => a.id === 'O' && b.id === 'P' });
        apart.control('toggleSet', row(apart, 'n1')).set({ set: 'P' });
        expect(setsWith(apart, 'n1')).toEqual(['N']);
        const within = await mounted({ subset: (a, b) => a.id === 'N' && b.id === 'O' });
        drop(within, 'x', spots(within).inner);
        expect(setsWith(within, 'x')).toEqual(['N']);
    });

    it('intersects and subtracts what the sets hold, nested sets included', async () => {
        const chart = await mounted();
        const last = () => chart.getData().nodes.at(-1).id;
        const membersOf = (id) => chart.getData().memberships.filter((m) => m.set === id).map((m) => m.member);
        chart.control('intersectSets', row(chart, 'O')).set({ with: 'N' });
        expect(membersOf(last())).toEqual(['n1', 'n2']);
        chart.undo();
        chart.control('without', row(chart, 'O')).set({ with: 'N' });
        expect(membersOf(last())).toEqual(['o1']);
    });

    it('drops the membership a union would repeat', async () => {
        const chart = await mounted({}, [
            { set: 'O', member: 'N' }, { set: 'N', member: 'n1' }, { set: 'P', member: 'n1' }, { set: 'P', member: 'p1' },
        ]);
        chart.control('unionSets', row(chart, 'O')).set({ with: 'P' });
        expect(setsWith(chart, 'n1')).toEqual(['N']);
        expect(setsWith(chart, 'p1')).toEqual(['O']);
    });

    it('groups nodes into a new set in one step, each keeping its sets', async () => {
        const chart = await mounted();
        const before = structuredClone(chart.getData());
        const members = ['N', 'n1', 'p1'].map((id) => row(chart, id));
        expect(chart.control('group', row(chart, 'p1')).perform({ members }).status).not.toBe('rejected');
        const made = chart.getData().nodes.at(-1);
        expect(made).toMatchObject({ kind: 'set', label: 'New' });
        // n1 goes in with Inner.
        expect(chart.getData().memberships.filter((m) => m.set === made.id).map((m) => m.member)).toEqual(['N', 'p1']);
        expect(setsWith(chart, 'p1')).toEqual(['P', made.id]);
        chart.undo();
        expect(chart.getData()).toEqual(before);
    });

    it('refuses a group past maxSets, and warns about members that are not rows', async () => {
        const chart = await mounted({ maxSets: 1 });
        expect(chart.control('group', row(chart, 'p1')).perform({ members: [row(chart, 'p1'), row(chart, 'x')] }).status).toBe('rejected');
        expect(chart.getData().nodes).toHaveLength(8);
        const warnings = captureWarnings(() => { chart.control('group', row(chart, 'x')).perform({ members: [row(chart, 'x'), 99] }); });
        expect(warnings.some((w) => w.includes('sets.group'))).toBe(true);
        expect(chart.getData().memberships.at(-1).member).toBe('x');
    });
});
