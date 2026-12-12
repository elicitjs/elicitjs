// @vitest-environment jsdom
// Structured warnings: every code is in the table, the record reaches onWarning,
// and the path names the warning's place in the spec.
import fs from 'node:fs';
import ts from 'typescript';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Elicit, compile, plot, setWarnings, onWarning } from '../src/index.js';
import { WARNINGS } from '../src/core/dev.js';
import { warningsMarkdown } from '../scripts/gen-warnings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Run `fn` with warnings on; return the records and the console lines. */
function capture(fn, listen = () => {}) {
    setWarnings(true);
    const records = [];
    const off = onWarning((w) => { records.push(w); return listen(w); });
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let lines = [];
    try { fn(); } finally {
        lines = spy.mock.calls.map((c) => String(c[0]));
        off(); spy.mockRestore(); setWarnings(false);
    }
    return { records, lines };
}

afterEach(() => setWarnings(false));

/**
 * The lines of a source file where a `warn()` call is malformed: not a code, a
 * key, a message and an optional info object, or an info-shaped object
 * (`{ path | at | hint }`) passed to a warn helper anywhere but `warn()`'s fourth
 * argument. An object of that shape outside a warn call (a placement's `{ at }`)
 * is not a warning's.
 * @param {ts.SourceFile} sf
 * @returns {number[]}
 */
