// @vitest-environment jsdom
// widgets.causalMap: factors joined by + and - links, placed by their links, and
// the edits its UI preset fires.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { widgets, ui, compile } from '../src/index.ts';
import { mount, tick, wait, captureWarnings } from './helpers.js';

const factors = ['Births', 'Population', 'Deaths', { id: 'food', label: 'Food per person' }];
const links = [
    { source: 'births', target: 'population' },
    { source: 'population', target: 'births' },
    { source: 'population', target: 'deaths' },
    { source: 'deaths', target: 'population', sign: '-' },
    { source: 'population', target: 'food', sign: '-', label: 'shares' },
];

/** The middle of a factor's box, in inner px. */
const centreOf = (chart, id) => {
    const index = chart.getData().factors.findIndex((d) => d.id === id);
    return chart.scene({ mark: 'factor', index }).find((v) => v.type === 'rect').center;
};

describe('widgets.causalMap', () => {
    it('builds with its preset and no warnings, seeding + where no sign is given', async () => {
        const lines = await captureWarnings(async () => {
            const chart = mount(widgets.causalMap({ question: 'What drives what?', factors, links }));
            ui.attach(chart, widgets.causalMap.ui(chart), { motion: true });
            await tick();
            const data = chart.getData();
            expect(data.factors.map((d) => [d.id, d.label])).toEqual([
                ['births', 'Births'], ['population', 'Population'], ['deaths', 'Deaths'], ['food', 'Food per person'],
            ]);
            expect(data.links.map((l) => l.sign)).toEqual(['+', '+', '+', '-', '-']);
            expect(data.links[0]).toEqual({ source: 'births', target: 'population', sign: '+', label: '' });
            expect(data.links[4].label).toBe('shares');
        });
        expect(lines).toEqual([]);
    });

    it('places every factor apart, and draws each sign in its own colour', async () => {
        const chart = mount(widgets.causalMap({ factors, links }));
        await tick();
        for (const d of chart.getData().factors) expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
        const boxes = chart.scene({ mark: 'factor' }).filter((v) => v.type === 'rect').map((v) => v.box);
        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i], b = boxes[j];
                const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
                expect(overlap).toBe(false);
            }
        }
        const plus = chart.scale('stroke', { mark: 'link' }).encode('+');
        const minus = chart.scale('stroke', { mark: 'link' }).encode('-');
        expect(plus).not.toBe(minus);
        // A disc by each head: a bar for -, a bar and an upright for +.
        const svg = chart.dom().querySelector('svg');
        const discs = [...svg.querySelectorAll('circle')].filter((c) => c.getAttribute('r') === '7');
        expect(discs).toHaveLength(links.length);
    });

    it('keeps the positions it is given', async () => {
        const placed = [{ label: 'A', x: 20, y: 80 }, { label: 'B', x: 80, y: 20 }];
        const chart = mount(widgets.causalMap({ factors: placed, links: [{ source: 'a', target: 'b' }] }));
        await tick();
        expect(chart.getData().factors.map((d) => [d.x, d.y])).toEqual([[20, 80], [80, 20]]);
    });

    it('connects two factors from a port, as a + link', async () => {
        const chart = mount(widgets.causalMap({ factors, links }));
        await tick();
        const c = chart.control('link', { index: 2, channel: 'port', side: 'right' });
        c.begin();
        c.emit({ type: 'drag', ...centreOf(chart, 'food') });
        c.end();
        const added = chart.getData().links[links.length];
        expect(added).toMatchObject({ source: 'deaths', target: 'food', sign: '+' });
    });

    it('sets and flips a sign, reverses a link and removes it', async () => {
        const chart = mount(widgets.causalMap({ factors, links }));
        await tick();
        chart.control('sign', 0).set('-');
        expect(chart.getData().links[0].sign).toBe('-');
        chart.control('sign', 0).set('+');
        expect(chart.getData().links[0].sign).toBe('+');

        chart.control('reverse', 4).fire();
        expect(chart.getData().links[4]).toMatchObject({ source: 'food', target: 'population', sign: '-', label: 'shares' });

        chart.control('unlink', 4).fire();
        expect(chart.getData().links).toHaveLength(4);
        expect(chart.getData().links.some((l) => l.label === 'shares')).toBe(false);
    });

    it('adds a factor and removes one, with its links', async () => {
        const chart = mount(widgets.causalMap({ factors, links }));
        await tick();
        chart.control('addFactor').emit({ type: 'commit', x: 40, y: 40 });
        await tick();
        const rows = chart.getData().factors;
        expect(rows).toHaveLength(5);
        expect(rows[4].label).toBe('New factor');

        chart.control('removeFactor', 3).fire();
        await tick();
        const data = chart.getData();
        expect(data.factors.map((d) => d.id)).not.toContain('food');
        expect(data.links.some((l) => l.source === 'food' || l.target === 'food')).toBe(false);
    });

    it('compiles from JSON', () => {
        const spec = compile({ widget: { type: 'causalMap', question: 'Q', factors, links } });
        expect(spec.data.factors).toHaveLength(4);
        expect(spec.data.links.map((l) => l.sign)).toEqual(['+', '+', '+', '-', '-']);
    });
});

