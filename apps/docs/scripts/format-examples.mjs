#!/usr/bin/env node
/**
 * Formats the docs' example code: every `_examples/*.example.txt` and every
 * js/json fence in a page.mdx. Prettier prints it narrow enough for the code
 * pane beside a chart, and an object of options puts each key on its own
 * line. An object inside an array (a data row, a list item) stays on one line
 * when it fits.
 *
 *   npm run format:examples -w elicitjs-docs   rewrite the files
 *   node scripts/format-examples.mjs --check   list the files that would change, exit 1 if any
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import * as prettier from 'prettier';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APP = join(ROOT, 'app');

/** The width of the code pane beside a chart, in characters. */
export const WIDTH = 56;

const OPTIONS = {
  printWidth: WIDTH,
  tabWidth: 2,
  semi: true,
  singleQuote: false,
  trailingComma: 'all',
  bracketSpacing: true,
  arrowParens: 'always',
  objectWrap: 'preserve',
};

/**
 * Prettier keeps an object expanded when its source has a line break after
 * the `{`, and lets it collapse when it has none. Set that break: an object
 * of two or more keys expands, unless it is an item of an array, which
 * collapses (prettier breaks it anyway if it does not fit).
 */
function markObjects(code) {
  let ast;
  try {
    ast = acorn.parse(code, PARSE);
  } catch {
    return code;
  }
  const edits = []; // { at, remove, insert }
  const visit = (node, parent) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'ObjectExpression' && node.properties.length) {
      const inArray = parent?.type === 'ArrayExpression';
      const first = node.properties[0];
      const gap = code.slice(node.start + 1, first.start);
      // A comment before the first key stays where it is.
      if (!gap.includes('/')) {
        const wantBreak = !inArray && node.properties.length >= 2;
        const hasBreak = gap.includes('\n');
        if (wantBreak && !hasBreak) edits.push({ at: node.start + 1, remove: gap.length, insert: '\n' });
        if (!wantBreak && hasBreak) edits.push({ at: node.start + 1, remove: gap.length, insert: ' ' });
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach((child) => visit(child, node));
      else if (value && typeof value.type === 'string') visit(value, node);
    }
  };
  visit(ast, null);
  edits.sort((a, b) => b.at - a.at);
  let out = code;
  for (const e of edits) out = out.slice(0, e.at) + e.insert + out.slice(e.at + e.remove);
  return out;
}

const PARSE = {
  ecmaVersion: 'latest',
  sourceType: 'module',
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
};

/** A comment line drawn as a rule (`── Heading ────`), which stands alone. */
const RULE = /^[─━═]|[─━═=*-]{3,}/;
const RULE_END = /\s*[─━═=*-]{3,}\s*$/;

/** A line that starts a list item or stands alone in a comment: never joined to the line before. */
const KEEP = /^(?:[-*•]|\d+[.)]|[A-Z_]+:|$)/;

/**
 * Comments to the width: a trailing comment that runs past it moves onto its
 * own line above the code, and a run of `//` lines at one indent rewraps as a
 * paragraph (a list item or a blank `//` starts a new one).
 */
function wrapComments(code) {
  let comments = [];
  try {
    acorn.parse(code, { ...PARSE, onComment: comments });
  } catch {
    return code;
  }
  comments = comments.filter((c) => c.type === 'Line');
  const lines = code.split('\n');
  const starts = [0];
  for (const line of lines) starts.push(starts[starts.length - 1] + line.length + 1);
  const lineOf = (at) => {
    let i = 0;
    while (starts[i + 1] <= at) i++;
    return i;
  };
  const own = new Map(); // line -> comment text, for comments alone on their line
  const moved = new Map(); // line -> comment text to lift above it
  for (const c of comments) {
    const i = lineOf(c.start);
    const before = lines[i].slice(0, c.start - starts[i]);
    if (!before.trim()) own.set(i, c.value);
    else if (lines[i].length > WIDTH) moved.set(i, c.value);
  }
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const indent = lines[i].match(/^ */)[0];
    if (moved.has(i)) {
      const c = moved.get(i);
      const cut = lines[i].lastIndexOf('//' + c);
      out.push(...wrap(indent, [c.trim()]));
      out.push(lines[i].slice(0, cut).trimEnd());
      continue;
    }
    if (!own.has(i)) {
      out.push(lines[i]);
      continue;
    }
    // A run of comment lines at this indent.
    const run = [];
    let j = i;
    while (own.has(j) && lines[j].match(/^ */)[0] === indent) run.push(own.get(j++).replace(/^ /, ''));
    if (run.some((l) => / {2,}\S/.test(l.trim()) || l.startsWith(' '))) out.push(...lines.slice(i, j));
    else out.push(...wrap(indent, run));
    i = j - 1;
  }
  return out.join('\n');
}

