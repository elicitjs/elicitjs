// @vitest-environment jsdom
// Regression tests for the elements / guides / rendering audit pass: one per fix.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, elements, guides, edit, constraints, setWarnings } from '../src/index.js';
import { resolveTheme } from '../src/core/theme.js';
import { paintScene } from '../src/renderers/canvas/draw.js';
import { bindPointerEvents } from '../src/renderers/pointer.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
setWarnings(false);

const groups = ['north', 'south', 'east', 'west', 'centre'];
const schema = {
    k: { type: 'categorical', domain: ['a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
    g: { type: 'categorical', domain: groups },
};
const data = [{ k: 'a', v: 40, g: 'north' }, { k: 'b', v: 80, g: 'south' }, { k: 'c', v: 20, g: 'east' }];
const bar = (more = {}) => plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' }, ...more } });

function mount(spec) {
    const c = Elicit({ width: 400, height: 300, schema, data, ...spec });
    document.body.appendChild(c.dom());
    return c;
}
/** The plot's offset in the svg. */
const origin = (c) => {
    const m = c.dom().querySelector('g.scene-container').getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/);
    return { left: +m[1], top: +m[2] };
};
const num = (el, a) => +el.getAttribute(a);
const bgTexts = (c) => [...c.dom().querySelectorAll('g.bg-layer text')];

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

describe('a legend reserves by its side', () => {
    const tight = { axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

    it('a vertical legend on top stays above the plot', async () => {
        const c = mount({ ...tight, marks: [bar({ fill: { field: 'g', legend: { anchor: 'top', orientation: 'vertical' } } })] });
        await tick();
        const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
        expect(swatches).toHaveLength(5);
        // Scene y 0 is the plot's top edge.
        expect(Math.max(...swatches.map((r) => num(r, 'y') + num(r, 'height')))).toBeLessThanOrEqual(0);
    });

    it('a horizontal legend on the right stays inside the chart', async () => {
        const c = mount({ ...tight, marks: [bar({ fill: { field: 'g', legend: { anchor: 'right', orientation: 'horizontal' } } })] });
        await tick();
        const { left } = origin(c);
        const plotW = num(c.dom().querySelector('rect.plane'), 'width');
        const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
        expect(Math.min(...swatches.map((r) => num(r, 'x')))).toBeGreaterThanOrEqual(plotW);
        expect(Math.max(...swatches.map((r) => num(r, 'x') + num(r, 'width'))) + left).toBeLessThanOrEqual(400);
    });
});

describe('legend bands and the axis', () => {
    it('a bottom legend sits past turned tick labels and the axis title', async () => {
        const long = ['a very long category label', 'b another long label', 'c third long label'];
        const c = mount({
            schema: { ...schema, k: { type: 'categorical', domain: long } },
            data: data.map((d, i) => ({ ...d, k: long[i] })),
            axes: { x: { labelAngle: 60, title: 'Category' } },
            marks: [bar({ fill: { field: 'g', legend: { anchor: 'bottom' } } })],
        });
        await tick();
        const axisTitle = bgTexts(c).find((t) => t.textContent === 'Category');
        const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
        expect(Math.min(...swatches.map((r) => num(r, 'y')))).toBeGreaterThan(num(axisTitle, 'y'));
    });

    it('a bottom legend wraps at the plot width a side legend leaves', async () => {
        const cats = ['alpha one', 'bravo two', 'charlie three', 'delta four', 'echo five', 'foxtrot six', 'golf seven', 'hotel eight'];
        const sides = ['a rather long legend label', 'another rather long label'];
        const c = Elicit({
            width: 420, height: 300, axes: false,
            schema: { ...schema, g: { type: 'categorical', domain: cats }, h: { type: 'categorical', domain: sides } },
            data: [{ k: 'a', v: 40, g: cats[0], h: sides[0] }, { k: 'b', v: 80, g: cats[1], h: sides[1] }],
            marks: [bar({ fill: { field: 'g', legend: { anchor: 'bottom' } }, stroke: { field: 'h', legend: { anchor: 'right' } } })],
        });
        document.body.appendChild(c.dom());
        await tick();
        const { top } = origin(c);
        const swatches = [...c.dom().querySelectorAll('rect.bg-rect')];
        expect(Math.max(...swatches.map((r) => num(r, 'y') + num(r, 'height'))) + top).toBeLessThanOrEqual(300);
    });
});

describe('D3Renderer.destroy()', () => {
    const scatter = (more = {}) => Elicit({
        width: 300, height: 200, axes: false,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 5, y: 5 }],
        ...more,
    });

    it('leaves a chart that takes no click, key or pointermove', async () => {
        let changes = 0;
        let renders = 0;
        const c = scatter({
            onChange: () => { changes++; },
            marks: [plot.point({ tip: true, channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } }, edits: [edit.create()] })],
        });
        document.body.appendChild(c.dom());
        await tick();
        c.on('render', () => { renders++; });
        const mark = c.dom().querySelector('circle.mark');
        expect(mark.getAttribute('tabindex')).toBe('0');
        c.destroy();

        c.dom().querySelector('rect.plane').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 50 }));
        mark.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
        c.dom().querySelector('svg').dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 20, clientY: 20 }));
        await wait(50);
        expect(c.getData()).toEqual([{ x: 5, y: 5 }]);
        expect(changes).toBe(0);
        expect(renders).toBe(0);
        expect(mark.getAttribute('tabindex')).toBe(null);
    });
});

