#!/usr/bin/env node
/**
 * gen-playground-examples.mjs — the docs' examples as JSON specs, for the
 * playground's example search.
 *
 *   npm run gen:api
 *
 * Reads every `<Example code={…} title="…" blurb="…" try={…} />` in
 * `app/**\/page.mdx` and runs its chart body with the library's recorder, the
 * way the site's JSON switch does, with `Elicit` capturing the spec instead of
 * drawing it. An example is kept when it is one chart (or one dataset with one
 * chart) whose spec is pure JSON: no named functions, and no `ui.*` overlay.
 *
 * Output: lib/playground/docs-examples.generated.json (committed):
 * `[{ id, route, page, title, blurb, try, keywords, json }]`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(docsRoot, 'app');
const libRoot = path.resolve(docsRoot, '../../packages/elicitjs');
const outFile = path.join(docsRoot, 'lib/playground/docs-examples.generated.json');
// Inside node_modules, so the scope's `d3` import resolves.
const tmpDir = path.join(docsRoot, 'node_modules/.cache/playground-examples');

/** A spec bigger than this (a whole basemap) is left out of the search. */
const MAX_BYTES = 40_000;

const lib = await import(pathToFileURL(path.join(libRoot, 'src/index.js')).href);

/** The docs' example scope (lib/elicitScope.ts), loaded as it is, so names match the site's. */
async function loadScope() {
  fs.mkdirSync(tmpDir, { recursive: true });
  const src = fs.readFileSync(path.join(docsRoot, 'lib/elicitScope.ts'), 'utf8');
  let js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  js = js
    .replace(/^'use client';\s*/, '')
    .replace(/from ['"]@elicit['"]/, `from ${JSON.stringify(pathToFileURL(path.join(libRoot, 'src/index.js')).href)}`)
    .replace(/from ['"]\.\.\/data\/vancouver\.js['"]/, `from './vancouver.mjs'`);
  // The data file is ES module syntax in a package Node reads as CommonJS; as
  // .mjs it loads without a reparse warning.
  fs.copyFileSync(path.join(docsRoot, 'data/vancouver.js'), path.join(tmpDir, 'vancouver.mjs'));
  const file = path.join(tmpDir, 'scope.mjs');
  fs.writeFileSync(file, js);
  return (await import(pathToFileURL(file).href)).createElicitScope;
}

function pages(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('_') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) pages(full, out);
    else if (entry.name === 'page.mdx') out.push(full);
  }
  return out.sort();
}

/** The text of each `<Example … />` element, scanning past braces and quotes. */
function exampleElements(mdx) {
  const out = [];
  let i = 0;
  while ((i = mdx.indexOf('<Example', i)) >= 0) {
    if (/\w/.test(mdx[i + 8])) {
      i += 8;
      continue;
    }
    let depth = 0;
    let quote = null;
    let j = i + 8;
    for (; j < mdx.length; j++) {
      const c = mdx[j];
      if (quote) {
        if (c === '\\') j++;
        else if (c === quote) quote = null;
      }
      // An apostrophe after a letter is prose ("the bar's value"), not a string.
      else if (c === '"' || c === '`' || (c === "'" && !/\w/.test(mdx[j - 1]))) quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (depth === 0 && c === '/' && mdx[j + 1] === '>') break;
    }
    out.push(mdx.slice(i + 8, j));
    i = j;
  }
  return out;
}

/** An attribute's value: a string, or the text inside `{…}`. */
function attr(el, name) {
  const at = el.search(new RegExp(`(^|\\s)${name}=`));
  if (at < 0) return null;
  let i = el.indexOf('=', at) + 1;
  if (el[i] === '"') return { str: el.slice(i + 1, el.indexOf('"', i + 1)) };
  if (el[i] !== '{') return null;
  let depth = 0;
  const start = i;
  for (; i < el.length; i++) {
    if (el[i] === '{') depth++;
    else if (el[i] === '}' && --depth === 0) break;
  }
  return { expr: el.slice(start + 1, i).trim() };
}

const ENTITIES = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…', times: '×', rarr: '→' };
const entities = (t) => t.replace(/&(\w+);/g, (m, name) => ENTITIES[name] ?? m);

/** JSX prose to plain text, with `<code>` as backticks for the playground's rich text. */
function prose(v) {
  if (!v) return '';
  if (v.str != null) return entities(v.str);
  const e = v.expr.replace(/^\(|\)$/g, '').trim();
  const lit = e.match(/^(['"`])([\s\S]*)\1$/);
  if (lit) return entities(lit[2].replace(/\\(.)/g, '$1'));
  return entities(
    e
      .replace(/<code>([\s\S]*?)<\/code>/g, (_m, inner) => `\`${inner.replace(/\{['"]([^'"]*)['"]\}/g, '$1')}\``)
      .replace(/<[^>]*>/g, '')
      .replace(/\{['"]([^'"]*)['"]\}/g, '$1')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** A no-op chart (or DOM node): every member is a function that returns it again. */
function stubChart() {
  const node = { style: {}, append() {}, appendChild() {}, addEventListener() {} };
  const target = function () {};
  const proxy = new Proxy(target, {
    get: (_t, key) => (key === 'dom' ? () => node : key === Symbol.toPrimitive ? () => '' : proxy),
    apply: () => proxy,
  });
  return proxy;
}

/** Run a chart body with the recorder and return the specs it handed to the library. */
function record(code, createElicitScope) {
  const rec = lib.recorder();
  const names = createElicitScope(rec);
  const blocks = [];
  const take = (kind, spec) => {
    const out = rec.toJSON(spec);
    blocks.push({ kind, json: JSON.parse(JSON.stringify(out.json)), functions: Object.keys(out.functions) });
  };
  // What the example's own compile() returned: already JSON, so not recorded again.
  const compiled = new WeakSet();
  const takeUnlessCompiled = (kind, spec) => {
    if (!compiled.has(spec)) take(kind, spec);
  };
  const ds = () => ({ chart: (spec) => (takeUnlessCompiled('ds.chart', spec), stubChart()) });
  const Elicit = Object.assign((spec) => (takeUnlessCompiled('chart', spec), stubChart()), {
    dataset: (spec) => (takeUnlessCompiled('dataset', spec), ds()),
  });
  const compile = (json, options) => {
    blocks.push({ kind: 'compiled', json, functions: Object.keys(options?.functions ?? {}) });
    const spec = { ...json };
    compiled.add(spec);
    return spec;
  };
  const keys = Object.keys(names);
  const vals = keys.map((k) => (k === 'Elicit' ? Elicit : k === 'compile' ? compile : names[k]));
  // Some examples add buttons or a readout beside the chart. Those are not the
  // spec, so a stand-in `document` lets the example run past them.
  const document = stubChart();
  try {
    new Function(...keys, 'mount', 'document', code)(...vals, (node) => node, document);
  } catch (err) {
    // After the spec is recorded, an example may read the chart (a readout, a
    // button handler); the stand-in has nothing to give, and the spec is whole.
    if (!blocks.length) throw err;
  } finally {
    rec.stop();
  }
  return blocks;
}

/** The one Elicit spec an example builds, or why it has none. */
function oneSpec(blocks) {
  // An example that compiles JSON itself passes that JSON, then the compiled spec.
  const own = blocks.filter((b) => b.kind === 'compiled');
  const specs = own.length ? own : blocks;
  if (specs.some((b) => b.functions.length)) return { why: 'names functions' };
  const charts = specs.filter((b) => b.kind !== 'dataset');
  const datasets = specs.filter((b) => b.kind === 'dataset');
  if (own.length && own.length === 1) return { json: own[0].json };
  if (charts.length === 1 && !datasets.length) return { json: charts[0].json };
  if (charts.length === 1 && datasets.length === 1) return { json: { ...datasets[0].json, ...charts[0].json } };
  return { why: `${charts.length} charts` };
}

/** The keywords a spec uses, for search: every `type`, and the top-level keys. */
function keywords(json) {
  const out = new Set(Object.keys(json));
  const visit = (v, key) => {
    if (Array.isArray(v)) v.forEach((x) => visit(x, key));
    else if (v && typeof v === 'object') {
      if (typeof v.type === 'string' && key !== 'schema') out.add(v.type);
      for (const [k, x] of Object.entries(v)) if (k !== 'data' && k !== 'schema') visit(x, k);
    }
  };
  visit(json, '');
  return [...out];
}

const createElicitScope = await loadScope();
// Examples print nothing while recorded.
lib.setWarnings(false);
const navTitles = new Map();
for (const m of fs.readFileSync(path.join(docsRoot, 'lib/nav.ts'), 'utf8').matchAll(/href: "([^"]+)", title: "([^"]+)"/g)) navTitles.set(m[1], m[2]);

const out = [];
const skipped = {};
for (const file of pages(appDir)) {
  const mdx = fs.readFileSync(file, 'utf8');
  const route = `/${path.relative(appDir, path.dirname(file)).split(path.sep).join('/')}`.replace(/\/$/, '') || '/';
  const page = navTitles.get(route) ?? mdx.match(/^# (.+)$/m)?.[1] ?? route;
  const imports = new Map();
  for (const m of mdx.matchAll(/^import (\w+) from ['"](.+\.example\.txt)['"];?$/gm)) imports.set(m[1], path.resolve(path.dirname(file), m[2]));
  for (const el of exampleElements(mdx)) {
    const codeRef = attr(el, 'code')?.expr;
    const src = codeRef && imports.get(codeRef);
    if (!src || !fs.existsSync(src)) continue;
    const code = fs.readFileSync(src, 'utf8');
    const title = prose(attr(el, 'title'));
    const note = (why) => (skipped[why] = (skipped[why] ?? 0) + 1);
    if (/\bui\.|\bauthoring\./.test(code)) {
      note('ui or authoring');
      continue;
    }
    let result;
    try {
      result = oneSpec(record(code, createElicitScope));
    } catch {
      note('does not record');
      continue;
    }
    if (!result.json) {
      note(result.why);
      continue;
    }
    try {
      lib.compile(result.json);
    } catch {
      note('does not compile');
      continue;
    }
    const text = JSON.stringify(result.json);
    if (text.length > MAX_BYTES) {
      note('too big');
      continue;
    }
    out.push({
      id: path.relative(appDir, src).replace(/\.example\.txt$/, '').split(path.sep).join('/'),
      route,
      page,
      title: title || path.basename(src, '.example.txt').replace(/-/g, ' '),
      blurb: prose(attr(el, 'blurb')),
      try: prose(attr(el, 'try')),
      keywords: keywords(result.json),
      json: result.json,
    });
  }
}
fs.rmSync(tmpDir, { recursive: true, force: true });

// Each example once, even when two pages show it.
const unique = [...new Map(out.map((e) => [e.id, e])).values()];
// In the docs' reading order, so a search lists Getting started before the case studies.
const navOrder = [...navTitles.keys()];
const rank = (route) => (navOrder.includes(route) ? navOrder.indexOf(route) : navOrder.length);
unique.sort((a, b) => rank(a.route) - rank(b.route));
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, `[\n${unique.map((e) => JSON.stringify(e)).join(',\n')}\n]\n`);
const kb = Math.round(fs.statSync(outFile).size / 1024);
console.log(
  `gen-playground-examples: ${unique.length} examples (${kb} KB) → ${path.relative(docsRoot, outFile)}; left out: ${Object.entries(skipped)
    .map(([k, v]) => `${v} ${k}`)
    .join(', ')}`
);
