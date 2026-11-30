#!/usr/bin/env node
// check-changed.mjs — run the checks that cover what changed, not all of them.
//
//   npm run check:changed              plan and run
//   npm run check:changed -- --dry     print the plan only
//   npm run check:changed -- --full    the full chain (before committing a structural change)
//   npm run check:changed -- --since=origin/main   compare with another ref (default: main)
//   npm run check:changed -- --dry --files=packages/elicitjs/src/plot/bar.js   what would these files run?
//
// "Changed" is everything since the branch left main: commits, uncommitted edits and
// new files. The plan:
//
//   library source   typecheck, check:exports, the unit tests that import the changed files.
//                    The browser gates only on the docs routes that show that part of the
//                    library; a change to the engine core runs them in full.
//   docs page        check:warnings and verify:browser on that page's route.
//   docs shell       (components, lib, styles, config) check:warnings everywhere and the
//                    route sweep of verify:browser.
//   MCP code         (packages/mcp, but not its *.md) its unit tests.
//   anything else    nothing.
//
// The browser gates share one docs server: yours, if `npm run dev` is running in
// apps/docs, otherwise one started here and stopped at the end.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const libDir = path.join(root, 'packages/elicitjs');
const docsDir = path.join(root, 'apps/docs');
const mcpDir = path.join(root, 'packages/mcp');
const { routes } = await import(path.join(libDir, 'scripts/docs-routes.mjs'));

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DRY = process.argv.includes('--dry');
const FULL = process.argv.includes('--full');
const SINCE = arg('since') || 'main';
const FILES = arg('files');

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const lines = (s) => s.split('\n').filter(Boolean);

// ---- What changed -----------------------------------------------------------
const base = FILES ? null : git('merge-base', 'HEAD', SINCE);
const changed = FILES ? FILES.split(',').map((f) => f.trim()).filter(Boolean) : [...new Set([
    ...lines(git('diff', '--name-only', base)),
    ...lines(git('ls-files', '--others', '--exclude-standard')),
])].filter((f) => fs.existsSync(path.join(root, f)));

const LIB = 'packages/elicitjs/';
const libSrc = changed.filter((f) => f.startsWith(LIB + 'src/')).map((f) => f.slice(LIB.length));
const libTests = changed.filter((f) => f.startsWith(LIB + 'test/')).map((f) => f.slice(LIB.length));
const docsFiles = changed.filter((f) => f.startsWith('apps/docs/'));
const mcpFiles = changed.filter((f) => f.startsWith('packages/mcp/') && !f.endsWith('.md'));
const gateScripts = changed.filter((f) => /^packages\/elicitjs\/scripts\/(verify-browser|check-warnings|docs-routes)\.mjs$/.test(f));

