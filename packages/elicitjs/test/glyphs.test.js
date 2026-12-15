// @vitest-environment jsdom
// Glyph presets (composite, sticker, node, face): which part takes the tip and the
// label typography; the docs' glyphs and what a drag on each part writes.
import { describe, it, expect, beforeEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('tip on a glyph', () => {
    beforeEach(() => { setWarnings(false); });
    const one = (features) => features.filter((f) => f.tip === true).map((f) => f.id);
    it('composite gives it to its shaped part', () => {
        const parts = plot.composite({ id: 'g', tip: true, parts: [plot.text({ channels: at }), plot.point({ channels: at })] });
        expect(one(parts)).toEqual(['g/1']);
    });
    it('sticker gives it to the box', () => {
        expect(one(plot.sticker({ tip: true, channels: { ...at, text: { field: 't' } } }))).toEqual(['sticker/body']);
    });
    it('node gives it to the dot', () => {
        expect(one(plot.node({ tip: true, channels: { ...at, text: { field: 't' } } }))).toEqual(['node/dot']);
    });
    it('face gives it to the head (the box draws only a hit node)', () => {
        expect(one(plot.face({ tip: true }))).toEqual(['face/head']);
    });
    it('and the tooltip is drawn over the glyph', async () => {
        const tipOver = async (spec, x, y) => {
            const el = await mount(spec);
            el.emit({ type: 'pointermove', x, y });
            return [...el.dom().querySelectorAll('.guide-front-layer text')].map((t) => t.textContent).join(' ');
        };
        const schema = { ...xy, t: { type: 'categorical' } };
        const note = { schema, data: [{ x: 1.5, y: 50, t: 'remember' }], marks: [plot.sticker({ tip: ['t'], channels: { ...at, text: { field: 't' } } })] };
        expect(await tipOver(note, 150, 100)).toMatch(/remember/);
        const mood = {
            schema: { valence: { type: 'quantitative', domain: [-1, 1] }, arousal: { type: 'quantitative', domain: [-1, 1] } },
            data: [{ valence: 0.25, arousal: 0 }],
            marks: [plot.face({ tip: ['valence'] })],
        };
        expect(await tipOver(mood, 150, 100)).toMatch(/0\.25/);
    });
});

describe('label typography on a preset', () => {
    beforeEach(() => { setWarnings(false); });
    const type = { fontWeight: 'bold', fontStyle: 'italic', fontFamily: 'serif' };
    const labelOf = (el) => nodesOf(el, 'text').find((n) => n.text === 'hello');
    it('sticker gives it to the label', async () => {
        const el = await mount({
            schema: xy, data: [{ x: 1, y: 50, t: 'hello' }],
            marks: [plot.sticker({ ...type, channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } } })],
        });
        expect(labelOf(el)).toMatchObject(type);
    });
    it('node gives it to the label', async () => {
        const el = await mount({
            schema: xy, data: [{ x: 1, y: 50, t: 'hello' }],
            marks: [plot.node({ ...type, channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 't' } } })],
        });
        expect(labelOf(el)).toMatchObject(type);
    });
});

// The glyphs of /case-studies/glyphs and /marks/composite, driven through their
// parts' nodes. A drag on a part writes that part's field alone.
const q = (domain) => ({ type: 'quantitative', domain });
const drawn = (el) => nodesOf(el, 'circle, ellipse, line, path, rect');
/** A drag on `node` from `from` by (dx, dy), in steps. */
function dragBy(el, node, from, dx, dy, extra = {}) {
    el.emit({ type: 'dragstart', node, ...from, ...extra });
    for (let i = 1; i <= 4; i++) el.emit({ type: 'drag', node, x: from.x + dx * i / 4, y: from.y + dy * i / 4, ...extra });
    el.emit({ type: 'dragend', node, x: from.x + dx, y: from.y + dy, ...extra });
}
const diverging = { type: 'diverging', range: ['#d62728', '#ffd666', '#2ca02c'] };
const GLASS = 'M-0.42,-0.8 L0.42,-0.8 C0.42,-0.3 0.05,-0.12 0.05,0 C0.05,0.12 0.42,0.3 0.42,0.8 '
    + 'L-0.42,0.8 C-0.42,0.3 -0.05,0.12 -0.05,0 C-0.05,-0.12 -0.42,-0.3 -0.42,-0.8 Z';
