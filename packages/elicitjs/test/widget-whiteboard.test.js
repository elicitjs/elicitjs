// @vitest-environment jsdom
// widgets.whiteboard: the rows it seeds, where it places notes, and its UI preset
// (a toolbar, port icons and a menu).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { widgets, ui, compile } from '../src/index.js';
import { mount, tick, wait, captureWarnings } from './helpers.js';

// The UI's frame throttle runs on timers: fake them, so a test waits no real time.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); });

const notes = [
    'Idea',
    { label: 'Risk', color: 'pink' },
    { label: 'Plan', kind: 'box', color: 'blue' },
    { label: 'Title', kind: 'text' },
];
const links = [{ source: 'idea', target: 'plan' }];

/** A whiteboard with its preset attached. */
async function board(o = { notes, links }) {
    const chart = mount(widgets.whiteboard(o));
    const attached = ui.attach(chart, widgets.whiteboard.ui(chart));
    await tick();
    return { chart, attached };
}
const notesOf = (chart) => chart.getData().notes;
const q = (chart, selector) => chart.dom().querySelector(selector);
const bodies = (chart) => chart.scene({ mark: 'note/body' });
/** Inner chart pixels -> the client point a DOM event carries (jsdom puts the chart at 0, 0). */
const client = (chart, p) => { const m = chart.metrics().margins; return { x: p.x + m.left, y: p.y + m.top }; };
const fire = (el, type, at, init = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, ...init }));
const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('widgets.whiteboard', () => {
    it('builds with its preset attached, and no warnings', async () => {
        const lines = await captureWarnings(async () => {
            const { chart } = await board();
            expect(q(chart, '[data-whiteboard="toolbar"]')).toBeTruthy();
        });
        expect(lines).toEqual([]);
    });

    it('seeds a row per note: a bare string is a yellow sticky, ids from the labels', () => {
        const spec = widgets.whiteboard({ notes: [...notes, 'Idea', { id: 'own', label: 'X', kind: 'nope', color: 'teal' }], links });
        expect(spec.data.notes.map(({ id, label, kind, color }) => ({ id, label, kind, color }))).toEqual([
            { id: 'idea', label: 'Idea', kind: 'sticky', color: 'yellow' },
            { id: 'risk', label: 'Risk', kind: 'sticky', color: 'pink' },
            { id: 'plan', label: 'Plan', kind: 'box', color: 'blue' },
            { id: 'title', label: 'Title', kind: 'text', color: 'yellow' },
            { id: 'idea-2', label: 'Idea', kind: 'sticky', color: 'yellow' },
            // An unknown kind or colour takes the default.
            { id: 'own', label: 'X', kind: 'sticky', color: 'yellow' },
        ]);
        expect(spec.data.links).toEqual([{ source: 'idea', target: 'plan', label: '' }]);
    });

    it('draws a colour through the fill scale: a sticky filled, a box framed, text with no box', async () => {
        const { chart } = await board();
        const fill = chart.scale('fill', { mark: 'note/body' });
        expect(fill.field).toBe('color');
        expect(fill.domain).toEqual(['yellow', 'orange', 'pink', 'violet', 'blue', 'green', 'grey']);
        const rects = [...chart.dom().querySelectorAll('svg rect.mark')];
        const body = (i) => rects.find((r) => +r.getAttribute('x') === bodies(chart)[i].box.x);
        expect(body(1).getAttribute('fill')).toBe(String(fill.encode('pink')));
        expect(body(3).getAttribute('fill-opacity')).toBe('0');
        // A box's face is the surface, inside a frame of its colour.
        expect(chart.scene({ mark: 'note/face' }).map((v) => v.index)).toEqual([2]);
        // A sticky is about 120 px square.
        expect(bodies(chart)[0].box.width).toBe(120);
        expect(bodies(chart)[0].box.height).toBe(120);
    });

    it('places a note with no position clear of the others, and keeps a given one', async () => {
        const many = ['a', 'b', 'c', 'd', 'e', { label: 'f', kind: 'box' }, { label: 'g', kind: 'text' }, { label: 'here', x: 50, y: 50 }];
        const { chart } = await board({ notes: many, links: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }] });
        const rows = notesOf(chart);
        for (const d of rows) expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
        expect([rows[7].x, rows[7].y]).toEqual([50, 50]);
        const boxes = bodies(chart).map((v) => v.box);
        const m = chart.metrics();
        for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i];
            expect(b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= m.innerWidth + 0.5 && b.y + b.height <= m.innerHeight + 0.5).toBe(true);
            for (let j = i + 1; j < boxes.length; j++) expect(overlap(b, boxes[j])).toBe(false);
        }
    });

    it('puts a note under the note it links to, and the unlinked ones after', async () => {
        const { chart } = await board({
            notes: [{ id: 'theme', label: 'Theme', kind: 'box' }, 'One', 'Two', 'Alone'],
            links: [{ source: 'one', target: 'theme' }, { source: 'two', target: 'theme' }],
        });
        const box = (id) => bodies(chart).find((v) => v.datum.id === id).box;
        const theme = box('theme'), one = box('one'), two = box('two'), alone = box('alone');
        // The box on top, its two stickies side by side under it.
        expect(one.y).toBeGreaterThan(theme.y + theme.height);
        expect(two.y).toBeCloseTo(one.y, 5);
        expect(theme.x + theme.width / 2).toBeCloseTo((one.x + two.x + two.width) / 2, 0);
        // The unlinked note after the cluster.
        expect(alone.x >= two.x + two.width || alone.y >= one.y + one.height).toBe(true);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'whiteboard', question: 'Q', notes, links } });
        expect(spec.data.notes).toHaveLength(4);
        expect(spec.data.links).toHaveLength(1);
    });
});