// ---- Which docs routes show the change -----------------------------------------
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
// A library area and the routes that exercise it. null: the whole library depends on it.
/** @param {string} f a path under packages/elicitjs */
function libRoutes(f) {
    if (/\.d\.ts$/.test(f)) return [];                       // types only: typecheck covers it
    const [, area, file] = f.match(/^src\/([^/]+)\/?(.*)$/) || [];
    const name = kebab(path.basename(file || '', '.js'));
    switch (area) {
        case 'plot': {
            const route = `/marks/${name}`;
            return routes.includes(route) ? [route] : null;  // mark.js, shared.js, … reach every mark
        }
        case 'edit': return ['/editing'];
        case 'elements': return ['/marks/axes', '/marks/legend', '/marks/axis-radial', '/editing/legend', '/editing/axis'];
        case 'guides': return ['/guides'];
        case 'constraints': return ['/constraints'];
        case 'layout': return ['/layout'];
        case 'looks': return ['/looks'];
        case 'ui': return ['/ui'];
        case 'widgets': return ['/widgets'];
        case 'json': return ['/json'];
        default: return null;                                // core, index.js, vocabulary.js
    }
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

let everyRoute = FULL;
let shellOnly = false;
const pickRoutes = new Set();
for (const f of libSrc) {
    const r = libRoutes(f);
    if (r === null) everyRoute = true; else r.forEach((x) => pickRoutes.add(x));
}
for (const f of docsCode) {
    const r = docsRoute(f);
    if (r === null) shellOnly = true; else r.forEach((x) => pickRoutes.add(x));
}

// ---- The plan --------------------------------------------------------------------
/** @type {{ why: string, cmd: string[], cwd: string, browser?: boolean }[]} */
const steps = [];
const lib = (why, ...cmd) => steps.push({ why, cmd, cwd: libDir });
if (FULL) {
    lib('full chain', 'npm', 'run', 'typecheck');
    lib('full chain', 'npm', 'run', 'check:exports');
    lib('full chain', 'npm', 'test');
    lib('full chain', 'npm', 'run', 'build:lib');
    lib('full chain', 'npm', 'run', 'check:bundle');
} else if (libSrc.length || libTests.length) {
    if (libSrc.length) {
        lib('library source changed', 'npm', 'run', 'typecheck');
        lib('library source changed', 'npm', 'run', 'check:exports');
        if (everyRoute) lib('engine core changed: every unit test', 'npm', 'test');
        else if (libSrc.some((f) => !f.endsWith('.d.ts'))) {
            lib('unit tests that import the changed files', 'npx', 'vitest', 'related', '--run', '--passWithNoTests', ...libSrc.filter((f) => !f.endsWith('.d.ts')));
        }
    }
    if (libTests.length && !(libSrc.length && everyRoute)) lib('changed unit tests', 'npx', 'vitest', 'run', ...libTests);
    if (libSrc.some((f) => f === 'src/core/dev.js')) {
        lib('core/dev.js changed: the warnings must survive the build', 'npm', 'run', 'build:lib');
        lib('core/dev.js changed: the warnings must survive the build', 'npm', 'run', 'check:bundle');
    }
}
if (mcpFiles.length) steps.push({ why: 'MCP changed: its unit tests', cmd: ['npm', 'test'], cwd: mcpDir });
const only = [...pickRoutes].sort();
if (everyRoute) {
    const why = FULL ? 'full chain' : 'engine core changed: every route';
    steps.push({ why, cmd: ['node', 'scripts/check-warnings.mjs'], cwd: libDir, browser: true });
    steps.push({ why, cmd: ['node', 'scripts/verify-browser.mjs'], cwd: libDir, browser: true });
} else {
    if (shellOnly) {
        steps.push({ why: 'docs shell changed: every route', cmd: ['node', 'scripts/check-warnings.mjs'], cwd: libDir, browser: true });
        steps.push({ why: 'docs shell changed: the route sweep', cmd: ['node', 'scripts/verify-browser.mjs', '--only=Every documented route'], cwd: libDir, browser: true });
    }
    if (only.length) {
        const why = `routes ${only.join(' ')}`;
        if (!shellOnly) steps.push({ why, cmd: ['node', 'scripts/check-warnings.mjs', `--only=${only.join(',')}`], cwd: libDir, browser: true });
        steps.push({ why, cmd: ['node', 'scripts/verify-browser.mjs', `--only=${only.join(',')}`], cwd: libDir, browser: true });
    }
}

console.log(`${FILES ? 'Given' : `Changed since ${SINCE} (${base.slice(0, 8)}):`} ${changed.length} file(s)` +
    ` — library source ${libSrc.length}, library tests ${libTests.length}, docs ${docsFiles.length}, MCP ${mcpFiles.length}`);
if (gateScripts.length) {
    console.log(`\nNote: ${gateScripts.map((f) => path.basename(f)).join(', ')} changed. Run the part you changed,` +
        ` e.g. node scripts/verify-browser.mjs --only=<title or route> (see --list).`);
}
if (!steps.length) {
    console.log('\n✓ Nothing to check: no library, docs or MCP code changed.');
    process.exit(0);
}
console.log('\nPlan:');
const shown = (cmd) => (cmd.length > 8 ? [...cmd.slice(0, 7), `… ${cmd.length - 7} more`] : cmd).join(' ');
for (const s of steps) console.log(`  ${shown(s.cmd)}\n      ↳ ${s.why}`);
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

let server = null;
let baseUrl = null;
const stop = () => { if (server) try { process.kill(-server.pid); } catch { /* gone */ } };
process.on('SIGINT', () => { stop(); process.exit(130); });

let failed = null;
for (const s of steps) {
    if (s.browser && !baseUrl) {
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
if (failed) { console.log(`\n✗ Failed: ${failed}`); process.exit(1); }
console.log('\n✓ All planned checks passed.');
