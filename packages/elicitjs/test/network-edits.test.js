// @vitest-environment jsdom
// The network edits on a link: reverse keeps to what the links table allows, and rewire's end guard.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

const frame = { width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false, motion: false };

// Identity scales: a row's x and y are its pixel centre, in a 60 x 30 box.
const networkSchema = (facts = { directed: true }) => ({
    structure: 'network',
    tables: {
        nodes: { id: { type: 'categorical', key: true, open: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        links: { ...facts, fields: { source: { type: 'source' }, target: { type: 'target' } } },
    },
});
const boxMark = () => plot.rect({
    id: 'nodes',
    channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60, scale: null }, height: { value: 30, scale: null } },
});
const pairs = (list) => list.map(([source, target]) => ({ source, target }));

describe('edit.network.reverse', () => {
    const chart = (facts, links) => mount({
        ...frame, schema: networkSchema(facts),
        data: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 100 }], links },
        marks: [plot.link({ id: 'links', edits: [edit.network.reverse({ name: 'rev' })] }), boxMark()],
    });

    it('does not double a link that already runs the other way', async () => {
        const links = pairs([['a', 'b'], ['b', 'a']]);
        const el = chart({ directed: true }, links);
        await tick();
        el.control('rev', 0).fire();
        expect(el.getData().links).toEqual(links);
    });

    it('still reverses a lone link, and a doubled one where the table allows it', async () => {
        const lone = chart({ directed: true }, pairs([['a', 'b']]));
        await tick();
        lone.control('rev', 0).fire();
        expect(lone.getData().links).toEqual(pairs([['b', 'a']]));
        const multi = chart({ directed: true, multi: true }, pairs([['a', 'b'], ['b', 'a']]));
        await tick();
        multi.control('rev', 0).fire();
        expect(multi.getData().links).toEqual(pairs([['b', 'a'], ['b', 'a']]));
    });
});

describe('edit.network.rewire keeps its own guard under a caller\'s `when`', () => {
    const yes = () => true;
    const body = { node: { channel: 'body' }, pointer: { x: 0, y: 0 }, marks: [] };
    it('network.rewire: the end-handle guard is `grabs`, which a `when` cannot widen', () => {
        const e = edit.network.rewire({ when: yes });
        expect(e.when(body)).toBe(true);
        expect(e.grabs(body.node)).toBe(false);
        expect(e.grabs({ channel: 'source' })).toBe(true);
    });
});
