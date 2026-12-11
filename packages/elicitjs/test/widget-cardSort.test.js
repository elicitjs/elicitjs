// @vitest-environment jsdom
// widgets.cardSort: cards start in the pile, nest into categories, and an open
// sort's preset adds and removes categories.
import { describe, it, expect } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const cards = ['Home', 'Pricing', 'Plans and billing', 'Contact us', 'Help centre', 'Blog', 'About us', 'Careers', 'Sign in', 'Shipping and returns'];
const categories = ['Company', 'Support', 'Account'];

const rowsOf = (chart) => chart.getData();
const parentOf = (chart, id) => rowsOf(chart).nesting.find((l) => l.child === id)?.parent;
// A row's box in inner pixels, read from its data: the drawing may still be
// easing to it.
const boxOf = (chart, mark, id) => {
    const d = rowsOf(chart).nodes.find((r) => r.id === id);
    const { innerWidth, innerHeight } = chart.metrics();
    const cx = (d.x / 100) * innerWidth, cy = (1 - d.y / 100) * innerHeight;
    return { x: cx - d.w / 2, y: cy - d.h / 2, width: d.w, height: d.h };
};
const menuRows = (chart) => [...chart.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')];
const fire = (el, type, at) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }));
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Drag a card's box to a point, as the pointer would. */
const dragTo = async (chart, id, to) => {
    const b = boxOf(chart, 'card/box', id);
    const from = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    chart.emit({ type: 'dragstart', x: from.x, y: from.y });
    chart.emit({ type: 'drag', x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    chart.emit({ type: 'drag', x: to.x, y: to.y });
    chart.emit({ type: 'dragend', x: to.x, y: to.y });
    // Past the eased motion, so the next press meets the drawing where the data is.
    await wait(260);
};

describe('widgets.cardSort', () => {
    for (const open of [true, false]) {
        it(`builds ${open ? 'an open' : 'a closed'} sort with its preset and no warnings`, async () => {
            const lines = await captureWarnings(async () => {
                const chart = mount(widgets.cardSort({ question: 'Where would you look for each page?', cards, categories, open }));
                const parts = widgets.cardSort.ui(chart);
                expect(parts.map((p) => p.type)).toEqual(open ? ['actions', 'contextMenu'] : []);
                ui.attach(chart, parts);
                await tick();
                const { nodes } = rowsOf(chart);
                expect(nodes.filter((d) => d.kind === 'pile')).toHaveLength(1);
                expect(nodes.filter((d) => d.kind === 'category').map((d) => d.label)).toEqual(categories);
                expect(nodes.filter((d) => d.kind === 'card')).toHaveLength(cards.length);
            });
            expect(lines).toEqual([]);
        });
    }

    it('starts every card in the pile', async () => {
        const chart = mount(widgets.cardSort({ cards, categories }));
        await tick();
        const { nodes, nesting } = rowsOf(chart);
        expect(nesting).toHaveLength(cards.length);
        expect(nesting.every((l) => l.parent === 'unsorted')).toBe(true);
        expect(nesting[1]).toEqual({ child: 'pricing', parent: 'unsorted' });
        expect(nodes.find((d) => d.id === 'unsorted')).toMatchObject({ kind: 'pile', label: 'Unsorted' });
    });

    it('lays the pile and the categories out with nothing overlapping', async () => {
        const many = Array.from({ length: 20 }, (_, i) => `Card number ${i + 1}`);
        const cats = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.cardSort({ cards: many, categories: cats }));
            await tick();
            const boxes = [
                ...chart.scene({ mark: 'pile/box' }),
                ...chart.scene({ mark: 'category/box' }),
            ].map((v) => v.box);
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false);
            }
            const cardBoxes = chart.scene({ mark: 'card/box' }).map((v) => v.box);
            for (let i = 0; i < cardBoxes.length; i++) {
                for (let j = i + 1; j < cardBoxes.length; j++) expect(overlap(cardBoxes[i], cardBoxes[j])).toBe(false);
            }
            const { innerWidth, innerHeight } = chart.metrics();
            for (const b of [...boxes, ...cardBoxes]) {
                expect(b.x).toBeGreaterThanOrEqual(-0.5);
                expect(b.x + b.width).toBeLessThanOrEqual(innerWidth + 0.5);
                expect(b.y + b.height).toBeLessThanOrEqual(innerHeight + 0.5);
            }
        });
        expect(lines).toEqual([]);
    });

    it('nests a card dropped on a category, and unsorts it dropped on the pile', async () => {
        const chart = mount(widgets.cardSort({ cards, categories }));
        await tick();
        const support = boxOf(chart, 'category/box', 'support');
        await dragTo(chart, 'help-centre', { x: support.x + support.width / 2, y: support.y + support.height / 2 });
        expect(parentOf(chart, 'help-centre')).toBe('support');
        // The category grew round its card.
        const card = boxOf(chart, 'card/box', 'help-centre');
        const grown = boxOf(chart, 'category/box', 'support');
        expect(card.y).toBeGreaterThan(grown.y);
        expect(card.y + card.height).toBeLessThanOrEqual(grown.y + grown.height);

        const pile = boxOf(chart, 'pile/box', 'unsorted');
        await dragTo(chart, 'help-centre', { x: pile.x + pile.width / 2, y: pile.y + pile.height - 10 });
        expect(parentOf(chart, 'help-centre')).toBe('unsorted');
    });

    it('keeps a card dropped on the board where it was, quietly', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.cardSort({ cards, categories }));
            await tick();
            const { innerWidth, innerHeight } = chart.metrics();
            await dragTo(chart, 'blog', { x: innerWidth - 4, y: innerHeight - 4 });
            expect(parentOf(chart, 'blog')).toBe('unsorted');
            expect(rowsOf(chart).nodes.filter((d) => d.kind === 'card')).toHaveLength(cards.length);
        });
        expect(lines).toEqual([]);
    });

    it('offers no category edits in a closed sort', async () => {
        const chart = mount(widgets.cardSort({ cards, categories, open: false }));
        await tick();
        const names = chart.edits().map((e) => e.name).filter(Boolean);
        expect(names).not.toContain('addCategory');
        expect(names).not.toContain('removeCategory');
        expect(names).not.toContain('renameCategory');
        expect(chart.edits({ mark: 'category/box' })).toEqual([]);
        expect(widgets.cardSort.ui(chart)).toEqual([]);
    });

    it('adds a category from the menu on the board in an open sort', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.cardSort({ cards, categories }));
            ui.attach(chart, widgets.cardSort.ui(chart));
            await tick();
            const { innerWidth, innerHeight, margins } = chart.metrics();
            fire(chart.dom(), 'contextmenu', { x: innerWidth - 20 + margins.left, y: innerHeight - 20 + margins.top });
            const entries = menuRows(chart);
            expect(entries.map((r) => r.textContent)).toEqual(['Add a category']);
            entries[0].click();
            await tick();
            const cats = rowsOf(chart).nodes.filter((d) => d.kind === 'category');
            expect(cats.map((d) => d.label)).toEqual([...categories, 'New category']);
            // The new one sits clear of the others.
            const boxes = chart.scene({ mark: 'category/box' }).map((v) => v.box);
            for (const b of boxes.slice(0, -1)) expect(overlap(b, boxes[boxes.length - 1])).toBe(false);
        });
        expect(lines).toEqual([]);
    });

    it('starts an open sort with no categories with one empty category', () => {
        const spec = widgets.cardSort({ cards });
        expect(spec.data.nodes.filter((d) => d.kind === 'category').map((d) => d.label)).toEqual(['New category']);
        expect(widgets.cardSort({ cards, open: false }).data.nodes.filter((d) => d.kind === 'category')).toEqual([]);
    });

    it('removes a category from the preset and returns its cards to the pile, as one step', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.cardSort({ cards, categories }));
            ui.attach(chart, widgets.cardSort.ui(chart));
            await tick();
            const support = boxOf(chart, 'category/box', 'support');
            await dragTo(chart, 'help-centre', { x: support.x + support.width / 2, y: support.y + support.height / 2 });
            expect(parentOf(chart, 'help-centre')).toBe('support');

            // Right-click the category: its menu has Remove category.
            const { margins } = chart.metrics();
            const at = boxOf(chart, 'category/box', 'support');
            fire(chart.dom(), 'contextmenu', { x: at.x + at.width - 12 + margins.left, y: at.y + 10 + margins.top });
            const entries = menuRows(chart);
            expect(entries.map((r) => r.textContent)).toEqual(['Remove category']);
            entries[0].click();
            await tick();
            const { nodes } = rowsOf(chart);
            expect(nodes.filter((d) => d.kind === 'category').map((d) => d.id)).toEqual(['company', 'account']);
            expect(nodes.filter((d) => d.kind === 'card')).toHaveLength(cards.length);
            expect(parentOf(chart, 'help-centre')).toBe('unsorted');
            // One undo brings the category and its card back.
            chart.undo();
            await tick();
            expect(parentOf(chart, 'help-centre')).toBe('support');
        });
        expect(lines).toEqual([]);
    });

    it('refuses to remove a category that still holds cards outside the preset', async () => {
        const chart = mount(widgets.cardSort({ cards, categories }));
        await tick();
        const support = boxOf(chart, 'category/box', 'support');
        await dragTo(chart, 'help-centre', { x: support.x + support.width / 2, y: support.y + support.height / 2 });
        const index = rowsOf(chart).nodes.findIndex((d) => d.id === 'support');
        chart.control('removeCategory', index).fire();
        await tick();
        expect(rowsOf(chart).nodes.filter((d) => d.kind === 'card')).toHaveLength(cards.length);
        expect(parentOf(chart, 'help-centre')).toBe('support');
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'cardSort', cards, categories, open: false } });
        expect(spec.data.nodes).toHaveLength(1 + categories.length + cards.length);
        expect(spec.data.nesting).toHaveLength(cards.length);
    });
});
