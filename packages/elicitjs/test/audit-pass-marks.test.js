// @vitest-environment jsdom
// Mark fixes from the audit pass: each test fails without its fix.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { isNodeLocked } from '../src/core/lock.js';
import { rawChannel } from '../src/plot/mark.js';
import { tick, attach, captureWarnings } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };
const xy = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
const at = { x: { field: 'x' }, y: { field: 'y' } };
const cats = { c: { type: 'categorical', domain: ['a', 'b'] }, v: { type: 'quantitative', domain: [0, 100] } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** Mount with warnings on; returns the chart and what was warned. */
async function mountWarned(spec) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try {
        const el = await mount(spec);
        return { el, seen };
    } finally {
        console.warn = orig;
        setWarnings(false);
    }
}
/** Run `fn` with warnings on and return what was warned. */
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

describe('a bar needs a band', () => {
    it('warns when its category axis is continuous', async () => {
        const { seen } = await mountWarned({
            schema: xy, data: [{ x: 1, y: 50 }],
            marks: [plot.barY({ channels: at })],
        });
        expect(seen.some((w) => /bar\(\).*"x" scale is continuous/.test(w))).toBe(true);
    });
    it('warns when its value axis is a band', async () => {
        const { seen } = await mountWarned({
            schema: { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } },
            data: [{ c: 'a', d: 'u' }],
            marks: [plot.bar({ channels: { x: { field: 'c' }, y: { field: 'd' } } })],
        });
        expect(seen.some((w) => /bar\(\): the value axis "y" is a band/.test(w))).toBe(true);
    });
    it('is quiet with no category channel (one stacked bar)', async () => {
        const { seen } = await mountWarned({
            schema: { k: { type: 'categorical', domain: ['p', 'q'] }, v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ k: 'p', v: 30 }, { k: 'q', v: 20 }],
            marks: [plot.barX({ channels: { x: { field: 'v' }, stack: { field: 'k' } } })],
        });
        expect(seen).toEqual([]);
    });
    it('is quiet on a categorical axis', async () => {
        const { seen } = await mountWarned({
            schema: cats, data: [{ c: 'a', v: 40 }],
            marks: [plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' } } })],
        });
        expect(seen).toEqual([]);
    });
});

describe('a rect forced to a value axis', () => {
    const schema = { c: { type: 'categorical', domain: ['a', 'b'] }, d: { type: 'categorical', domain: ['u', 'v'] } };
    const channels = { x: { field: 'c' }, y: { field: 'd' } };
    it('warns when that axis is a band', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rectY({ channels })] });
        expect(seen.some((w) => /rectY\(\).*band of categories/.test(w))).toBe(true);
    });
    it('is quiet when each axis resolves on its own', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', d: 'u' }], marks: [plot.rect({ channels })] });
        expect(seen).toEqual([]);
    });
});

