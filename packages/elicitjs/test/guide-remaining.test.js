// @vitest-environment jsdom
// guides.remaining: the field and total it reads from a maintainSum constraint, the
// warnings when it finds neither, and a sum over the answer rows only.
import { describe, it, expect } from 'vitest';
import { Elicit, plot, guides, edit, constraints, setWarnings } from '../src/index.js';
import { tick, attach } from './helpers.js';

setWarnings(false);

/** Run `fn` with warnings on and return what was warned. */
async function warned(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); await tick(); } finally { console.warn = orig; setWarnings(false); }
    return seen;
}

// 'h' is history: context, drawn and locked, not part of the answer.
const answerSchema = {
    k: { type: 'categorical', domain: ['h', 'a', 'b', 'c'] },
    v: { type: 'quantitative', domain: [0, 100] },
};
const seed = () => [{ k: 'h', v: 40 }, { k: 'a', v: 20 }, { k: 'b', v: 30 }, { k: 'c', v: 10 }];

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
            attach(c);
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

    const leftOf = async (withContext) => {
        const el = attach(Elicit({
            width: 320, height: 220,
            schema: answerSchema,
            data: withContext ? seed() : seed().slice(1),
            ...(withContext ? { context: (d) => d.k === 'h' } : {}),
            constraints: [constraints.maintainSum({ total: 100, field: 'v' })],
            marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v', edit: edit.move() } } })],
            guides: [guides.remaining({ total: 100, field: 'v' })],
        }));
        await tick();
        return [...el.dom().querySelectorAll('text')].map((t) => t.textContent).find((t) => /40/.test(t));
    };

    it('counts the answers only: 40 left with or without the context row', async () => {
        // The answers are 20 + 30 + 10; the context row's 40 is not used budget.
        expect(await leftOf(false)).toBeTruthy();
        expect(await leftOf(true)).toBe(await leftOf(false));
    });
});

describe('guides.remaining follows a drag', () => {
    it('re-derives the count after a bar moves, and writes nothing to the rows', async () => {
        const el = attach(Elicit({
            width: 380, height: 260,
            margins: { top: 26, right: 14, bottom: 26, left: 34 },
            guides: [guides.remaining({ field: 'y', unit: 'point' })],
            data: [{ x: 'A', y: 25 }, { x: 'B', y: 20 }, { x: 'C', y: 15 }, { x: 'D', y: 10 }],
            schema: { x: { type: 'categorical', domain: ['A', 'B', 'C', 'D'] }, y: { type: 'quantitative', domain: [0, 100] } },
            constraints: [constraints.clamp({ min: 0 }), constraints.maintainSum({ total: 100, strategy: 'cap' })],
            marks: [plot.barY({ channels: { x: { field: 'x' }, y: { field: 'y', edit: edit.move() } } })],
        }));
        await tick();
        const left = () => [...el.dom().querySelectorAll('text')].map((t) => t.textContent).find((t) => /left$/.test(t)) || '';
        const sum = () => el.getData().reduce((t, d) => t + d.y, 0);
        const before = left();
        // No total is given: the guide draws because it read the constraint's.
        expect(before).toMatch(/^\d+(\.\d+)? points? left$/);
        const sumBefore = sum();
        // Drag the first bar down 50 px from its top.
        const node = { ...el.dom().querySelector('rect.mark').__data__ };
        const x = node.x + node.width / 2;
        el.emit({ type: 'dragstart', node, x, y: node.y });
        el.emit({ type: 'drag', node, x, y: node.y + 25 });
        el.emit({ type: 'drag', node, x, y: node.y + 50 });
        el.emit({ type: 'dragend', node, x, y: node.y + 50 });
        await tick();
        const after = left();
        expect(parseFloat(after)).toBeGreaterThan(parseFloat(before) + 0.5);
        expect(Math.abs(parseFloat(after) - (100 - sum()))).toBeLessThan(0.51);
        expect(sum()).toBeLessThan(sumBefore - 0.5);
        expect(el.getData().every((d) => !('remaining' in d))).toBe(true);
    });
});