const MASK = 'M-0.46,-0.82 L-0.46,0.82 L0.46,0.82 L0.46,-0.82 Z ' + GLASS;
const sand = (when) => [
    plot.rect({ channels: {
        x1: { frame: -0.42 }, x2: { frame: 0.42 }, y1: { frame: 0 },
        y2: { field: 'weeks', frame: [0, 0.8], edit: edit.move({ mode: 'relative', when }) },
        fill: { value: '#eab308' },
    } }),
    plot.rect({ channels: {
        x1: { frame: -0.42 }, x2: { frame: 0.42 }, y1: { frame: -0.8 },
        y2: { field: 'weeks', frame: [0, -0.8], edit: edit.move({ mode: 'relative', when }) },
        fill: { value: '#eab308' },
    } }),
    plot.shape({ symbol: MASK, channels: { size: { frame: 0.82 }, fill: { value: '#ffffff' }, stroke: { value: 'none' } } }),
];
const piles = (el) => drawn(el).filter((n) => n.type === 'rect' && n.fill === '#eab308');

describe('glyph case studies', () => {
    beforeEach(() => { setWarnings(false); });

    it('a slide on the face\'s head writes its colour field and repaints it', async () => {
        const el = Elicit({
            width: 320, height: 320, margins: { top: 12, right: 12, bottom: 28, left: 12 }, motion: false,
            data: [{ valence: -0.4, feeling: 0 }],
            schema: { valence: q([-1, 1]), feeling: q([-1, 1]) },
            marks: [plot.face({ channels: {
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                fill: { field: 'feeling', scale: diverging, edit: edit.slide({ axis: 'x', increase: 'right' }) },
            } })],
        });
        attach(el);
        await tick();
        const head = { ...drawn(el).find((n) => n.featureId === 'face/head') };
        const fill0 = head.fill;
        dragBy(el, head, { x: head.cx - head.r * 0.5, y: head.cy + head.r * 0.1 }, 80, 0);
        await tick();
        const row = el.getData()[0];
        expect(row.feeling).toBeGreaterThan(0.4);
        expect(row.valence).toBe(-0.4);
        expect(drawn(el).find((n) => n.featureId === 'face/head').fill).not.toBe(fill0);
    });

    it('the plant\'s flower: up writes energy, sideways writes joy, and the stem meets it', async () => {
        const el = Elicit({
            width: 320, height: 340, margins: { top: 10, right: 10, bottom: 10, left: 10 }, motion: false,
            data: [{ energy: 0.5, joy: 0.4 }],
            schema: { energy: q([0, 1]), joy: q([0, 1]) },
            marks: [plot.composite({ channels: { size: { value: 150 } }, parts: [
                plot.ruleX({ channels: {
                    x: { frame: 0 }, y1: { frame: -0.55 }, y2: { field: 'energy', frame: [-0.15, 0.65] },
                    stroke: { value: '#4d7c0f' }, strokeWidth: { value: 6 },
                } }),
                plot.point({ channels: {
                    y: { field: 'energy', frame: [-0.15, 0.65], edit: edit.move({ channels: ['y'] }) },
                    size: { field: 'joy', frame: [0.08, 0.3], edit: edit.slide({ axis: 'x', increase: 'right' }) },
                    fill: { value: '#db2777' },
                } }),
            ] })],
        });
        attach(el);
        await tick();
        const flower = () => ({ ...drawn(el).find((n) => n.type === 'circle' && n.fill === '#db2777') });
        const start = el.getData()[0];
        const f0 = flower();
        dragBy(el, f0, { x: f0.cx, y: f0.cy }, 0, -30);
        await tick();
        const grown = el.getData()[0];
        expect(grown.energy).toBeGreaterThan(start.energy + 0.1);
        const stem = el.dom().querySelector('line.mark');
        const top = Math.min(+stem.getAttribute('y1'), +stem.getAttribute('y2'));
        const cy = +[...el.dom().querySelectorAll('circle.mark')].find((c) => c.getAttribute('fill') === '#db2777').getAttribute('cy');
        expect(Math.abs(top - cy)).toBeLessThan(0.5);
        const f1 = flower();
        dragBy(el, f1, { x: f1.cx, y: f1.cy }, 40, 0);
        const bloomed = el.getData()[0];
        expect(bloomed.joy).toBeGreaterThan(grown.joy + 0.1);
        expect(Math.abs(bloomed.energy - grown.energy)).toBeLessThan(0.02);
    });

    it('the hourglass: a relative move on either pile, snapped to whole weeks', async () => {
        const el = Elicit({
            width: 320, height: 340, margins: { top: 10, right: 10, bottom: 10, left: 10 }, motion: false,
            data: [{ weeks: 4 }],
            schema: { weeks: q([0, 12]) },
            constraints: [constraints.snap({ step: 1 })],
            marks: [plot.composite({ channels: { size: { value: 140 } }, parts: sand() })],
        });
        attach(el);
        await tick();
        // The top pile is the higher one on screen.
        const both = () => piles(el).sort((a, b) => a.y - b.y).map((n) => ({ ...n }));
        const [top0, bottom0] = both();
        const w0 = el.getData()[0].weeks;
        // Grab near the bottom of the top pile, far from its surface.
        dragBy(el, top0, { x: top0.x + top0.width / 2, y: top0.y + top0.height - 4 }, 0, -28);
        await tick();
        const w1 = el.getData()[0].weeks;
        const [top1, bottom1] = both();
        expect(w1).toBeGreaterThan(w0);
        expect(Number.isInteger(w1)).toBe(true);
        expect(Math.abs((top0.y - top1.y) - 28)).toBeLessThan(9);
        expect(bottom1.height).toBeLessThan(bottom0.height - 10);
        dragBy(el, bottom1, { x: bottom1.x + bottom1.width / 2, y: bottom1.y + bottom1.height - 4 }, 0, -28);
        expect(el.getData()[0].weeks).toBeLessThan(w1);
    });
});

