// @vitest-environment jsdom
// Theme tokens and axis styling reach the SVG: the renderer writes what the theme
// resolved onto each node, and a theme is paint only, so a drag still edits.
import { describe, it, expect } from 'vitest';
import { plot, edit, themes } from '../src/index.js';
import { mount, tick } from './helpers.js';

// The /theming examples: four bars on a 440 x 240 chart.
const cats = { cat: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] }, n: { type: 'quantitative', domain: [0, 60] } };
const rows = [{ cat: 'A', n: 30 }, { cat: 'B', n: 55 }, { cat: 'C', n: 40 }, { cat: 'D', n: 22 }];
const bars = (theme, marks = [plot.barY({ channels: { x: { field: 'cat' }, y: { field: 'n', edit: edit.move() } } })]) => mount({
    width: 440, height: 240, margins: { top: 20, right: 20, bottom: 30, left: 36 },
    data: rows, schema: cats, theme, axes: { x: {}, y: { grid: true } }, marks,
});
const fillOf = (el, sel) => el.dom().querySelector(sel).getAttribute('fill');

// The /theming/themes examples: grouped bars, titled with the theme's name.
const grouped = (theme) => mount({
    width: 320, height: 240, theme, title: theme, subtitle: 'Chance of each outcome, %',
    data: [
        { outcome: 'Rain', who: 'You', p: 40 }, { outcome: 'Rain', who: 'Experts', p: 55 },
        { outcome: 'Sun', who: 'You', p: 35 }, { outcome: 'Sun', who: 'Experts', p: 30 },
        { outcome: 'Snow', who: 'You', p: 25 }, { outcome: 'Snow', who: 'Experts', p: 15 },
    ],
    schema: {
        outcome: { type: 'categorical', domain: ['Rain', 'Sun', 'Snow'] },
        who: { type: 'categorical', domain: ['You', 'Experts'] },
        p: { type: 'quantitative', domain: [0, 60] },
    },
    marks: [plot.barY({ channels: { x: { field: 'outcome' }, xOffset: { field: 'who' }, y: { field: 'p', edit: edit.move() }, fill: { field: 'who', legend: { anchor: 'top', title: false } } } })],
});

