// html.js — a standalone page that mounts a spec, for a person to open and use.
//
// The page embeds the `elicitjs` dependency and d3, bundled by esbuild:
// self-contained and offline, ~0.65 MB. Or it loads them from elicitjs.js beside
// it, a classic script that sets window.elicitjs, so the page itself stays small
// enough to edit. It never loads the library from a CDN, so it runs the same code
// the tools validated.
//
// The page builds the same scope as the headless runtime (scope.js is inlined
// as source), so code that validates here runs there unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { LIB_DIR, LIB_ENTRY_DIR } from './config.js';
import { createScope } from './scope.js';
import { specCode } from './runtime.js';
import { warningLine } from './report.js';

const require = createRequire(import.meta.url);

const bundleCache = { esm: { key: null, code: null }, iife: { key: null, code: null } };

function newestMtime(dir) {
    let max = 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) max = Math.max(max, newestMtime(p));
        else if (/\.[jt]s$/.test(ent.name)) max = Math.max(max, fs.statSync(p).mtimeMs);
    }
    return max;
}

/**
 * The whole library plus `d3` in one minified bundle. `esm` exports them; `iife`
 * is a classic script that sets `window.elicitjs`, which a page opened from disk
 * can load with <script src> (browsers refuse ES modules from file://).
 * Rebuilt when the library's source changes.
 * @param {'esm' | 'iife'} [format]
 */
export async function libraryBundle(format = 'esm') {
    const entry = require.resolve('elicitjs');
    const key = newestMtime(LIB_ENTRY_DIR);
    const cache = bundleCache[format];
    if (cache.key === key) return cache.code;
    const result = await build({
        stdin: {
            contents: `export * from ${JSON.stringify(entry)};\nexport * as d3 from 'd3';\n`,
            resolveDir: LIB_DIR,
            loader: 'js',
        },
        bundle: true,
        format,
        ...(format === 'iife' ? { globalName: 'elicitjs' } : {}),
        platform: 'browser',
        target: 'es2020',
        minify: true,
        write: false,
        logLevel: 'silent',
        nodePaths: [path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'node_modules')],
    });
    bundleCache[format] = { key, code: result.outputFiles[0].text };
    return bundleCache[format].code;
}

/** The spec a page template starts from when it is given none of its own: three bars that move. */
const STARTER = {
    width: 320, height: 200,
    data: [{ k: 'A', n: 30 }, { k: 'B', n: 50 }, { k: 'C', n: 20 }],
    schema: { k: { type: 'categorical', domain: ['A', 'B', 'C'] }, n: { type: 'quantitative', domain: [0, 100] } },
    marks: [{ type: 'barY', channels: { x: { field: 'k' }, y: { field: 'n', edit: { type: 'move' } } } }],
};

/**
 * A page of your own that loads elicitjs.js beside it: under 20 lines, the calls
 * buildPage makes and references/build.md teaches. It mounts `spec` (a JSON spec)
 * when one is given and short (`whole`: at any length), else a starter spec to replace.
 * @param {any} [spec]
 * @param {{ whole?: boolean }} [opts]
 */