describe('tip on a glyph', () => {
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

describe('trend paint', () => {
    const schema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, intercept: { type: 'quantitative' }, slope: { type: 'quantitative' }, s: { type: 'quantitative' } };
    const data = [{ intercept: 2, slope: 0.5, s: 1 }];
    const line = { intercept: { field: 'intercept' }, slope: { field: 'slope' } };

    it('the line takes strokeDash, opacity and strokeOpacity', async () => {
        const el = await mount({ schema, data, marks: [plot.trend({ handles: false, strokeDash: '4 2', opacity: 0.3, strokeOpacity: 0.5, channels: line })] });
        const [node] = nodesOf(el, 'line');
        expect(node.strokeDasharray).toBe('4 2');
        expect(node.opacity).toBe(0.3);
        expect(node.strokeOpacity).toBe(0.5);
        expect(node.fill).toBeUndefined();
    });
    it('a band takes opacity in every form, and its sampled lines a dash', async () => {
        const band = (o) => plot.trendBand({ opacity: 0.4, strokeDash: '2 2', ...o, channels: { ...line, interceptSpread: { field: 's' } } });
        const region = nodesOf(await mount({ schema, data, marks: [band({})] }), 'path');
        expect(region.map((n) => n.opacity)).toEqual([0.4]);
        // A filled form keeps no outline: `stroke` paints the sampled fan.
        expect(region[0].stroke).toBe('none');
        const rings = nodesOf(await mount({ schema, data, marks: [band({ render: 'gradient', levels: 3 })] }), 'path');
        expect(rings.length).toBe(3);
        expect(new Set(rings.map((n) => n.opacity))).toEqual(new Set([0.4]));
        const fan = nodesOf(await mount({ schema, data, marks: [band({ render: 'samples', samples: 5 })] }), 'line');
        expect(fan.length).toBe(5);
        expect(new Set(fan.map((n) => `${n.opacity}|${n.strokeDasharray}`))).toEqual(new Set(['0.4|2 2']));
    });
    it('grips carry the theme handle stroke', async () => {
        const el = await mount({ schema, data, marks: [plot.trend({ channels: { intercept: { field: 'intercept', edit: edit.trend.intercept() }, slope: { field: 'slope' } } })] });
        const grips = nodesOf(el, 'circle');
        expect(grips.length).toBeGreaterThan(0);
        for (const g of grips) {
            expect(g.stroke).toBe('#fff');
            expect(g.strokeWidth).toBeGreaterThan(0);
        }
    });
});

describe('face paint', () => {
    it('opacity fades every part', async () => {
        const el = await mount({
            schema: { valence: { type: 'quantitative', domain: [-1, 1] }, arousal: { type: 'quantitative', domain: [-1, 1] } },
            data: [{ valence: 0, arousal: 0 }],
            marks: [plot.face({ opacity: 0.3 })],
        });
        const drawn = nodesOf(el, 'circle, ellipse, line, path').filter((n) => !n.hit && n.stroke !== 'transparent');
        expect(drawn.length).toBeGreaterThan(4);
        expect(new Set(drawn.map((n) => n.opacity))).toEqual(new Set([0.3]));
    });
});

describe('arc boundary handles', () => {
    const schema = { v: { type: 'quantitative', domain: [0, 10] }, r: { type: 'quantitative', domain: [0, 10] } };
    const degOf = (n) => Math.round(Math.atan2(-(n.cy - 100), n.cx - 150) * 180 / Math.PI);

    it('sit in the pad gap of a clockwise pie', async () => {
        const el = await mount({
            schema, data: [{ v: 1 }, { v: 1 }, { v: 2 }],
            marks: [plot.arc({ start: 90, end: -270, padAngle: 20, outerRadius: 80, channels: { theta: { field: 'v' } }, edits: [edit.stack.edge()] })],
        });
        // Slices run [80,5], [-15,-90], [-110,-260]: the gaps are centred at -5 and -100.
        expect(nodesOf(el, 'circle').filter((n) => n.edge).map(degOf)).toEqual([-5, -100]);
    });
    it('sit on the slice\'s own rim under a radius channel', async () => {
        const el = await mount({
            schema, data: [{ v: 1, r: 5 }, { v: 1, r: 10 }],
            marks: [plot.arc({ outerRadius: 80, channels: { theta: { field: 'v' }, radius: { field: 'r' } }, edits: [edit.stack.edge()] })],
        });
        const [handle] = nodesOf(el, 'circle').filter((n) => n.edge);
        const first = nodesOf(el, 'path').find((n) => n.sector && n.index === 0);
        expect(first.sector.r1).toBeLessThan(80);
        expect(Math.hypot(handle.cx - 150, handle.cy - 100)).toBeCloseTo(first.sector.r1);
    });
});

describe('stack handles follow lock and stage', () => {
    const base = {
        schema: { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q', 'r'] }, v: { type: 'quantitative', domain: [0, 100] } },
        data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }, { c: 'a', k: 'r', v: 10 }],
    };
    const bar = (e) => plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } }, edits: [e] });
    const arc = (e) => plot.arc({ channels: { theta: { field: 'v' } }, edits: [e] });
    const edges = (el) => nodesOf(el, 'circle').filter((n) => n.edge).length;

    it('a live edit draws them', async () => {
        expect(edges(await mount({ ...base, marks: [bar(edit.stack.edge())] }))).toBe(2);
        expect(edges(await mount({ ...base, marks: [arc(edit.stack.edge())] }))).toBe(2);
    });
    it('locked rows draw none', async () => {
        expect(edges(await mount({ ...base, lock: 'seed', marks: [bar(edit.stack.edge())] }))).toBe(0);
        expect(edges(await mount({ ...base, lock: 'seed', marks: [arc(edit.stack.edge())] }))).toBe(0);
    });
    it('an edit staged for later draws none yet', async () => {
        expect(edges(await mount({ ...base, marks: [bar(edit.stack.edge({ stage: 1 }))] }))).toBe(0);
        expect(edges(await mount({ ...base, marks: [arc(edit.stack.edge({ stage: 1 }))] }))).toBe(0);
    });
});