function misplacedWarnings(sf) {
    const bad = [];
    const isWarn = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression)
        && (n.expression.text === 'warn' || n.expression.text === 'warnOnce');
    // A call to `warn`, `warnOnce` or a `warn…` helper.
    const warnLike = (n) => ts.isCallExpression(n) && /^warn/.test(ts.isIdentifier(n.expression) ? n.expression.text
        : ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : '');
    const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    const visit = (n) => {
        if (isWarn(n)) {
            const a = n.arguments;
            if (a.length < 3 || a.length > 4 || !ts.isStringLiteral(a[0])) bad.push(line(n));
            if (a[3] && !ts.isObjectLiteralExpression(a[3])) bad.push(line(n));
        }
        if (ts.isObjectLiteralExpression(n) && n.properties.length
            && n.properties.every((q) => q.name && ['path', 'at', 'hint'].includes(q.name.getText()))) {
            // An argument of a warn call: of that call, not of a call inside its message.
            const call = ts.isCallExpression(n.parent) && n.parent.arguments.includes(n) ? n.parent : null;
            if (call && warnLike(call) && !(isWarn(call) && call.arguments[3] === n)) bad.push(line(n));
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return bad;
}

describe('warning codes', () => {
    it('lists every code a call site uses, and uses every code it lists', () => {
        const used = new Set();
        const walk = (dir) => {
            for (const f of fs.readdirSync(dir)) {
                const p = path.join(dir, f);
                if (fs.statSync(p).isDirectory()) walk(p);
                else if (p.endsWith('.js')) {
                    const s = fs.readFileSync(p, 'utf8');
                    for (const m of s.matchAll(/\b(?:warn|warnOnce)\(\s*'([a-z-]+)'/g)) used.add(m[1]);
                }
            }
        };
        walk(path.join(here, '../src'));
        expect([...used].filter((c) => !(c in WARNINGS))).toEqual([]);
        expect(Object.keys(WARNINGS).filter((c) => !used.has(c))).toEqual([]);
    });

    it('passes every warn() a code first and its info last', () => {
        const bad = [];
        const walk = (dir) => {
            for (const f of fs.readdirSync(dir)) {
                const p = path.join(dir, f);
                if (fs.statSync(p).isDirectory()) { walk(p); continue; }
                if (!p.endsWith('.js') || p.endsWith(path.join('core', 'dev.js'))) continue;
                const sf = ts.createSourceFile(p, fs.readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true);
                for (const line of misplacedWarnings(sf)) bad.push(`${path.relative(here, p)}:${line}`);
            }
        };
        walk(path.join(here, '../src'));
        expect(bad).toEqual([]);
    });

    it('reads an `{ at }` object as a warning\'s info only inside a warn call', () => {
        const lines = (src) => misplacedWarnings(ts.createSourceFile('a.js', src, ts.ScriptTarget.Latest, true));
        // Not a warning's: a placement, a returned point, a destructuring.
        expect(lines("ctx.place(el, () => p, { at: 'top' });")).toEqual([]);
        expect(lines('function f(p) { return { at: p.center }; }')).toEqual([]);
        expect(lines("let at; ({ at } = spot); ({ at = 'top' } = opts);")).toEqual([]);
        expect(lines("warn('x', 'k', `m ${f({ at: d.x })}`, { at: 'y' });")).toEqual([]);
        expect(lines("warn('x', 'k', 'm', { at: key, hint: 'h' });")).toEqual([]);
        // A warning's, in the wrong place.
        expect(lines("warn('x', 'k', { at: 'y' });")).toEqual([1]);
        expect(lines("warnInvalid(call, key, value, { at: key });")).toEqual([1]);
        // Five arguments, a fourth that is not the info, and the info fifth.
        expect(lines("warn('x', 'k', 'm' + 1, 'h', { at: 'y' });")).toEqual([1, 1, 1]);
    });

    it('declares the same codes in index.d.ts', () => {
        const dts = fs.readFileSync(path.join(here, '../src/index.d.ts'), 'utf8');
        const union = dts.match(/export type WarningCode =([^;]+);/)[1];
        const declared = [...union.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]).sort();
        expect(declared).toEqual(Object.keys(WARNINGS).sort());
    });

    it('documents every code on the docs /warnings page', () => {
        const page = fs.readFileSync(path.join(here, '../../../apps/docs/app/warnings/page.mdx'), 'utf8');
        const listed = [...page.matchAll(/<tr><td><code>([a-z-]+)<\/code><\/td>/g)].map((m) => m[1]).sort();
        expect(listed).toEqual(Object.keys(WARNINGS).sort());
    });

    it('keeps skills/elicit/references/warnings.md in step with the table (npm run gen:warnings)', () => {
        const md = fs.readFileSync(path.join(here, '../skills/elicit/references/warnings.md'), 'utf8');
        expect(md).toBe(warningsMarkdown());
    });
});

describe('onWarning', () => {
    it('lists the declared choices at the offending mark, edit and constraint paths', () => {
        const { records } = capture(() => compile({
            schema: { x: [0, 1] },
            marks: [{ type: 'point', shape: 'hexagon', channels: { x: 'x' },
                edits: [{ type: 'move', mode: 'sideways' }] }],
            constraints: [{ type: 'count', max: 2, strategy: 'drop' }],
        }));
        expect(records).toHaveLength(3);
        for (const [path, choices] of [
            ['marks[0].shape', 'circle, square'],
            ['marks[0].edits[0].mode', '"absolute" or "relative"'],
            ['constraints[0].strategy', '"replace" or "reject"'],
        ]) {
            expect(records).toContainEqual(expect.objectContaining({
                code: 'invalid-value', path, message: expect.stringContaining(choices),
            }));
        }
    });

    it('hands over a record and prints the code after the prefix', () => {
        const { records, lines } = capture(() => compile({ marks: [{ type: 'bar', gapp: 1 }] }));
        expect(records).toHaveLength(1);
        const [w] = records;
        expect(w.code).toBe('unknown-option');
        expect(w.path).toBe('marks[0].gapp');
        expect(w.hint).toBe(WARNINGS['unknown-option'].fix);
        expect(typeof w.key).toBe('string');
        expect(lines).toEqual([`[elicit] unknown-option: ${w.message}`]);
    });

    it('keeps the console line out when the listener returns false', () => {
        const { records, lines } = capture(() => plot.bar({ gapp: 1 }), () => false);
        expect(records).toHaveLength(1);
        expect(lines).toEqual([]);
    });

    it('gives no path for a factory called outside a spec', () => {
        const { records } = capture(() => plot.bar({ gapp: 1 }));
        expect(records[0].path).toBeUndefined();
    });

    it('stops after unsubscribe, and hears nothing while warnings are off', () => {
        const seen = [];
        const off = onWarning((w) => { seen.push(w); });
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        setWarnings(false);
        plot.bar({ gapp: 1 });
        setWarnings(true);
        off();
        plot.bar({ gapp: 1 });
        spy.mockRestore();
        expect(seen).toEqual([]);
    });

    it('survives a listener that throws', () => {
        const { lines } = capture(() => plot.bar({ gapp: 1 }), () => { throw new Error('boom'); });
        expect(lines).toHaveLength(1);
    });

    it('names a mark by its place in the spec at build time', () => {
        const { records } = capture(() => {
            Elicit({
                width: 200, height: 100,
                schema: { k: { type: 'categorical', domain: ['a'] }, v: { type: 'quantitative', domain: [0, 1] } },
                data: [{ k: 'a', v: 0.5 }],
                marks: [plot.bar({ channels: { x: { field: 'k' }, y: { field: 'v' } } }), plot.point({ table: 'nope', channels: { x: { field: 'k' }, y: { field: 'v' } } })],
            });
        });
        const w = records.find((r) => r.code === 'unknown-table');
        expect(w && w.path).toBe('marks[1].table');
    });
});