describe('glyphs placed as points', () => {
    beforeEach(() => { setWarnings(false); });
    const faces = () => {
        const el = Elicit({
            width: 400, height: 340, motion: false,
            axes: { x: { title: 'Hours slept' }, y: { title: 'Hours worked' } },
            data: [
                { name: 'Ana', slept: 8, worked: 4, valence: 0.6, feeling: 0 },
                { name: 'Ben', slept: 5, worked: 10, valence: -0.5, feeling: -0.6 },
                { name: 'Cai', slept: 6.5, worked: 7, valence: 0, feeling: 0.3 },
                { name: 'Dee', slept: 9, worked: 9, valence: 0.2, feeling: 0 },
                { name: 'Eli', slept: 4.5, worked: 3, valence: -0.2, feeling: 0.7 },
            ],
            schema: {
                name: { type: 'categorical' }, slept: q([4, 10]), worked: q([0, 12]),
                valence: q([-1, 1]), feeling: q([-1, 1]),
            },
            marks: [plot.face({ channels: {
                x: { field: 'slept', edit: edit.move({ channels: ['x', 'y'], pick: 'nearest', when: edit.when.shift }) },
                y: { field: 'worked' },
                size: { value: 30 },
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up', when: edit.when.noShift }) },
                fill: { field: 'feeling', scale: diverging, edit: edit.slide({ axis: 'x', increase: 'right', when: edit.when.noShift }) },
            } })],
        });
        attach(el);
        return el;
    };
    const heads = (el) => drawn(el).filter((n) => n.featureId === 'face/head').map((n) => ({ ...n }));
    // The nearest move raises the plane, so a press arrives with no node, as in a browser.

    it('a plain drag on a head colours that face alone; Shift-drag moves that face alone', async () => {
        const el = faces();
        await tick();
        expect(heads(el)).toHaveLength(5);
        const h = heads(el)[0];
        // The forehead, clear of the mouth.
        const at = { x: h.cx - h.r * 0.16, y: h.cy - h.r * 0.56 };
        const rows0 = el.getData();
        dragBy(el, undefined, at, 40, 0, { rawEvent: { shiftKey: false } });
        await tick();
        const rows1 = el.getData();
        expect(rows1.map((d, i) => d.feeling !== rows0[i].feeling).filter(Boolean)).toHaveLength(1);
        expect(rows1.every((d, i) => d.slept === rows0[i].slept && d.worked === rows0[i].worked)).toBe(true);

        dragBy(el, undefined, at, 50, -40, { rawEvent: { shiftKey: true } });
        await tick();
        const rows2 = el.getData();
        expect(rows2.map((d, i) => d.slept !== rows1[i].slept || d.worked !== rows1[i].worked).filter(Boolean)).toHaveLength(1);
        expect(rows2.every((d, i) => d.feeling === rows1[i].feeling && d.valence === rows1[i].valence)).toBe(true);
    });

    it('a drag on one hourglass changes that task\'s estimate alone', async () => {
        const el = Elicit({
            width: 400, height: 340, motion: false,
            axes: { y: { title: 'Team size' } },
            data: [
                { task: 'Design', team: 2, weeks: 3 }, { task: 'Build', team: 6, weeks: 8 },
                { task: 'Test', team: 4, weeks: 4 }, { task: 'Launch', team: 3, weeks: 1 },
            ],
            schema: {
                task: { type: 'ordinal', domain: ['Design', 'Build', 'Test', 'Launch'] },
                team: q([0, 8]), weeks: q([0, 12]),
            },
            constraints: [constraints.snap({ step: 1, field: 'weeks' })],
            marks: [plot.composite({
                channels: {
                    x: { field: 'task', edit: edit.move({ channels: ['x', 'y'], pick: 'nearest', when: edit.when.shift }) },
                    y: { field: 'team' }, size: { value: 30 },
                },
                parts: sand(edit.when.noShift),
            })],
        });
        attach(el);
        await tick();
        const w0 = el.getData().map((d) => d.weeks);
        // The first task's top pile. The plane is raised, so the press carries no node.
        const pile = { ...piles(el).filter((n) => n.index === 0).sort((a, b) => a.y - b.y)[0] };
        dragBy(el, undefined, { x: pile.x + pile.width / 2, y: pile.y + pile.height - 2 }, 0, -12, { rawEvent: { shiftKey: false } });
        await tick();
        const w1 = el.getData().map((d) => d.weeks);
        expect(w1[0]).toBeGreaterThan(w0[0]);
        expect(w1.slice(1)).toEqual(w0.slice(1));
    });
});

