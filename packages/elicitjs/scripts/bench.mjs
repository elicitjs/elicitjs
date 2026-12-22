#!/usr/bin/env node
// bench.mjs — time a drag across five charts (bench-scenarios.mjs).
//
//   npm run bench -w elicitjs                     in Chromium, the real cost
//   npm run bench -w elicitjs -- --jsdom          in node with jsdom: quicker to start, and it can be profiled
//   npm run bench -w elicitjs -- --save=before    keep the numbers in .bench/before.json
//   npm run bench -w elicitjs -- --against=before print the change since that run
//   npm run bench -w elicitjs -- --only=network --events=200 --rounds=10
//   npm run bench -w elicitjs -- --layout         add the browser's style and layout after each event
//   npm run bench -w elicitjs -- --diagrams       large diagrams and hierarchies instead (bench-diagrams.mjs)
//   npm run bench -w elicitjs -- --diagrams --renderer=canvas
//   npm run bench -w elicitjs -- --diagrams --size=3   three times the elements
//
// Each scenario is mounted, then dragged out and back `rounds` times with `events`
// drag events per stroke (default 5 x 100). The number that matters is the mean
// time of one drag event: dispatch, constraints and a full render, in script only.
// The browser's own style, layout and paint come after; `--layout` counts the
// first two. A `--layout` run is saved and compared apart from a plain one.
// Times move a few percent from run to run; compare runs made on a quiet machine.
//
// To see where the time goes:
//   npm run bench -w elicitjs -- --profile --only=line    the functions that took most, in Chromium
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const opts = {
    events: Number(arg('events')) || 100,
    rounds: Number(arg('rounds')) || 5,
    only: arg('only'),
    layout: process.argv.includes('--layout'),
    renderer: arg('renderer'),
    size: Number(arg('size')) || 1,
};
const DIAGRAMS = process.argv.includes('--diagrams');
const JSDOM_MODE = process.argv.includes('--jsdom');
const PROFILE = process.argv.includes('--profile');
const TOP = Number(arg('top')) || 30;

async function inJsdom() {
    const { JSDOM } = await import('jsdom');
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
    // What vitest's jsdom environment does: every window name the process lacks.
    for (const key of Object.getOwnPropertyNames(dom.window)) {
        if (key in globalThis) continue;
        Object.defineProperty(globalThis, key, { configurable: true, get: () => dom.window[key] });
    }
    const E = await import('../src/index.js');
    const d3 = await import('d3');
    const { run } = await import('./bench-scenarios.mjs');
    const { runDiagrams } = await import('./bench-diagrams.mjs');
    E.setWarnings(false);
    const results = await (DIAGRAMS ? runDiagrams(E, opts) : run(E, d3, opts));
    dom.window.close();
    return results;
}

async function inChromium() {
    const { build } = await import('esbuild');
    const { chromium } = await import('playwright');
    const bundle = await build({
        stdin: {
            contents: `
                import * as E from '../src/index.js';
                import * as d3 from 'd3';
                import { run } from './bench-scenarios.mjs';
                import { runDiagrams } from './bench-diagrams.mjs';
                E.setWarnings(false);
                window.__bench = (opts) => ${DIAGRAMS ? 'runDiagrams(E, opts)' : 'run(E, d3, opts)'};`,
            resolveDir: here,
        },
        bundle: true, format: 'iife', write: false, logLevel: 'error',
        define: { 'process.env.NODE_ENV': '"development"' },
    });
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        await page.setContent('<!doctype html><html><body></body></html>');
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        if (!PROFILE) return await page.evaluate((o) => window.__bench(o), opts);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
        await cdp.send('Profiler.start');
        const results = await page.evaluate((o) => window.__bench(o), opts);
        const { profile } = await cdp.send('Profiler.stop');
        printProfile(profile);
        return results;
    } finally {
        await browser.close();
    }
}

