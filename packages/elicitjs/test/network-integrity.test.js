// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, elements } from '../src/index.ts';
import { normalizeSchema, isDirected, linkRulesOf } from '../src/core/schema.ts';
import { validateSpec, answerText } from '../src/agent/index.ts';
import { mount, tick, captureWarnings } from './helpers.js';

const baseSchema = (linkFacts = {}, extra = {}) => ({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true, open: true },
            label: { type: 'categorical', open: true },
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
        },
        links: {
            ...linkFacts,
            fields: {
                source: { type: 'source', ...(extra.source || {}) },
                target: { type: 'target', ...(extra.target || {}) },
            },
        },
    },
});

describe('default directed: false and acyclic: true', () => {
    it('defaults directed to false on a links table', () => {
        const spec = normalizeSchema(baseSchema());
        expect(isDirected(spec)).toBe(false);
        expect(spec.links[0].directed).toBe(false);
        expect(spec.links[0].acyclic).toBe(false);
    });

    it('rejects reverse link B->A on an undirected table across ds.apply and connect', () => {
        const ds = Elicit.dataset({
            schema: baseSchema(),
            data: {
                nodes: [{ id: 'a', label: 'A', x: 20, y: 50 }, { id: 'b', label: 'B', x: 80, y: 50 }],
                links: [{ source: 'a', target: 'b' }],
            },
        });
        expect(ds.apply({ op: 'add', table: 'links', row: { source: 'b', target: 'a' } })).toBe(false);
        expect(ds.getData().links).toHaveLength(1);
    });

    it('acyclic: true implies directed: true and selfLoops: false and rejects contradictions', () => {
        const spec = normalizeSchema(baseSchema({ acyclic: true }));
        expect(isDirected(spec)).toBe(true);
        expect(linkRulesOf(spec)).toEqual({ multi: false, selfLoops: false, acyclic: true });
        expect(() => normalizeSchema(baseSchema({ acyclic: true, directed: false }))).toThrow(/directed: true/);
        expect(() => normalizeSchema(baseSchema({ acyclic: true, selfLoops: true }))).toThrow(/selfLoops: false/);
        expect(() => normalizeSchema(baseSchema({ tree: true, acyclic: false }))).toThrow(/acyclic: true/);
    });

    it('acyclic: true blocks cycles in ds.apply, ds.set, and edit.network.reverse', async () => {
        const el = mount({
            width: 400, height: 240, axes: false, motion: false,
            schema: baseSchema({ acyclic: true }),
            data: {
                nodes: [
                    { id: 'a', label: 'A', x: 20, y: 50 },
                    { id: 'b', label: 'B', x: 50, y: 50 },
                    { id: 'c', label: 'C', x: 80, y: 50 },
                ],
                links: [
                    { source: 'a', target: 'b' },
                    { source: 'b', target: 'c' },
                ],
            },
            marks: [
                plot.link({ edits: [edit.network.reverse({ name: 'rev' })] }),
                plot.node({ channels: { x: 'x', y: 'y', text: 'label', ports: { value: true, edit: edit.network.connect({ name: 'conn' }) } } }),
            ],
        });
        await tick();

        // Closing cycle c -> a is rejected via apply.
        expect(el.apply({ op: 'add', table: 'links', row: { source: 'c', target: 'a' } })).toBe(false);
        // Self-loop a -> a is rejected via apply.
        expect(el.apply({ op: 'add', table: 'links', row: { source: 'a', target: 'a' } })).toBe(false);
        // Valid DAG chord a -> c succeeds.
        expect(el.apply({ op: 'add', table: 'links', row: { source: 'a', target: 'c' } })).toBe(true);
        expect(el.getData().links).toHaveLength(3);
        // Reversing a -> c to c -> a would close a -> b -> c -> a, so reverse is refused.
        el.control('rev', 2).fire();
        expect(el.getData().links[2]).toEqual({ source: 'a', target: 'c' });
    });

    it('warns on seeded cycles for acyclic: true while keeping seed rows as given', () => {
        const warnings = captureWarnings(() => {
            const ds = Elicit.dataset({
                schema: baseSchema({ acyclic: true }),
                data: {
                    nodes: [{ id: 'a', label: 'A', x: 10, y: 10 }, { id: 'b', label: 'B', x: 90, y: 10 }],
                    links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'a' }],
                },
            });
            expect(ds.getData().links).toHaveLength(2);
        });
        expect(warnings.some((w) => w.includes('acyclic: true'))).toBe(true);
    });
});

