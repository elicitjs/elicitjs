// @vitest-environment jsdom
// Stages: a probe click that settles every edit of a stage advances it once, and
// nextStage stops one past the last stage an edit declares.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('a probe click that settles two marks', () => {
    it('advances the stage once', async () => {
        const stages = [];
        const el = Elicit({
            width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
            stage: 0,
            schema: {
                x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] },
                s: { type: 'quantitative', domain: [0, 40] },
            },
            data: [{ x: 50, y: 50, s: 10 }],
            marks: [
                plot.point({ channels: { x: { field: 'x', edit: edit.move({ pick: 'probe', stage: 0 }) }, y: { value: 100 } } }),
                plot.point({ channels: { y: { field: 'y', edit: edit.move({ pick: 'probe', stage: 0 }) }, x: { value: 100 } } }),
                plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's', edit: edit.resize({ pick: 'probe', stage: 1 }) } } }),
            ],
        });
        attach(el);
        el.on('stage', (s) => stages.push(s));
        await tick();
        el.emit({ type: 'hover', x: 120, y: 120 });
        el.emit({ type: 'click', x: 120, y: 120 });
        // Both stage-0 edits settled on the one click.
        expect(el.getData()[0]).toMatchObject({ x: 30, y: 70 });
        expect(el.getStage()).toBe(1);
        expect(stages).toEqual([1]);
    });
});

describe('nextStage stops at done', () => {
    it('one past the last stage any edit declares', async () => {
        const { el } = scatter([edit.move({ channels: ['x'], stage: 0 }), edit.move({ channels: ['y'], stage: 1 })]);
        await tick();
        const seen = [];
        el.on('stage', (n) => seen.push(n));
        el.nextStage();
        el.nextStage();
        el.nextStage();
        el.nextStage();
        expect(el.getStage()).toBe(2);
        expect(seen).toEqual([1, 2]);
    });
});