/** The functions with the most time of their own, and with everything they call. */
function printProfile(profile) {
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const self = new Map(profile.nodes.map((n) => [n.id, 0]));
    const dt = profile.timeDeltas;
    profile.samples.forEach((id, i) => self.set(id, self.get(id) + dt[i] / 1000));
    const total = new Map();
    const sum = (n) => {
        let t = self.get(n.id);
        for (const c of n.children || []) t += sum(byId.get(c));
        total.set(n.id, t);
        return t;
    };
    const all = sum(profile.nodes[0]);
    // An unnamed function is told apart by its line in the bundle.
    const name = (n) => n.callFrame.functionName || `(anonymous:${n.callFrame.lineNumber + 1})`;
    const fold = (m) => {
        const out = new Map();
        for (const n of profile.nodes) out.set(name(n), (out.get(name(n)) || 0) + m.get(n.id));
        return [...out].sort((a, b) => b[1] - a[1]);
    };
    const show = (title, rows) => {
        console.log(`\n${title}`);
        for (const [fn, t] of rows.slice(0, TOP)) console.log(`  ${t.toFixed(0).padStart(6)} ms ${(t / all * 100).toFixed(1).padStart(5)}%  ${fn}`);
    };
    show('Own time', fold(self).filter(([fn]) => !/^\((root|program|idle)\)/.test(fn)));
    // Recursion counts a function once per frame it is in, so read "with callees" as a guide.
    show('With callees', fold(total).filter(([fn]) => !/^\((root|program|idle)\)/.test(fn)));
}

const results = await (JSDOM_MODE ? inJsdom() : inChromium());

const dir = path.join(root, '.bench');
const file = (name) => path.join(dir, `${name}${DIAGRAMS ? '.diagrams' : ''}${opts.renderer ? `.${opts.renderer}` : ''}${opts.size !== 1 ? `.x${opts.size}` : ''}${JSDOM_MODE ? '.jsdom' : ''}${opts.layout ? '.layout' : ''}.json`);
const against = arg('against');
const base = against && fs.existsSync(file(against)) ? JSON.parse(fs.readFileSync(file(against), 'utf8')) : null;
if (against && !base) console.log(`No saved run "${against}" for this mode (${file(against)}).`);

const ms = (n) => (n < 10 ? n.toFixed(2) : n.toFixed(1)).padStart(7);
console.log(`\n${JSDOM_MODE ? 'jsdom' : 'Chromium'}, ${opts.rounds} strokes of ${opts.events} drag events${opts.layout ? ', with style and layout' : ''}\n`);
if (DIAGRAMS) {
    for (const r of results) {
        console.log(`${r.name}${r.changed ? '' : '   ✗ the drag changed nothing'}`);
        const was = base?.find((b) => b.name === r.name);
        for (const [phase, t] of Object.entries(r.phases)) {
            const old = was?.phases[phase];
            const change = old ? `   ${t.mean >= old.mean ? '+' : ''}${(t.mean / old.mean * 100 - 100).toFixed(0)}% (was ${ms(old.mean).trim()})` : '';
            console.log(`  ${phase.padEnd(12)} ${ms(t.mean)} ${ms(t.p95)}  x${String(t.n).padEnd(4)}${change}`);
        }
    }
    console.log('\nms, mean and p95 of one event or one eased frame.');
} else {
    console.log(`${'scenario'.padEnd(38)} ${'mount'.padStart(7)} ${'event'.padStart(7)} ${'p95'.padStart(7)}  renders${base ? '   event vs ' + against : ''}`);
    for (const r of results) {
        const was = base?.find((b) => b.name === r.name);
        const delta = was ? `   ${(r.eventMs / was.eventMs * 100 - 100 >= 0 ? '+' : '')}${(r.eventMs / was.eventMs * 100 - 100).toFixed(0)}% (was ${was.eventMs.toFixed(2)})` : '';
        console.log(`${r.name.padEnd(38)} ${ms(r.mountMs)} ${ms(r.eventMs)} ${ms(r.p95Ms)}  ${r.rendersPerEvent.toFixed(1).padStart(7)}${delta}${r.changed ? '' : '   ✗ the drag changed nothing'}`);
    }
    console.log('\nms; "event" is the mean time of one drag event, "renders" how many charts redrew per event.');
}

const save = arg('save');
if (save) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file(save), JSON.stringify(results, null, 2));
    console.log(`Saved to ${path.relative(process.cwd(), file(save))}`);
}
if (results.some((r) => !r.changed)) process.exit(1);
