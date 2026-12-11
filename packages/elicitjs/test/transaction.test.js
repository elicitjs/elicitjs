// @vitest-environment jsdom
// `transaction()` holds one undo entry open across any number of commits, whoever
// makes them: `set`, a control, a gesture.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, edit } from '../src/index.js';
import { tick, mount, attach } from './helpers.js';

const spec = () => ({
    width: 300, height: 200,
    schema: {
        x: { type: 'quantitative', domain: [0, 100] },
        y: { type: 'quantitative', domain: [0, 100] },
        w: { type: 'quantitative', domain: [10, 200] },
    },
    data: [{ x: 50, y: 50, w: 80 }, { x: 20, y: 20, w: 40 }],
    marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move({ name: 'y' }) } } })],
});

describe('transaction()', () => {
    it('groups nested callbacks across a chart and dataset, even after a scene read', async () => {
        const el = mount(spec());
        await tick();
        const writes = [];
        let draws = 0;
        el.on('render', () => draws++);
        el.on('change', rows => writes.push(rows[0].x));
        el.dataset.transaction(() => {
            el.transaction(() => el.set('x', 60));
            expect(draws).toBe(0);
            el.scene();
            expect(draws).toBe(1);
            el.set('x', 70);
            el.set('x', 80);
        });
        expect(draws).toBe(2);
        expect(writes).toEqual([60, 70, 80]);
        el.undo();
        expect(el.getData()[0].x).toBe(50);
        expect(el.canUndo()).toBe(false);
        el.redo();
        expect(el.getData()[0].x).toBe(80);
    });

    it('closes and draws after a throw, retaining completed writes', async () => {
        const el = mount(spec());
        await tick();
        let draws = 0;
        el.on('render', () => draws++);
        expect(() => el.transaction(() => {
            el.set('x', 60);
            el.transaction(() => { el.set('x', 70); throw new Error('stop'); });
        })).toThrow('stop');
        expect(draws).toBe(1);
        el.set('x', 80);
        el.undo();
        expect(el.getData()[0].x).toBe(70);
        el.undo();
        expect(el.getData()[0].x).toBe(50);
    });

    it('ends the group at a reseed and leaves later writes independent', () => {
        const ds = Elicit.dataset({ schema: spec().schema, data: spec().data });
        ds.transaction(() => {
            ds.set('x', 60);
            ds.setData(spec().data);
            ds.set('x', 70);
            ds.set('x', 80);
        });
        ds.undo();
        expect(ds.getData()[0].x).toBe(70);
        ds.undo();
        expect(ds.canUndo()).toBe(false);
    });

    it('rejects async functions before invocation and closes on returned promises', () => {
        const ds = Elicit.dataset({ schema: spec().schema, data: spec().data });
        expect(() => ds.transaction(async () => ds.set('x', 60))).toThrow(/synchronous/);
        expect(ds.canUndo()).toBe(false);
        expect(() => ds.transaction(() => {
            ds.set('x', 70);
            return Promise.reject(new Error('later'));
        })).toThrow(/synchronous/);
        ds.set('x', 80);
        ds.undo();
        expect(ds.getData()[0].x).toBe(70);
    });

    it('makes several set() calls one undo entry', async () => {
        const el = mount(spec());
        await tick();
        const end = el.transaction();
        el.set('w', 120, { index: 0 });
        el.set('x', 60, { index: 0 });
        el.set('w', 140, { index: 0 });
        end();
        expect(el.getData()[0]).toEqual({ x: 60, y: 50, w: 140 });
        expect(el.undo()).toBe(true);
        expect(el.getData()[0]).toEqual({ x: 50, y: 50, w: 80 });
        expect(el.canUndo()).toBe(false);
        expect(el.redo()).toBe(true);
        expect(el.getData()[0]).toEqual({ x: 60, y: 50, w: 140 });
    });

    it('spans a set() and a controlled edit', async () => {
        const el = mount(spec());
        await tick();
        const end = el.transaction();
        el.set('w', 120, { index: 1 });
        el.control('y', 1).set(90);
        end();
        expect(el.getData()[1]).toMatchObject({ w: 120 });
        expect(el.getData()[1].y).toBeCloseTo(90, 6);
        el.undo();
        expect(el.getData()[1]).toEqual({ x: 20, y: 20, w: 40 });
        expect(el.canUndo()).toBe(false);
    });

    it('closes once: commits after end() are their own entries', async () => {
        const el = mount(spec());
        await tick();
        const end = el.transaction();
        el.set('w', 120, { index: 0 });
        end();
        end();
        el.set('w', 130, { index: 0 });
        el.undo();
        expect(el.getData()[0].w).toBe(120);
        el.undo();
        expect(el.getData()[0].w).toBe(80);
    });

    it('is closed by undo, so the next commit records again', async () => {
        const el = mount(spec());
        await tick();
        const end = el.transaction();
        el.set('w', 120, { index: 0 });
        el.undo();
        el.set('w', 130, { index: 0 });
        end();
        el.set('w', 150, { index: 0 });
        el.undo();
        expect(el.getData()[0].w).toBe(130);
    });

    it('that commits nothing leaves no entry', async () => {
        const el = mount(spec());
        await tick();
        el.transaction()();
        expect(el.canUndo()).toBe(false);
    });

    it('is the dataset\'s, shared by its charts', async () => {
        const ds = Elicit.dataset({ schema: spec().schema, data: spec().data });
        const end = ds.transaction();
        ds.set('w', 100, { index: 0 });
        ds.set('w', 110, { index: 0 });
        end();
        ds.undo();
        expect(ds.getData()[0].w).toBe(80);
    });
    describe('draws once', () => {
        it('when it closes, not for each commit inside it', async () => {
            const el = mount(spec());
            await tick();
            let draws = 0;
            el.on('render', () => { draws++; });
            const end = el.transaction();
            el.set('w', 120, { index: 0 });
            el.set('x', 60, { index: 0 });
            el.set('w', 140, { index: 0 });
            expect(draws).toBe(0);
            end();
            expect(draws).toBe(1);
            await tick();
            expect(draws).toBe(1);
        });

        it('early, before a control inside it finds its node', async () => {
            const el = mount(spec());
            await tick();
            let draws = 0;
            el.on('render', () => { draws++; });
            const end = el.transaction();
            el.set('x', 60, { index: 1 });
            el.control('y', 1).set(90);
            expect(draws).toBe(1);
            end();
            expect(draws).toBe(2);
            expect(el.getData()[1].x).toBe(60);
            expect(el.getData()[1].y).toBeCloseTo(90, 6);
        });

        it('for every chart over the dataset', async () => {
            const ds = Elicit.dataset({ schema: spec().schema, data: spec().data });
            const { marks, width, height } = spec();
            const a = attach(ds.chart({ marks, width, height }));
            const b = attach(ds.chart({ marks, width, height }));
            await tick();
            const draws = [0, 0];
            a.on('render', () => { draws[0]++; });
            b.on('render', () => { draws[1]++; });
            const end = ds.transaction();
            ds.set('x', 60, { index: 0 });
            ds.set('x', 70, { index: 0 });
            end();
            expect(draws).toEqual([1, 1]);
        });

        it('but a read inside it sees the last commit', async () => {
            const el = mount(spec());
            await tick();
            const before = el.scene({ index: 0 })[0].center.x;
            const end = el.transaction();
            el.set('x', 80, { index: 0 });
            const inside = el.scene({ index: 0 })[0].center.x;
            end();
            expect(inside).toBeGreaterThan(before);
            expect(el.scene({ index: 0 })[0].center.x).toBe(inside);
        });

        it('and draws at the end of the task when left open', async () => {
            const el = mount(spec());
            await tick();
            let draws = 0;
            el.on('render', () => { draws++; });
            const end = el.transaction();
            el.set('x', 60, { index: 0 });
            expect(draws).toBe(0);
            await Promise.resolve();
            expect(draws).toBe(1);
            el.set('x', 70, { index: 0 });
            end();
            expect(draws).toBe(2);
            el.undo();
            expect(el.getData()[0].x).toBe(50);
        });
    });
});