describe('widgets.whiteboard edits', () => {
    it('connects two notes from a port, from any kind of note', async () => {
        const { chart } = await board();
        // From the box to the sticky "Risk".
        const port = chart.scene({ table: 'notes', index: 2, channel: 'port' })[0];
        const c = chart.control('link', { index: 2, channel: 'port', side: port.side });
        c.begin();
        c.emit({ type: 'drag', ...bodies(chart)[1].center });
        c.end();
        await tick();
        expect(chart.getData().links).toEqual([
            { source: 'idea', target: 'plan', label: '' },
            { source: 'plan', target: 'risk', label: '' },
        ]);
    });

    it('removes a link and a note, and a note takes its links with it', async () => {
        const { chart } = await board();
        chart.control('removeNote', 0).fire();
        await tick();
        expect(notesOf(chart).map((d) => d.id)).toEqual(['risk', 'plan', 'title']);
        expect(chart.getData().links).toEqual([]);
        chart.undo();
        await tick();
        chart.control('unlink', 0).fire();
        await tick();
        expect(chart.getData().links).toEqual([]);
        expect(notesOf(chart)).toHaveLength(4);
    });

    it('a click selects a note and shift adds to it', async () => {
        const { chart } = await board();
        chart.emit({ type: 'click', ...bodies(chart)[0].center });
        chart.emit({ type: 'click', ...bodies(chart)[1].center, rawEvent: { shiftKey: true } });
        await tick();
        expect(chart.getSelectionAll()).toEqual([0, 1]);
    });
});

