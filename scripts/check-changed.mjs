#!/usr/bin/env node
// check-changed.mjs — run the checks that cover what changed, not all of them.
//
//   npm run check:changed              plan and run
//   npm run check:changed -- --dry     print the plan only
//   npm run check:changed -- --full    the full chain (before committing a structural change)
//   npm run check:changed -- --browser the two browser gates on every route, nothing else (CI)
//   npm run check:changed -- --since=origin/main   compare with another ref (default: main)
//   npm run check:changed -- --dry --files=packages/elicitjs/src/plot/bar.ts   what would these files run?
//
// "Changed" is everything since the branch left main: commits, uncommitted edits, new
// files and deleted ones. On main itself it is everything not pushed yet. The plan:
//
//   library source   typecheck, check:exports and every unit test (nearly all of them
//                    import the whole library, so there is no smaller sound set).
//                    The browser gates on the spec files for that part of the library
//                    (AREAS below); the core, the marks, the edits and the renderers
//                    run them in full.
//   docs page        check:warnings on that page's route, and the browser tests that open it.
//   docs shell       (components, lib, styles, config) both browser gates in full: every
//                    example is built by it.
//   the browser gate (browser/, its scripts) both gates in full; a changed spec file
//                    alone runs that file.
//   MCP code         (packages/mcp, but not its *.md) its unit tests.
//   dependencies     (the root package.json, the lockfile) the full chain and the MCP's tests.
//   library config   (its package.json, tsconfig, vite and vitest configs, spec.schema.json)
//                    typecheck, check:exports, every unit test, the build and check:bundle.
//                    spec.schema.json also runs the MCP's tests, which validate every docs
//                    example's JSON form against it.
//   anything else    nothing.
//
// The browser gates share one docs server, stopped at the end if started here:
//
//   every route      (--full, --browser, a core or docs shell change, or more than a dozen routes) a production build
//                    of the docs, in apps/docs/.next-gate, served with `next start`.
//                    About 4x faster than `next dev`, which compiles each route on its
//                    first visit. The build keeps [elicit] warnings on
//                    (NEXT_PUBLIC_ELICIT_WARNINGS=1). It has no React StrictMode double
//                    mount, which only dev has.
//   a few routes     yours, if `npm run dev` is running in apps/docs, otherwise a
//                    `next dev` started here.
//
// `npm run check:warnings` and `npm run verify:browser` run directly still start `next dev`.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const libDir = path.join(root, 'packages/elicitjs');
const docsDir = path.join(root, 'apps/docs');
const mcpDir = path.join(root, 'packages/mcp');
const { routes } = await import(path.join(libDir, 'scripts/docs-routes.mjs'));
const { browserTests, specNames } = await import(path.join(libDir, 'scripts/browser-tests.mjs'));

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DRY = process.argv.includes('--dry');
const BROWSER = process.argv.includes('--browser');
const SINCE = arg('since') || 'main';
const FILES = arg('files');

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const tryGit = (...a) => {
    try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
};
const lines = (s) => s.split('\n').filter(Boolean);
const exists = (f) => fs.existsSync(path.join(root, f));

// ---- What changed -----------------------------------------------------------
// On the compared branch itself the merge-base is HEAD, so compare with what is pushed.
const onSince = !arg('since') && tryGit('rev-parse', '--abbrev-ref', 'HEAD') === SINCE;
const since = (onSince && tryGit('rev-parse', '--abbrev-ref', `${SINCE}@{upstream}`)) || SINCE;
// --browser reads no diff: a CI checkout has no `main` to compare with.
const base = FILES || BROWSER ? null : git('merge-base', 'HEAD', since);
// A deleted file counts: what it covered still has to pass without it.
const changed = BROWSER ? [] : FILES ? FILES.split(',').map((f) => f.trim()).filter(Boolean) : [...new Set([
    ...lines(git('diff', '--name-only', base)),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
])];

const LIB = 'packages/elicitjs/';
const libSrc = changed.filter((f) => f.startsWith(LIB + 'src/')).map((f) => f.slice(LIB.length));
const libTests = changed.filter((f) => f.startsWith(LIB + 'test/')).map((f) => f.slice(LIB.length));
const docsFiles = changed.filter((f) => f.startsWith('apps/docs/'));
const mcpFiles = changed.filter((f) => f.startsWith('packages/mcp/') && !f.endsWith('.md'));
// Every package's dependencies come from these two.
const deps = changed.some((f) => f === 'package.json' || f === 'package-lock.json');
const libConfig = changed.filter((f) => /^packages\/elicitjs\/(package\.json|tsconfig(\.build)?\.json|scripts\/(gen-source|build-lib|pack-manifest|check-bundle)\.mjs|vite\.lib\.config\.js|vitest\.config\.js|spec\.schema\.json)$/.test(f));
const FULL = process.argv.includes('--full') || deps;
// The browser gate itself. A spec file covers only its own tests; the rest covers them all.
const gateSpecs = changed.map((f) => f.match(/^packages\/elicitjs\/browser\/(\w+)\.spec\.mjs$/)?.[1]).filter((s) => s && specNames().includes(s));
const gateScripts = changed.filter((f) => /^packages\/elicitjs\/(scripts\/(verify-browser|browser-tests|check-warnings|docs-routes)\.mjs|browser\/(kit|playwright\.config|checks-reporter)\.mjs)$/.test(f));

