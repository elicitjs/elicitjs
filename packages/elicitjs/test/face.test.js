// @vitest-environment jsdom
// plot.face: its paint options reach every part, and a drag on a part writes that
// part's field alone.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// Inner plot 300x200.
const frame = { width: 320, height: 220, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

/** Mount a chart and wait for its first render. */
async function mount(spec) {
    const el = Elicit({ ...frame, ...spec });
    attach(el);
    await tick();
    return el;
}
/** The scene nodes bound to the drawn elements matching `selector`. */
const nodesOf = (el, selector) => [...el.dom().querySelectorAll(selector)].map((n) => n.__data__).filter(Boolean);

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

// The docs' faces (/marks/face), driven through their parts' nodes.
const q = (domain = [-1, 1]) => ({ type: 'quantitative', domain });
const faceChart = (spec, size = [340, 320]) => {
    const el = Elicit({
        width: size[0], height: size[1], margins: { top: 12, right: 12, bottom: 12, left: 12 }, motion: false, ...spec,
    });
    attach(el);
    return el;
};
/** The first drawn node of a part, by its mark id. */
const part = (el, id, pick = (n) => true) => ({ ...nodesOf(el, 'circle, ellipse, line, path').find((n) => n.featureId === id && pick(n)) });
/** A drag on `node` from `from` by (dx, dy), in steps. */
function dragBy(el, node, from, dx, dy, extra = {}) {
    el.emit({ type: 'dragstart', node, ...from, ...extra });
    for (let i = 1; i <= 4; i++) el.emit({ type: 'drag', node, x: from.x + dx * i / 4, y: from.y + dy * i / 4, ...extra });
    el.emit({ type: 'dragend', node, x: from.x + dx, y: from.y + dy, ...extra });
}
const centre = (n) => ({ x: n.cx, y: n.cy });

describe('face parts', () => {
    it('the mouth draws a visible path and a wider hit path, and a drag on it is signed', async () => {
        const el = faceChart({
            data: [{ valence: 0.3, arousal: 0.1 }],
            schema: { valence: q(), arousal: q() },
            marks: [plot.face({ channels: {
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                eyeScale: { field: 'arousal', edit: edit.slide({ axis: 'x', increase: 'right' }) },
            } })],
        }, [320, 320]);
        await tick();
        expect(el.dom().querySelectorAll('path.mark-line')).toHaveLength(2);
        const v0 = el.getData()[0].valence;
        const mouth = part(el, 'face/mouth', (n) => n.pointerEvents !== 'none');
        dragBy(el, mouth, centre(mouth), 0, -100);
        await tick();
        const up = el.getData()[0].valence;
        expect(up).toBeGreaterThan(v0 + 0.2);
        const again = part(el, 'face/mouth', (n) => n.pointerEvents !== 'none');
        dragBy(el, again, centre(again), 0, 100);
        expect(el.getData()[0].valence).toBeLessThan(up - 0.2);
    });

    it('the head moves the face and an eye widens without moving it', async () => {
        const el = faceChart({
            data: [{ px: 0.1, py: 0.1, valence: 0.4, arousal: 0.2 }],
            schema: { px: q(), py: q(), valence: q(), arousal: q() },
            marks: [plot.face({ size: 62, channels: {
                x: { field: 'px', edit: edit.move({ channels: ['x', 'y'] }) }, y: { field: 'py' },
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                eyeScale: { field: 'arousal', edit: edit.slide({ axis: 'x', increase: 'right' }) },
            } })],
        });
        await tick();
        // The head paints; the box under it takes the press.
        const box = part(el, 'face/frame');
        const before = el.getData()[0];
        dragBy(el, box, { x: box.cx, y: box.cy + box.r * 0.72 }, 55, 0);
        await tick();
        const moved = el.getData()[0];
        expect(moved.px).toBeGreaterThan(before.px + 0.05);
        expect(moved.valence).toBe(before.valence);
        expect(moved.arousal).toBe(before.arousal);

        expect(el.dom().querySelectorAll('ellipse.mark')).toHaveLength(2);
        const eye = part(el, 'face/eye-right');
        dragBy(el, eye, centre(eye), 60, 0);
        const widened = el.getData()[0];
        expect(widened.arousal).toBeGreaterThan(moved.arousal + 0.05);
        expect(widened.px).toBe(moved.px);
        expect(widened.py).toBe(moved.py);
    });

    it('a small drag on a part makes a small change, on the axis its edit reads', async () => {
        const el = faceChart({
            data: [{ curve: 0.7, smirk: 0.5, aperture: 0.6, squint: 0.2, browH: 0.5, browT: 0.4 }],
            schema: { curve: q([0, 1]), smirk: q([0, 1]), aperture: q([0, 1]), squint: q([0, 1]), browH: q([0, 1]), browT: q([0, 1]) },
            marks: [plot.face({ channels: {
                mouthCurve: { field: 'curve', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                mouthAsym: { field: 'smirk', edit: edit.slide({ axis: 'x', increase: 'right' }) },
                eyeScale: { field: 'aperture', edit: edit.slide({ axis: 'x', increase: 'right' }) },
                eyeSquint: { field: 'squint', edit: edit.slide({ axis: 'y', increase: 'down' }) },
                browHeight: { field: 'browH', edit: edit.move({ channels: ['y'] }) },
                browTilt: { field: 'browT', edit: edit.slide({ axis: 'x', increase: 'right' }) },
            } })],
        }, [340, 340]);
        await tick();
        const start = el.getData()[0];
        const brow = el.scene({ mark: 'face/brow-left' })[0];
        dragBy(el, brow, brow.center, 0, -12);
        const nudged = el.getData()[0];
        // No grab jump: a 12px nudge is a small change.
        expect(nudged.browH).toBeGreaterThan(start.browH);
        expect(nudged.browH).toBeLessThan(start.browH + 0.45);
        expect(Math.abs(nudged.browT - start.browT)).toBeLessThan(0.05);

        const mouth = part(el, 'face/mouth', (n) => n.pointerEvents !== 'none');
        dragBy(el, mouth, centre(mouth), 14, 0);
        const smirked = el.getData()[0];
        expect(smirked.smirk).toBeGreaterThan(nudged.smirk);
        expect(Math.abs(smirked.curve - nudged.curve)).toBeLessThan(0.05);
    });

    it('a resize of the head grows the eyes with it', async () => {
        const el = faceChart({
            data: [{ mag: 55, valence: 0.4 }],
            schema: { mag: q([30, 90]), valence: q() },
            marks: [plot.face({ channels: {
                size: { field: 'mag', scale: { range: [30, 92] }, edit: edit.resize() },
                mouthCurve: { field: 'valence', edit: edit.slide({ axis: 'y', increase: 'up' }) },
            } })],
        });
        await tick();
        const rx = () => Number(el.dom().querySelector('ellipse.mark').getAttribute('rx'));
        const rx0 = rx();
        const mag0 = el.getData()[0].mag;
        const box = part(el, 'face/frame');
        dragBy(el, box, { x: box.cx, y: box.cy + box.r * 0.72 }, 0, box.r * (1.4 - 0.72));
        await tick();
        expect(el.getData()[0].mag).toBeGreaterThan(mag0 + 1);
        expect(rx()).toBeGreaterThan(rx0 + 0.5);
    });

    it('guide: { track } draws a dashed segment for each brow', async () => {
        const el = faceChart({
            data: [{ brow: 0.5 }],
            schema: { brow: q([0, 1]) },
            marks: [plot.face({ channels: {
                browHeight: { field: 'brow', edit: edit.move({ channels: ['y'], guide: { track: true } }) },
            } })],
        }, [320, 300]);
        await tick();
        expect(el.dom().querySelectorAll('line[stroke-dasharray="3 3"]').length).toBeGreaterThanOrEqual(2);
    });
});

describe('face create', () => {
    it('a click on an empty day adds a face there; unique turns away a taken day', async () => {
        const el = Elicit({
            width: 560, height: 300, margins: { top: 16, right: 20, bottom: 32, left: 34 }, motion: false,
            axes: { x: {}, y: {} },
            data: [{ day: 'Mon', mood: 0.7 }, { day: 'Wed', mood: 0.4 }, { day: 'Sat', mood: 0.9 }],
            schema: {
                day: { type: 'ordinal', domain: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
                mood: q([0, 1]),
            },
            constraints: [constraints.unique({ field: 'day' })],
            marks: [plot.face({
                size: 24,
                channels: {
                    x: { field: 'day' }, y: { field: 'mood' },
                    mouthCurve: { field: 'mood', edit: edit.slide({ axis: 'y', increase: 'up' }) },
                },
                edits: [edit.create({ channels: ['x', 'y'] })],
            })],
        });
        attach(el);
        await tick();
        // Inner plot 506 x 252; a day's band centre, and mood on y.
        const dayAt = (i, mood) => ({ x: (i + 0.5) / 7 * 506, y: (1 - mood) * 252 });
        expect(el.getData()).toHaveLength(3);
        el.emit({ type: 'click', ...dayAt(6, 0.6) });
        await tick();
        let rows = el.getData();
        expect(rows).toHaveLength(4);
        expect(rows[3].day).toBe('Sun');
        el.emit({ type: 'click', ...dayAt(0, 0.3) });
        await tick();
        rows = el.getData();
        expect(rows).toHaveLength(4);
        const mon = rows.filter((d) => d.day === 'Mon');
        expect(mon).toHaveLength(1);
        expect(mon[0].mood).toBeCloseTo(0.7, 2);
    });
});