describe('ref targets, to shorthand, and key integrity', () => {
    it('supports to: "table" shorthand and throws on invalid explicit to targets', () => {
        const spec = normalizeSchema({
            structure: 'table',
            tables: {
                data: { id: { type: 'categorical', key: true }, group: { type: 'ref', to: 'groups' } },
                groups: { gid: { type: 'categorical', key: true } },
            },
        });
        expect(spec.tables.data.fields.group.to).toBe('groups');

        expect(() => normalizeSchema({
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true } },
                links: {
                    source: { type: 'source', to: 'nodes.typo' },
                    target: { type: 'target' },
                },
            },
        })).toThrow(/no column "typo"/);

        expect(() => normalizeSchema({
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true } },
                links: {
                    source: { type: 'source', to: 'missingTable.id' },
                    target: { type: 'target' },
                },
            },
        })).toThrow(/table "missingTable"/);

        expect(() => normalizeSchema({
            structure: 'table',
            tables: {
                data: { id: { type: 'categorical', key: true }, group: { type: 'ref', to: 'groups' } },
                groups: { name: { type: 'categorical' } },
            },
        })).toThrow(/no `key: true` column/);
    });

    it('warns on unresolved ref even when the referencing table starts empty, and warns on ref with domain', () => {
        const warnings = captureWarnings(() => {
            Elicit.dataset({
                schema: {
                    structure: 'network',
                    tables: {
                        nodes: { id: { type: 'categorical' } },
                        links: {
                            source: { type: 'source', domain: ['a', 'b'] },
                            target: { type: 'target' },
                        },
                    },
                },
                data: { nodes: [{ id: 'a' }], links: [] },
            });
        });
        expect(warnings.some((w) => w.includes('domain'))).toBe(true);
        expect(warnings.some((w) => w.includes('target cannot be resolved'))).toBe(true);
    });

    it('warns on duplicate/null keys in seed and rejects new duplicates or nulls on writes', () => {
        const warnings = captureWarnings(() => {
            Elicit.dataset({
                schema: baseSchema(),
                data: {
                    nodes: [
                        { id: 'a', label: 'A', x: 10, y: 10 },
                        { id: 'a', label: 'A2', x: 20, y: 20 },
                    ],
                    links: [],
                },
            });
        });
        expect(warnings.some((w) => w.includes('Key values must be unique'))).toBe(true);

        const ds = Elicit.dataset({
            schema: baseSchema(),
            data: {
                nodes: [
                    { id: 'a', label: 'A', x: 10, y: 10 },
                    { id: 'b', label: 'B', x: 80, y: 10 },
                ],
                links: [],
            },
        });
        expect(ds.set('id', 'a', { index: 1 })).toBe(false);
        expect(ds.set('id', null, { index: 1 })).toBe(false);
        expect(ds.apply({ op: 'add', row: { id: 'a', label: 'Dup', x: 30, y: 30 } })).toBe(false);
        expect(ds.getData().nodes).toHaveLength(2);
    });

    it('cascades key renames atomically across referencing tables and restores on undo', async () => {
        const ds = Elicit.dataset({
            schema: baseSchema({ directed: true }),
            data: {
                nodes: [
                    { id: 'a', label: 'A', x: 20, y: 50 },
                    { id: 'b', label: 'B', x: 80, y: 50 },
                ],
                links: [{ source: 'a', target: 'b' }],
            },
        });

        expect(ds.set('id', 'alpha', { index: 0 })).toBe(true);
        expect(ds.getData().nodes[0].id).toBe('alpha');
        expect(ds.getData().links).toEqual([{ source: 'alpha', target: 'b' }]);

        expect(ds.undo()).toBe(true);
        expect(ds.getData().nodes[0].id).toBe('a');
        expect(ds.getData().links).toEqual([{ source: 'a', target: 'b' }]);

        // Also via editText on a node's key column.
        const el = mount({
            width: 300, height: 200, axes: false, motion: false,
            schema: baseSchema({ directed: true }),
            data: {
                nodes: [
                    { id: 'a', label: 'A', x: 20, y: 50 },
                    { id: 'b', label: 'B', x: 80, y: 50 },
                ],
                links: [{ source: 'a', target: 'b' }],
            },
            marks: [
                plot.link(),
                plot.node({ channels: { x: 'x', y: 'y', text: { field: 'id', edit: edit.editText({ name: 'rename' }) } } }),
            ],
        });
        await tick();
        el.control('rename', 0).set('a-renamed');
        expect(el.getData().links).toEqual([{ source: 'a-renamed', target: 'b' }]);
    });

    it('refuses invalid ref writes in ds.set/ds.apply instead of deleting rows, and supports out-of-order apply batches', () => {
        const ds = Elicit.dataset({
            schema: baseSchema({ directed: true }),
            data: {
                nodes: [{ id: 'a', label: 'A', x: 20, y: 50 }, { id: 'b', label: 'B', x: 80, y: 50 }],
                links: [{ source: 'a', target: 'b' }],
            },
        });

        // Invalid ref write is rejected without deleting the link or recording undo history.
        expect(ds.set('target', 'missing', { table: 'links', index: 0 })).toBe(false);
        expect(ds.getData().links).toEqual([{ source: 'a', target: 'b' }]);
        expect(ds.canUndo()).toBe(false);

        expect(ds.apply({ op: 'add', table: 'links', row: { source: 'a', target: 'missing' } })).toBe(false);
        expect(ds.getData().links).toHaveLength(1);
        expect(ds.canUndo()).toBe(false);

        // Atomic batch adding a link BEFORE its target node succeeds in one undoable step.
        expect(ds.apply([
            { op: 'add', table: 'links', row: { source: 'a', target: 'c' } },
            { op: 'add', table: 'nodes', row: { id: 'c', label: 'C', x: 50, y: 80 } },
        ])).toBe(true);
        expect(ds.getData().nodes).toHaveLength(3);
        expect(ds.getData().links).toHaveLength(2);
        expect(ds.undo()).toBe(true);
        expect(ds.getData().nodes).toHaveLength(2);
        expect(ds.getData().links).toHaveLength(1);
    });

    it('accepts dangling seeded refs as-is without deleting them on unrelated edits', () => {
        const warnings = captureWarnings(() => {
            const ds = Elicit.dataset({
                schema: baseSchema({ directed: true }),
                data: {
                    nodes: [{ id: 'a', label: 'A', x: 20, y: 50 }],
                    links: [{ source: 'a', target: 'missing' }],
                },
            });
            expect(ds.getData().links).toEqual([{ source: 'a', target: 'missing' }]);
            // Unrelated node edit preserves the pre-existing seeded link.
            expect(ds.set('x', 40, { index: 0 })).toBe(true);
            expect(ds.getData().links).toEqual([{ source: 'a', target: 'missing' }]);
        });
        expect(warnings.some((w) => w.includes('names no row'))).toBe(true);
    });
});