describe('composite create', () => {
    beforeEach(() => { setWarnings(false); });
    it('a dblclick on the plane adds one row for the whole glyph, at the pointer', async () => {
        const el = Elicit({
            width: 380, height: 260, margins: { top: 14, right: 14, bottom: 26, left: 30 }, motion: false,
            data: [{ x: 20, value: 45 }, { x: 55, value: 70 }, { x: 80, value: 30 }],
            schema: { x: q([0, 100]), value: q([0, 100]) },
            constraints: [constraints.count({ max: 8 })],
            marks: [plot.composite({ id: 'lollipop', parts: [
                plot.ruleX({ stroke: '#94A5B3', strokeWidth: 2, channels: { x: { field: 'x' }, y2: { field: 'value' } } }),
                plot.point({
                    fill: '#50AEB7', size: 7,
                    channels: { x: { field: 'x' }, y: { field: 'value', edit: edit.move() } },
                    edits: [edit.create({ gesture: 'dblclick', channels: ['x', 'y'] })],
                }),
            ] })],
        });
        attach(el);
        await tick();
        expect(el.getData()).toHaveLength(3);
        // Inner plot 336 x 220: (40, 50) in data.
        el.emit({ type: 'dblclick', x: 0.4 * 336, y: 0.5 * 220 });
        await tick();
        const rows = el.getData();
        expect(rows).toHaveLength(4);
        expect(Math.abs(rows[3].x - 40)).toBeLessThan(3);
        expect(Math.abs(rows[3].value - 50)).toBeLessThan(3);
    });
});

describe('outline on a glyph', () => {
    it("paints right after its part, so the parts drawn after it cover it", async () => {
        const el = await mount({
            motion: false,
            data: [{ v: 0.5 }],
            schema: { v: { type: 'quantitative', domain: [0, 1] } },
            marks: [plot.composite({
                channels: { size: { value: 80 } },
                parts: [
                    plot.point({ channels: {
                        x: { frame: 0 }, y: { field: 'v', frame: [-0.5, 0.5], edit: edit.slide({ axis: 'y', increase: 'up' }) },
                        size: { value: 20 }, fill: { value: '#c026d3' },
                    } }),
                    plot.ruleX({ channels: {
                        x: { frame: 0 }, y1: { frame: -0.8 }, y2: { frame: 0.8 },
                        stroke: { value: '#4d7c0f' }, strokeWidth: { value: 6 },
                    } }),
                ],
            })],
        });
        const dot = nodesOf(el, 'g.mark-layer circle.mark').find((n) => n.index === 0 && !n.hit);
        el.emit({ type: 'pointerover', node: dot });
        const layer = el.dom().querySelector('g.mark-layer');
        const order = [...layer.querySelectorAll('circle.mark, line.mark, .effect')].filter((n) => !n.__data__.hit).map((n) => `${n.tagName}.${n.getAttribute('class')}`);
        expect(order).toEqual(['circle.mark', 'circle.effect', 'line.mark']);
        expect(el.dom().querySelectorAll('g.effects-data > *')).toHaveLength(0);
    });
});