describe('theme tokens on the svg', () => {
    it('ink recolours the bars', async () => {
        const el = bars({ ink: '#EE7B5E', axis: { stroke: '#BCC9D4', labelFill: '#6F8294' }, grid: { stroke: '#EDF7F8' } });
        await tick();
        expect(fillOf(el, 'svg rect:not(.plane)')).toBe('#EE7B5E');
    });

    it('ink colours the bars and theme.marks.point just the dots', async () => {
        const el = bars({ ink: '#2B5D87', marks: { point: { fill: '#F2B94B' } } }, [
            plot.barY({ channels: { x: { field: 'cat' }, y: { field: 'n' } } }),
            plot.point({ size: 6, channels: { x: { field: 'cat' }, y: { field: 'n', edit: edit.move() } } }),
        ]);
        await tick();
        expect(fillOf(el, 'svg rect:not(.plane)')).toBe('#2B5D87');
        expect(fillOf(el, 'svg circle')).toBe('#F2B94B');
    });

    it('the dark theme paints its background on the svg, and light ink on the bars', async () => {
        const el = bars(themes.dark);
        await tick();
        expect(el.dom().querySelector('svg').style.background).toMatch(/rgb\(15,\s*23,\s*42\)|#0f172a/i);
        expect(fillOf(el, 'svg rect:not(.plane)')).toBe('#38bdf8');
    });

    it('powerbi paints its own background', async () => {
        const el = grouped('powerbi');
        await tick();
        expect(el.dom().querySelector('svg').style.background).toMatch(/rgb\(27,\s*26,\s*25\)|#1b1a19/i);
    });

    it('nyt grids its value axis and rules zero', async () => {
        const el = grouped('nyt');
        await tick();
        const horizontal = [...el.dom().querySelectorAll('svg line')]
            .filter((l) => l.getAttribute('y1') === l.getAttribute('y2') && +l.getAttribute('x2') - +l.getAttribute('x1') > 100);
        expect(horizontal.filter((l) => l.getAttribute('stroke') === '#e4e4e4').length).toBeGreaterThanOrEqual(3);
        expect(horizontal.filter((l) => l.getAttribute('stroke') === '#121212').length).toBeGreaterThanOrEqual(1);
    });

    it('a drag on a chart whose theme extends a named one writes its row', async () => {
        const el = mount({
            width: 420, height: 260,
            theme: { extends: 'swiss', ink: '#2B5D87', marks: { bar: { cornerRadius: 2 } }, title: { fontStyle: 'italic' } },
            title: 'Budget split', subtitle: 'Drag each bar to your estimate, %',
            data: [{ line: 'Staff', v: 45 }, { line: 'Rent', v: 25 }, { line: 'Tools', v: 30 }],
            schema: { line: { type: 'categorical', domain: ['Staff', 'Rent', 'Tools'] }, v: { type: 'quantitative', domain: [0, 60] } },
            marks: [plot.barY({ channels: { x: { field: 'line' }, y: { field: 'v', edit: edit.move() } } })],
        });
        await tick();
        const node = el.scene({ index: 0 }).find((v) => v.type === 'rect');
        const { x, y } = node.center;
        el.emit({ type: 'dragstart', node, x, y });
        el.emit({ type: 'drag', node, x, y: y - 30 });
        el.emit({ type: 'dragend', node, x, y: y - 30 });
        expect(Math.abs(el.getData()[0].v - 45)).toBeGreaterThan(1);
    });
});

describe('axis styling on the svg', () => {
    it('labelAngle turns the tick labels', async () => {
        const brands = ['Northwind Traders', 'Contoso', 'Fabrikam Fiber', 'Adventure Works', 'Tailspin Toys'];
        const el = mount({
            width: 460, height: 280, margins: { top: 16, right: 16, bottom: 20, left: 40 },
            axes: { x: { labelAngle: 40, tickSize: 0 }, y: { grid: { strokeDash: '2 3' } } },
            data: brands.map((brand, i) => ({ brand, v: [42, 30, 25, 18, 12][i] })),
            schema: { brand: { type: 'categorical', domain: brands }, v: { type: 'quantitative', domain: [0, 50] } },
            marks: [plot.barY({ channels: { x: { field: 'brand' }, y: { field: 'v', edit: edit.move() } } })],
        });
        await tick();
        const turned = [...el.dom().querySelectorAll('svg text')].filter((t) => /rotate\(-40/.test(t.getAttribute('transform') || ''));
        expect(turned).toHaveLength(5);
    });

    it('a "\\n" in a tick label paints two lines', async () => {
        // The docs' per-tick example: months over two years, each January as "Jan\nYYYY".
        const months = Array.from({ length: 25 }, (_, i) => new Date(2006, i, 1));
        const isJan = (d) => d.getMonth() === 0;
        const el = mount({
            width: 520, height: 260, margins: { top: 16, right: 20, bottom: 20, left: 40 },
            axes: { x: { tickValues: months, tickFormat: (d) => (isJan(d) ? `Jan\n${d.getFullYear()}` : 'x'), line: false } },
            data: months.map((date, i) => ({ date, price: 420 + 140 * Math.sin(i / 4) + i * 8 })),
            schema: { date: { type: 'temporal', domain: [months[0], months[months.length - 1]] }, price: { type: 'quantitative', domain: [200, 800] } },
            marks: [plot.lineY({ channels: { x: { field: 'date' }, y: { field: 'price', edit: edit.move() } } })],
        });
        await tick();
        const twoLine = [...el.dom().querySelectorAll('svg text')].filter((t) => t.querySelectorAll('tspan').length === 2);
        expect(twoLine.length).toBeGreaterThanOrEqual(2);
    });
});
