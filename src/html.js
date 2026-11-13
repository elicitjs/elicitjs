// html.js — a standalone page that mounts a spec, for a person to open and use.
//
// Two bundling modes:
//   inline  the library's working copy (`src/`) and d3, bundled by esbuild and
//           embedded in the page. Self-contained and offline; ~0.5 MB.
//   cdn     loads the PUBLISHED elicitjs (same version number as the working
//           copy) and d3 from jsDelivr. Small, needs a network, and runs the
//           published build rather than your local changes.
//
// The page builds the same scope as the headless runtime (scope.js is inlined
// as source), so code that validates here runs there unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { LIB_PATH, checkLibrary, libVersion } from './config.js';
import { createScope } from './scope.js';

let bundleCache = { key: null, code: null };

function newestMtime(dir) {
    let max = 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) max = Math.max(max, newestMtime(p));
        else if (ent.name.endsWith('.js')) max = Math.max(max, fs.statSync(p).mtimeMs);
    }
    return max;
}

/** One ESM bundle exporting the whole library plus `d3`. Rebuilt when src/ changes. */
export async function libraryBundle() {
    const entry = checkLibrary();
    const key = newestMtime(path.join(LIB_PATH, 'src'));
    if (bundleCache.key === key) return bundleCache.code;
    const result = await build({
        stdin: {
            contents: `export * from ${JSON.stringify(entry)};\nexport * as d3 from 'd3';\n`,
            resolveDir: LIB_PATH,
            loader: 'js',
        },
        bundle: true,
        format: 'esm',
        platform: 'browser',
        target: 'es2020',
        minify: true,
        write: false,
        logLevel: 'silent',
        nodePaths: [path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'node_modules')],
    });
    bundleCache = { key, code: result.outputFiles[0].text };
    return bundleCache.code;
}

/** Text placed inside a <script type="text/plain"> must not close the tag early. */
const scriptSafe = (s) => String(s).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const htmlEscape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * @param {string} code  spec code in the docs-example dialect
 * @param {{ title?: string, bundle?: 'inline' | 'cdn', panel?: boolean, extras?: Record<string, any> }} opts
 */
export async function buildPage(code, opts = {}) {
    const { title = 'ElicitJS chart', bundle = 'inline', panel = true, extras = {} } = opts;
    const version = libVersion();
    const lib = bundle === 'inline' ? await libraryBundle() : null;

    const loader = bundle === 'inline'
        ? `const src = document.getElementById('elicit-lib').textContent;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const E = await import(url);
    const d3 = E.d3;`
        : `const E = await import('https://cdn.jsdelivr.net/npm/elicitjs@${version}/dist/elicit.js');
    const d3 = await import('d3');`;

    const importMap = bundle === 'cdn'
        ? `<script type="importmap">{ "imports": { "d3": "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm" } }</script>`
        : '';

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${htmlEscape(title)}</title>
${importMap}
<style>
  :root { --bg: #ffffff; --fg: #1f2937; --muted: #6b7280; --panel: #f8fafc; --line: #e5e7eb; --accent: #4f46e5; color-scheme: light; }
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
  #error { color: #b91c1c; white-space: pre-wrap; font: 12px/1.5 ui-monospace, monospace; }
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
${lib ? `<script type="text/plain" id="elicit-lib">${scriptSafe(lib)}</script>` : ''}
<script type="text/plain" id="spec-src">${scriptSafe(code)}</script>
<script type="application/json" id="extras">${scriptSafe(JSON.stringify(extras))}</script>
<script type="module">
  const state = (window.__elicit = { ready: false, error: null, warnings: [] });
  const origWarn = console.warn;
  console.warn = (...a) => { const s = a.map(String).join(' '); if (s.includes('[elicit]')) state.warnings.push(s); origWarn.apply(console, a); };
  const showError = (e) => { state.error = String(e && e.stack || e); document.getElementById('error').textContent = state.error; };
  try {
    ${loader}
    const createScope = ${createScope.toString()};
    const root = document.getElementById('chart');
    const charts = [];
    const mount = (el) => {
      if (el && !el.nodeType && (el.marks || el.schema)) el = E.Elicit(el);
      root.appendChild(el);
      if (el && typeof el.getData === 'function') charts.push(el);
      return el;
    };
    const extras = JSON.parse(document.getElementById('extras').textContent);
    const scope = createScope(E, d3, { ...extras, mount });
    // The scope becomes page globals and the code runs as a script, so a bare
    // trailing expression (an Elicit(...) call, a spec object) is its result —
    // the same semantics as the headless runtime.
    for (const [k, v] of Object.entries(scope)) {
      try { Object.defineProperty(window, k, { value: v, writable: true, configurable: true }); } catch { /* read-only global */ }
    }
    const code = document.getElementById('spec-src').textContent;
    const completion = (0, eval)(code);
    if (!charts.length && completion && typeof completion === 'object') {
      if (typeof completion.getData === 'function') mount(completion);
      else if (completion.marks || completion.schema) mount(E.Elicit(completion));
    }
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
