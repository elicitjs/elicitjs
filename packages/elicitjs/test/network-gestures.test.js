// @vitest-environment jsdom
// The network gestures of the docs examples, driven through emit: move, connect,
// create and remove on the node mark, and what each writes to the two tables.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

const argumentMap = () => ({
    width: 460, height: 300, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false,
    schema: {
        structure: 'network',
        tables: {
            claims: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    text: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                },
            },
            supports: { role: 'links', fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        claims: [
            { id: 'c1', text: 'Ban cars downtown', x: 50, y: 78 },
            { id: 'c2', text: 'Cuts emissions', x: 20, y: 28 },
            { id: 'c3', text: 'Hurts shops', x: 80, y: 28 },
        ],
        supports: [{ source: 'c2', target: 'c1' }, { source: 'c3', target: 'c1' }],
    },
    marks: [
        plot.link({ arrow: true, inset: 3, stroke: '#94A5B3' }),
        plot.node({
            size: 11,
            fill: '#50AEB7',
            edits: [
                edit.network.connect({ when: edit.when.shift }),
                edit.create({ defaults: { text: 'New claim' } }),
                edit.remove({ when: edit.when.alt }),
            ],
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], when: edit.when.noShift }) },
                y: { field: 'y' },
                text: { field: 'text', edit: edit.editText() },
            },
        }),
    ],
});

const dotOf = (el, i) => el.scene({ table: 'claims', index: i }).find((v) => v.type === 'circle');
const routeOf = (el, i) => el.scene({ table: 'supports', index: i }).find((v) => v.route).route;
const drag = (el, node, to, raw = {}) => {
    el.emit({ type: 'dragstart', node, x: node.center.x, y: node.center.y, rawEvent: raw });
    el.emit({ type: 'drag', node, x: to.x, y: to.y, rawEvent: raw });
    el.emit({ type: 'dragend', node, x: to.x, y: to.y, rawEvent: raw });
};

describe('the argument map: two tables, one dataset', () => {
    it('a node drag moves its links on the same frame', async () => {
        const el = mount(argumentMap());
        await tick();
        const before = routeOf(el, 0);
        const n = dotOf(el, 1);
        el.emit({ type: 'dragstart', node: n, x: n.center.x, y: n.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: n, x: n.center.x + 40, y: n.center.y - 30, rawEvent: {} });
        expect(routeOf(el, 0)).not.toEqual(before);
        el.emit({ type: 'dragend', node: n, x: n.center.x + 40, y: n.center.y - 30, rawEvent: {} });
    });

    it('a shift-drag from node to node appends a link and leaves the node table alone', async () => {
        const el = mount(argumentMap());
        await tick();
        const before = el.getData();
        drag(el, dotOf(el, 1), dotOf(el, 2).center, { shiftKey: true });
        const after = el.getData();
        expect(after.supports).toEqual([...before.supports, { source: 'c2', target: 'c3' }]);
        expect(after.claims).toEqual(before.claims);
    });

    it('a shift-drag released on empty space appends no link', async () => {
        const el = mount(argumentMap());
        await tick();
        const before = el.getData();
        drag(el, dotOf(el, 0), { x: 404, y: 244 }, { shiftKey: true });
        expect(el.getData()).toEqual(before);
    });

    it('a click on empty space adds a node with a minted id and the create defaults', async () => {
        const el = mount(argumentMap());
        await tick();
        el.emit({ type: 'click', x: 50, y: 220, rawEvent: {} });
        const claims = el.getData().claims;
        expect(claims).toHaveLength(4);
        const fresh = claims[3];
        expect(fresh.id).not.toBeNull();
        expect(fresh.id).toBeDefined();
        expect(new Set(claims.map((d) => d.id)).size).toBe(4);
        expect(fresh.text).toBe('New claim');
    });

    it('node() draws a dot and a label per row', async () => {
        const el = mount(argumentMap());
        await tick();
        el.emit({ type: 'click', x: 50, y: 220, rawEvent: {} });
        await tick();
        const n = el.getData().claims.length;
        expect(el.scene({ table: 'claims' }).filter((v) => v.type === 'circle')).toHaveLength(n);
        expect(el.scene({ table: 'claims' }).filter((v) => v.type === 'text')).toHaveLength(n);
    });

    it('an alt-click removes the node and every link that names it', async () => {
        const el = mount(argumentMap());
        await tick();
        drag(el, dotOf(el, 1), dotOf(el, 2).center, { shiftKey: true });
        await tick();
        // c1 is the target of two of the three links.
        const n = dotOf(el, 0);
        el.emit({ type: 'click', node: n, x: n.center.x, y: n.center.y, rawEvent: { altKey: true } });
        const after = el.getData();
        expect(after.claims.map((d) => d.id)).toEqual(['c2', 'c3']);
        expect(after.supports).toEqual([{ source: 'c2', target: 'c3' }]);
    });
});

