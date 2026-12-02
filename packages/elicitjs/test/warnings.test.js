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
        const isWarn = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression)
            && (n.expression.text === 'warn' || n.expression.text === 'warnOnce');
        const walk = (dir) => {
            for (const f of fs.readdirSync(dir)) {
                const p = path.join(dir, f);
                if (fs.statSync(p).isDirectory()) { walk(p); continue; }
                if (!p.endsWith('.js') || p.endsWith(path.join('core', 'dev.js'))) continue;
                const sf = ts.createSourceFile(p, fs.readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true);
                const where = (n) => `${path.relative(here, p)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
                const visit = (n) => {
                    if (isWarn(n)) {
                        const a = n.arguments;
                        if (a.length < 3 || a.length > 4 || !ts.isStringLiteral(a[0])) bad.push(where(n));
                        if (a[3] && !ts.isObjectLiteralExpression(a[3])) bad.push(where(n));
                    }
                    // An `{ path | at | hint }` object anywhere but warn()'s last argument is misplaced.
                    if (ts.isObjectLiteralExpression(n) && n.properties.length
                        && n.properties.every((q) => q.name && ['path', 'at', 'hint'].includes(q.name.getText()))
                        && n.properties.some((q) => q.initializer && !ts.isIdentifier(q.initializer))
                        && !(isWarn(n.parent) && n.parent.arguments[3] === n)) bad.push(where(n));
                    ts.forEachChild(n, visit);
                };
                visit(sf);
            }
        };
        walk(path.join(here, '../src'));
        expect(bad).toEqual([]);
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