describe('pointer tracking (SVG)', () => {
    it('a move still waiting for its frame cannot bring a tip back after the pointer left', async () => {
        const c = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 5, y: 5 }],
            marks: [plot.point({ tip: true, size: 40, channels: { x: { field: 'x' }, y: { field: 'y' } } })],
        });
        document.body.appendChild(c.dom());
        await wait(30);
        const svg = c.dom().querySelector('svg');
        const move = () => svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 150, clientY: 100 }));
        const tips = () => c.dom().querySelectorAll('g.guide-front-layer text.guide-label').length;
        move();
        await wait(40);
        expect(tips()).toBe(1);
        svg.dispatchEvent(new MouseEvent('pointerleave'));
        await wait(40);
        expect(tips()).toBe(0);
        // A render from elsewhere lands between the move and its frame.
        move();
        c.setData([{ x: 5, y: 5 }]);
        svg.dispatchEvent(new MouseEvent('pointerleave'));
        await wait(60);
        expect(tips()).toBe(0);
    });
});

describe('guides.remaining', () => {
    const alloc = (guide, cons) => ({
        width: 300, height: 200,
        schema: { k: { type: 'categorical', domain: ['a', 'b'] }, share: { type: 'quantitative', domain: [0, 100] } },
        data: [{ k: 'a', share: 30 }, { k: 'b', share: 20 }],
        constraints: cons,
        marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'share', edit: edit.move() } } })],
        guides: [guide],
    });
    const drawn = async (guide, cons) => {
        let texts = [];
        const seen = await warned(async () => {
            const c = Elicit(alloc(guide, cons));
            document.body.appendChild(c.dom());
            await tick();
            texts = [...c.dom().querySelectorAll('text.guide-label')].map((t) => t.textContent);
        });
        return { texts, seen };
    };

    it("takes its field from the maintainSum constraint that names one", async () => {
        const { texts, seen } = await drawn(guides.remaining(), [constraints.maintainSum({ total: 100, field: 'share' })]);
        expect(texts).toEqual(['50 of 100 left']);
        expect(seen).toEqual([]);
    });

    it('takes the column the edit writes when the constraint names none', async () => {
        const { texts, seen } = await drawn(guides.remaining(), [constraints.maintainSum({ total: 100 })]);
        expect(texts).toEqual(['50 of 100 left']);
        expect(seen).toEqual([]);
    });

    it('warns when it finds no total', async () => {
        const { texts, seen } = await drawn(guides.remaining({ field: 'share' }), []);
        expect(texts).toEqual([]);
        expect(seen.some((m) => /guides\.remaining\(\) found no total/.test(m))).toBe(true);
    });

    it('warns when the column is not numeric', async () => {
        const { texts, seen } = await drawn(guides.remaining({ field: 'nope', total: 100 }), []);
        expect(texts).toEqual([]);
        expect(seen.some((m) => /"nope" is not a numeric column/.test(m))).toBe(true);
    });

    it('still sums a stated field against a stated total', async () => {
        const { texts, seen } = await drawn(guides.remaining({ field: 'share', total: 80, unit: 'point' }), []);
        expect(texts).toEqual(['30 points left']);
        expect(seen).toEqual([]);
    });
});