const fromEmpty = () => ({
    width: 460, height: 280, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                label: { type: 'categorical', open: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            links: { source: { type: 'source' }, target: { type: 'target' } },
        },
    },
    data: {
        nodes: [
            { id: 'n1', label: 'Start here', x: 24, y: 72 },
            { id: 'n2', label: 'Then here', x: 74, y: 66 },
            { id: 'n3', label: 'And here', x: 48, y: 22 },
        ],
        links: [],
    },
    marks: [
        plot.link({ inset: 3, stroke: '#94A5B3', strokeWidth: 1.5 }),
        plot.node({
            size: 10,
            edits: [edit.network.connect({ when: edit.when.shift })],
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], when: edit.when.noShift }) },
                y: { field: 'y' },
                text: { field: 'label' },
            },
        }),
    ],
});

describe('a links table seeded empty', () => {
    it('starts with no link, and a shift-drag draws the first', async () => {
        const el = mount(fromEmpty());
        await tick();
        expect(el.getData().links).toEqual([]);
        expect(el.scene({ table: 'links' })).toEqual([]);
        const dot = (i) => el.scene({ table: 'nodes', index: i }).find((v) => v.type === 'circle');
        drag(el, dot(0), dot(1).center, { shiftKey: true });
        await tick();
        expect(el.getData().links).toEqual([{ source: 'n1', target: 'n2' }]);
        expect(el.scene({ table: 'links', index: 0 }).some((v) => v.type === 'path' && v.route)).toBe(true);
    });
});

// The sticker page's diagram board.
const flowchart = () => ({
    width: 520, height: 360, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            steps: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    label: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                },
            },
            flows: {
                role: 'links',
                directed: true,
                fields: {
                    source: { type: 'source' },
                    target: { type: 'target' },
                    kind: { type: 'categorical', domain: ['orthogonal', 'bezier'] },
                    fromSide: { type: 'categorical', domain: ['top', 'right', 'bottom', 'left'] },
                    toSide: { type: 'categorical', domain: ['top', 'right', 'bottom', 'left'] },
                },
            },
        },
    },
    data: {
        steps: [
            { id: 's1', label: 'Draft the question', x: 22, y: 82 },
            { id: 's2', label: 'Pilot it with five readers', x: 74, y: 60 },
            { id: 's3', label: 'Ship', x: 30, y: 18 },
        ],
        flows: [
            { source: 's1', target: 's2', kind: 'orthogonal' },
            { source: 's2', target: 's1', kind: 'orthogonal' },
            { source: 's2', target: 's3', kind: 'bezier' },
        ],
    },
    marks: [
        plot.link({
            channels: { curve: { field: 'kind' }, sourceSide: { field: 'fromSide' }, targetSide: { field: 'toSide' } },
            edits: [
                edit.network.rewire(),
                edit.network.reverse({ when: edit.when.alt }),
                edit.cycle({ channels: ['curve'], when: edit.when.noAlt }),
            ],
        }),
        plot.sticker({
            maxWidth: 130,
            cornerRadius: 8,
            edits: [edit.create({ defaults: { label: 'New step' } }), edit.remove({ when: edit.when.alt })],
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                y: { field: 'y' },
                text: { field: 'label' },
                ports: { value: true, edit: edit.network.connect({ defaults: { kind: 'orthogonal' } }) },
            },
        }),
    ],
});

