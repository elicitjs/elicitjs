// @vitest-environment jsdom
// count({ max }) beside a lock: a locked row is never dropped to make room, and
// the lock that runs after it never duplicates a row.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, edit, constraints, setWarnings, onWarning } from '../src/index.js';
import { applyConstraint } from '../src/constraints/define.js';
import { lockConstraint } from '../src/core/lock.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

// The order checkRows runs them in: the table's constraints, then the lock.
function commit(max, proposed, oldData, isLocked, strategy) {
    const c = constraints.count(strategy ? { max, strategy } : { max });
    const counted = applyConstraint(c, proposed, oldData, { activeIndex: proposed.length - 1, locked: isLocked });
    if (counted === false) return false;
    const rows = Array.isArray(counted) ? counted : proposed;
    const locked = applyConstraint(lockConstraint(isLocked), rows, oldData, {});
    if (locked === false) return false;
    return Array.isArray(locked) ? locked : rows;
}

afterEach(() => setWarnings(true));

describe('count + lock', () => {
    it('drops the oldest unlocked row, not the locked one', () => {
        const free = { id: 'free' }, held = { id: 'locked' }, added = { id: 'new' };
        const isLocked = (d) => d === held;
        expect(commit(2, [free, held, added], [free, held], isLocked)).toEqual([held, added]);
    });

    it('keeps a locked row at the head under lock: "seed"', () => {
        const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' }, d = { id: 'd' };
        const isLocked = (_d, i) => i < 1;
        const out = commit(3, [a, b, c, d], [a, b, c], isLocked);
        expect(out).toEqual([a, c, d]);
        expect(new Set(out).size).toBe(out.length);
    });

    it('refuses the new row when locked rows fill the table', () => {
        setWarnings(true);
        const seen = [];
        const off = onWarning((w) => { seen.push(w.code); return false; });
        const a = { id: 'a' }, b = { id: 'b' };
        const out = commit(2, [a, b, { id: 'new' }], [a, b], () => true);
        off();
        expect(out).toBe(false);
        expect(seen).toContain('write-refused');
    });

    it('a chart create keeps the locked row and reports no duplicate', async () => {
        setWarnings(false);
        const el = Elicit({
            width: 300, height: 200, axes: false, margins: { top: 10, right: 10, bottom: 10, left: 10 },
            schema: { x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ x: 10, y: 10 }, { x: 50, y: 50 }],
            lock: (d) => d.x === 50,
            constraints: [constraints.count({ max: 2 })],
            marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits: [edit.create({ name: 'add' })] })],
        });
        document.body.appendChild(el.dom());
        await tick();
        el.emit({ type: 'click', x: 200, y: 100 });
        const data = el.getData();
        expect(data).toHaveLength(2);
        expect(data[0]).toEqual({ x: 50, y: 50 });
        expect(data[1].x).not.toBe(50);
        el.destroy();
    });
});
