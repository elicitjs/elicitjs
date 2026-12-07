// @vitest-environment jsdom
// A context `expr` that reads a name the context lacks warns, naming the names
// it has. A name the context has, even with no value, says nothing.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, compile, onWarning, setWarnings } from '../src/index.js';
import { compileExpr } from '../src/json/expr.js';

const mounted = [];
const offs = [];
afterEach(() => { offs.splice(0).forEach((off) => off()); mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

const listen = () => {
    const seen = [];
    offs.push(onWarning((w) => seen.push(w)));
    return seen;
};

describe('a context expr with an unknown name', () => {
    it('warns, naming the name and the names that exist', () => {
        const seen = listen();
        const fn = compileExpr('meen', 'ctx');
        expect(fn({ mean: 1, width: 10 })).toBeUndefined();
        const w = seen.find((r) => r.code === 'unknown-name');
        expect(w).toBeTruthy();
        expect(w.message).toContain('meen');
        expect(w.message).toContain('width');
    });

    it('says nothing for a context key whose value is undefined', () => {
        const seen = listen();
        const fn = compileExpr("datum == undefined ? 'none' : datum.x", 'ctx');
        expect(fn({ datum: undefined, index: null })).toBe('none');
        expect(seen.map((r) => r.code)).not.toContain('unknown-name');
    });

    it('says nothing for a row field with no value', () => {
        const seen = listen();
        expect(compileExpr('datum.missing', ['datum'])({})).toBeUndefined();
        expect(seen.map((r) => r.code)).not.toContain('unknown-name');
    });

    it('warns from a guide in a compiled spec', async () => {
        const seen = listen();
        const el = Elicit(compile({
            width: 300, height: 200, axes: false, motion: false,
            schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
            data: [{ x: 2, y: 3 }],
            marks: [{ type: 'point', channels: { x: { field: 'x' }, y: { field: 'y' } } }],
            guides: [{ type: 'rule', y: { expr: 'meen' } }, { type: 'rule', x: { expr: 'width / 2' } }],
        }));
        document.body.appendChild(el.dom());
        mounted.push(el);
        await new Promise((r) => setTimeout(r, 0));
        const names = seen.filter((r) => r.code === 'unknown-name').map((r) => r.message);
        expect(names.length).toBe(1);
        expect(names[0]).toContain('meen');
    });
});