const portOf = (el, index, side) => el.scene({ table: 'steps', index, channel: 'port', side })[0];
const boxOf = (el, index) => el.scene({ table: 'steps', index }).find((v) => v.type === 'rect' && v.box && v.channel == null);
const flowEnd = (el, index) => {
    const route = el.scene({ table: 'flows', index }).find((v) => v.route).route;
    const [x, y] = route[route.length - 1];
    return { x, y };
};

describe('the diagram board', () => {
    it('gives every link a hit path, and arrowheads with no arrow option', async () => {
        const el = mount(flowchart());
        await tick();
        expect(el.dom().querySelectorAll('path[stroke="transparent"]')).toHaveLength(3);
        const heads = [...el.dom().querySelectorAll('path')]
            .filter((p) => p.getAttribute('stroke') === 'none' && (p.getAttribute('d') || '').endsWith('Z'));
        expect(heads).toHaveLength(3);
    });

    it('a click on a link body steps its curve column', async () => {
        const el = mount(flowchart());
        await tick();
        const hit = el.scene({ table: 'flows', index: 2 }).find((v) => v.route);
        el.emit({ type: 'click', node: hit, x: hit.center.x, y: hit.center.y, rawEvent: {} });
        expect(el.getData().flows[2].kind).toBe('orthogonal');
    });

    it('a drag from dot to dot appends one connector with both sides and the connect defaults, and leaves no ghost', async () => {
        const el = mount(flowchart());
        await tick();
        const from = portOf(el, 0, 'right');
        const to = portOf(el, 2, 'left');
        el.emit({ type: 'dragstart', node: from, x: from.center.x, y: from.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: from, x: to.center.x, y: to.center.y, rawEvent: {} });
        await tick();
        const ghosts = () => el.dom().querySelectorAll('[data-ghost]').length;
        expect(ghosts()).toBeGreaterThan(0);
        el.emit({ type: 'dragend', node: from, x: to.center.x, y: to.center.y, rawEvent: {} });
        await tick();
        const flows = el.getData().flows;
        expect(flows).toHaveLength(4);
        expect(flows[3]).toEqual({ source: 's1', target: 's3', kind: 'orthogonal', fromSide: 'right', toSide: 'left' });
        expect(ghosts()).toBe(0);
    });

    it('a drop on a box body records a null side, and that end follows a small nudge without jumping', async () => {
        const el = mount(flowchart());
        await tick();
        const from = portOf(el, 2, 'bottom');
        const to = boxOf(el, 0).center;
        el.emit({ type: 'dragstart', node: from, x: from.center.x, y: from.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: from, x: to.x, y: to.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: from, x: to.x, y: to.y, rawEvent: {} });
        await tick();
        const flows = el.getData().flows;
        expect(flows).toHaveLength(4);
        expect(flows[3]).toMatchObject({ source: 's3', target: 's1', fromSide: 'bottom', toSide: null });
        const end0 = flowEnd(el, 3);
        drag(el, boxOf(el, 0), { x: to.x + 3, y: to.y });
        await tick();
        expect(el.getData().steps[0].x).not.toBe(22);
        const end1 = flowEnd(el, 3);
        expect(Math.hypot(end1.x - end0.x, end1.y - end0.y)).toBeLessThan(8);
    });
});

// The network editing page's weighted links: a rewire handle at each source end.
const weightedLinks = () => ({
    width: 440, height: 280, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                name: { type: 'categorical', open: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            links: {
                source: { type: 'source' },
                target: { type: 'target' },
                strength: { type: 'quantitative', domain: [0, 1], default: 0.5 },
            },
        },
    },
    data: {
        nodes: [
            { id: 'a', name: 'Ana', x: 20, y: 70 },
            { id: 'b', name: 'Ben', x: 70, y: 82 },
            { id: 'c', name: 'Cleo', x: 78, y: 26 },
            { id: 'd', name: 'Dev', x: 26, y: 20 },
        ],
        links: [
            { source: 'a', target: 'b', strength: 0.9 },
            { source: 'b', target: 'c', strength: 0.3 },
            { source: 'c', target: 'd', strength: 0.6 },
            { source: 'd', target: 'a', strength: 0.2 },
        ],
    },
    marks: [
        plot.link({
            inset: 3,
            channels: { strokeWidth: { field: 'strength', scale: { range: [1, 7] } } },
            edits: [edit.network.rewire({ channels: ['source'] })],
        }),
        plot.node({
            size: 10,
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'] }) },
                y: { field: 'y' },
                text: { field: 'name' },
            },
        }),
    ],
});

