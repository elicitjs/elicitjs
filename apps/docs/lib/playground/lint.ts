/**
 * Problems in the spec, as editor diagnostics: JSON syntax, keys and values the
 * schema rejects, and what the library reports when it builds the chart.
 */
import type { Action, Diagnostic } from '@codemirror/lint';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { locate, rootValue, valueOf } from './jsonTree';
import { branchesFor, describe, isDescriptorSlot, itemSchema, keywordsOf, propertySchema, SPEC_SCHEMA, type Path, type Schema } from './schema';
import { closest, fieldsOf, formatPath, marksOf, type Spec } from './spec';
import { removeAt, setAt, toTransaction } from './edits';

/** A problem the chart reported when it was built. */
export type RuntimeIssue = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  hint?: string;
  path?: Path;
};

export type Problem = Diagnostic & { path?: Path; code?: string };

/** The text range a path's problem underlines: its key when `onKey`, else its value. */
function rangeOf(state: EditorState, path: Path, onKey: boolean): { from: number; to: number } | null {
  const found = locate(state, path);
  if (onKey && found.property) {
    const name = found.property.getChild('PropertyName');
    if (name) return { from: name.from, to: name.to };
  }
  if (found.value) {
    // A long value underlines its first line only.
    const line = state.doc.lineAt(found.value.from);
    return { from: found.value.from, to: Math.min(found.value.to, line.to) };
  }
  if (found.nearest) {
    const n = found.nearest.name === 'Property' ? found.nearest.getChild('PropertyName') ?? found.nearest : found.nearest;
    const line = state.doc.lineAt(n.from);
    return { from: n.from, to: Math.min(n.to, line.to) };
  }
  return null;
}

function renameKey(path: Path, to: string): Action {
  return {
    name: `Use "${to}"`,
    apply(view: EditorView) {
      const found = locate(view.state, path);
      const name = found.property?.getChild('PropertyName');
      if (name) view.dispatch({ changes: { from: name.from, to: name.to, insert: JSON.stringify(to) }, userEvent: 'input.fix' });
    },
  };
}

function setValueAction(path: Path, value: unknown, label?: string): Action {
  return {
    name: label ?? `Use ${JSON.stringify(value)}`,
    apply(view: EditorView) {
      const c = setAt(view.state, path, value);
      if (c) view.dispatch(toTransaction(c, 'input.fix'));
    },
  };
}

function removeAction(path: Path): Action {
  return {
    name: 'Remove',
    apply(view: EditorView) {
      const c = removeAt(view.state, path);
      if (c) view.dispatch(toTransaction(c, 'delete.fix'));
    },
  };
}

/** Schema problems in a value, found by walking it with its schema. */
function checkValue(state: EditorState, node: Schema | undefined, value: unknown, path: Path, out: Problem[]) {
  if (value === undefined || !node) return;
  const fits = branchesFor(node, value);
  const isObj = value !== null && typeof value === 'object' && !Array.isArray(value);
  if (!fits.length) {
    // A descriptor whose type is not a keyword of this slot.
    if (isObj && isDescriptorSlot(node) && typeof (value as Record<string, unknown>).type === 'string') {
      const type = (value as Record<string, unknown>).type as string;
      const names = keywordsOf(node).map((k) => k.type);
      const near = closest(type, names);
      const range = rangeOf(state, [...path, 'type'], false);
      if (range) {
        out.push({
          ...range,
          severity: 'error',
          path: [...path, 'type'],
          message: `"${type}" is not a keyword here.${near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : ''}`,
          actions: near.map((n) => setValueAction([...path, 'type'], n)),
        });
      }
      return;
    }
    const range = rangeOf(state, path, false);
    if (range) {
      out.push({ ...range, severity: 'warning', path, message: `Expected ${describe(node)}.` });
    }
    return;
  }
  if (isObj) {
    const obj = value as Record<string, unknown>;
    const objects = fits.filter((b) => b.properties || b.additionalProperties || b.type === 'object');
    if (!objects.length) return;
    const open = objects.some((b) => b.additionalProperties !== false);
    const known = new Set(objects.flatMap((b) => Object.keys(b.properties ?? {})));
    for (const [key, v] of Object.entries(obj)) {
      const sub = propertySchema(objects, key);
      if (!known.has(key) && !open) {
        const near = closest(key, [...known].filter((k) => !(k in obj)));
        const range = rangeOf(state, [...path, key], true);
        if (range) {
          out.push({
            ...range,
            severity: 'warning',
            path: [...path, key],
            code: 'unknown-option',
            message: `Nothing reads "${key}" here.${near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : ''}`,
            actions: [...near.map((n) => renameKey([...path, key], n)), removeAction([...path, key])],
          });
        }
        continue;
      }
      checkValue(state, sub, v, [...path, key], out);
    }
    return;
  }
  if (Array.isArray(value)) {
    const items = itemSchema(fits);
    value.forEach((v, i) => checkValue(state, items, v, [...path, i], out));
  }
}