describe('rect width and height', () => {
    it('take a function of the row', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50, w: 30 }], marks: [plot.rect({ width: (d) => d.w, height: () => 20, channels: at })] });
        const [node] = nodesOf(el, 'rect');
        expect(node.width).toBe(30);
        expect(node.height).toBe(20);
        expect(node.x).toBeCloseTo(100 - 15);
    });
});

describe('text wrap: true', () => {
    const schema = { ...xy, t: { type: 'categorical' } };
    const label = (t) => mount({ schema, data: [{ x: 1, y: 50, t }], marks: [plot.text({ wrap: true, channels: { ...at, text: { field: 't' } } })] });
    it('leaves a label that fits the plot on one line', async () => {
        expect(nodesOf(await label('hello world'), 'text')[0].lines).toBeUndefined();
    });
    it('wraps a long one by words, at the plot width', async () => {
        const [node] = nodesOf(await label('a label long enough to run past the plot '.repeat(4).trim()), 'text');
        expect(node.lines.length).toBeGreaterThan(1);
        expect(node.lines.every((l) => l.includes(' '))).toBe(true);
    });
});

describe('sticker format', () => {
    it('sizes the box from the string it draws', async () => {
        const schema = { ...xy, t: { type: 'categorical' } };
        const widthOf = async (o) => {
            const el = await mount({ schema, data: [{ x: 1, y: 50, t: 'ab' }], marks: [plot.sticker({ minWidth: 0, maxWidth: 400, ...o, channels: { ...at, text: { field: 't' } } })] });
            return nodesOf(el, 'rect')[0].width;
        };
        const plain = await widthOf({});
        const formatted = await widthOf({ format: (v) => `${v} and a much longer formatted label` });
        expect(formatted).toBeGreaterThan(plain * 3);
    });
});

describe('sticker label ink', () => {
    const schema = { ...xy, t: { type: 'categorical' } };
    const inkOf = async (theme, fill) => {
        const el = await mount({ schema, theme, data: [{ x: 1, y: 50, t: 'ab' }], marks: [plot.sticker({ fill, channels: { ...at, text: { field: 't' } } })] });
        return nodesOf(el, 'text')[0].fill;
    };
    it('keeps the theme\'s ink while it reads on the body, and turns dark on a light body', async () => {
        expect(await inkOf({ marks: { text: { fill: '#374151' } } }, '#EDF7F8')).toBe('#374151');
        // A dark theme's light text on a light sticker does not read.
        expect(await inkOf({ marks: { text: { fill: '#EAF0F4' } } }, '#EDF7F8')).toBe('#1f2937');
        expect(await inkOf({ marks: { text: { fill: '#EAF0F4' } } }, '#1D4467')).toBe('#EAF0F4');
        expect(await inkOf({ marks: { text: { fill: '#111111' } } }, '#132536')).toBe('#f9fafb');
    });
    it('reads a body coloured by a field through its scale', async () => {
        const el = await mount({
            schema: { ...schema, k: { type: 'categorical', domain: ['a'] } }, theme: { marks: { text: { fill: '#EAF0F4' } } },
            data: [{ x: 1, y: 50, t: 'ab', k: 'a' }],
            marks: [plot.sticker({ channels: { ...at, text: { field: 't' }, fill: { field: 'k', scale: { range: ['#FDE8B0'] } } } })],
        });
        expect(nodesOf(el, 'text')[0].fill).toBe('#1f2937');
    });
});

