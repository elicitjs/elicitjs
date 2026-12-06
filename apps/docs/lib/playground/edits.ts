/**
 * Changes to the JSON text at a path: set a value, append an item, remove a key.
 * Each one touches only the text it must, so the rest keeps its formatting and
 * the change undoes as one step.
 */
import { EditorSelection, type EditorState, type TransactionSpec } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import { formatJson } from '../jsonSpec';
import { flashRange } from './flash';
import { childrenOf, indentAt, locate, propertyKey, rootValue } from './jsonTree';
import type { Path } from './schema';

/** Put this in a string value to leave the caret there: `{ "field": CARET }`. */
export const CARET = '⁣caret⁣';
const CARET_JSON = JSON.stringify(CARET);

/** Line width a short value stays on one line within. */
const LINE = 78;

/** A value's text at an indent, and where the caret goes in it. */
function render(value: unknown, indent: string): { text: string; caret: number | null } {
  let text = formatJson(value, indent);
  const at = text.indexOf(CARET_JSON);
  if (at < 0) return { text, caret: null };
  text = text.slice(0, at) + '""' + text.slice(at + CARET_JSON.length);
  return { text, caret: at + 1 };
}

export type Change = { from: number; to: number; insert: string; select: { from: number; to: number } };

/** A path's remaining segments as a nested value: ['a', 0] + v → { a: [v] }. */
function nest(rest: Path, value: unknown): unknown {
  return rest.reduceRight<unknown>((v, seg) => (typeof seg === 'number' ? [v] : { [seg]: v }), value);
}

const isMultiline = (state: EditorState, n: SyntaxNode) =>
  state.doc.lineAt(n.from).number !== state.doc.lineAt(n.to).number;

function insertProperty(state: EditorState, obj: SyntaxNode, key: string, value: unknown): Change {
  const props = childrenOf(obj);
  const base = indentAt(state, obj.from);
  const keyText = `${JSON.stringify(key)}: `;
  if (!props.length) {
    const inner = `${base}  `;
    const v = render(value, inner);
    const col = obj.from - state.doc.lineAt(obj.from).from;
    const single = !v.text.includes('\n') && col + keyText.length + v.text.length + 4 <= LINE;
    const head = single ? `{ ${keyText}` : `{\n${inner}${keyText}`;
    const insert = `${head}${v.text}${single ? ' }' : `\n${base}}`}`;
    return finish(obj.from, obj.to, insert, head.length, v);
  }
  const last = props[props.length - 1];
  if (isMultiline(state, obj)) {
    const ind = indentAt(state, last.from);
    const v = render(value, ind);
    const head = `,\n${ind}${keyText}`;
    return finish(last.to, last.to, head + v.text, head.length, v);
  }
  const v = render(value, base);
  const head = `, ${keyText}`;
  return finish(last.to, last.to, head + v.text, head.length, v);
}

function insertItem(state: EditorState, arr: SyntaxNode, value: unknown): Change {
  const items = childrenOf(arr);
  const base = indentAt(state, arr.from);
  if (!items.length) {
    const inner = `${base}  `;
    const v = render(value, inner);
    const single = !v.text.includes('\n') && v.text.length < 40;
    const head = single ? '[' : `[\n${inner}`;
    return finish(arr.from, arr.to, `${head}${v.text}${single ? ']' : `\n${base}]`}`, head.length, v);
  }
  const last = items[items.length - 1];
  const multiline = isMultiline(state, arr) || state.doc.lineAt(last.from).number !== state.doc.lineAt(arr.from).number;
  if (multiline) {
    const ind = indentAt(state, last.from);
    const v = render(value, ind);
    const head = `,\n${ind}`;
    return finish(last.to, last.to, head + v.text, head.length, v);
  }
  const v = render(value, base);
  return finish(last.to, last.to, `, ${v.text}`, 2, v);
}

function finish(from: number, to: number, insert: string, valueAt: number, v: { text: string; caret: number | null }): Change {
  const start = from + valueAt;
  const select = v.caret != null ? { from: start + v.caret, to: start + v.caret } : { from: start, to: start + v.text.length };
  return { from, to, insert, select };
}

/** Set the value at a path, making the objects on the way when they are missing. */
export function setAt(state: EditorState, path: Path, value: unknown): Change | null {
  const found = locate(state, path);
  if (found.value) {
    const v = render(value, indentAt(state, found.value.from));
    return finish(found.value.from, found.value.to, v.text, 0, v);
  }
  // Walk to the deepest node that exists and add the rest beneath it.
  const parentPath = path.slice(0, found.depth);
  const parent = parentPath.length ? locate(state, parentPath).value : rootValue(state);
  if (!parent) {
    if (path.length) return null;
    const v = render(value, '');
    return finish(0, state.doc.length, v.text, 0, v);
  }
  const seg = path[found.depth];
  const rest = path.slice(found.depth + 1);
  if (typeof seg === 'string' && parent.name === 'Object') {
    // A property with a key but no value yet: fill it in.
    const half = childrenOf(parent).find((p) => propertyKey(state, p) === seg);
    if (half) {
      const v = render(nest(rest, value), indentAt(state, half.from));
      return finish(half.to, half.to, half.getChild(':') ? ` ${v.text}` : `: ${v.text}`, half.getChild(':') ? 1 : 2, v);
    }
    return insertProperty(state, parent, seg, nest(rest, value));
  }
  if (typeof seg === 'number' && parent.name === 'Array') return insertItem(state, parent, nest(rest, value));
  return null;
}

/** Append an item to the array at a path, making the array when it is missing. */
export function appendAt(state: EditorState, path: Path, item: unknown): Change | null {
  const found = locate(state, path);
  if (found.value?.name === 'Array') return insertItem(state, found.value, item);
  if (found.value) return null;
  return setAt(state, path, [item]);
}

/** Remove the property or array item at a path, with the comma that went with it. */
export function removeAt(state: EditorState, path: Path): Change | null {
  if (!path.length) return null;
  const found = locate(state, path);
  const node = found.property ?? found.value;
  if (!node?.parent) return null;
  const siblings = childrenOf(node.parent);
  const i = siblings.findIndex((s) => s.from === node.from);
  let from = node.from;
  let to = node.to;
  if (i > 0) from = siblings[i - 1].to;
  else if (siblings.length > 1) to = siblings[1].from;
  else {
    from = node.parent.from + 1;
    to = node.parent.to - 1;
  }
  return { from, to, insert: '', select: { from, to: from } };
}

/**
 * A change as a transaction, scrolled into view. A caret marker puts the caret
 * there; otherwise the caret goes to the start of what was added, which flashes.
 */
export function toTransaction(change: Change, userEvent = 'input.helper'): TransactionSpec {
  // `select` is measured in the new document, which is what `selection` takes.
  const sel = change.select;
  const added = { from: change.from, to: change.from + change.insert.length };
  return {
    changes: { from: change.from, to: change.to, insert: change.insert },
    selection: EditorSelection.cursor(sel.from),
    effects: flashRange.of(sel.from === sel.to ? added : { from: sel.from, to: sel.to }),
    scrollIntoView: true,
    userEvent,
  };
}