describe('an axis and its grid', () => {
    /** Full-width horizontal gridlines inside the plot. */
    const gridLines = (c) => [...c.dom().querySelectorAll('g.bg-layer line')].filter((l) =>
        l.getAttribute('y1') === l.getAttribute('y2') && Math.abs(num(l, 'x2') - num(l, 'x1')) > 100
        && num(l, 'y1') > 0 && num(l, 'y1') < 200);

    it('`grid: true` borrows the ticks, not the spine paint', async () => {
        const c = mount({ axes: { y: { stroke: 'red', strokeWidth: 3, ticks: 3, grid: true } }, marks: [bar()] });
        await tick();
        const lines = gridLines(c);
        expect(lines.length).toBeGreaterThan(0);
        expect(lines.every((l) => l.getAttribute('stroke') !== 'red' && l.getAttribute('stroke-width') !== '3')).toBe(true);
        // The ticks are borrowed: 0, 50 (100 is at the plot edge).
        expect(lines.length).toBeLessThanOrEqual(2);
    });

    it('`grid: { … }` still paints the grid its own way', async () => {
        const c = mount({ axes: { y: { stroke: 'red', grid: { stroke: 'blue' } } }, marks: [bar()] });
        await tick();
        expect(gridLines(c).every((l) => l.getAttribute('stroke') === 'blue')).toBe(true);
    });

    it('`grid` on a composed axis warns; the `axes` config does not', async () => {
        const composed = await warned(() => { elements.axisY({ grid: true }); });
        expect(composed.some((m) => /axis\(\{ grid: … \}\) does nothing/.test(m))).toBe(true);
        const config = await warned(async () => { mount({ axes: { y: { grid: true }, x: { grid: { strokeDash: '2 3' } } }, marks: [bar()] }); });
        expect(config).toEqual([]);
    });
});

describe('ticks and tickFormat', () => {
    const yLabels = (c) => bgTexts(c).map((t) => t.textContent);

    it('an array for `ticks` lists the tick values', async () => {
        const c = mount({ axes: { y: { ticks: [0, 50, 100] }, x: false }, marks: [bar()] });
        await tick();
        expect(yLabels(c)).toEqual(['0', '50', '100']);
    });

    const time = {
        schema: { t: { type: 'temporal', domain: [new Date(2020, 0, 1), new Date(2024, 0, 1)] }, v: { type: 'quantitative', domain: [0, 100] } },
        data: [{ t: new Date(2021, 0, 1), v: 10 }, { t: new Date(2023, 0, 1), v: 50 }],
        marks: [plot.point({ channels: { x: { field: 't' }, y: { field: 'v' } } })],
    };

    it('a string tickFormat on a temporal axis is a time format', async () => {
        const c = mount({ ...time, axes: { x: { tickFormat: '%Y' }, y: false } });
        await tick();
        expect(yLabels(c)).toEqual(['2020', '2021', '2022', '2023', '2024']);
    });

    it('a number format on a temporal axis warns and keeps the default labels', async () => {
        let labels = [];
        const seen = await warned(async () => {
            const c = mount({ ...time, axes: { x: { tickFormat: '.0f' }, y: false } });
            await tick();
            labels = yLabels(c);
        });
        expect(seen.some((m) => /tickFormat: "\.0f" is a number format/.test(m))).toBe(true);
        expect(labels).toEqual(['2020', '2021', '2022', '2023', '2024']);
    });

    it('a legend formats its ticks the same way', async () => {
        const c = mount({
            schema: { ...schema, v: { type: 'quantitative', domain: [0, 1] } },
            data: [{ k: 'a', v: 0.4, g: 'north' }],
            axes: false,
            marks: [bar({ fill: { field: 'v', legend: { tickFormat: '.0%', ticks: [0, 0.5, 1] } } })],
        });
        await tick();
        expect(bgTexts(c).map((t) => t.textContent)).toEqual(['v', '0%', '50%', '100%']);
    });
});