describe('widgets.causalMap: the Add a factor button', () => {
    it('adds a factor clear of the others, selects it, and works on an empty map', async () => {
        for (const given of [{ factors, links }, {}]) {
            const chart = mount(widgets.causalMap(given));
            await tick();
            ui.attach(chart, widgets.causalMap.ui(chart));
            await tick();
            const button = chart.dom().querySelector('[data-add-bar] [data-add="addFactor"]');
            expect(button.textContent).toBe('Add a factor');
            const before = chart.getData().factors.length;
            button.click();
            await tick();
            const rows = chart.getData().factors;
            expect(rows).toHaveLength(before + 1);
            expect(rows[before].label).toBe('New factor');
            expect(chart.getSelection()).toBe(before);
            // Its box overlaps no other factor's box.
            const boxes = rows.map((_, i) => chart.scene({ mark: 'factor', index: i }).find((v) => v.type === 'rect').box);
            const fresh = boxes[before];
            for (const b of boxes.slice(0, before)) {
                const apart = fresh.x >= b.x + b.width || b.x >= fresh.x + fresh.width || fresh.y >= b.y + b.height || b.y >= fresh.y + fresh.height;
                expect(apart).toBe(true);
            }
            // One undo takes it back.
            chart.undo();
            expect(chart.getData().factors).toHaveLength(before);
        }
    });
});

describe('widgets.causalMap: the icons on a link', () => {
    // The UI's linger and frame throttle run on timers: fake them.
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); });
    afterEach(() => { vi.useRealTimers(); });

    const draw = async () => {
        const chart = mount(widgets.causalMap({ factors, links }));
        await tick();
        ui.attach(chart, widgets.causalMap.ui(chart));
        return chart;
    };
    const near = async (chart, index) => {
        const line = chart.scene({ mark: 'link', index }).find((v) => v.type === 'path' && !v.channel);
        const c = chart.toClient(line.center);
        chart.dom().dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: c.x, clientY: c.y }));
        await wait(40);
    };
    // The link's icons: the Add bar under the map always shows, so it is left out.
    const shown = (chart) => [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]):not([data-add-bar]) .elicit-ui-button')];
    const names = (chart) => shown(chart).map((b) => b.getAttribute('aria-label'));

    it('offers reverse, a factor in between, remove and the sign flip', async () => {
        const chart = await draw();
        await near(chart, 4);
        expect(names(chart)).toEqual(['Reverse link', 'Add a node in between', 'Remove link', 'Make it +']);
        shown(chart).find((b) => b.getAttribute('aria-label') === 'Make it +').click();
        expect(chart.getData().links[4].sign).toBe('+');
    });

    it('offers no reverse on a link whose opposite is there', async () => {
        const chart = await draw();
        // births -> population, and population -> births.
        await near(chart, 0);
        expect(names(chart)).toEqual(['Add a node in between', 'Remove link', 'Make it −']);
    });
});
