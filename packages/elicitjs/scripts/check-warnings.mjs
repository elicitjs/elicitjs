// check-warnings.mjs — assert the documentation provokes ZERO `[elicit]` warnings.
//
//   node scripts/check-warnings.mjs        (or: npm run check:warnings)
//
// The second regression gate, and the counterpart to verify-browser.mjs. That one
// asserts behaviour ("drag this, the data must say that"); this one asserts the
// library stays QUIET on correct input.
//
// Why it earns its keep:
//
//   1. Every docs example is a spec that is supposed to be right. A warning here is
//      therefore either a genuinely broken example or a false positive in a guard —
//      both worth failing on. Its first run found two broken examples that had been
//      rendering wrong for a long time: `ruleY({ y: 50 })` and `ruleX({ x: 0 })`
//      pass `y`/`x` as top-level options, which `rule` does not read (it reads
//      `channels.y`), so the reference lines were drawn at a fallback position, not
//      at the value the prose claimed. Nothing threw; the charts just quietly lied.
//      verify-browser.mjs cannot catch that class — the page renders fine.
//
//   2. It runs under NEXT.JS, i.e. webpack, not Vite. The diagnostics were once
//      gated on `import.meta.env.DEV`, which only Vite injects, so all of them were
//      dead in every other bundler AND stripped from the built library.
//
// A pass means "nothing complained", which a silenced library would also report.
// So the gate provokes one warning on purpose: on one route with a chart it
// calls `chart.emit({})` (an event with no type: it warns and sends nothing) and
// fails if that `[elicit]` line does not arrive. That line is not counted as a
// failure. A production build of the docs needs NEXT_PUBLIC_ELICIT_WARNINGS=1 for
// this to pass (see apps/docs/components/site/gate-warnings.ts).
//
// It visits every route twice: as written, and with `?spec=json`, where every
// example is recorded as a JSON spec and compiled back (src/json). The second
// pass is what holds the JSON grammar to the JavaScript API: an example that
// cannot be written as JSON must be listed, with its reason, in
// apps/docs/lib/json-exceptions.json, and one that compiles to a chart
// that warns or throws fails here.
//
// Exits non-zero on any warning.
//
//   --only=/marks/face,/editing   visit only these routes (and the routes under them)
//   --base=http://localhost:3000  use a docs server that is already running
//   --workers=4                   how many pages visit routes at once (default 4)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { routes, asJson, pageReady } from './docs-routes.mjs';

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/docs');

const argValue = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const ONLY = (argValue('only') || '').split(',').map((t) => t.trim()).filter(Boolean);
const BASE_ARG = argValue('base');
// Pages that visit routes at the same time.
const WORKERS = Math.max(1, Number(argValue('workers')) || 4);

const PORT = 3123;
// The start of the warning `chart.emit({})` prints (src/core/engine/api.js).
const CONTROL = '[elicit] bad-call: chart.emit(event): an event is an object';
const BASE = BASE_ARG ? BASE_ARG.replace(/\/$/, '') : `http://localhost:${PORT}`;

/** @param {string} r */
const picked = (r) => !ONLY.length || ONLY.some((t) => r === t || (t !== '/' && r.startsWith(t.replace(/\/$/, '') + '/')));
const visiting = routes.filter(picked);

async function waitForServer(url, timeoutMs = 120000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try { const r = await fetch(url); if (r.ok) return; } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`server never became ready at ${url}`);
}

