/**
 * The JSON being edited, read through its syntax tree: the path at the caret,
 * the text range of a path, and a tolerant read of the value while it is still
 * half-typed.
 */
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import type { Path } from './schema';

const VALUE_NODES = new Set(['Object', 'Array', 'String', 'Number', 'True', 'False', 'Null']);

export const isValueNode = (n: SyntaxNode | null | undefined): boolean => !!n && VALUE_NODES.has(n.name);

const text = (state: EditorState, n: SyntaxNode) => state.doc.sliceString(n.from, n.to);

/** A string token's contents, without its quotes. Tolerates a missing closing quote. */
export function unquote(raw: string): string {
  try {
    return JSON.parse(raw);
  } catch {
    return raw.replace(/^"/, '').replace(/"$/, '');
  }
}

/** The value children of an Array, or the Property children of an Object. */
export function childrenOf(n: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = n.firstChild; c; c = c.nextSibling) {
    if (n.name === 'Object' ? c.name === 'Property' : isValueNode(c)) out.push(c);
  }
  return out;
}

export function propertyKey(state: EditorState, prop: SyntaxNode): string | null {
  const name = prop.getChild('PropertyName');
  return name ? unquote(text(state, name)) : null;
}

/** A Property's value node, if it has one yet. */
export function propertyValue(prop: SyntaxNode): SyntaxNode | null {
  for (let c = prop.lastChild; c; c = c.prevSibling) if (isValueNode(c)) return c;
  return null;
}

/** The top-level value of the document. */
export function rootValue(state: EditorState): SyntaxNode | null {
  const top = syntaxTree(state).topNode;
  for (let c = top.firstChild; c; c = c.nextSibling) if (isValueNode(c)) return c;
  return null;
}

/** The path from the root to a value node. */
export function pathOf(state: EditorState, node: SyntaxNode): Path {
  const path: Path = [];
  let n: SyntaxNode | null = node;
  while (n && n.parent) {
    const p: SyntaxNode = n.parent;
    if (p.name === 'Property' && n.name !== 'PropertyName') {
      const key = propertyKey(state, p);
      if (key != null) path.unshift(key);
      n = p.parent; // the Object
      continue;
    }
    if (p.name === 'Array') path.unshift(childrenOf(p).findIndex((c) => c.from === n!.from));
    n = p;
  }
  return path;
}

/** The value read off the tree. Half-typed parts come out as `undefined`. */
export function valueOf(state: EditorState, n: SyntaxNode | null): unknown {
  if (!n) return undefined;
  switch (n.name) {
    case 'Object': {
      const out: Record<string, unknown> = {};
      for (const prop of childrenOf(n)) {
        const key = propertyKey(state, prop);
        if (key != null) out[key] = valueOf(state, propertyValue(prop));
      }
      return out;
    }
    case 'Array':
      return childrenOf(n).map((c) => valueOf(state, c));
    case 'String':
      return unquote(text(state, n));
    case 'Number':
      return Number(text(state, n));
    case 'True':
      return true;
    case 'False':
      return false;
    case 'Null':
      return null;
    default:
      return undefined;
  }
}

export type Located = {
  /** The value at the path. */
  value: SyntaxNode | null;
  /** The Property holding it, when its parent is an object. */
  property: SyntaxNode | null;
  /** The deepest node found, when the path runs past the document. */
  nearest: SyntaxNode | null;
  /** How many path segments were found. */
  depth: number;
};

/** The nodes at a path. */
export function locate(state: EditorState, path: Path): Located {
  let value = rootValue(state);
  let property: SyntaxNode | null = null;
  let nearest: SyntaxNode | null = value;
  let depth = 0;
  for (const seg of path) {
    if (!value) break;
    if (typeof seg === 'number' && value.name === 'Array') {
      const next = childrenOf(value)[seg] ?? null;
      property = null;
      value = next;
    } else if (typeof seg === 'string' && value.name === 'Object') {
      const prop = childrenOf(value).find((p) => propertyKey(state, p) === seg) ?? null;
      property = prop;
      value = prop ? propertyValue(prop) : null;
      if (prop && !value) nearest = prop;
    } else {
      value = null;
    }
    if (!value) break;
    nearest = value;
    depth++;
  }
  return { value: depth === path.length ? value : null, property: depth === path.length ? property : null, nearest, depth };
}