describe('onDelete policies and lock/constraint protection on cascades', () => {
    it('supports onDelete: "restrict" and disables Remove when links exist', async () => {
        const el = mount({
            width: 300, height: 200, axes: false, motion: false,
            schema: baseSchema({ directed: true }, { source: { onDelete: 'restrict' }, target: { onDelete: 'restrict' } }),
            data: {
                nodes: [
                    { id: 'a', label: 'A', x: 20, y: 50 },
                    { id: 'b', label: 'B', x: 80, y: 50 },
                    { id: 'c', label: 'C', x: 50, y: 20 },
                ],
                links: [{ source: 'a', target: 'b' }],
            },
            marks: [
                plot.link(),
                plot.point({ channels: { x: 'x', y: 'y' }, edits: [edit.remove({ name: 'rm' })] }),
            ],
        });
        await tick();

        // Node a is referenced by a link -> delete refused.
        expect(el.apply({ op: 'remove', key: 'a' })).toBe(false);
        expect(el.getData().nodes).toHaveLength(3);
        const rmA = el.edits({ table: 'nodes', index: 0 }).find((e) => e.name === 'rm');
        expect(rmA.available).toBe(false);

        // Isolated node c has no links -> delete succeeds.
        const rmC = el.edits({ table: 'nodes', index: 2 }).find((e) => e.name === 'rm');
        expect(rmC.available).toBe(true);
        expect(el.apply({ op: 'remove', key: 'c' })).toBe(true);
        expect(el.getData().nodes.map((n) => n.id)).toEqual(['a', 'b']);
    });

    it('supports onDelete: "setNull" on optional refs', () => {
        const ds = Elicit.dataset({
            schema: {
                structure: 'table',
                tables: {
                    data: {
                        id: { type: 'categorical', key: true },
                        owner: { type: 'ref', to: 'people', onDelete: 'setNull' },
                    },
                    people: {
                        id: { type: 'categorical', key: true },
                    },
                },
            },
            data: {
                data: [{ id: 't1', owner: 'p1' }, { id: 't2', owner: 'p2' }],
                people: [{ id: 'p1' }, { id: 'p2' }],
            },
        });
        expect(ds.apply({ op: 'remove', table: 'people', key: 'p1' })).toBe(true);
        expect(ds.getData().data).toEqual([{ id: 't1', owner: null }, { id: 't2', owner: 'p2' }]);
    });

    it('refuses node deletion when a cascaded link is locked or rejected by a links constraint', () => {
        const lockedDs = Elicit.dataset({
            schema: baseSchema({ directed: true }),
            lock: (_d, _i, table) => table === 'links',
            data: {
                nodes: [{ id: 'a', label: 'A', x: 20, y: 50 }, { id: 'b', label: 'B', x: 80, y: 50 }],
                links: [{ source: 'a', target: 'b' }],
            },
        });
        expect(lockedDs.apply({ op: 'remove', key: 'a' })).toBe(false);
        expect(lockedDs.getData().nodes).toHaveLength(2);
        expect(lockedDs.getData().links).toHaveLength(1);

        const constrainedDs = Elicit.dataset({
            schema: baseSchema({ directed: true }),
            constraints: [constraints.custom(({ data }) => (data.length >= 1 ? undefined : false), { table: 'links' })],
            data: {
                nodes: [{ id: 'a', label: 'A', x: 20, y: 50 }, { id: 'b', label: 'B', x: 80, y: 50 }],
                links: [{ source: 'a', target: 'b' }],
            },
        });
        expect(constrainedDs.apply({ op: 'remove', key: 'a' })).toBe(false);
        expect(constrainedDs.getData().links).toHaveLength(1);
    });
});