describe('rewiring a link by its source handle', () => {
    it('re-points the source onto the node it is dropped on, adding no row and moving no node', async () => {
        const el = mount(weightedLinks());
        await tick();
        const before = el.getData();
        const handle = el.scene({ table: 'links', index: 0, channel: 'source' })[0];
        const cleo = el.scene({ table: 'nodes', index: 2 }).find((v) => v.type === 'circle').center;
        el.emit({ type: 'dragstart', node: handle, x: handle.center.x, y: handle.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: handle, x: cleo.x, y: cleo.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: handle, x: cleo.x, y: cleo.y, rawEvent: {} });
        const after = el.getData();
        expect(after.links).toEqual([{ source: 'c', target: 'b', strength: 0.9 }, ...before.links.slice(1)]);
        expect(after.nodes).toEqual(before.nodes);
    });
});

// The network types page's tree: one parent each, and no cycle.
const tree = () => ({
    width: 520, height: 300, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            nodes: {
                id: { type: 'categorical', key: true, open: true },
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
            },
            reports: { tree: true, fields: { manager: { type: 'parent' }, person: { type: 'child' } } },
        },
    },
    data: {
        nodes: [
            { id: 'ada', x: 50, y: 88 }, { id: 'bo', x: 25, y: 55 }, { id: 'cy', x: 75, y: 55 },
            { id: 'di', x: 12, y: 18 }, { id: 'ed', x: 38, y: 18 }, { id: 'fay', x: 75, y: 18 }, { id: 'gus', x: 92, y: 80 },
        ],
        reports: [
            { manager: 'ada', person: 'bo' }, { manager: 'ada', person: 'cy' },
            { manager: 'bo', person: 'di' }, { manager: 'bo', person: 'ed' }, { manager: 'cy', person: 'fay' },
        ],
    },
    marks: [
        plot.link({ inset: 3 }),
        plot.node({
            size: 10,
            edits: [edit.network.connect({ when: edit.when.shift })],
            channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'id' } },
        }),
    ],
});

describe('connect on a tree', () => {
    it('adds a child, and refuses a second parent and a cycle', async () => {
        const el = mount(tree());
        await tick();
        const ids = el.getData().nodes.map((d) => d.id);
        const connect = (a, b) => drag(
            el,
            el.scene({ table: 'nodes', index: ids.indexOf(a) }).find((v) => v.type === 'circle'),
            el.scene({ table: 'nodes', index: ids.indexOf(b) }).find((v) => v.type === 'circle').center,
            { shiftKey: true },
        );
        connect('cy', 'gus');
        connect('ada', 'fay');
        connect('fay', 'ada');
        const reports = el.getData().reports;
        expect(reports).toHaveLength(6);
        expect(reports[5]).toEqual({ manager: 'cy', person: 'gus' });
    });
});

// The drawing page's faces as nodes.
const faces = () => ({
    width: 540, height: 320, margins: { top: 24, right: 24, bottom: 24, left: 24 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            people: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    valence: { type: 'quantitative', domain: [-1, 1] },
                    arousal: { type: 'quantitative', domain: [-1, 1] },
                },
            },
            sways: { role: 'links', directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        people: [
            { id: 'ana', x: 16, y: 72, valence: 0.7, arousal: 0.3 },
            { id: 'ben', x: 50, y: 22, valence: -0.6, arousal: 0.5 },
            { id: 'cy', x: 84, y: 72, valence: 0.1, arousal: -0.4 },
        ],
        sways: [{ source: 'ana', target: 'ben' }, { source: 'ben', target: 'cy' }],
    },
    marks: [
        plot.link({ curve: 'bezier', edits: [edit.network.rewire()] }),
        plot.face({
            size: 34,
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                y: { field: 'y' },
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                eyeScale: { field: 'arousal' },
                ports: { value: { out: ['right', 'bottom'], in: ['left', 'top'] }, edit: edit.network.connect() },
            },
        }),
    ],
});