export type Caret =
  /** On or about to type a property name inside the object at `path`. */
  | { kind: 'key'; path: Path; from: number; to: number; prefix: string; object: SyntaxNode }
  /** On the value of `path` (its last segment is the key or index). */
  | { kind: 'value'; path: Path; from: number; to: number; prefix: string; node: SyntaxNode | null }
  /** Between items of the array at `path`, where a new item would go at `index`. */
  | { kind: 'item'; path: Path; index: number; array: SyntaxNode }
  | { kind: 'none'; path: Path };

/** Where the caret is, in the terms completion and the helpers need. */
export function caretAt(state: EditorState, pos: number): Caret {
  const tree = syntaxTree(state);
  let node: SyntaxNode | null = tree.resolveInner(pos, -1);
  // Inside an error node, look at its parent.
  while (node && node.type.isError) node = node.parent;
  if (!node) return { kind: 'none', path: [] };

  if (node.name === 'PropertyName') {
    const obj = node.parent!.parent!;
    const raw = text(state, node);
    return { kind: 'key', path: pathOf(state, obj), from: node.from, to: node.to, prefix: unquote(raw.slice(0, pos - node.from)), object: obj };
  }

  // A scalar token: the value of its property or array slot.
  if (isValueNode(node) && node.name !== 'Object' && node.name !== 'Array') {
    const raw = text(state, node);
    return {
      kind: 'value',
      path: pathOf(state, node),
      from: node.from,
      to: node.to,
      prefix: node.name === 'String' ? unquote(raw.slice(0, pos - node.from)) : raw.slice(0, pos - node.from),
      node,
    };
  }

  // On punctuation, climb to the structure it belongs to.
  if (!['Object', 'Array', 'Property'].includes(node.name)) {
    if (node.name === '}' || node.name === ']') {
      // Just past a closing bracket: the caret belongs to the parent.
      if (pos >= node.to) node = node.parent?.parent ?? node.parent;
      else node = node.parent;
    } else node = node.parent;
  }
  if (!node) return { kind: 'none', path: [] };

  // A bare word being typed where a key goes, before lezer has a PropertyName.
  const word = state.doc.sliceString(Math.max(0, pos - 40), pos).match(/[A-Za-z_$"][\w$]*$/);

  if (node.name === 'Property') {
    const colon = node.getChild(':');
    const key = propertyKey(state, node);
    const objPath = pathOf(state, node.parent!);
    if (colon && pos >= colon.to && key != null) {
      // A value being typed that the parser has not made a token of yet: `"li`.
      const typed = state.doc.sliceString(colon.to, pos).match(/"[^"\n]*$|[\w$.\-]+$/);
      const from = typed ? pos - typed[0].length : pos;
      return { kind: 'value', path: [...objPath, key], from, to: pos, prefix: typed ? unquote(typed[0]) : '', node: propertyValue(node) };
    }
    return { kind: 'key', path: objPath, from: word ? pos - word[0].length : pos, to: pos, prefix: word ? unquote(word[0]) : '', object: node.parent! };
  }
  if (node.name === 'Object') {
    if (pos <= node.from || pos >= node.to) return { kind: 'none', path: pathOf(state, node) };
    return { kind: 'key', path: pathOf(state, node), from: word ? pos - word[0].length : pos, to: pos, prefix: word ? unquote(word[0]) : '', object: node };
  }
  if (node.name === 'Array') {
    if (pos <= node.from || pos >= node.to) return { kind: 'none', path: pathOf(state, node) };
    const index = childrenOf(node).filter((c) => c.to <= pos).length;
    return { kind: 'item', path: pathOf(state, node), index, array: node };
  }
  return { kind: 'none', path: [] };
}

/** The path the caret is about: the deepest value it sits in or on. */
export function focusPath(state: EditorState, pos: number): Path {
  const c = caretAt(state, pos);
  // Completion needs the containing object. The inspector and helpers need
  // the selected property's own path, even when the caret is on its name.
  if (c.kind === 'key' && c.to > c.from) {
    const node = syntaxTree(state).resolveInner(pos, -1);
    if (node.name === 'PropertyName') return [...c.path, unquote(text(state, node))];
  }
  return c.path;
}

/** The indentation of the line a position is on. */
export function indentAt(state: EditorState, pos: number): string {
  const line = state.doc.lineAt(pos);
  return line.text.match(/^\s*/)![0];
}
