#!/usr/bin/env node
/**
 * gen-playground-hints.mjs — the docs' API tables as plain text, for the
 * playground editor's completions and hovers.
 *
 *   npm run gen:api
 *
 * Reads every `app/**\/api.tsx`. An entry that names its JSON form
 * (`json: ['plot.bar', 'mark', …]`) gives each of those keys its summary and
 * options; the page it sits on is the key's docs link. Prose is flattened to
 * text with `code` kept in backticks.
 *
 * Output: lib/playground/hints.generated.json (committed, like the API index):
 * `{ keys: { "plot.bar": [entry, …] }, entries: [{ route, summary, options }] }`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const docsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(docsRoot, 'app');
const outFile = path.join(docsRoot, 'lib/playground/hints.generated.json');
const tmpDir = path.join(docsRoot, 'node_modules/.cache/playground-hints');

/** Every api.tsx under app/, with the route it documents. */
function apiFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('_') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) apiFiles(full, out);
    else if (entry.name === 'api.tsx') {
      const rel = path.relative(appDir, path.dirname(full)).split(path.sep).join('/');
      out.push({ file: full, route: `/${rel}` });
    }
  }
  return out.sort((a, b) => a.route.localeCompare(b.route));
}

// JSX compiles to plain objects, so the tables load without React.
const PRELUDE = `const h = (t, p, ...c) => ({ t, p, c }); const Frag = 'frag';\n`;

async function load(file, index) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      jsxFactory: 'h',
      jsxFragmentFactory: 'Frag',
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const tmp = path.join(tmpDir, `api-${index}.mjs`);
  fs.writeFileSync(tmp, PRELUDE + js);
  return (await import(pathToFileURL(tmp).href)).api ?? [];
}

/** Prose to text: `code` in backticks, everything else as its words. */
function text(node) {
  if (node == null || node === false || node === true) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  const inner = node.c.map(text).join('');
  if (node.t === 'code') return `\`${inner}\``;
  if (node.t === 'br') return ' ';
  return inner;
}

const clean = (s) => s.replace(/\s+/g, ' ').trim();

fs.mkdirSync(tmpDir, { recursive: true });
/** One per API entry: { route, summary, options: { name -> { type, default, desc } } }. */
const entries = [];
/** key -> the entries that document it, first one first. */
const keys = {};
const files = apiFiles(appDir);
for (const [i, { file, route }] of files.entries()) {
  for (const entry of await load(file, i)) {
    if (!Array.isArray(entry.json) || !entry.json.length) continue;
    const options = {};
    for (const opt of [...(entry.options ?? []), ...(entry.channels ?? [])]) {
      // A row may document several names: "x · y", "x1, x2".
      for (const name of String(opt.name).split(/\s*[·,/]\s*/)) {
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || /^(true|false|null)$/.test(name) || options[name]) continue;
        options[name] = {
          type: opt.type ? clean(String(opt.type)) : undefined,
          default: opt.default ? clean(String(opt.default)) : undefined,
          desc: opt.desc ? clean(text(opt.desc)) : undefined,
        };
      }
    }
    const id = entries.push({ route, summary: entry.summary ? clean(text(entry.summary)) : '', options }) - 1;
    for (const key of entry.json) (keys[key] ??= []).push(id);
  }
}
fs.rmSync(tmpDir, { recursive: true, force: true });

const sortedKeys = Object.fromEntries(Object.entries(keys).sort(([a], [b]) => a.localeCompare(b)));
fs.mkdirSync(path.dirname(outFile), { recursive: true });
// One entry per line keeps the diff readable without indenting every option.
const lines = entries.map((e) => JSON.stringify(e));
fs.writeFileSync(
  outFile,
  `{"keys":${JSON.stringify(sortedKeys)},\n"entries":[\n${lines.join(',\n')}\n]}\n`
);
console.log(`gen-playground-hints: ${Object.keys(sortedKeys).length} keys, ${entries.length} entries from ${files.length} API tables → ${path.relative(docsRoot, outFile)}`);