/** Channels that name a field the schema does not declare. */
function checkFields(state: EditorState, spec: unknown, out: Problem[]) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return;
  for (const { path, mark } of marksOf(spec as Spec)) {
    const channels = mark.channels;
    if (!channels || typeof channels !== 'object') continue;
    const declared = fieldsOf(spec as Spec, typeof mark.table === 'string' ? mark.table : undefined).map((f) => f.name);
    if (!declared.length) continue;
    for (const [name, ch] of Object.entries(channels as Record<string, unknown>)) {
      const field = ch && typeof ch === 'object' ? (ch as Record<string, unknown>).field : undefined;
      if (typeof field !== 'string' || declared.includes(field)) continue;
      const at = [...path, 'channels', name, 'field'];
      const range = rangeOf(state, at, false);
      if (!range) continue;
      const near = closest(field, declared);
      out.push({
        ...range,
        severity: 'warning',
        path: at,
        code: 'unknown-column',
        message: `The schema has no field "${field}".${near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(', ')}?` : ` Fields: ${declared.map((n) => `"${n}"`).join(', ')}.`}`,
        actions: (near.length ? near : declared.slice(0, 3)).map((n) => setValueAction(at, n)),
      });
    }
  }
}

/** The JSON parser's own message, placed where it points. */
function syntaxProblems(state: EditorState): Problem[] {
  const text = state.doc.toString();
  if (!text.trim()) return [{ from: 0, to: 0, severity: 'error', message: 'Write a spec: an object, `{ … }`.' }];
  try {
    JSON.parse(text);
    return [];
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const m = msg.match(/position (\d+)/);
    let pos = m ? Number(m[1]) : -1;
    if (pos < 0) {
      // Fall back on the first error node in the tree.
      syntaxTree(state).iterate({
        enter: (n) => {
          if (pos < 0 && n.type.isError) pos = n.from;
        },
      });
    }
    pos = Math.max(0, Math.min(pos < 0 ? text.length : pos, text.length));
    const clean = msg.replace(/^JSON\.parse: /, '').replace(/ in JSON at position \d+.*$/, '').replace(/\s*\(line \d+ column \d+\)/, '');
    // A missing comma reads better at the end of the line before.
    const hint = /Expected ',' or/.test(clean) ? ' A comma may be missing.' : /Unexpected token '?}'?|Expected double-quoted property name/.test(clean) ? ' A trailing comma, perhaps.' : '';
    const line = state.doc.lineAt(pos);
    return [{ from: pos, to: Math.min(Math.max(pos + 1, pos), line.to), severity: 'error', message: `${clean}.${hint}`.replace('..', '.') }];
  }
}

/**
 * Every problem: syntax first, then the schema's, then what the chart reported
 * when it was last built. A runtime issue on a spot the schema already flags is
 * left out.
 */
export function collectProblems(state: EditorState, runtime: RuntimeIssue[]): Problem[] {
  const out: Problem[] = syntaxProblems(state);
  const spec = valueOf(state, rootValue(state));
  checkValue(state, SPEC_SCHEMA, spec, [], out);
  checkFields(state, spec, out);
  const taken = new Set(out.map((p) => p.from));
  // The chart reports an unknown field too; the check above already says so, with a fix.
  const unknownFields = out.filter((p) => p.code === 'unknown-column').map((p) => p.message.match(/"([^"]+)"/)?.[1]).filter(Boolean) as string[];
  for (const issue of runtime) {
    if (unknownFields.some((f) => issue.message.includes(`"${f}"`))) continue;
    const range = issue.path ? rangeOf(state, issue.path, issue.code === 'unknown-option' || issue.code === 'ignored-option') : null;
    if (range && taken.has(range.from)) continue;
    const r = range ?? { from: 0, to: 0 };
    out.push({
      ...r,
      severity: issue.severity,
      code: issue.code,
      path: issue.path,
      source: issue.code,
      message: issue.hint && !issue.message.includes(issue.hint) ? `${issue.message} ${issue.hint}` : issue.message,
    });
  }
  return out;
}

export { formatPath };
