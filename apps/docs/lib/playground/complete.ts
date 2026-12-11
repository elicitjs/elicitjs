/**
 * Completions for a JSON spec: the keys an object takes, the values an option
 * takes, the keywords a slot takes, and the spec's own fields and tables.
 */
import { startCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import * as elicit from '@elicit';
import { CARET } from './edits';
import { formatJson } from '../jsonSpec';
import { caretAt, rootValue, valueOf } from './jsonTree';
import { docAt, keywordDoc, optionDoc, ownerKeys, type Doc } from './hints';
import {
  describe,
  isDescriptorSlot,
  keywordsOf,
  literalValues,
  primaryType,
  propertiesAt,
  walk,
  type Path,
  type Schema,
  type Step,
} from './schema';
import { fieldsOf, getAt, markPathOf, tablesOf, undeclaredColumns, type Spec } from './spec';
import { docNode } from './docNode';
import { templateFor } from './templates';

const THEMES = Object.keys(elicit.themes ?? {});

/** The value a fresh key starts with, by the type its schema expects. */
function starter(node: Schema | undefined): unknown {
  switch (primaryType(node)) {
    case 'string':
      return CARET;
    case 'number':
      return 0;
    case 'boolean':
      return true;
    case 'array':
      return [];
    case 'descriptor':
      return { type: CARET };
    case 'object':
      return {};
    default:
      return CARET;
  }
}

/**
 * Completions match what was typed up to the caret, but replace the whole
 * token: past the caret to its closing quote (closeBrackets adds one).
 */
function tokenEnd(view: EditorView, from: number, to: number): number {
  const doc = view.state.doc;
  if (doc.sliceString(from, from + 1) !== '"') return to;
  const rest = doc.sliceString(to, Math.min(doc.length, to + 200)).match(/^[^"\n]*"/);
  return rest ? to + rest[0].length : to;
}

/** Insert text with a caret marker, fixing the commas around it, then reopen completion when asked. */
function insertWithCaret(view: EditorView, from: number, toTyped: number, text: string, reopen: boolean, selectNumber = false) {
  const doc = view.state.doc;
  const to = tokenEnd(view, from, toTyped);
  const marker = JSON.stringify(CARET);
  let insert = text;
  let caret: number;
  const at = insert.indexOf(marker);
  if (at >= 0) {
    insert = insert.slice(0, at) + '""' + insert.slice(at + marker.length);
    caret = at + 1;
  } else if (/(\{\}|\[\])$/.test(insert)) {
    // An empty object or array: the caret goes inside it.
    const open = insert.length - 2;
    const pad = insert[open] === '{' ? '  ' : '';
    insert = insert.slice(0, open + 1) + pad + insert.slice(open + 1);
    caret = open + 1 + pad.length / 2;
  } else caret = insert.length;
  // A comma after, when another item follows.
  const after = doc.sliceString(to, Math.min(doc.length, to + 200)).match(/^\s*(\S)/);
  if (after && /["{[\d\-tfn]/.test(after[1])) insert += ',';
  // A comma before, when the item before has none.
  const head = doc.sliceString(Math.max(0, from - 200), from);
  const trimmed = head.trimEnd();
  const last = trimmed.slice(-1);
  const changes: { from: number; to?: number; insert: string }[] = [];
  let shift = 0;
  if (last && !/[{[,:]/.test(last)) {
    changes.push({ from: from - (head.length - trimmed.length), insert: ',' });
    shift = 1;
  }
  changes.push({ from, to, insert });
  // A starting number is selected, so typing replaces it.
  const num = selectNumber ? text.match(/-?\d+(\.\d+)?$/) : null;
  const selection = num
    ? { anchor: from + shift + text.length - num[0].length, head: from + shift + text.length }
    : { anchor: from + shift + caret };
  view.dispatch({ changes, selection, userEvent: 'input.complete', scrollIntoView: true });
  if (reopen) window.setTimeout(() => startCompletion(view), 20);
}

function info(doc: Doc | undefined) {
  if (!doc?.summary && !doc?.type) return undefined;
  return () => docNode(doc);
}

/** Options for the keys of the object at a path. */
function keyOptions(spec: Spec, path: Path, steps: Step[], present: Set<string>, view: { quoted: boolean; hasValue: boolean }): Completion[] {
  const step = steps[steps.length - 1];
  const out: Completion[] = [];
  const props = propertiesAt(step);
  const owners = ownerKeys(path, steps, steps.length - 1);
  const parentSeg = path[path.length - 1];

  // What was typed starts with the opening quote when there is one, so the label does too.
  const label = (name: string) => (view.quoted ? JSON.stringify(name) : name);
  const keyCompletion = (name: string, node: Schema | undefined, doc: Doc | undefined, boost = 0, value?: unknown): Completion => ({
    label: label(name),
    displayLabel: name,
    type: 'property',
    detail: describe(node),
    info: info(doc),
    boost,
    apply: (v, _c, from, to) => {
      if (view.hasValue) {
        insertWithCaret(v, from, to, JSON.stringify(name), false);
        return;
      }
      const start = value !== undefined ? value : starter(node);
      const text = `${JSON.stringify(name)}: ${formatJson(start)}`;
      const reopen = typeof start === 'string' || (typeof start === 'object' && start !== null && (start as Record<string, unknown>).type === CARET);
      insertWithCaret(
        v,
        from,
        to,
        text,
        reopen && (literalValues(node).length > 0 || isDescriptorSlot(node) || parentSeg === 'channels' || name === 'field' || name === 'theme' || name === 'table'),
        typeof start === 'number'
      );
    },
  });

  if (path.length === 1 && path[0] === 'schema') {
    // A schema's keys are the data's columns.
    for (const col of undeclaredColumns(spec)) {
      out.push({
        label: label(col),
        displayLabel: col,
        type: 'variable',
        detail: 'column in data',
        boost: 5,
        apply: (v, _c, from, to) => insertWithCaret(v, from, to, `${JSON.stringify(col)}: { "type": ${JSON.stringify(CARET)} }`, true),
      });
    }
    return out;
  }

  if (parentSeg === 'channels') {
    const markPath = path.slice(0, -1);
    const markSteps = walk(spec, markPath);
    const fields = fieldsOf(spec, getAt(spec, [...markPath, 'table']) as string | undefined);
    const mKeys = ownerKeys(markPath, markSteps, markSteps.length - 1);
    for (const [name, node] of props) {
      if (present.has(name)) continue;
      const d = optionDoc([...mKeys, 'channel'], name);
      // The channels this mark documents come first.
      const boost = d ? 2 : 0;
      const first = fields[0]?.name;
      out.push(keyCompletion(name, node, { title: name, kind: 'channel', summary: d?.desc, type: d?.type }, boost, first ? CARET : {}));
    }
    return out;
  }

  for (const [name, node] of props) {
    if (present.has(name)) continue;
    const d = optionDoc(owners, name);
    const boost = name === 'type' ? 10 : d ? 1 : 0;
    out.push(keyCompletion(name, node, d ? { title: name, kind: 'option', summary: d.desc, type: d.type, default: d.default } : undefined, boost));
  }
  return out;
}

/** Options for a value, by its schema and what the spec knows. */
function valueOptions(spec: Spec, path: Path, steps: Step[]): Completion[] {
  const key = path[path.length - 1];
  const node = steps[steps.length - 1]?.node;
  const parent = steps[steps.length - 2];
  const out: Completion[] = [];
  const str = (value: string, detail?: string, doc?: Doc, boost = 0, type = 'constant'): Completion => ({
    label: JSON.stringify(value),
    apply: (v, _c, from, to) => {
      v.dispatch({ changes: { from, to: tokenEnd(v, from, to), insert: JSON.stringify(value) }, selection: { anchor: from + JSON.stringify(value).length }, userEvent: 'input.complete' });
    },
    displayLabel: value,
    detail,
    info: info(doc),
    type,
    boost,
  });

  if (key === 'type' && parent && isDescriptorSlot(parent.node)) {
    for (const kw of keywordsOf(parent.node)) {
      const d = keywordDoc(kw.key);
      out.push(str(kw.type, kw.owner, { title: kw.type, kind: kw.owner, summary: d?.summary, route: d?.route }, 0, 'class'));
    }
    return out;
  }
  if (key === 'field' || (path.at(-2) === 'channels' && typeof key === 'string')) {
    const markPath = markPathOf(path);
    const table = markPath ? (getAt(spec, [...markPath, 'table']) as string | undefined) : undefined;
    for (const f of fieldsOf(spec, table)) out.push(str(f.name, f.type, { title: f.name, kind: 'field', summary: f.domain ? `Domain: ${JSON.stringify(f.domain)}` : undefined }, 2, 'variable'));
  }
  if (key === 'channel' || key === 'channels') {
    const markPath = markPathOf(path);
    const chans = markPath ? Object.keys((getAt(spec, [...markPath, 'channels']) as object) ?? {}) : [];
    for (const c of chans) out.push(str(c, 'channel', undefined, 2, 'variable'));
  }
  if (key === 'table' || key === 'to') for (const t of tablesOf(spec)) out.push(str(t, 'table', undefined, 2, 'variable'));
  if (key === 'theme' && path.length === 1) for (const t of THEMES) out.push(str(t, 'theme', undefined, 1));
  for (const v of literalValues(node)) {
    if (typeof v === 'string') out.push(str(v, undefined, docAt(spec, path)));
    else out.push({ label: JSON.stringify(v), type: 'constant' });
  }
  return out;
}

/** Options for a new item of an array: a descriptor for each keyword it takes. */
function itemOptions(spec: Spec, path: Path, steps: Step[]): Completion[] {
  const arrayNode = steps[steps.length - 1]?.fits.find((b) => b.items)?.items;
  if (!arrayNode) return [];
  if (!isDescriptorSlot(arrayNode)) {
    return literalValues(arrayNode).map((v) => ({ label: JSON.stringify(v), type: 'constant' }));
  }
  return keywordsOf(arrayNode).map((kw) => {
    const d = keywordDoc(kw.key);
    return {
      label: kw.type,
      type: 'class',
      detail: kw.owner,
      info: info({ title: kw.type, kind: kw.owner, summary: d?.summary, route: d?.route }),
      apply: (v: EditorView, _c: Completion, from: number, to: number) => insertWithCaret(v, from, to, formatJson(templateFor(kw, spec)), false),
    };
  });
}

export function specCompletions(context: CompletionContext): CompletionResult | null {
  const { state, pos } = context;
  const caret = caretAt(state, pos);
  if (caret.kind === 'none') return null;
  const spec = (valueOf(state, rootValue(state)) ?? {}) as Spec;

  if (caret.kind === 'key') {
    if (!context.explicit && !caret.prefix && !/["\w]$/.test(state.sliceDoc(pos - 1, pos)) && !/[{,]\s*$/.test(state.sliceDoc(pos - 30, pos))) return null;
    const steps = walk(spec, caret.path);
    const obj = steps[steps.length - 1].value;
    const present = new Set(obj && typeof obj === 'object' ? Object.keys(obj) : []);
    // Inside an existing PropertyName, keep that key's own value.
    const node = context.state.sliceDoc(caret.from, caret.to);
    const quoted = node.startsWith('"');
    const hasValue = quoted && /^\s*:/.test(state.sliceDoc(caret.to, caret.to + 20));
    if (quoted) present.delete(caret.prefix + node.slice(1 + caret.prefix.length).replace(/"$/, ''));
    const options = keyOptions(spec, caret.path, steps, present, { quoted, hasValue });
    if (!options.length) return null;
    return { from: caret.from, to: pos, options, validFor: /^"?[\w$]*$/ };
  }
  if (caret.kind === 'value') {
    const steps = walk(spec, caret.path);
    const options = valueOptions(spec, caret.path, steps);
    if (!options.length) return null;
    return { from: caret.from, to: pos, options, validFor: /^"?[\w$.\- ]*$/ };
  }
  if (caret.kind === 'item') {
    if (!context.explicit && !/[[,]\s*$/.test(state.sliceDoc(pos - 30, pos))) return null;
    const steps = walk(spec, caret.path);
    const options = itemOptions(spec, caret.path, steps);
    if (!options.length) return null;
    const word = state.sliceDoc(Math.max(0, pos - 30), pos).match(/[\w$]*$/)![0];
    return { from: pos - word.length, to: pos, options, validFor: /^[\w$]*$/ };
  }
  return null;
}
