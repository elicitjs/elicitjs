// @vitest-environment jsdom
// Eased effects (`effects.motion`): states fade in and out on the chart's
// motion clock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';
import { createMotion } from '../src/core/motion.js';
import { blendStyle } from '../src/core/engine/fade.js';

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => { vi.useRealTimers(); });

const frames = (n) => { for (let k = 0; k < n; k++) vi.advanceTimersByTime(16); };
const mounted = [];
afterEach(() => { mounted.splice(0).forEach((c) => { c.destroy(); c.dom().remove(); }); });
const mount = (chart) => { document.body.appendChild(chart.dom()); mounted.push(chart); return chart; };

const circles = (chart) => [...chart.dom().querySelectorAll('g.mark-layer circle')];
const circleOf = (chart, i) => circles(chart).find((c) => c.__data__ && c.__data__.index === i);
const opacityOf = (chart, i) => { const o = circleOf(chart, i).style.opacity; return o === '' ? 1 : Number(o); };
const over = (chart, i) => { vi.advanceTimersByTime(16); chart.emit({ type: 'pointerover', node: circleOf(chart, i).__data__ }); };
const out = (chart, i) => { vi.advanceTimersByTime(16); chart.emit({ type: 'pointerout', node: circleOf(chart, i).__data__ }); };
const outlineOpacity = (chart) => {
    const o = chart.dom().querySelector('g.effects-data > *');
    return o ? Number(o.getAttribute('opacity') ?? o.style.opacity ?? 1) : 0;
};

const spec = (motion, effects = { hovered: { others: { opacity: 0.2 } } }) => ({
    width: 300, height: 200, motion, effects,
    schema: { x: { type: 'quantitative', domain: [0, 4] }, y: { type: 'quantitative', domain: [0, 100] } },
    data: [0, 1, 2].map((x) => ({ x, y: 50 })),
    marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })],
});

describe('a track that starts a key elsewhere', () => {
    it('eases a new key in from `start`', () => {
        const motion = createMotion(200);
        const track = motion.track('t');
        vi.advanceTimersByTime(16);
        motion.begin();
        const first = track.step(new Map([['a', { w: 100 }]]), { start: () => ({ w: 0 }) }).get('a').w;
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThan(100);
        expect(motion.moving()).toBe(true);
    });
});

describe('blendStyle', () => {
    const node = { opacity: 1, fill: '#ff0000', strokeWidth: 2 };
    it('is the plain merge at full weight', () => {
        expect(blendStyle(node, [{ props: { opacity: 0.2 }, w: 1 }, { props: { fill: '#0000ff' }, w: 1 }], 'pointer'))
            .toEqual({ opacity: 0.2, fill: '#0000ff', cursor: 'pointer' });
    });
    it('goes part-way from the node\'s own paint', () => {
        const s = blendStyle(node, [{ props: { opacity: 0.2, strokeWidth: 4, fill: '#0000ff' }, w: 0.5 }], null);
        expect(s.opacity).toBeCloseTo(0.6);
        expect(s.strokeWidth).toBeCloseTo(3);
        expect(s.fill).toBe('rgb(128, 0, 128)');
    });
    it('eases a filter from doing nothing', () => {
        expect(blendStyle({}, [{ props: { filter: 'brightness(0.8)' }, w: 0.5 }], null).filter).toBe('brightness(0.9)');
    });
});

describe('effects.motion', () => {
    it('fades a mute and its outline in, then out, by default', () => {
        const chart = mount(Elicit(spec(undefined)));
        frames(2);
        over(chart, 0);
        const early = opacityOf(chart, 1);
        expect(early).toBeGreaterThan(0.2);
        expect(early).toBeLessThan(1);
        const ring = outlineOpacity(chart);
        expect(ring).toBeGreaterThan(0);
        expect(ring).toBeLessThan(1);
        frames(40);
        expect(opacityOf(chart, 1)).toBeCloseTo(0.2);
        expect(outlineOpacity(chart)).toBe(1);

        out(chart, 0);
        expect(opacityOf(chart, 1)).toBeGreaterThan(0.2);
        expect(opacityOf(chart, 1)).toBeLessThan(1);
        expect(outlineOpacity(chart)).toBeGreaterThan(0); // still fading out
        frames(40);
        expect(opacityOf(chart, 1)).toBe(1);
        expect(outlineOpacity(chart)).toBe(0);
    });

    it('switches a plain hover at once by default, and fades it with motion: true', () => {
        const plain = mount(Elicit(spec(undefined, {})));
        frames(2);
        over(plain, 0);
        expect(outlineOpacity(plain)).toBe(1);
        const eased = mount(Elicit(spec(undefined, { motion: true })));
        frames(2);
        over(eased, 0);
        expect(outlineOpacity(eased)).toBeLessThan(1);
    });

    it('motion: false switches a mute at once, and so does spec.motion: false', () => {
        const off = mount(Elicit(spec(undefined, { motion: false, hovered: { others: { opacity: 0.2 } } })));
        frames(2);
        over(off, 0);
        expect(opacityOf(off, 1)).toBe(0.2);
        const still = mount(Elicit(spec(false)));
        frames(2);
        over(still, 0);
        expect(opacityOf(still, 1)).toBe(0.2);
    });

    it('a linked chart fades the hover it receives, by default', () => {
        const ds = Elicit.dataset({
            schema: { x: { type: 'quantitative', domain: [0, 4] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [0, 1, 2].map((x) => ({ x, y: 50 })),
        });
        const view = { width: 300, height: 200, marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } } })] };
        const A = mount(ds.chart(view));
        const B = mount(ds.chart(view));
        frames(2);
        over(A, 0);
        const b = opacityOf(B, 2);
        expect(b).toBeGreaterThan(0.3);
        expect(b).toBeLessThan(1);
        frames(40);
        expect(opacityOf(B, 2)).toBeCloseTo(0.3);
    });

    it('warns on a value that is not a boolean', () => {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(true);
        try { Elicit(spec(undefined, { motion: 'yes' })).destroy(); } finally { console.warn = orig; }
        expect(seen.some((w) => w.includes('effects.motion'))).toBe(true);
    });
});