describe('getStructure, multi-table selection, and agent helpers', () => {
    it('exposes canonical structure metadata and supports table-scoped selectAll / selectWhere', () => {
        const ds = Elicit.dataset({
            schema: baseSchema({ acyclic: true }, { target: { onDelete: 'restrict' } }),
            data: {
                nodes: [{ id: 'a', label: 'A', x: 10, y: 20 }, { id: 'b', label: 'B', x: 80, y: 20 }],
                links: [{ source: 'a', target: 'b' }],
            },
        });
        const st = ds.getStructure();
        expect(st.structure).toBe('network');
        expect(st.primary).toBe('nodes');
        expect(st.tables.nodes.key).toBe('id');
        expect(st.links[0]).toMatchObject({
            table: 'links',
            source: { field: 'source', table: 'nodes', key: 'id' },
            target: { field: 'target', table: 'nodes', key: 'id' },
            directed: true,
            acyclic: true,
            multi: false,
            selfLoops: false,
        });
        expect(st.tables.links.refs.find((r) => r.field === 'target').onDelete).toBe('restrict');

        expect(ds.selectAll({ table: 'links' })).toBe(true);
        expect(ds.getSelectionAll()).toEqual([{ table: 'links', index: 0 }]);

        expect(ds.selectWhere('source', 'a', { table: 'links' })).toBe(false); // already selected
        ds.clearSelection();
        expect(ds.selectWhere((d) => d.target === 'b', { table: 'links' })).toBe(true);
        expect(ds.getSelectionAll()).toEqual([{ table: 'links', index: 0 }]);
    });

    it('validateSpec catches network ref/table/seed mistakes and answerText summarizes multi-table answers', () => {
        const bad = validateSpec({
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: { type: 'categorical', key: true }, x: [0, 100], y: [0, 100] },
                    links: { acyclic: true, fields: { source: 'source', target: 'target' } },
                },
            },
            data: {
                nodes: [{ id: 'a', x: 10, y: 10 }, { id: 'a', x: 20, y: 20 }],
                links: [{ source: 'a', target: 'missing' }],
            },
            marks: [{ type: 'link', table: 'nodes' }],
        });
        expect(bad.valid).toBe(false);
        expect(bad.warnings.some((w) => w.code === 'structure-mismatch')).toBe(true);
        expect(bad.warnings.some((w) => w.code === 'seed-rows' && w.message.includes('duplicates key'))).toBe(true);
        expect(bad.warnings.some((w) => w.code === 'seed-rows' && w.message.includes('matches no row'))).toBe(true);

        const summary = answerText({
            title: 'Cause map',
            now: { nodes: [{ id: 'a' }, { id: 'b' }], links: [{ source: 'a', target: 'b' }] },
        });
        expect(summary).toBe('My answer to "Cause map": 2 nodes, 1 links.');
    });
});