describe('faces as network nodes', () => {
    it('a drag from a face\'s port to another face adds a link, and a face still moves by its head', async () => {
        const el = mount(faces());
        await tick();
        const from = el.scene({ table: 'people', index: 2, channel: 'port', side: 'bottom' })[0];
        const ana = el.scene({ table: 'people', index: 0 }).find((v) => v.box && v.channel == null);
        el.emit({ type: 'dragstart', node: from, x: from.center.x, y: from.center.y, rawEvent: {} });
        el.emit({ type: 'drag', node: from, x: ana.center.x, y: ana.center.y, rawEvent: {} });
        el.emit({ type: 'dragend', node: from, x: ana.center.x, y: ana.center.y, rawEvent: {} });
        expect(el.getData().sways[2]).toEqual({ source: 'cy', target: 'ana' });
        await tick();
        // The left of the head, clear of the mouth's slide.
        const head = el.scene({ table: 'people', index: 0 }).find((v) => v.type === 'circle' && v.channel == null);
        const x0 = el.getData().people[0].x;
        const gx = head.center.x - 34 * 0.6;
        el.emit({ type: 'dragstart', x: gx, y: head.center.y, rawEvent: {} });
        el.emit({ type: 'drag', x: gx + 30, y: head.center.y, rawEvent: {} });
        el.emit({ type: 'dragend', x: gx + 30, y: head.center.y, rawEvent: {} });
        expect(el.getData().people[0].x).toBeGreaterThan(x0 + 3);
    });
});

// The ports page's pinned sides: an option, not a column.
const sides = () => ({
    width: 460, height: 320, margins: { top: 20, right: 20, bottom: 20, left: 20 }, axes: false, motion: false,
    schema: {
        structure: 'network',
        tables: {
            stages: {
                role: 'nodes',
                fields: {
                    id: { type: 'categorical', key: true, open: true },
                    label: { type: 'categorical', open: true },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                },
            },
            flows: { role: 'links', directed: true, fields: { source: { type: 'source' }, target: { type: 'target' } } },
        },
    },
    data: {
        stages: [
            { id: 'a', label: 'Collect', x: 22, y: 76 },
            { id: 'b', label: 'Score', x: 70, y: 76 },
            { id: 'c', label: 'Publish', x: 46, y: 22 },
        ],
        flows: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
    },
    marks: [
        plot.link({ curve: 'orthogonal', sourceSide: 'right', targetSide: 'left' }),
        plot.sticker({
            channels: {
                x: { field: 'x', edit: edit.move({ channels: ['x', 'y'], mode: 'relative' }) },
                y: { field: 'y' },
                text: { field: 'label' },
            },
        }),
    ],
});

describe('pinned sides', () => {
    it('moving a node past its neighbour writes nothing to the links table', async () => {
        const el = mount(sides());
        await tick();
        const before = el.getData();
        const box = el.scene({ table: 'stages', index: 0 }).find((v) => v.type === 'rect' && v.box);
        const b = el.scene({ table: 'stages', index: 1 }).find((v) => v.type === 'rect' && v.box);
        drag(el, box, { x: b.center.x + 120, y: b.center.y });
        const after = el.getData();
        expect(after.stages[0].x).toBeGreaterThan(before.stages[1].x);
        expect(after.flows).toEqual(before.flows);
    });
});

describe('a commit-gesture connect', () => {
    // The argument map with its connect answering only a control that names it.
    const commitOnly = () => {
        const spec = argumentMap();
        spec.marks[1] = plot.node({
            size: 11,
            edits: [edit.network.connect({ name: 'link', gesture: 'commit' })],
            channels: { x: { field: 'x' }, y: { field: 'y' } },
        });
        return spec;
    };

    it('makes no link from a pointer drag', async () => {
        const el = mount(commitOnly());
        await tick();
        const before = el.getData().supports;
        drag(el, dotOf(el, 1), dotOf(el, 2).center);
        expect(el.getData().supports).toEqual(before);
    });

    it('makes one from a control that names it', async () => {
        const el = mount(commitOnly());
        await tick();
        const before = el.getData().supports;
        const c = el.control('link', 1);
        c.begin();
        c.emit({ type: 'drag', ...dotOf(el, 2).center });
        c.end();
        expect(el.getData().supports).toEqual([...before, { source: 'c2', target: 'c3' }]);
    });
});
