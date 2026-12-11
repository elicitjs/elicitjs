// The dataset's lock: a bad `spec.lock` value warns, and `ds.set` on a locked row
// refuses the write and says so.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, setWarnings } from '../src/index.js';
import { resolveLock } from '../src/core/lock.js';
import { captureWarnings } from './helpers.js';

afterEach(() => { setWarnings(false); });
setWarnings(false);

describe('spec.lock', () => {
    it('reports a bad value through warn(), once', () => {
        const seen = captureWarnings(() => {
            expect(resolveLock(/** @type {any} */ ('sead'), () => 0)).toBe(null);
            resolveLock(/** @type {any} */ ('sead'), () => 0);
        });
        const hits = seen.filter((m) => m.includes('spec.lock'));
        expect(hits.length).toBe(1);
        expect(hits[0].startsWith('[elicit] invalid-value: spec.lock')).toBe(true);
    });

    it('stays quiet with warnings off', () => {
        const seen = [];
        const orig = console.warn;
        console.warn = (...a) => seen.push(a.join(' '));
        setWarnings(false);
        try { resolveLock(/** @type {any} */ ('sead2'), () => 0); } finally { console.warn = orig; }
        expect(seen).toEqual([]);
    });
});

describe('ds.set on a locked row', () => {
    const spec = {
        schema: { n: { type: 'quantitative', domain: [0, 100] } },
        data: [{ n: 10 }, { n: 20 }],
        lock: 'seed',
    };

    it('writes nothing, returns false and warns write-refused', () => {
        const ds = Elicit.dataset(spec);
        let done;
        const w = captureWarnings(() => { done = ds.set('n', 50, { index: 0 }); });
        expect(done).toBe(false);
        expect(ds.getData()).toEqual([{ n: 10 }, { n: 20 }]);
        expect(ds.canUndo()).toBe(false);
        expect(w.filter((m) => /write-refused/.test(m))).toHaveLength(1);
        expect(w.join('\n')).toMatch(/row 0 of "data" is locked, so nothing is written/);
    });

    it('does not warn when the row is not locked, or the value is the one it holds', () => {
        const open = Elicit.dataset({ ...spec, lock: undefined });
        const locked = Elicit.dataset(spec);
        const w = captureWarnings(() => {
            expect(open.set('n', 50, { index: 0 })).toBe(true);
            expect(locked.set('n', 10, { index: 0 })).toBe(false);
        });
        expect(w).toEqual([]);
    });
});

it('keeps lock and context predicates from modifying answers', () => {
    const ds = Elicit.dataset({
        schema: { x: { type: 'quantitative' } }, data: [{ x: 1 }],
        context: d => { d.x = 2; return false; },
        lock: d => { d.x = 3; return true; },
    });
    expect(ds.getData()).toEqual([{ x: 1 }]);
    expect(ds.set('x', 4)).toBe(false);
    expect(ds.getData()).toEqual([{ x: 1 }]);
});