describe('a node a layer cannot draw', () => {
    const odd = () => [
        { type: 'ellipse', cx: 50, cy: 50, rx: 20, ry: 10, fill: 'red' },
        { type: 'circle', cx: 50, cy: 50, r: 5, fill: 'red' },
    ];

    it('warns under the SVG renderer', async () => {
        const seen = await warned(async () => { mount({ marks: [bar()], guides: [guides.custom(odd)] }); });
        expect(seen.filter((m) => /type "ellipse" in a guide is not drawn/.test(m))).toHaveLength(1);
    });

    it('warns under the canvas renderer', async () => {
        const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
        const seen = await warned(() => {
            paintScene(ctx, odd().map((n) => ({ ...n, guide: true })), { images: new Map(), requestRepaint: () => {} });
        });
        expect(seen.filter((m) => /type "ellipse" in a guide is not drawn/.test(m))).toHaveLength(1);
    });

    it('says nothing about a scene every layer can draw', async () => {
        const seen = await warned(async () => {
            mount({ title: 'T', marks: [bar({ fill: { field: 'g', legend: true } }), plot.ellipse({ channels: { x: { field: 'k' }, y: { field: 'v' } } })], guides: [guides.rule({ y: 50, label: 'half' }), guides.region({ y: [10, 20] })] });
        });
        expect(seen.filter((m) => /is not drawn/.test(m))).toEqual([]);
    });

    it('guides.custom warns on an option it does not read', async () => {
        const seen = await warned(() => { guides.custom(() => [], { trackPointer: true }); });
        expect(seen.some((m) => /guides\.custom\(\{ trackPointer: … \}\)/.test(m))).toBe(true);
        const fine = await warned(() => { guides.custom(() => [], { tracksPointer: true, id: 'g' }); guides.custom(() => []); });
        expect(fine).toEqual([]);
    });
});

describe('dark themes', () => {
    it('the legend picker ring is not the default near-black', () => {
        for (const name of ['dark', 'powerbi']) {
            expect(resolveTheme(name).guide.legend.currentStroke).not.toBe('#111827');
        }
        // A light theme keeps the default.
        expect(resolveTheme('nyt').guide.legend.currentStroke).toBe('#111827');
    });

    it('a dark Flint theme takes the dark widget and ui chrome', () => {
        const dark = resolveTheme('powerbi');
        const plain = resolveTheme('default');
        expect(dark.widget.tint).not.toBe(plain.widget.tint);
        expect(dark.widget.onAccent).not.toBe(plain.widget.onAccent);
        expect(dark.ui.surface).toBe('#1b1a19');
        expect(dark.ui.ink).toBe('#f3f2f1');
        // A light one is untouched.
        expect(resolveTheme('nyt').ui).toEqual(plain.ui);
        expect(resolveTheme('nyt').widget.tint).toBe(plain.widget.tint);
    });

    it("a region's label takes the axis label ink", async () => {
        const c = mount({ theme: 'dark', marks: [bar()], guides: [guides.region({ y: [10, 20], label: 'band' })] });
        await tick();
        const label = [...c.dom().querySelectorAll('text.guide-label')].find((t) => t.textContent === 'band');
        expect(label.getAttribute('fill')).toBe(resolveTheme('dark').axis.labelFill);
    });

    it("a symbol legend's glyph takes the legend ink", async () => {
        const c = Elicit({
            width: 300, height: 200, theme: 'dark',
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, s: { type: 'categorical', domain: ['p', 'q'] } },
            data: [{ x: 5, y: 5, s: 'p' }],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, symbol: { field: 's', scale: { range: ['●', '▲'] }, legend: true } } })],
        });
        document.body.appendChild(c.dom());
        await tick();
        const chips = bgTexts(c).filter((t) => ['●', '▲'].includes(t.textContent));
        expect(chips).toHaveLength(2);
        expect(chips.every((t) => t.getAttribute('fill') === resolveTheme('dark').guide.legend.labelFill)).toBe(true);
    });
});

describe('guides.proximity', () => {
    const ring = (theme, options = {}) => guides.proximity({ mark: 'm', ...options })
        .build([], {}, 0, 0, { ui: { session: { m: { px: 10, py: 10, threshold: 20 } } }, theme })[0];

    it('takes its paint from the theme', () => {
        const node = ring(resolveTheme({ constraint: { color: '#123456' }, guide: { catchment: { dash: '1 1', opacity: 0.8 } } }));
        expect(node.stroke).toBe('#123456');
        expect(node.strokeDasharray).toBe('1 1');
        expect(node.opacity).toBe(0.8);
        expect(ring(resolveTheme('dark')).stroke).toBe(resolveTheme('dark').constraint.color);
    });

    it('an option still wins', () => {
        expect(ring(resolveTheme('dark'), { stroke: 'teal' }).stroke).toBe('teal');
    });
});