async function main() {
    if (!visiting.length) {
        console.log(`✗ No documented route matches --only=${ONLY.join(',')}.`);
        process.exit(1);
    }
    const next = BASE_ARG ? null : spawn('npx', ['next', 'dev', '-p', String(PORT)], {
        cwd: docsRoot, stdio: 'ignore', detached: true
    });
    const stopNext = () => { if (next) try { process.kill(-next.pid); } catch { /* already gone */ } };

    const browser = await chromium.launch();
    /** @type {Map<string, Set<string>>} message -> routes it appeared on */
    const seen = new Map();
    /** Examples the JSON grammar should cover and does not. @type {string[]} */
    const jsonProblems = [];
    /** @type {Record<string, Record<string, string>>} route -> example title -> why it has no JSON form */
    const exceptions = JSON.parse(readFileSync(path.join(docsRoot, 'lib/json-exceptions.json'), 'utf8'));
    let compiled = 0;
    /** The provoked warning: where, and whether it printed. @type {{ route: string, heard: boolean } | null} */
    let control = null;
    try {
        await waitForServer(`${BASE}/start`);
        // Several pages visit routes side by side; each tracks its own route.
        const pages = await Promise.all(Array.from({ length: Math.min(WORKERS, visiting.length) }, async () => {
            const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
            const page = await ctx.newPage();
            const state = { page, route: '', probing: false };
            page.on('console', (m) => {
                const t = m.text();
                if (!t.includes('[elicit]')) return;
                if (state.probing && t.includes(CONTROL)) return;
                if (!seen.has(t)) seen.set(t, new Set());
                seen.get(t).add(state.route);
            });
            return state;
        }));
        /** Run `fn` on each item, one free page at a time. @param {string[]} items @param {(s: any, item: string) => Promise<void>} fn */
        const each = async (items, fn) => {
            let next = 0;
            await Promise.all(pages.map(async (s) => { while (next < items.length) await fn(s, items[next++]); }));
        };
        let probeTaken = false;

        await each(visiting, async (s, route) => {
            const { page } = s;
            s.route = route;
            await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
            await pageReady(page, route);
            // Asked again after the await: another page may have probed meanwhile.
            if (!probeTaken && await page.evaluate(() => !!document.querySelector('.chart > div')?.__chart) && !probeTaken) {
                probeTaken = true;
                s.probing = true;
                const heard = page.waitForEvent('console', { predicate: (m) => m.text().includes(CONTROL), timeout: 3000 })
                    .then(() => true, () => false);
                await page.evaluate(() => document.querySelector('.chart > div').__chart.emit({}));
                control = { route, heard: await heard };
                s.probing = false;
            }
            console.log(`  visited ${route}`);
        });

        // The same routes, each example built from its JSON spec.
        await each(visiting, async (s, plain) => {
            const { page } = s;
            const route = s.route = asJson(plain);
            await page.goto(BASE + route, { waitUntil: 'load', timeout: 60000 });
            await pageReady(page, route, { json: true });
            const cards = await page.evaluate(() => [...document.querySelectorAll('.card[data-spec="json"]')].map((card) => ({
                title: card.querySelector('h3')?.textContent || '',
                json: card.getAttribute('data-json'),
                error: card.querySelector('.live-error')?.textContent || '',
            })));
            compiled += cards.filter((c) => c.json === 'compiled').length;
            for (const c of cards) if (c.error) jsonProblems.push(`${route} "${c.title}" throws when built from its JSON: ${c.error}`);
            const without = cards.filter((c) => c.json === 'none').map((c) => c.title).sort();
            const expected = Object.keys(exceptions[plain] || {}).sort();
            for (const title of without.filter((t) => !expected.includes(t))) {
                jsonProblems.push(`${route} "${title}" has no JSON form. Either the JSON grammar lost something the ` +
                    `JavaScript API can say, or the example belongs in apps/docs/lib/json-exceptions.json.`);
            }
            for (const title of expected.filter((t) => !without.includes(t))) {
                jsonProblems.push(`${route} "${title}" is listed in json-exceptions.json but now has a JSON form (or is gone). Remove it.`);
            }
            console.log(`  visited ${route}`);
        });
        if (compiled === 0 && !ONLY.length) jsonProblems.push('no example was built from JSON: `?spec=json` did nothing.');
    } finally {
        await browser.close();
        stopNext();
    }

    console.log('');
    const silent = control !== null && !control.heard;
    if (seen.size === 0 && jsonProblems.length === 0 && !silent) {
        console.log(`✓ PASS — no [elicit] warnings across ${visiting.length} documented routes, ` +
            `and ${compiled} examples build from their JSON spec` +
            (control ? ` (warnings are live: the provoked one printed on ${control.route})` : ' (no chart to provoke a warning on)'));
        process.exit(0);
    }

    if (silent) {
        console.log(`✗ FAIL — warnings are off. chart.emit({}) on ${control.route} printed no [elicit] line, so this run ` +
            'checked nothing. A production build of the docs needs NEXT_PUBLIC_ELICIT_WARNINGS=1.\n');
    }

    if (seen.size) {
        console.log(`✗ FAIL — ${seen.size} distinct [elicit] warning(s) from the documentation.`);
        console.log('  Each is either a broken example or a false positive in a guard.\n');
        for (const [msg, where] of seen) {
            console.log(`  • ${msg}`);
            console.log(`      on: ${[...where].join(', ')}\n`);
        }
    }
    if (jsonProblems.length) {
        console.log(`✗ FAIL — ${jsonProblems.length} example(s) the JSON spec does not cover.\n`);
        for (const problem of jsonProblems.sort()) console.log(`  • ${problem}\n`);
    }
    process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