describe('a stacked bar with a negative value', () => {
    const schema = { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q', 'r'] }, v: { type: 'quantitative', domain: [-50, 100] } };
    const mark = () => plot.barY({ channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } } });
    it('warns once', async () => {
        const { el, seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -20 }, { c: 'a', k: 'r', v: 10 }], marks: [mark()] });
        el.setData([{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: -25 }]);
        expect(seen.filter((w) => /stacked bar has a negative value/.test(w)).length).toBe(1);
    });
    it('is quiet when every part is positive', async () => {
        const { seen } = await mountWarned({ schema, data: [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }], marks: [mark()] });
        expect(seen).toEqual([]);
    });
});

describe('an unknown shape', () => {
    it('warns on point', () => {
        expect(captureWarnings(() => plot.point({ shape: 'rect' })).some((w) => /point\(\{ shape: "rect" \}\)/.test(w))).toBe(true);
        expect(captureWarnings(() => { plot.point({ shape: 'square' }); plot.point({ shape: 'circle' }); plot.point(); })).toEqual([]);
    });
    it('warns on waffle', () => {
        expect(captureWarnings(() => plot.waffle({ shape: 'triangle' })).some((w) => /waffle\(\{ shape: "triangle" \}\)/.test(w))).toBe(true);
        expect(captureWarnings(() => { for (const shape of ['square', 'circle']) plot.waffle({ shape }); plot.waffle(); })).toEqual([]);
    });
    it('names the replacement for a waffle\'s old values', () => {
        expect(captureWarnings(() => plot.waffle({ shape: 'rect' })).some((w) => /'square'/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.waffle({ shape: 'symbol' })).some((w) => /`symbol` channel/.test(w))).toBe(true);
    });
});

describe('sizes', () => {
    it('dotStack warns when size is not a constant', () => {
        expect(captureWarnings(() => plot.dotStack({ channels: { x: { field: 'b' }, size: { field: 's' } } })).some((w) => /dotStack\(\): `size`/.test(w))).toBe(true);
        expect(captureWarnings(() => { plot.dotStack({ size: 9, channels: { x: { field: 'b' } } }); plot.dotStack({ channels: { x: { field: 'b' } } }); })).toEqual([]);
    });
    it('a point never paints a negative radius', async () => {
        const el = await mount({
            schema: { ...xy, s: { type: 'quantitative', domain: [-5, 5] } }, data: [{ x: 1, y: 50, s: -5 }],
            marks: [plot.point({ channels: { ...at, size: { field: 's', scale: null } } })],
        });
        expect(nodesOf(el, 'circle')[0].r).toBe(0);
    });
});

describe('a Date series', () => {
    const d1 = new Date(2020, 0, 1), d2 = new Date(2021, 0, 1);
    it('area tags its nodes with the value, as line does', async () => {
        const schema = { ...xy, s: { type: 'temporal' } };
        const data = [{ x: 0, y: 1, s: d1 }, { x: 1, y: 2, s: new Date(+d1) }, { x: 0, y: 5, s: d2 }, { x: 1, y: 6, s: new Date(+d2) }];
        const channels = { ...at, series: { field: 's' } };
        const tagsOf = async (mark) => nodesOf(await mount({ schema, data, marks: [mark] }), 'path, circle').map((n) => n.series);
        const area = await tagsOf(plot.area({ handles: true, channels }));
        const line = await tagsOf(plot.line({ handles: true, channels }));
        expect(area.every((s) => s instanceof Date)).toBe(true);
        expect(new Set(area.map(Number))).toEqual(new Set(line.map(Number)));
    });
    it('a series path is locked only when every row of the series is', () => {
        const feature = { seriesKey: 's' };
        const rows = [{ s: d1, free: false }, { s: new Date(+d1), free: true }, { s: d2, free: false }];
        const isLocked = (row) => !row.free;
        // Equal but distinct Dates are one series: its second row is free.
        expect(isNodeLocked({ series: d1 }, feature, rows, isLocked)).toBe(false);
        expect(isNodeLocked({ series: new Date(+d2) }, feature, rows, isLocked)).toBe(true);
    });
});

describe('the raw-channel warning', () => {
    it('does not call every mark a text mark', () => {
        const seen = captureWarnings(() => rawChannel({ curve: { datum: 'step' } }, 'curve', {}, 'linear'));
        expect(seen.length).toBe(1);
        expect(seen[0]).not.toMatch(/text mark/);
    });
});

