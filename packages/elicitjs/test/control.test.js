// @vitest-environment jsdom
// `chart.control(name, i)`: driving a named edit from outside the chart, through the
// same scales, constraints and history a pointer goes through.
import { describe, it, expect } from 'vitest';
import { plot, edit, constraints, setWarnings } from '../src/index.js';
import { tick, mount } from './helpers.js';

setWarnings(false);

const scatter = () => mount({
    width: 380, height: 260, motion: false,
    margins: { top: 14, right: 14, bottom: 26, left: 30 },
    schema: {
        x: { type: 'quantitative', domain: [0, 100] },
        y: { type: 'quantitative', domain: [0, 100] },
        group: { type: 'categorical', domain: ['A', 'B', 'C'] },
    },
    data: [{ x: 30, y: 40, group: 'A' }, { x: 62, y: 70, group: 'B' }, { x: 78, y: 25, group: 'C' }],
    constraints: [constraints.clamp({ field: 'y', max: 80 })],
    marks: [plot.point({
        size: 7,
        channels: { x: { field: 'x' }, y: { field: 'y' }, fill: { field: 'group', edit: edit.set({ name: 'category' }) } },
        edits: [edit.move({ name: 'move', channels: ['x', 'y'] })],
    })],
});

describe('control() on a value edit and a positional edit', () => {
    it('accepts() lists a categorical domain, and set() writes a category', async () => {
        const el = scatter();
        await tick();
        expect(el.control('category', 0).accepts().values).toEqual(['A', 'B', 'C']);
        el.control('category', 0).set('C');
        expect(el.getData()[0].group).toBe('C');
    });

    it('set({ x, y }) goes through the scale and the dataset constraint, and undo reverts it', async () => {
        const el = scatter();
        await tick();
        el.control('move', 0).set({ x: 3, y: 999 });
        const d = el.getData()[0];
        expect(Math.abs(d.x - 3)).toBeLessThan(0.8);
        expect(d.y).toBe(80);
        expect(el.canRedo()).toBe(false);
        el.undo();
        expect(el.getData()[0].y).not.toBe(80);
        expect(el.canRedo()).toBe(true);
    });

    it('a live drag (begin, set, set, end) moves the point and is one undo entry', async () => {
        const el = scatter();
        await tick();
        const pre = el.getData()[0];
        const h = el.control('move', 0);
        h.begin(); h.set({ x: 10, y: 10 }); h.set({ x: 22, y: 15 }); h.end();
        expect(Math.abs(el.getData()[0].x - 22)).toBeLessThan(0.8);
        el.undo();
        const post = el.getData()[0];
        expect(Math.abs(post.x - pre.x)).toBeLessThan(0.8);
        expect(Math.abs(post.y - pre.y)).toBeLessThan(0.8);
    });
});

describe('set() and fire() on one field', () => {
    it('set() jumps to a category, fire() steps a cycle and wraps', async () => {
        const el = mount({
            width: 300, height: 190, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { kind: { type: 'categorical', domain: ['low', 'med', 'high'] } },
            data: [{ kind: 'low' }],
            marks: [plot.point({
                size: 26,
                channels: { x: { value: 150 }, y: { value: 90 }, fill: { field: 'kind', edit: edit.set({ name: 'pick' }) } },
                edits: [edit.cycle({ name: 'step', channel: 'fill' })],
            })],
        });
        await tick();
        el.control('pick', 0).set('high');
        expect(el.getData()[0].kind).toBe('high');
        el.control('step', 0).fire();
        expect(el.getData()[0].kind).toBe('low');
        el.control('step', 0).fire();
        expect(el.getData()[0].kind).toBe('med');
    });
});

describe('control() on a rotate', () => {
    it('set(degrees) lands the angle on that value', async () => {
        const el = mount({
            width: 300, height: 260, margins: { top: 20, right: 20, bottom: 20, left: 20 },
            schema: {
                x: { type: 'quantitative', domain: [0, 100] },
                y: { type: 'quantitative', domain: [0, 100] },
                theta: { type: 'quantitative', domain: [0, 360] },
            },
            data: [{ x: 50, y: 50, theta: 20 }],
            marks: [plot.rect({
                channels: {
                    x: { field: 'x' }, y: { field: 'y' }, width: { value: 90 }, height: { value: 60 },
                    angle: { field: 'theta', scale: { range: [0, 360] }, edit: edit.rotate({ name: 'spin', pick: 'direct', pivot: 'mark', fold: false }) },
                },
            })],
        });
        await tick();
        el.control('spin', 0).set(90);
        expect(Math.abs(el.getData()[0].theta - 90)).toBeLessThan(1.5);
    });
});

describe('control() on a face', () => {
    const face = () => mount({
        width: 300, height: 300, margins: { top: 12, right: 12, bottom: 12, left: 12 },
        schema: {
            smile: { type: 'quantitative', domain: [0, 1] },
            eyes: { type: 'quantitative', domain: [0, 1] },
            brow: { type: 'quantitative', domain: [0, 1] },
        },
        data: [{ smile: 0.7, eyes: 0.5, brow: 0.4 }],
        marks: [plot.face({ channels: {
            mouthCurve: { field: 'smile', edit: edit.set({ name: 'smile' }) },
            eyeScale: { field: 'eyes', edit: edit.set({ name: 'eyes' }) },
            browTilt: { field: 'brow', edit: edit.set({ name: 'brow' }) },
        } })],
    });

    it('accepts() reports a continuous range', async () => {
        const el = face();
        await tick();
        expect(el.control('smile').accepts().domain).toEqual([0, 1]);
    });

    it('set() on one part writes its field and leaves the others', async () => {
        const el = face();
        await tick();
        el.control('eyes').set(0.9);
        const d = el.getData()[0];
        expect(Math.abs(d.eyes - 0.9)).toBeLessThan(1e-9);
        expect(d.smile).toBe(0.7);
        expect(d.brow).toBe(0.4);
    });
});

it('a raw control event cannot redirect its edit or row', async () => {
    const el = mount({
        schema: { x: { type: 'quantitative' }, y: { type: 'quantitative' } },
        data: [{ x: 1, y: 2 }, { x: 3, y: 4 }],
        marks: [plot.point({ id: 'p', channels: {
            x: { field: 'x', edit: edit.set({ name: 'x' }) },
            y: { field: 'y', edit: edit.set({ name: 'y' }) },
        } })],
    });
    await tick();
    const other = el.scene({ mark: 'p' }).find(v => v.index === 1);
    expect(other).toBeDefined();
    el.control('x', 0).emit({ type: 'commit', editName: 'y', node: other, value: 3 });
    expect(el.getData()).toEqual([{ x: 3, y: 2 }, { x: 3, y: 4 }]);
});

it('accepts returns independent scale metadata under zoom', async () => {
    const el = scatter();
    await tick();
    el.setDomain('x', [20, 40]);
    const control = el.control('move');
    const domain = control.accepts().domain;
    domain[0] = 99;
    expect(control.accepts().domain).toEqual([0, 100]);
});