// ---- Which browser tests cover the change ----------------------------------------
// A library area, the spec files of the browser gate that exercise it
// (packages/elicitjs/browser/<name>.spec.mjs) and docs routes on top of the ones those
// files open, for check:warnings. First match wins. A file that matches nothing (the
// core, the marks, the edits, the constraints, the renderers, index.ts, vocabulary.ts)
// can break any chart, so every test runs.
/** @type {[RegExp, string[], string[]?][]} */
const AREAS = [
    [/^src\/widgets\//, ['widgets', 'edits']],
    [/^src\/ui\//, ['ui', 'hierarchy', 'edits']],
    [/^src\/looks\//, ['renderers']],
    [/^src\/layout\//, ['hierarchy', 'marks', 'diagrams']],
    [/^src\/guides\//, ['guides', 'marks', 'glyphs']],
    [/^src\/elements\//, ['legends', 'marks', 'renderers', 'edits'], ['/marks/axis-radial', '/editing/legend']],
    // compile() runs only where a chart is built from JSON: the playground, and
    // check:warnings' second pass over every route.
    [/^src\/json\//, ['site', 'routes']],
];
/** Files with types only: typecheck covers them. */
const typesOnly = (f) => /^src\/(api|types|agent\/api)(\.check)?\.ts$/.test(f);
/** @param {string} f a path under packages/elicitjs. null: every test. */
function libArea(f) {
    if (typesOnly(f)) return { specs: [], routes: [] };
    const area = AREAS.find(([re]) => re.test(f));
    return area ? { specs: area[1], routes: area[2] || [] } : null;
}
/** @param {string} f a path under apps/docs. null: every route. */
function docsRoute(f) {
    const m = f.match(/^apps\/docs\/app\/(.*)\/[^/]+$/);
    if (!m) return f.startsWith('apps/docs/app/') && !/\/layout\.tsx$/.test(f) && /\/page\.(mdx|tsx)$/.test(f) ? ['/'] : null;
    const route = '/' + m[1].split('/').filter((s) => !s.startsWith('_') && !/^\(.*\)$/.test(s)).join('/');
    return routes.includes(route) ? [route] : null;
}
// Prose files the build does not read change nothing a gate can see.
const docsCode = docsFiles.filter((f) => !/\.(md)$/.test(f) && !f.startsWith('apps/docs/explorations/'));

let everyRoute = FULL || BROWSER || gateScripts.length > 0;
let shell = false;
// A change under src/json can break any example's JSON form.
const warnEverywhere = libSrc.some((f) => f.startsWith('src/json/'));
const pickRoutes = new Set();
const pickSpecs = new Set();
for (const f of libSrc) {
    const a = libArea(f);
    if (a === null) { everyRoute = true; continue; }
    a.specs.forEach((x) => pickSpecs.add(x));
    a.routes.forEach((x) => pickRoutes.add(x));
}
// The playground's editor reads the schema for its hints and checks.
if (libConfig.includes(LIB + 'spec.schema.json')) pickRoutes.add('/playground');
for (const f of docsCode) {
    const r = docsRoute(f);
    if (r === null) shell = true; else r.forEach((x) => pickRoutes.add(x));
}

// ---- The plan --------------------------------------------------------------------
/** @type {{ why: string, cmd: string[], cwd: string, browser?: boolean }[]} */
const steps = [];
const lib = (why, ...cmd) => steps.push({ why, cmd, cwd: libDir });
const chain = (why) => {
    lib(why, 'npm', 'run', 'typecheck');
    lib(why, 'npm', 'run', 'check:exports');
    lib(why, 'npm', 'test');
    lib(why, 'npm', 'run', 'build:lib');
    lib(why, 'npm', 'run', 'check:bundle');
};
const fullWhy = deps ? 'dependencies changed: full chain' : 'full chain';
if (BROWSER) {
    // The gates only: the other checks have their own CI job.
} else if (FULL) {
    chain(fullWhy);
} else if (libConfig.length) {
    chain(`${libConfig.map((f) => path.basename(f)).join(', ')} changed`);
} else if (libSrc.length || libTests.length) {
    const code = libSrc.some((f) => !typesOnly(f));
    if (libSrc.length) {
        lib('library source changed', 'npm', 'run', 'typecheck');
        lib('library source changed', 'npm', 'run', 'check:exports');
        if (code) lib('library source changed: every unit test', 'npm', 'test');
    }
    if (libTests.length && !code) {
        // A changed test file runs alone; a changed helper or a deleted file runs them all.
        const alone = libTests.every((f) => f.endsWith('.test.js') && exists(LIB + f));
        if (alone) lib('changed unit tests', 'npx', 'vitest', 'run', ...libTests);
        else lib('a test helper changed or a test file was deleted: every unit test', 'npm', 'test');
    }
    if (libSrc.some((f) => f === 'src/core/dev.ts')) {
        lib('core/dev.ts changed: the warnings must survive the build', 'npm', 'run', 'build:lib');
        lib('core/dev.ts changed: the warnings must survive the build', 'npm', 'run', 'check:bundle');
    }
}
// The docs' example code is printed to the width of the code pane.
if (!BROWSER && docsFiles.some((f) => /(\.example\.txt|\.mdx)$/.test(f) || f.endsWith('scripts/format-examples.mjs'))) {
    steps.push({ why: 'docs examples changed: their formatting', cmd: ['node', 'scripts/format-examples.mjs', '--check'], cwd: docsDir });
}
// The MCP's tests also check every docs example's JSON form against the library's schema.
const schemaChanged = libConfig.includes(LIB + 'spec.schema.json');
if (!BROWSER && (mcpFiles.length || deps || schemaChanged)) {
    const why = deps ? 'dependencies changed' : mcpFiles.length ? 'MCP changed' : 'spec.schema.json changed';
    steps.push({ why: `${why}: the MCP's unit tests`, cmd: ['npm', 'test'], cwd: mcpDir });
}
for (const adapter of ['json-render', 'openui']) {
    if (!BROWSER && (FULL || deps || libSrc.length || changed.some(f => f.startsWith(`packages/${adapter}/`)))) {
        steps.push({ why: `${adapter} chart bindings in Chromium`, cmd: ['npm', 'test', '-w', `elicitjs-${adapter}`], cwd: root });
    }
}
for (const adapter of ['a2ui', 'json-render', 'openui']) {
    if (changed.some(f => f.startsWith(`packages/${adapter}/`))) pickRoutes.add(`/agents/co-authoring/${adapter}`);
}
if (shell) everyRoute = true;
// check:warnings visits the changed pages and every route the area's spec files open.
const warnRoutes = [...new Set([...pickRoutes, ...browserTests().filter((t) => pickSpecs.has(t.spec)).flatMap((t) => t.routes)])].sort();
// A changed spec file runs too, but changes no warning.
const specs = [...new Set([...pickSpecs, ...gateSpecs])].sort();
const only = [...[...pickRoutes].sort(), ...specs];
if (everyRoute) {
    const why = BROWSER ? 'every route' : FULL ? fullWhy : gateScripts.length ? 'the browser gate changed: every route'
        : shell ? 'docs shell changed: every route' : 'the core, a mark, an edit or a renderer changed: every route';
    steps.push({ why, cmd: ['node', 'scripts/check-warnings.mjs'], cwd: libDir, browser: true });
    steps.push({ why, cmd: ['node', 'scripts/verify-browser.mjs'], cwd: libDir, browser: true });
} else if (only.length) {
    const why = [pickRoutes.size ? `routes ${[...pickRoutes].sort().join(' ')}` : '', specs.length ? `spec files ${specs.join(' ')}` : ''].filter(Boolean).join('; ');
    if (warnEverywhere) {
        steps.push({ why: 'src/json changed: every route', cmd: ['node', 'scripts/check-warnings.mjs'], cwd: libDir, browser: true });
    } else if (warnRoutes.length) {
        steps.push({ why, cmd: ['node', 'scripts/check-warnings.mjs', `--only=${warnRoutes.join(',')}`], cwd: libDir, browser: true });
    }
    steps.push({ why, cmd: ['node', 'scripts/verify-browser.mjs', `--only=${only.join(',')}`], cwd: libDir, browser: true });
}

if (!BROWSER) {
    console.log(`${FILES ? 'Given' : `Changed since ${since} (${base.slice(0, 8)}):`} ${changed.length} file(s)` +
        ` — library source ${libSrc.length}, library tests ${libTests.length}, docs ${docsFiles.length}, MCP ${mcpFiles.length}`);
}
if (!steps.length) {
    console.log('\n✓ Nothing to check: no library, docs or MCP code changed.');
    process.exit(0);
}
// The gates that visit many routes run on a production build: no compile per route.
const wide = everyRoute || warnEverywhere
    || new Set([...warnRoutes, ...browserTests().filter((t) => specs.includes(t.spec)).flatMap((t) => t.routes)]).size > 12;
console.log('\nPlan:');
const shown = (cmd) => (cmd.length > 8 ? [...cmd.slice(0, 7), `… ${cmd.length - 7} more`] : cmd).join(' ');
for (const s of steps) console.log(`  ${shown(s.cmd)}\n      ↳ ${s.why}`);
if (steps.some((s) => s.browser)) {
    console.log(wide
        ? '  The browser gates run on a production build of the docs (next build, then next start).'
        : '  The browser gates run on your docs dev server, or a next dev started here.');
}
if (DRY) process.exit(0);

// ---- One docs server for the browser gates ------------------------------------------
// Yours if `next dev` is already serving apps/docs (two servers on one .next break
// each other), otherwise one started here.
function runningDocsServer() {
    const out = spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpn'], { encoding: 'utf8' }).stdout || '';
    /** @type {Map<string, string>} */
    const ports = new Map();
    let pid = '';
    for (const l of lines(out)) {
        if (l[0] === 'p') pid = l.slice(1);
        else if (l[0] === 'n' && !ports.has(pid)) ports.set(pid, l.slice(l.lastIndexOf(':') + 1));
    }
    for (const [p, port] of ports) {
        const cwd = (spawnSync('lsof', ['-a', '-p', p, '-d', 'cwd', '-Fn'], { encoding: 'utf8' }).stdout || '')
            .split('\n').find((l) => l[0] === 'n')?.slice(1);
        if (cwd === docsDir) return `http://localhost:${port}`;
    }
    return null;
}
async function waitFor(url, ms = 180000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
        await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`docs server never answered at ${url}`);
}

// `next build` rewrites the tracked next-env.d.ts to point at .next-gate; put it back.
const envDts = path.join(docsDir, 'next-env.d.ts');
const envDtsText = fs.readFileSync(envDts, 'utf8');
const restoreEnvDts = () => { if (fs.readFileSync(envDts, 'utf8') !== envDtsText) fs.writeFileSync(envDts, envDtsText); };
const gateEnv = { ...process.env, DOCS_GATE: '1', NEXT_PUBLIC_ELICIT_WARNINGS: '1' };

let server = null;
let baseUrl = null;
const stop = () => { if (server) try { process.kill(-server.pid); } catch { /* gone */ } };
process.on('SIGINT', () => { stop(); restoreEnvDts(); process.exit(130); });

let failed = null;
for (const s of steps) {
    if (s.browser && !baseUrl && wide) {
        console.log('\nBuilding the docs for production (apps/docs/.next-gate, warnings on)');
        const t0 = Date.now();
        const b = spawnSync('npx', ['next', 'build'], { cwd: docsDir, env: gateEnv, encoding: 'utf8', maxBuffer: 64 << 20 });
        restoreEnvDts();
        console.log(`  (build ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
        if (b.status !== 0) {
            console.log(b.stdout, b.stderr);
            failed = 'next build (DOCS_GATE=1) in apps/docs';
            break;
        }
        const port = 3141;
        baseUrl = `http://localhost:${port}`;
        console.log(`Serving the build at ${baseUrl}`);
        server = spawn('npx', ['next', 'start', '-p', String(port)], { cwd: docsDir, env: gateEnv, stdio: 'ignore', detached: true });
        await waitFor(`${baseUrl}/start`);
    } else if (s.browser && !baseUrl) {
        baseUrl = runningDocsServer();
        if (baseUrl) console.log(`\nUsing the docs server already running at ${baseUrl}`);
        else {
            const port = 3131;
            baseUrl = `http://localhost:${port}`;
            console.log(`\nStarting a docs server at ${baseUrl}`);
            server = spawn('npx', ['next', 'dev', '-p', String(port)], { cwd: docsDir, stdio: 'ignore', detached: true });
            await waitFor(`${baseUrl}/start`);
        }
    }
    const cmd = s.browser ? [...s.cmd, `--base=${baseUrl}`] : s.cmd;
    console.log(`\n→ ${shown(cmd)}`);
    const t0 = Date.now();
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: s.cwd, stdio: 'inherit' });
    console.log(`  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    if (r.status !== 0) { failed = cmd.join(' '); break; }
}
stop();
restoreEnvDts();
if (failed) { console.log(`\n✗ Failed: ${failed}`); process.exit(1); }
console.log('\n✓ All planned checks passed.');