describe('guides.rule and guides.region', () => {
    const lines = (c) => [...c.dom().querySelectorAll('line.guide-line')];

    it('a rule with no finite position draws nothing, quietly', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.rule({ y: NaN, label: 'x' }), guides.rule({ y: null }), guides.rule({ y: () => undefined }), guides.rule({ y: 50 })] });
            await tick();
        });
        expect(lines(c)).toHaveLength(1);
        expect(c.dom().querySelectorAll('text.guide-label')).toHaveLength(0);
        expect(seen).toEqual([]);
    });

    it('a rule at a category outside the domain warns and draws nothing', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.rule({ x: 'zzz' }), guides.rule({ x: 'b' })] });
            await tick();
        });
        expect(lines(c)).toHaveLength(1);
        expect(seen.filter((m) => /"zzz" is not in the x scale's domain/.test(m))).toHaveLength(1);
    });

    it('a region on a band scale covers the named bands whole', async () => {
        const c = mount({ marks: [bar()], guides: [guides.region({ x: ['a', 'b'] })] });
        await tick();
        const bars = [...c.dom().querySelectorAll('rect.mark')];
        const region = c.dom().querySelector('rect.guide-region');
        expect(num(region, 'x')).toBeCloseTo(num(bars[0], 'x'), 5);
        expect(num(region, 'x') + num(region, 'width')).toBeCloseTo(num(bars[1], 'x') + num(bars[1], 'width'), 5);
    });

    it('a region with an end outside the domain warns and draws nothing', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], guides: [guides.region({ x: ['a', 'nope'] }), guides.region({ y: [10, NaN] })] });
            await tick();
        });
        expect(c.dom().querySelectorAll('rect.guide-region')).toHaveLength(0);
        expect(seen.filter((m) => /"nope" is not in the x scale's domain/.test(m))).toHaveLength(1);
    });
});