describe('widgets.whiteboard toolbar', () => {
    it('renders its buttons and swatches in the UI layer, the current colour pressed', async () => {
        const { chart } = await board();
        const bar = q(chart, '.elicit-ui [data-whiteboard="toolbar"]');
        const labels = [...bar.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
        expect(labels).toEqual([
            'Add a sticky', 'Add a box', 'Add text',
            'Yellow', 'Orange', 'Pink', 'Violet', 'Blue', 'Green', 'Grey',
            'Remove the selected notes', 'Tidy up',
        ]);
        expect([...bar.querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.color)).toEqual(['yellow']);
        // Nothing is selected, so there is nothing to remove.
        expect(q(chart, '[data-remove]').hidden).toBe(true);
    });

    it('adds a sticky in the current colour at a free spot, as one undo step, and selects it', async () => {
        const { chart } = await board();
        q(chart, '[data-color="green"]').click();
        q(chart, '[data-add="sticky"]').click();
        await tick();
        const rows = notesOf(chart);
        expect(rows).toHaveLength(5);
        expect(rows[4]).toMatchObject({ kind: 'sticky', color: 'green' });
        expect(chart.getSelectionAll()).toEqual([4]);
        const boxes = bodies(chart).map((v) => v.box);
        for (const b of boxes.slice(0, 4)) expect(overlap(b, boxes[4])).toBe(false);
        expect(q(chart, '[data-remove]').hidden).toBe(false);
        chart.undo();
        await tick();
        expect(notesOf(chart)).toHaveLength(4);
    });

    it('adds a box and text', async () => {
        const { chart } = await board();
        q(chart, '[data-add="box"]').click();
        q(chart, '[data-add="text"]').click();
        await tick();
        expect(notesOf(chart).slice(4).map((d) => [d.kind, d.label])).toEqual([['box', ''], ['text', 'Text']]);
    });

    it('a swatch recolours the selected notes, and selecting a note shows its colour', async () => {
        const { chart } = await board();
        chart.select([0, 2]);
        await tick();
        // The first selected note's colour is the current one.
        expect(q(chart, '[aria-pressed="true"]').dataset.color).toBe('yellow');
        q(chart, '[data-color="violet"]').click();
        await tick();
        expect(notesOf(chart).map((d) => d.color)).toEqual(['violet', 'pink', 'violet', 'yellow']);
        expect(q(chart, '[aria-pressed="true"]').dataset.color).toBe('violet');
        chart.undo();
        await tick();
        expect(notesOf(chart).map((d) => d.color)).toEqual(['yellow', 'pink', 'blue', 'yellow']);
    });

    it('removes the selected notes', async () => {
        const { chart } = await board();
        chart.select([1, 3]);
        await tick();
        q(chart, '[data-remove]').click();
        await tick();
        expect(notesOf(chart).map((d) => d.id)).toEqual(['idea', 'plan']);
        expect(chart.getSelectionAll()).toEqual([]);
        chart.undo();
        await tick();
        expect(notesOf(chart)).toHaveLength(4);
    });

    it('a click on the empty board clears the selection', async () => {
        const { chart } = await board();
        chart.select(0);
        await tick();
        const free = { x: 2, y: chart.metrics().innerHeight - 2 };
        expect(chart.hit(free, { reach: 4 })).toBe(null);
        fire(chart.dom().querySelector('svg'), 'click', client(chart, free));
        expect(chart.getSelectionAll()).toEqual([]);
    });

    it('tidy up places every note again, as one undo step', async () => {
        const { chart } = await board();
        const placed = notesOf(chart).map((d) => [d.x, d.y]);
        // Drag a note away, then tidy: the layout places all of them together.
        chart.set('x', 2, { index: 0, table: 'notes' });
        await tick();
        q(chart, '[data-tidy]').click();
        await tick();
        // The layout of the same notes and links: where they started.
        expect(notesOf(chart).map((d) => [d.x, d.y])).toEqual(placed);
        chart.undo();
        await tick();
        expect(notesOf(chart)[0].x).toBe(2);
        expect(notesOf(chart).slice(1).map((d) => [d.x, d.y])).toEqual(placed.slice(1));
    });

    it('detach takes the toolbar away', async () => {
        const { chart, attached } = await board();
        attached.detach();
        expect(q(chart, '[data-whiteboard]')).toBe(null);
        // And its click no longer clears the selection.
        chart.select(0);
        fire(chart.dom().querySelector('svg'), 'click', client(chart, { x: 2, y: chart.metrics().innerHeight - 2 }));
        expect(chart.getSelectionAll()).toEqual([0]);
    });
});

describe('widgets.whiteboard menus and port icons', () => {
    const items = (chart) => [...chart.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')].map((r) => r.textContent);

    it('offers to add on the board, and the colours and Remove on a note', async () => {
        const { chart } = await board();
        fire(chart.dom(), 'contextmenu', client(chart, { x: 2, y: chart.metrics().innerHeight - 2 }));
        expect(items(chart)).toEqual(['Add a sticky', 'Add a box', 'Add text']);
        document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
        fire(chart.dom(), 'contextmenu', client(chart, bodies(chart)[1].center));
        expect(items(chart)).toEqual(['yellow', 'orange', 'pink', 'violet', 'blue', 'green', 'grey', 'Remove note']);
        const rows = [...chart.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')];
        expect(rows[2].getAttribute('aria-checked')).toBe('true');
        expect(rows[0].querySelector('.elicit-ui-swatch')).toBeTruthy();
        rows[5].click();
        expect(notesOf(chart)[1].color).toBe('green');
    });

    it('text takes no colour', async () => {
        const { chart } = await board();
        fire(chart.dom(), 'contextmenu', client(chart, bodies(chart)[3].center));
        expect(items(chart)).toEqual(['Remove note']);
    });

    it('adds from the menu at the pointer, in the current colour', async () => {
        const { chart } = await board();
        q(chart, '[data-color="orange"]').click();
        const at = { x: 70, y: chart.metrics().innerHeight - 70 };
        expect(chart.hit(at, { reach: 4 })).toBe(null);
        fire(chart.dom(), 'contextmenu', client(chart, at));
        [...chart.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')][0].click();
        await tick();
        expect(notesOf(chart)[4]).toMatchObject({ kind: 'sticky', color: 'orange' });
        const made = bodies(chart)[4].center;
        expect(Math.abs(made.x - at.x) < 1 && Math.abs(made.y - at.y) < 1).toBe(true);
    });

    it('"+" at a box\'s port adds a linked note in its colour', async () => {
        const { chart } = await board();
        const port = chart.scene({ table: 'notes', index: 2, channel: 'port', side: 'bottom' })[0];
        fire(chart.dom(), 'pointermove', client(chart, port.center));
        await wait(40);
        const plus = [...chart.dom().querySelectorAll('.elicit-ui-button')].find((b) => b.getAttribute('aria-label') === 'Add a linked node');
        expect(plus).toBeTruthy();
        plus.click();
        await tick();
        const rows = notesOf(chart);
        expect(rows).toHaveLength(5);
        expect(rows[4].color).toBe('blue');
        expect(chart.getData().links.at(-1)).toMatchObject({ source: 'plan', target: rows[4].id });
    });
});