describe('a corner radius is cornerRadius', () => {
    const cat = { schema: cats, data: [{ c: 'a', v: 40 }, { c: 'b', v: 70 }] };
    const bars = { x: { field: 'c' }, y: { field: 'v' } };
    it('on bar, as an option and a theme token', async () => {
        const own = nodesOf(await mount({ ...cat, marks: [plot.barY({ cornerRadius: 4, channels: bars })] }), 'rect');
        expect(own.every((n) => n.rx === 4)).toBe(true);
        const themed = nodesOf(await mount({ ...cat, theme: { marks: { bar: { cornerRadius: 3 } } }, marks: [plot.barY({ channels: bars })] }), 'rect');
        expect(themed.every((n) => n.rx === 3)).toBe(true);
    });
    it('on rect, as an option and a channel', async () => {
        const own = nodesOf(await mount({ ...cat, marks: [plot.rect({ cornerRadius: 5, channels: bars })] }), 'rect');
        expect(own.every((n) => n.rx === 5)).toBe(true);
        const chan = nodesOf(await mount({ ...cat, marks: [plot.rect({ channels: { ...bars, cornerRadius: { value: 6 } } })] }), 'rect');
        expect(chan.every((n) => n.rx === 6)).toBe(true);
    });
    it('on sticker', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50, t: 'hi' }], marks: [plot.sticker({ cornerRadius: 9, channels: { ...at, text: { field: 't' } } })] });
        expect(nodesOf(el, 'rect').every((n) => n.rx === 9)).toBe(true);
    });
    it('the old names warn', async () => {
        expect(captureWarnings(() => plot.barY({ rx: 3 })).some((w) => /rx/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.rect({ rx: 3 })).some((w) => /rx/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.sticker({ radius: 3 })).some((w) => /radius/.test(w))).toBe(true);
        expect(captureWarnings(() => plot.rect({ channels: { rx: { value: 3 } } })).some((w) => /`cornerRadius`/.test(w))).toBe(true);
        const { seen } = await mountWarned({ ...cat, theme: { marks: { bar: { rx: 3 } } }, marks: [plot.barY({ channels: bars })] });
        expect(seen.some((w) => /marks\.bar\.cornerRadius/.test(w))).toBe(true);
    });
});

describe('shape takes its shape from symbol', () => {
    it('the symbol shorthand draws one shape for every row', async () => {
        const el = await mount({ schema: xy, data: [{ x: 1, y: 50 }], marks: [plot.shape({ symbol: 'M0,0 L2,0 L1,2 Z', channels: at })] });
        const [node] = nodesOf(el, 'path');
        expect(node.points.length).toBe(3);
    });
    it('a path option warns as unknown', () => {
        expect(captureWarnings(() => plot.shape({ path: 'star' })).some((w) => /path/.test(w))).toBe(true);
    });
});

