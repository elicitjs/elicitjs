// @vitest-environment jsdom
// The SVG renderer writes an attribute, a style or a label's text only when it
// differs from what the node has, so a redraw touches the nodes that changed.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit } from '../src/index.ts';
import { sceneOrder } from '../src/renderers/d3-renderer/dom.ts';
import { tick, attach } from './helpers.js';

async function mount(spec) {
    const el = Elicit({ width: 300, height: 200, motion: false, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The DOM changes one call makes under the chart. */
async function changes(el, act) {
    const seen = [];
    const mo = new MutationObserver((list) => seen.push(...list));
    mo.observe(el.dom(), { subtree: true, attributes: true, childList: true, characterData: true });
    act();
    await tick();
    seen.push(...mo.takeRecords());
    mo.disconnect();
    return seen;
}
const schema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } };

describe('a redraw writes only what changed', () => {
    it('the same rows again change nothing in the DOM', async () => {
        const data = [{ x: 2, y: 5 }, { x: 8, y: 5 }, { x: 5, y: 2 }];
        const el = await mount({
            schema, data,
            marks: [
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.move({ channels: ['x', 'y'] })] }),
                plot.text({ text: 'a label', channels: { x: { field: 'x' }, y: { field: 'y' } } }),
            ],
        });
        const seen = await changes(el, () => el.setData(data.map((d) => ({ ...d }))));
        expect(seen).toEqual([]);
    });

    it('one moved row changes its own node', async () => {
        const el = await mount({
            axes: false, schema, data: [{ x: 2, y: 5 }, { x: 8, y: 5 }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        const [a, b] = el.dom().querySelectorAll('circle.mark');
        const cx = b.getAttribute('cx');
        const seen = await changes(el, () => el.setData([{ x: 2, y: 5 }, { x: 6, y: 5 }]));
        expect(seen.length).toBeGreaterThan(0);
        expect(seen.every((m) => m.target === b)).toBe(true);
        expect(seen.map((m) => m.attributeName)).toEqual(['cx']);
        expect(b.getAttribute('cx')).not.toBe(cx);
        expect(a.isConnected).toBe(true);
    });

    it('an attribute that goes away is removed, and comes back', async () => {
        const at = (angle) => [{ x: 5, y: 5, a: angle }];
        const el = await mount({
            axes: false, schema: { ...schema, a: { type: 'quantitative', domain: [0, 360] } }, data: at(30),
            marks: [plot.rect({ width: 40, height: 20, channels: { x: { field: 'x' }, y: { field: 'y' }, angle: { field: 'a', scale: null } } })],
        });
        const rect = el.dom().querySelector('rect.mark');
        expect(rect.getAttribute('transform')).toMatch(/^rotate\(/);
        el.setData(at(0));
        await tick();
        expect(rect.hasAttribute('transform')).toBe(false);
        el.setData(at(45));
        await tick();
        expect(rect.getAttribute('transform')).toMatch(/^rotate\(-45 /);
    });

    it('an effect style goes on with the state and comes off with it', async () => {
        const el = await mount({
            axes: false, schema, data: [{ x: 2, y: 5 }, { x: 8, y: 5 }],
            effects: { selected: { fill: 'red', outline: false } },
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.select()] })],
        });
        const [a, b] = el.dom().querySelectorAll('circle.mark');
        const key = (node) => node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        key(b);
        await tick();
        expect(b.style.getPropertyValue('fill')).toBe('red');
        expect(a.style.getPropertyValue('fill')).toBe('');
        // Another row takes the selection: the style moves with it.
        key(a);
        await tick();
        expect(a.style.getPropertyValue('fill')).toBe('red');
        expect(b.style.getPropertyValue('fill')).toBe('');
        key(a);
        await tick();
        expect(el.getSelection()).toBe(null);
        expect(a.style.getPropertyValue('fill')).toBe('');
    });

    it('a label keeps its text node until the text changes, wrapped or not', async () => {
        const rows = (label) => [{ x: 5, y: 5, label }];
        const el = await mount({
            axes: false, schema: { ...schema, label: { type: 'categorical', open: true } }, data: rows('one'),
            marks: [plot.text({ wrap: 60, channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' } } })],
        });
        const text = el.dom().querySelector('text.mark');
        const node = text.firstChild;
        el.setData(rows('one'));
        await tick();
        expect(text.firstChild).toBe(node);
        // Wrapped: tspans, kept across a redraw.
        el.setData(rows('a much longer label that wraps over lines'));
        await tick();
        const spans = [...text.querySelectorAll('tspan')];
        expect(spans.length).toBeGreaterThan(1);
        expect(text.textContent).toBe(spans.map((s) => s.textContent).join(''));
        el.setData(rows('a much longer label that wraps over lines'));
        await tick();
        expect([...text.querySelectorAll('tspan')]).toEqual(spans);
        // And back to one line: the tspans go.
        el.setData(rows('two'));
        await tick();
        expect(text.querySelector('tspan')).toBe(null);
        expect(text.textContent).toBe('two');
    });
});

describe('putting a layer in scene order', () => {
    /** A layer drawn in one order, and the moves it takes to reach another. */
    const reorder = (drawn, wanted) => {
        const nodes = Object.fromEntries([...new Set([...drawn, ...wanted])].map((k) => [k, { k }]));
        const layer = document.createElement('div');
        for (const k of drawn) layer.appendChild(Object.assign(document.createElement('i'), { __data__: nodes[k] }));
        let moves = 0;
        const insert = layer.insertBefore.bind(layer);
        layer.insertBefore = (el, next) => { moves++; return insert(el, next); };
        const moved = sceneOrder([...layer.children], [...wanted].map((k) => nodes[k]));
        return { order: [...layer.children].map((el) => el.__data__.k).join(''), moves, moved };
    };

    it('moves nothing when it is in order, or when the scene has more nodes', () => {
        expect(reorder('abcd', 'abcd')).toEqual({ order: 'abcd', moves: 0, moved: false });
        expect(reorder('abd', 'abcd')).toEqual({ order: 'abd', moves: 0, moved: false });
    });

    it('moves only what is out of place', () => {
        expect(reorder('abcdef', 'acdefb')).toEqual({ order: 'acdefb', moves: 1, moved: true });
        expect(reorder('abcdef', 'fabcde')).toEqual({ order: 'fabcde', moves: 1, moved: true });
        expect(reorder('abcd', 'dcba')).toEqual({ order: 'dcba', moves: 3, moved: true });
    });
});