/** Paragraphs of comment text, rewrapped at `indent`. */
function wrap(indent, texts) {
  const room = Math.max(WIDTH - indent.length - 3, 24);
  const paragraphs = [];
  for (const t of texts) {
    const last = paragraphs.at(-1);
    if (!last || KEEP.test(t) || RULE.test(t) || !last.at(-1) || RULE.test(last.at(-1))) paragraphs.push([t]);
    else last.push(t);
  }
  const out = [];
  for (const p of paragraphs) {
    if (p.length === 1 && !p[0]) {
      out.push(`${indent}//`);
      continue;
    }
    // A heading ruled off with `──`: the rule shortens to fit.
    if (RULE.test(p[0])) {
      const text = p[0].replace(RULE_END, '');
      const fill = room - text.length - 1;
      const rule = text.length < p[0].trimEnd().length && fill >= 3 ? ` ${p[0].trimEnd().at(-1).repeat(fill)}` : '';
      out.push(`${indent}// ${text}${rule}`);
      continue;
    }
    // A list item's continuation lines hang under its text.
    const hang = (p[0].match(/^(?:[-*•]|\d+[.)]) /) ?? [''])[0].replace(/./g, ' ');
    const words = p.join(' ').split(/\s+/).filter(Boolean);
    let line = '';
    let first = true;
    for (const w of words) {
      const pad = first ? '' : hang;
      if (line && pad.length + line.length + 1 + w.length > room) {
        out.push(`${indent}// ${first ? '' : hang}${line}`);
        first = false;
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    if (line) out.push(`${indent}// ${first ? '' : hang}${line}`);
  }
  return out;
}

/**
 * The code's characters, sorted, without those a formatter may add, drop or
 * move: whitespace, punctuation, quotes, comment slashes (a lifted comment
 * moves), a comment's rule (`────`, cut to fit), and `0` and `.` (`6.0`
 * prints as `6`, `.5` as `0.5`).
 */
const bare = (code) => [...code.replace(/\/\/|[─━═]|[\s,;()'"`0.]/g, '')].sort().join('');

/** Formats `code`, and throws if anything but layout changed. */
async function format(code, parser) {
  const out = await print(code, parser);
  if (bare(out) !== bare(code)) throw new Error('formatting changed the code');
  return out;
}

async function print(code, parser) {
  const options = { ...OPTIONS, parser };
  if (parser !== 'babel') return prettier.format(code, options);
  if (isProperties(code)) {
    // `edits: [ … ]` alone: the keys of an object, formatted inside one.
    const inner = await print(`({\n${FRAGMENT}: 0,\n${code}\n})`, parser);
    const lines = inner.trimEnd().split('\n').slice(2, -1);
    return lines.map((l) => l.replace(/^ {2}/, '')).join('\n') + '\n';
  }
  const once = await prettier.format(markObjects(wrapComments(code)), options);
  return prettier.format(wrapComments(once), options);
}

const FRAGMENT = '__fragment__';

/** A fragment that is the keys of an object (`edits: [ … ]`), which JavaScript would read as a label. */
function isProperties(code) {
  try {
    const ast = acorn.parse(code, PARSE);
    if (ast.body[0]?.type !== 'LabeledStatement') return false;
  } catch {
    // `a: 1, b: 2` doesn't parse as a program at all.
  }
  try {
    acorn.parse(`({\n${code}\n})`, PARSE);
    return true;
  } catch {
    return false;
  }
}

function walk(dir, test, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, test, found);
    else if (test(name)) found.push(path);
  }
  return found;
}

const FENCE = /^```(js|jsx|javascript|ts|tsx|typescript|json)[^\n]*\n([\s\S]*?)^```\s*$/gm;
const PARSER = { js: 'babel', jsx: 'babel', javascript: 'babel', ts: 'typescript', tsx: 'typescript', typescript: 'typescript', json: 'json' };

async function formatMdx(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(FENCE)) {
    const [whole, lang, body] = m;
    const start = m.index;
    let pretty = body;
    try {
      pretty = await format(body, PARSER[lang]);
    } catch {
      // A fence that is a fragment, not a program (`point({ … })` with an
      // ellipsis, an object literal alone), stays as written.
    }
    out += text.slice(last, start) + whole.replace(body, pretty);
    last = start + whole.length;
  }
  return out + text.slice(last);
}

const check = process.argv.includes('--check');
const changed = [];
const failed = [];

for (const file of walk(APP, (n) => n.endsWith('.example.txt'))) {
  const before = readFileSync(file, 'utf8');
  let after;
  try {
    after = await format(before, 'babel');
  } catch (err) {
    failed.push(`${relative(ROOT, file)}: ${err.message.split('\n')[0]}`);
    continue;
  }
  if (after !== before) {
    changed.push(relative(ROOT, file));
    if (!check) writeFileSync(file, after);
  }
}

for (const file of walk(APP, (n) => n.endsWith('.mdx'))) {
  const before = readFileSync(file, 'utf8');
  const after = await formatMdx(before);
  if (after !== before) {
    changed.push(relative(ROOT, file));
    if (!check) writeFileSync(file, after);
  }
}

for (const f of failed) console.error(`could not format ${f}`);
if (check) {
  for (const f of changed) console.log(`unformatted: ${f}`);
  if (changed.length || failed.length) {
    console.error(`\n${changed.length} file(s) need formatting: npm run format:examples -w elicitjs-docs`);
    process.exit(1);
  }
} else {
  console.log(`formatted ${changed.length} file(s)${failed.length ? `, ${failed.length} failed` : ''}`);
}