describe('cascades and renames that reach a tree, a chain or a broken seed', () => {
    const key = { type: 'categorical', key: true, open: true };
    const ends = { nesting: ['parent', 'child'], sets: ['set', 'member'], plain: ['source', 'target'] };

    it('removes what sits inside a tree node that a cascade removes, with its links', () => {
        const ds = Elicit.dataset({
            schema: {
                structure: 'network',
                tables: {
                    owners: { id: key },
                    nodes: { id: key, owner: { type: 'ref', to: 'owners' } },
                    nesting: { nesting: true, fields: { parent: { type: 'parent' }, child: { type: 'child' } } },
                    links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
                },
            },
            data: {
                owners: [{ id: 'o1' }, { id: 'o2' }],
                nodes: [{ id: 'box', owner: 'o1' }, { id: 'in', owner: 'o2' }, { id: 'deep', owner: 'o2' }, { id: 'out', owner: 'o2' }],
                nesting: [{ parent: 'box', child: 'in' }, { parent: 'in', child: 'deep' }],
                links: [{ source: 'in', target: 'out' }, { source: 'deep', target: 'out' }],
            },
        });
        const before = ds.getData();
        expect(ds.apply({ op: 'remove', table: 'owners', index: 0 })).toBe(true);
        expect(ds.getData()).toEqual({
            owners: [{ id: 'o2' }], nodes: [{ id: 'out', owner: 'o2' }], nesting: [], links: [],
        });
        ds.undo();
        expect(ds.getData()).toEqual(before);
    });

    it('follows a self-reference down a chain of any length', () => {
        const ds = Elicit.dataset({
            schema: {
                structure: 'network',
                tables: {
                    nodes: { id: key, boss: { type: 'ref' } },
                    links: { fields: { source: { type: 'source' }, target: { type: 'target' } } },
                },
            },
            data: {
                nodes: [{ id: 'a', boss: null }, ...['b', 'c', 'd', 'e', 'f'].map((id, i) => ({ id, boss: 'abcde'[i] })), { id: 'z', boss: null }],
                links: [{ source: 'f', target: 'z' }],
            },
        });
        expect(ds.apply({ op: 'remove', table: 'nodes', index: 0 })).toBe(true);
        expect(ds.getData()).toEqual({ nodes: [{ id: 'z', boss: null }], links: [] });
    });

    it.each(['nesting', 'sets', 'plain'])('renames a node whose %s rows already break a rule', (kind) => {
        const [a, b] = ends[kind];
        const seed = kind === 'nesting'
            ? [{ a: 'A', b: 'c' }, { a: 'B', b: 'c' }]
            : [{ a: 'A', b: 'c' }, { a: 'A', b: 'c' }];
        let ds;
        captureWarnings(() => {
            ds = Elicit.dataset({
                schema: {
                    structure: 'network',
                    tables: { nodes: { id: key }, rows: { ...(kind === 'plain' ? {} : { [kind]: true }), fields: { a: { type: a }, b: { type: b } } } },
                },
                data: { nodes: [{ id: 'A' }, { id: 'B' }, { id: 'c' }], rows: seed },
            });
        });
        expect(ds.set('id', 'renamed', { index: 2 })).toBe(true);
        expect(ds.getData().rows).toEqual(seed.map((r) => ({ ...r, b: 'renamed' })));
        // The rule still holds for a new row.
        expect(ds.apply({ op: 'add', table: 'rows', row: { a: 'A', b: 'renamed' } })).toBe(false);
    });

    it('keeps undirected links between two tables apart when the tables share keys', () => {
        const ds = Elicit.dataset({
            schema: {
                structure: 'network',
                tables: {
                    people: { id: key }, tasks: { id: key },
                    does: { fields: { who: { type: 'source', to: 'people' }, what: { type: 'target', to: 'tasks' } } },
                },
            },
            data: { people: [{ id: 1 }, { id: 2 }], tasks: [{ id: 1 }, { id: 2 }], does: [{ who: 1, what: 2 }] },
        });
        expect(ds.apply({ op: 'add', table: 'does', row: { who: 2, what: 1 } })).toBe(true);
        expect(ds.apply({ op: 'add', table: 'does', row: { who: 1, what: 2 } })).toBe(false);
    });
});
