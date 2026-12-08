// verify-browser.mjs — real-browser checks for behaviour the typechecker can't see.
// Runs the Playwright Test files in `browser/` against the docs app, which is the
// regression surface: the tests assert behaviour (drag this, and the data must say
// that), not that a page rendered.
//
//   node scripts/verify-browser.mjs        (or: npm run verify:browser)
//
// Two classes of bug live here and nowhere else:
//   - Pointer and keyboard state machines. A nudge anchored to the wrong pixel, a lock
//     that repairs the data but still grabs the pointer, an undo that steps once per
//     pointermove: all typecheck perfectly.
//   - Example rot. Every example is eval'd in the page, so a syntax error or a scope
//     collision fails loudly.
//
// Run part of it:
//   --only=/marks/face,legend,edits   tests that open a route (or a route under it),
//                               whose title contains the word, or of the spec file
//                               with that name (browser/edits.spec.mjs)
//   --list                      print every test, its file and the routes it opens
//   --base=http://localhost:3000  use a docs server that is already running (e.g. your
//                               `npm run dev`); without it a `next dev` is started
//   --json                      build every chart from its JSON spec (`?spec=json`)
// Anything else goes to Playwright: --workers=4, --last-failed, --trace=on, --headed, -g.
// From the repo root: npm run verify:browser -- --only=/editing

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { routes } from './docs-routes.mjs';
import { browserTests, specDir, SWEEP } from './browser-tests.mjs';

const libRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const own = (name) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const valueOf = (name) => own(name)?.slice(name.length + 3) || '';
const ONLY = valueOf('only').split(',').map((t) => t.trim()).filter(Boolean);
const rest = args.filter((a) => !['only', 'list', 'base', 'json'].some((n) => a === `--${n}` || a.startsWith(`--${n}=`)));

if (own('list')) {
    for (const t of browserTests().filter((t) => t.spec !== SWEEP)) console.log(`${t.spec}: ${t.title}${t.routes.length ? `  [${t.routes.join(' ')}]` : ''}`);
    console.log(`${SWEEP}: one test for each of the ${routes.length} docs routes`);
    process.exit(0);
}

const cmd = ['playwright', 'test', '-c', path.join(specDir, 'playwright.config.mjs'), ...rest];
if (ONLY.length) {
    const routeTerms = ONLY.filter((t) => t.startsWith('/'));
    const words = ONLY.filter((t) => !t.startsWith('/')).map((t) => t.toLowerCase());
    /** @param {string} r */
    const under = (r) => routeTerms.some((t) => r === t || (t !== '/' && r.startsWith(t.replace(/\/$/, '') + '/')));
    const picked = browserTests().filter((t) => t.routes.some(under) || words.includes(t.spec)
        || (t.spec !== SWEEP && [t.title, ...t.titles].some((x) => words.some((w) => x.toLowerCase().includes(w)))));
    if (!picked.length) {
        console.log(`\n✗ No test matches --only=${ONLY.join(',')}. See --list.`);
        process.exit(1);
    }
    // Playwright matches "file title". Titles are unique, so a whole title at the end names one test.
    const escaped = picked.map((t) => t.title.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'));
    cmd.push(`--grep= (${escaped.join('|')})$`);
}

const env = { ...process.env };
const base = valueOf('base');
if (base) env.ELICIT_BASE = base;
if (own('json')) env.ELICIT_SPEC = 'json';
const run = spawnSync('npx', cmd, { cwd: libRoot, stdio: 'inherit', env });
process.exit(run.status ?? 1);
