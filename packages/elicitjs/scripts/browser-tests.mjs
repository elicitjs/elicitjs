// The tests of the browser gate, read from the spec files' text: each one's file,
// title and the docs routes it opens. `verify-browser.mjs` selects tests with it
// (`--only`, `--list`) and `check-changed.mjs` asks which routes a spec file visits.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes } from './docs-routes.mjs';

export const specDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../browser');
// The file with one test per docs route.
export const SWEEP = 'routes';

/** The spec files, by name: `edits` is `browser/edits.spec.mjs`. @returns {string[]} */
export const specNames = () => fs.readdirSync(specDir).filter((f) => f.endsWith('.spec.mjs')).map((f) => f.slice(0, -9)).sort();

/**
 * Every test. `titles` are the sections merged into it, written `// -- Title`.
 * @returns {{ spec: string, title: string, routes: string[], titles: string[] }[]}
 */
export function browserTests() {
    const out = routes.map((r) => ({ spec: SWEEP, title: `${r}: every example evaluates`, routes: [r], titles: [] }));
    for (const spec of specNames().filter((s) => s !== SWEEP)) {
        const blocks = fs.readFileSync(path.join(specDir, `${spec}.spec.mjs`), 'utf8').split(/^(?=test\()/m).slice(1);
        for (const code of blocks) {
            const m = /^test\((['"`])(.*)\1, async/.exec(code);
            if (!m) throw new Error(`${spec}.spec.mjs: a test whose title is not a plain string: ${code.split('\n')[0]}`);
            out.push({
                spec,
                title: m[2].replace(/\\(.)/g, '$1'),
                // The path of every `open('/route…')` in the test.
                routes: [...new Set([...code.matchAll(/\bopen\(\s*['"`](\/[^'"`#?]*)/g)].map((x) => x[1]))],
                titles: [...code.matchAll(/\/\/ -- (.*)/g)].map((x) => x[1]),
            });
        }
    }
    return out;
}
