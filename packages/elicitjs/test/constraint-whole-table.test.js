// @vitest-environment jsdom
// A proposal with no active row (line.draw, moveSeries, a plane rotate) still meets
// ordering, follow, symmetric and maintainSum: each judges every row it changed.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';

const { ordering, follow, symmetric, maintainSum } = constraints;
const tick = () => new Promise((r) => setTimeout(r, 0));
const whole = (field) => ({ activeIndex: null, field, fields: [field] });

afterEach(() => setWarnings(true));

const OLD = [{ x: 0, lo: 1, mean: 2, hi: 3 }, { x: 1, lo: 1, mean: 2, hi: 3 }];

describe('ordering, no active row', () => {
    it('push holds the field that moved and pushes its neighbours', () => {
        const out = applyConstraint(ordering({ field: ['lo', 'mean', 'hi'] }), [OLD[0], { ...OLD[1], mean: 9 }], OLD, whole('mean'));
        expect(out[1]).toEqual({ x: 1, lo: 1, mean: 9, hi: 9 });
        expect(out[0]).toBe(OLD[0]);
    });

    it('reject refuses a row it breaks', () => {
        const c = ordering({ field: ['lo', 'mean', 'hi'], strategy: 'reject' });
        expect(applyConstraint(c, [OLD[0], { ...OLD[1], mean: 9 }], OLD, whole('mean'))).toBe(false);
        expect(applyConstraint(c, [OLD[0], { ...OLD[1], mean: 2.5 }], OLD, whole('mean'))).toBeUndefined();
    });

    it('refuses a broken row where two fields moved, or a new one', () => {
        const c = ordering({ field: ['lo', 'mean', 'hi'] });
        expect(applyConstraint(c, [OLD[0], { ...OLD[1], lo: 5, hi: 0 }], OLD, whole('lo'))).toBe(false);
        expect(applyConstraint(c, [...OLD, { x: 2, lo: 5, mean: 4, hi: 3 }], OLD, whole('mean'))).toBe(false);
    });

    it('leaves a seeded broken row alone when its ordered fields did not move', () => {
        const old = [{ x: 0, lo: 5, mean: 2, hi: 3 }];
        expect(applyConstraint(ordering({ field: ['lo', 'mean', 'hi'] }), [{ ...old[0], x: 1 }], old, whole('x'))).toBeUndefined();
    });
});

describe('follow and symmetric, no active row', () => {
    it('follow moves the followers of every row whose lead moved', () => {
        const out = applyConstraint(follow({ field: ['lo', 'hi'], lead: 'mean' }),
            [{ ...OLD[0], mean: 4 }, { ...OLD[1], mean: 9 }], OLD, whole('mean'));
        expect(out).toEqual([{ x: 0, lo: 3, mean: 4, hi: 5 }, { x: 1, lo: 8, mean: 9, hi: 10 }]);
    });

    it('symmetric mirrors the partner of every row where one of the pair moved', () => {
        const out = applyConstraint(symmetric({ field: ['lo', 'hi'], about: 'mean' }),
            [{ ...OLD[0], hi: 5 }, OLD[1]], OLD, whole('hi'));
        expect(out[0]).toEqual({ x: 0, lo: -1, mean: 2, hi: 5 });
        expect(out[1]).toBe(OLD[1]);
    });
});

describe('maintainSum, no active row', () => {
    const old = [{ v: 50 }, { v: 50 }];

    it('cap bounds the one row that changed', () => {
        expect(applyConstraint(maintainSum({ total: 100 }), [{ v: 90 }, old[1]], old, whole('v'))).toEqual([{ v: 50 }, { v: 50 }]);
    });

    it('cap refuses several changed rows over the total, and accepts them within it', () => {
        expect(applyConstraint(maintainSum({ total: 100 }), [{ v: 60 }, { v: 60 }], old, whole('v'))).toBe(false);
        expect(applyConstraint(maintainSum({ total: 100 }), [{ v: 40 }, { v: 30 }], old, whole('v'))).toBeUndefined();
    });

    it('redistribute holds the one row that changed and scales the rest', () => {
        const out = applyConstraint(maintainSum({ total: 100, strategy: 'redistribute' }), [{ v: 80 }, old[1]], old, whole('v'));
        expect(out).toEqual([{ v: 80 }, { v: 20 }]);
    });

    it('redistribute refuses several changed rows that miss the total', () => {
        const c = maintainSum({ total: 100, strategy: 'redistribute' });
        expect(applyConstraint(c, [{ v: 60 }, { v: 60 }], old, whole('v'))).toBe(false);
        expect(applyConstraint(c, [{ v: 70 }, { v: 30 }], old, whole('v'))).toBeUndefined();
    });
});

describe('a line.draw over an ordered band', () => {
    it('cannot push the mean past hi', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 220, height: 120, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: {
                x: { type: 'quantitative', domain: [0, 4] },
                lo: { type: 'quantitative', domain: [0, 100] },
                mean: { type: 'quantitative', domain: [0, 100] },
                hi: { type: 'quantitative', domain: [0, 100] },
            },
            data: [0, 1, 2, 3, 4].map((x) => ({ x, lo: 10, mean: 20, hi: 30 })),
            constraints: [ordering({ field: ['lo', 'mean', 'hi'] })],
            marks: [plot.lineY({ channels: { x: { field: 'x' }, y: { field: 'mean' } }, edits: [edit.line.draw()] })],
        });
        document.body.appendChild(el.dom());
        await tick();
        el.emit({ type: 'dragstart', x: 0, y: 10 });
        for (let x = 0; x <= 200; x += 10) el.emit({ type: 'drag', x, y: 10 });
        el.emit({ type: 'dragend', x: 200, y: 10 });
        const data = el.getData();
        expect(data.some((d) => d.mean > 50)).toBe(true);
        for (const d of data) expect(d.hi).toBeGreaterThanOrEqual(d.mean);
        el.destroy();
    });
});