describe('one handles rule', () => {
    const tschema = { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] }, intercept: { type: 'quantitative' }, slope: { type: 'quantitative' }, s: { type: 'quantitative' } };
    const tdata = [{ intercept: 2, slope: 0.5, s: 1 }];
    const line = { intercept: { field: 'intercept' }, slope: { field: 'slope' } };
    const circles = (el) => nodesOf(el, 'circle').filter((n) => n.stroke !== 'transparent' || n.fill !== 'transparent');

    it('needle: the hub is ink, always drawn and never a row handle', async () => {
        const schema = { v: { type: 'quantitative', domain: [0, 100] } };
        const data = [{ v: 40 }];
        const hubs = async (o) => nodesOf(await mount({ schema, data, marks: [plot.needle(o)] }), 'circle');
        const inert = await hubs({ channels: { theta: { field: 'v' } } });
        const edited = await hubs({ channels: { theta: { field: 'v', edit: edit.rotate() } } });
        expect(inert.length).toBe(1);
        expect(edited.length).toBe(1);
        expect(inert[0].rowHandle).toBeUndefined();
        expect(edited[0].rowHandle).toBeUndefined();
        // Default: handle paint, as before. `false` and 'hit' paint it in the needle's ink.
        expect(inert[0].fill).toBe(edited[0].fill);
        const plain = await hubs({ handles: false, fill: 'red', channels: { theta: { field: 'v' } } });
        expect(plain.length).toBe(1);
        expect(plain[0].fill).toBe('red');
    });
    it('trendBand: grips show with an edit unless handles is false', async () => {
        const band = (o) => plot.trendBand({ ...o, channels: { ...line, interceptSpread: { field: 's', edit: edit.trend.interceptSpread() } } });
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [band({})] })).length).toBeGreaterThan(0);
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [band({ handles: false })] })).length).toBe(0);
    });
    it('trend: an inert trend draws grips only for handles: true', async () => {
        expect(circles(await mount({ schema: tschema, data: tdata, marks: [plot.trend({ channels: line })] })).length).toBe(0);
        const ink = circles(await mount({ schema: tschema, data: tdata, marks: [plot.trend({ handles: true, channels: line })] }));
        expect(ink.length).toBeGreaterThan(0);
        expect(ink.every((n) => n.rowHandle === false)).toBe(true);
    });
    it('a stacked bar and a pie draw boundary dots for handles: true without an edit', async () => {
        const schema = { c: { type: 'categorical', domain: ['a'] }, k: { type: 'categorical', domain: ['p', 'q'] }, v: { type: 'quantitative', domain: [0, 100] } };
        const data = [{ c: 'a', k: 'p', v: 30 }, { c: 'a', k: 'q', v: 20 }];
        const stacked = (o) => plot.barY({ ...o, channels: { x: { field: 'c' }, y: { field: 'v' }, stack: { field: 'k' } } });
        expect(circles(await mount({ schema, data, marks: [stacked({})] })).length).toBe(0);
        expect(circles(await mount({ schema, data, marks: [stacked({ handles: true })] })).length).toBe(1);
        expect(circles(await mount({ schema, data, marks: [stacked({ edits: [edit.stack.edge()] })] })).length).toBe(1);
        const pie = (o) => plot.arc({ ...o, channels: { theta: { field: 'v' }, stack: { field: 'k' } } });
        expect(circles(await mount({ schema, data, marks: [pie({})] })).length).toBe(0);
        expect(circles(await mount({ schema, data, marks: [pie({ handles: true })] })).length).toBe(1);
    });
});

describe('a span with one end given', () => {
    const cat = { schema: { c: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 100] } }, data: [{ c: 'a', v: 50 }] };
    // Inner plot 300x200: v = 50 is y = 100, the baseline (0) is y = 200.
    it('bar runs from the baseline to the given end', async () => {
        const [node] = nodesOf(await mount({ ...cat, marks: [plot.barY({ channels: { x: { field: 'c' }, y2: { field: 'v' } } })] }), 'rect');
        expect(node.y).toBeCloseTo(100);
        expect(node.height).toBeCloseTo(100);
    });
    it('rect runs from the baseline to the given end', async () => {
        const [node] = nodesOf(await mount({ ...cat, marks: [plot.rect({ channels: { x: { field: 'c' }, y2: { field: 'v' } } })] }), 'rect');
        expect(node.y).toBeCloseTo(100);
        expect(node.height).toBeCloseTo(100);
    });
    it('area fills from the baseline to the given end', async () => {
        const data = [{ x: 0, v: 50 }, { x: 3, v: 50 }];
        const schema = { x: { type: 'quantitative', domain: [0, 3] }, v: { type: 'quantitative', domain: [0, 100] } };
        const [node] = nodesOf(await mount({ schema, data, marks: [plot.areaY({ channels: { x: { field: 'x' }, y2: { field: 'v' } } })] }), 'path');
        const ys = node.points.map((p) => p[1]);
        expect(Math.min(...ys)).toBeCloseTo(100);
        expect(Math.max(...ys)).toBeCloseTo(200);
    });
    it('tick spans from the baseline to the given end', async () => {
        const schema = { x: { type: 'quantitative', domain: [0, 3] }, y: { type: 'quantitative', domain: [0, 100] } };
        const [node] = nodesOf(await mount({ schema, data: [{ x: 2, y: 50 }], marks: [plot.tickY({ channels: { x2: { field: 'x' }, y: { field: 'y' } } })] }), 'line');
        expect(Math.min(node.x1, node.x2)).toBeCloseTo(0);
        expect(Math.max(node.x1, node.x2)).toBeCloseTo(200);
    });
});