export function pageTemplate(spec, { whole = false } = {}) {
    const own = spec != null && (whole || JSON.stringify(spec).length <= 1500);
    const json = scriptSafe(JSON.stringify(own ? spec : STARTER));
    // With no spec, or a widget's, the page also attaches the controls a board widget draws.
    const board = spec == null || !own || !!spec.widget;
    return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<div id="chart"></div>
<pre id="answer"></pre>
<script src="elicitjs.js"></script>
<script>
  const { Elicit, compile${board ? ', widgets, ui' : ''} } = window.elicitjs;
  // ${own ? 'The spec you checked.' : 'Put the JSON spec you checked here.'}
  const spec = ${json};
  const chart = Elicit(compile(spec));
  document.getElementById("chart").append(chart.dom());
${board ? `  // A board widget draws its menu and icons through its own ui.
  const ownUi = spec.widget && widgets[spec.widget.type].ui;
  if (ownUi) ui.attach(chart, ownUi(chart));
` : ''}  // The rows are the answer: "change" sends them after each edit, getData() reads them any time.
  const save = (rows) => { document.getElementById("answer").textContent = JSON.stringify(rows, null, 2); };
  chart.on("change", save);
  save(chart.getData());
</script>
</html>
`;
}

/** Text placed inside a <script type="text/plain"> must not close the tag early. */
const scriptSafe = (s) => String(s).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const htmlEscape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * @param {{ spec?: any, code?: string }} input  a JSON spec, or code in the docs-example dialect
 * @param {{ title?: string, panel?: boolean, extras?: Record<string, any>, librarySrc?: string }} opts
 *   `librarySrc`: load the library from this script file (see libraryBundle('iife')) instead of embedding it.
 */
export async function buildPage(input, opts = {}) {
    const { title = 'ElicitJS chart', panel = true, extras = {}, librarySrc = null } = opts;
    const code = input.spec != null ? specCode(input.spec) : input.code;
    const lib = librarySrc ? null : await libraryBundle();

    const loader = librarySrc
        ? `const E = window.elicitjs;
    if (!E) throw new Error('${librarySrc} did not load: keep it next to this page.');
    const d3 = E.d3;`
        : `const src = document.getElementById('elicit-lib').textContent;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const E = await import(url);
    const d3 = E.d3;`;

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEscape(title)}</title>
<script>if (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';</script>
<style>
  :root { --bg: #ffffff; --fg: #1f2937; --muted: #6b7280; --panel: #f8fafc; --line: #e5e7eb; --accent: #4f46e5; --error: #b91c1c; color-scheme: light; }
  /* The system's dark mode, read once on load: the chart takes the library's dark theme to match. */
  :root[data-theme="dark"] { --bg: #0f172a; --fg: #e5e7eb; --muted: #94a3b8; --panel: #162033; --line: #334155; --accent: #38bdf8; --error: #fb7185; color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { display: flex; flex-wrap: wrap; gap: 24px; padding: 24px 16px; max-width: 1200px; margin: 0 auto; align-items: flex-start; }
  #chart { flex: 0 1 auto; max-width: 100%; overflow-x: auto; padding: 10px; background: var(--bg); }
  #chart > * + * { margin-top: 12px; }
  aside { flex: 1 1 280px; min-width: 0; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
  aside h2 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  aside .row { display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
  button { font: inherit; font-size: 13px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); cursor: pointer; }
  button:disabled { opacity: .45; cursor: default; }
  pre { margin: 0; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; word-break: break-word; max-height: 70vh; overflow: auto; }
  #error { color: var(--error); white-space: pre-wrap; font: 12px/1.5 ui-monospace, monospace; }
  #error:empty { display: none; }
</style>
</head>
<body>
<main>
  <div id="chart"></div>
  ${panel ? `<aside>
    <h2>Elicited data</h2>
    <div class="row">
      <button id="undo" disabled>Undo</button>
      <button id="redo" disabled>Redo</button>
      <button id="copy">Copy JSON</button>
    </div>
    <pre id="data"></pre>
  </aside>` : ''}
  <div id="error"></div>
</main>
${lib ? `<script type="text/plain" id="elicit-lib">${scriptSafe(lib)}</script>` : ''}${librarySrc ? `<script src="${htmlEscape(librarySrc)}"></script>` : ''}
<script type="text/plain" id="spec-src">${scriptSafe(code)}</script>
<script type="application/json" id="extras">${scriptSafe(JSON.stringify(extras))}</script>
<script type="module">
  const state = (window.__elicit = { ready: false, error: null, warnings: [] });
  const warningLine = ${warningLine.toString()};
  const showError = (e) => { state.error = String(e && e.stack || e); document.getElementById('error').textContent = state.error; };
  try {
    ${loader}
    // The library's warnings, as records; the console still prints them.
    E.onWarning((w) => { state.warnings.push(warningLine(w)); });
    // Code that calls setTheme() itself still wins: it runs after this.
    E.setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : null);
    const createScope = ${createScope.toString()};
    const root = document.getElementById('chart');
    // Every chart the code builds, so the page can find the one it mounted.
    const created = [];
    const Elicit = Object.assign((spec) => { const c = E.Elicit(spec); created.push(c); return c; }, E.Elicit);
    const mount = (node) => {
      if (node && typeof node.dom === 'function') throw new TypeError('mount() takes a DOM node. Pass chart.dom().');
      root.appendChild(node);
      return node;
    };
    const extras = JSON.parse(document.getElementById('extras').textContent);
    const scope = createScope(E, d3, { ...extras, mount, Elicit });
    // The scope becomes page globals and the code runs as a script, so a bare
    // trailing expression (a chart, a spec object) is its result, as in the
    // headless runtime.
    for (const [k, v] of Object.entries(scope)) {
      try { Object.defineProperty(window, k, { value: v, writable: true, configurable: true }); } catch { /* read-only global */ }
    }
    const code = document.getElementById('spec-src').textContent;
    const completion = (0, eval)(code);
    if (completion && typeof completion === 'object' && !created.some((c) => c.dom().isConnected)) {
      if (typeof completion.dom === 'function') mount(completion.dom());
      else if (completion.marks || completion.schema || completion.widget) mount(Elicit(completion).dom());
    }
    const charts = created.filter((c) => c.dom().isConnected);
    window.__charts = charts;
    const chart = charts[0];
    const dataEl = document.getElementById('data');
    if (chart && dataEl) {
      const undo = document.getElementById('undo'), redo = document.getElementById('redo');
      const show = () => {
        dataEl.textContent = JSON.stringify(chart.getData(), null, 2);
        undo.disabled = !chart.canUndo(); redo.disabled = !chart.canRedo();
      };
      chart.on('change', show); chart.on('stage', show); show();
      undo.onclick = () => chart.undo();
      redo.onclick = () => chart.redo();
      document.getElementById('copy').onclick = () => navigator.clipboard && navigator.clipboard.writeText(JSON.stringify(chart.getData(), null, 2));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    state.ready = true;
  } catch (e) {
    showError(e);
    state.ready = true;
  }
</script>
</body>
</html>
`;
}