describe('the single-surface pointer state machine', () => {
    const node = { type: 'circle', cx: 50, cy: 50, r: 10, featureId: 'f', index: 0, editable: true };
    /** A bound surface and the events it emitted. */
    const bound = (more = {}) => {
        const surface = document.createElement('canvas');
        const events = [];
        const ctx = { scene: { children: [node] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: false, onEvent: (e) => events.push(e), ...more };
        bindPointerEvents(surface, () => ctx);
        const fire = (type, x, y, init = {}) => {
            const { pointerId = 1, pointerType = 'touch', ...rest } = init;
            const e = new MouseEvent(type, { clientX: x, clientY: y, button: 0, ...rest });
            Object.defineProperty(e, 'pointerId', { value: pointerId });
            Object.defineProperty(e, 'pointerType', { value: pointerType });
            surface.dispatchEvent(e);
        };
        return { fire, types: () => events.map((e) => e.type), events };
    };

    it('a second finger on empty space does not drop the open stroke', () => {
        const { fire, types } = bound();
        fire('pointerdown', 50, 50);
        fire('pointerdown', 150, 150, { pointerId: 2 });
        fire('pointermove', 60, 60);
        fire('pointerup', 60, 60);
        expect(types()).toEqual(['dragstart', 'drag', 'dragend']);
    });

    it('a second finger on the mark neither restarts nor steers the stroke', () => {
        const { fire, types, events } = bound();
        fire('pointerdown', 50, 50);
        fire('pointerdown', 52, 52, { pointerId: 2 });
        fire('pointermove', 60, 60);
        fire('pointermove', 120, 120, { pointerId: 2 });
        fire('pointerup', 120, 120, { pointerId: 2 });
        fire('pointerup', 60, 60);
        expect(types()).toEqual(['dragstart', 'drag', 'dragend']);
        expect(events[1].x).toBe(60);
    });

    it('a second finger does not steer a plane stroke either', () => {
        const { fire, types } = bound({ planeOnTop: true });
        fire('pointerdown', 20, 20);
        fire('pointermove', 60, 20);
        fire('pointermove', 150, 150, { pointerId: 2 });
        fire('pointerup', 150, 150, { pointerId: 2 });
        fire('pointerup', 60, 20);
        // jsdom lays nothing out, so the release also reads as off the surface.
        expect(types().filter((t) => t !== 'hoverout')).toEqual(['dragstart', 'drag', 'dragend']);
    });

    it('a lost release ends the stroke without a click', () => {
        const { fire, types } = bound();
        fire('pointerdown', 50, 50, { pointerType: 'mouse', buttons: 1 });
        // The button came up outside the window: the next move has none held.
        fire('pointermove', 51, 51, { pointerType: 'mouse', buttons: 0 });
        expect(types()).toEqual(['dragstart', 'dragend']);
    });
});

// ── Breaking round: elements, guides, drawing ──────────────────────────────

describe('legend orientation', () => {
    it('`orientation` sets the direction; `orient` is unknown and warns', async () => {
        const lg = elements.legendColor({ anchor: 'right', orientation: 'horizontal' });
        expect(lg.orientation).toBe('horizontal');
        expect(elements.legendColor({ anchor: 'right' }).orientation).toBe('vertical');
        const seen = await warned(() => { elements.legendColor({ orient: 'horizontal' }); });
        expect(seen.some((m) => m.includes('orient: …'))).toBe(true);
    });
});

describe('legendColor pins a colour channel', () => {
    it('keeps fill or stroke', () => {
        expect(elements.legendColor().channel).toBe('fill');
        expect(elements.legendColor({ channel: 'stroke' }).channel).toBe('stroke');
    });

    it('warns on any other channel and draws fill', async () => {
        let lg;
        const seen = await warned(() => { lg = elements.legendColor({ channel: 'size' }); });
        expect(lg.channel).toBe('fill');
        expect(seen.some((m) => m.includes('legendColor({ channel: "size" })'))).toBe(true);
    });
});

describe('axisRadial', () => {
    const needleData = [{ n: 0 }];
    const needleSchema = { n: { type: 'quantitative', domain: [0, 100] } };
    const gauge = (opts = {}, spec = {}) => {
        const c = Elicit({
            width: 400, height: 300, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            schema: needleSchema, data: needleData,
            marks: [
                elements.axisRadial({ ticks: 2, channels: { theta: { field: 'n' } }, ...opts }),
                plot.needle({ channels: { theta: { field: 'n' } } }),
            ],
            ...spec,
        });
        document.body.appendChild(c.dom());
        return c;
    };
    const label = (c, text) => [...c.dom().querySelectorAll('text')].find((t) => t.textContent === text);

    it('outerRadius and tickPadding place the labels; fill colours them', async () => {
        const c = gauge({ outerRadius: 80, tickPadding: 20, fill: '#ff0000' });
        await tick();
        // 0 sits at 180°: left of the centre (200, 150) by outerRadius + tickPadding.
        const zero = label(c, '0');
        expect(num(zero, 'x')).toBeCloseTo(100, 0);
        expect(zero.getAttribute('fill')).toBe('#ff0000');
    });

    it('takes the theme axis tokens, as axis does', async () => {
        const c = gauge({ outerRadius: 80 }, { theme: { axis: { labelFill: '#00aa00', continuous: { stroke: '#0000ff' } } } });
        await tick();
        expect(label(c, '0').getAttribute('fill')).toBe('#00aa00');
        const spine = [...c.dom().querySelectorAll('path')].find((p) => p.getAttribute('stroke') === '#0000ff');
        expect(spine).toBeTruthy();
    });

    it('the span is the theta scale range', async () => {
        const c = gauge({ outerRadius: 80, tickPadding: 20, channels: { theta: { field: 'n', scale: { range: [-90, 90] } } } });
        await tick();
        // 0 at -90°: straight below the centre.
        const zero = label(c, '0');
        expect(num(zero, 'x')).toBeCloseTo(200, 0);
        expect(num(zero, 'y')).toBeCloseTo(250, 0);
    });

    it('the removed options and the edit options warn', async () => {
        let el;
        const seen = await warned(() => {
            el = elements.axisRadial({ radius: 80, orient: 'top', arc: 'full', start: 0, end: 90, labelFill: 'red', labelOffset: 3, edit: edit.move(), field: 'n', table: 'data' });
        });
        for (const k of ['radius', 'orient', 'arc', 'start', 'end', 'labelFill', 'labelOffset', 'edit', 'field', 'table']) {
            expect(seen.some((m) => m.includes(`axisRadial({ ${k}: … })`)), k).toBe(true);
        }
        expect(el.edits).toBeUndefined();
    });
});

describe('inset options are `padding`, a radius is `size`', () => {
    it('guides.options({ size }) sets the ring radius', async () => {
        const c = mount({ axes: false, marks: [plot.point({ channels: { x: { field: 'k' }, y: { value: 10 } } })], guides: [guides.options({ size: 11 })] });
        await tick();
        const rings = [...c.dom().querySelectorAll('circle')].filter((n) => n.getAttribute('fill') === 'none');
        expect(rings.length).toBe(3);
        expect(rings.every((n) => num(n, 'r') === 11)).toBe(true);
    });

    it('guides.cellGrid({ padding }) insets each cell', async () => {
        const cells = async (padding) => {
            const c = mount({ axes: false, marks: [plot.point({ channels: { x: { field: 'k' }, y: { field: 'g' } } })], guides: [guides.cellGrid({ padding })] });
            await tick();
            return [...c.dom().querySelectorAll('circle, rect')].map((n) => [num(n, 'r'), num(n, 'width')]);
        };
        expect(JSON.stringify(await cells(0))).not.toBe(JSON.stringify(await cells(10)));
    });

    it('an effect outline takes `padding`; `pad` warns', async () => {
        const { outlineNodes, resolveEffects } = await import('../src/core/effects.js');
        const [o] = outlineNodes({ type: 'circle', cx: 0, cy: 0, r: 5, fill: '#50AEB7' }, { outline: { width: 2, padding: 4, color: 'auto' } });
        expect(o.r).toBe(9);
        expect(resolveEffects().target.outline.padding).toBe(3);
        const seen = await warned(() => { resolveEffects({ hovered: { outline: { pad: 2 } } }); });
        expect(seen.some((m) => m.includes('outline.pad'))).toBe(true);
    });

    it('`clip: { pad }` warns and names `padding`', async () => {
        const seen = await warned(async () => { mount({ marks: [bar()], clip: { pad: 4 } }); await tick(); });
        expect(seen.some((m) => m.includes('padding'))).toBe(true);
    });
});

describe('guides.proximity({ mark })', () => {
    it('draws the named mark\'s catchment', () => {
        const nodes = guides.proximity({ mark: 'm' })
            .build([], {}, 0, 0, { ui: { session: { m: { px: 10, py: 10, threshold: 20 } } }, theme: resolveTheme({}) });
        expect(nodes.length).toBeGreaterThan(0);
    });

    it('`target` is unknown and warns', async () => {
        const seen = await warned(() => { guides.proximity({ target: 'm' }); });
        expect(seen.some((m) => m.includes('target'))).toBe(true);
        expect(seen.some((m) => m.includes('needs `mark`'))).toBe(true);
    });
});

describe('a composed grid keeps the implicit axis', () => {
    const axisTexts = (c) => bgTexts(c).map((t) => t.textContent);

    it('gridX alone: the x axis still draws', async () => {
        const c = mount({ marks: [bar()], elements: [elements.gridX()] });
        await tick();
        expect(axisTexts(c)).toEqual(expect.arrayContaining(['a', 'b', 'c']));
    });

    it('a composed axisX still replaces the implicit one', async () => {
        const c = mount({ marks: [bar()], elements: [elements.axisX({ tickFormat: (v) => `k:${v}` })] });
        await tick();
        const t = axisTexts(c);
        expect(t).toEqual(expect.arrayContaining(['k:a']));
        expect(t).not.toContain('a');
    });

    it('a composed grid stands in for axes.x.grid, and says so', async () => {
        let c;
        const seen = await warned(async () => {
            c = mount({ marks: [bar()], axes: { x: { grid: true } }, elements: [elements.gridX()] });
            await tick();
        });
        expect(seen.some((m) => m.includes('axes.x.grid'))).toBe(true);
        expect(axisTexts(c)).toEqual(expect.arrayContaining(['a']));
    });
});
