// Most of a frame's nodes are as they were, and writing an attribute costs even
// when it is given the value it has. Cache written values on the element so
// unchanged frames skip both DOM reads (`getAttribute`/`getPropertyValue`) and writes.

import type { Selection } from 'd3';
import type { FeatureNode } from '../../types.ts';

/** A selection of the drawing's elements; the nodes bound to them are its data. */
export type Drawn = Selection<any, any, any, any>;

/** @param v null removes */
export function writeAttr(el: any, name: string, v: any) {
  const a = el.__a || (el.__a = {});
  const was = a[name];
  // Before the string: most values are the ones written last.
  if (was !== undefined && was === v) return;
  const next = v == null ? null : String(v);
  if (was !== undefined) {
    if (was === next || (typeof was === "number" && String(was) === next)) return;
  } else {
    const now = el.hasAttribute(name) ? el.getAttribute(name) : null;
    a[name] = now;
    if (now === next) return;
  }
  a[name] = typeof v === "number" ? v : next;
  if (next === null) el.removeAttribute(name);
  else el.setAttribute(name, next);
}

/** @param value a value, or a function of the datum; null removes */
export function putAttr(sel: Drawn, name: string, value: any) {
  const fn = typeof value === "function" ? value : null;
  sel.each((d: FeatureNode, i: number, nodes: any) => {
    const el = nodes[i];
    writeAttr(el, name, fn ? fn.call(el, d, i, nodes) : value);
  });
}

/**
 * @param name a CSS property
 * @param v null removes
 */
export function writeStyle(el: any, name: string, v: any) {
  const s = el.__s || (el.__s = {});
  const was = s[name];
  if (was !== undefined && was === v) return;
  const next = v == null ? "" : String(v);
  if (was !== undefined) {
    if (was === next) return;
  } else {
    const now = el.style.getPropertyValue(name);
    s[name] = now;
    if (now === next) return;
  }
  s[name] = next;
  if (next === "") el.style.removeProperty(name);
  else el.style.setProperty(name, next);
}

/**
 * @param name a CSS property
 * @param value a value, or a function of the datum; null removes
 */
export function putStyle(sel: Drawn, name: string, value: any) {
  const fn = typeof value === "function" ? value : null;
  sel.each((d: FeatureNode, i: number, nodes: any) => {
    writeStyle(nodes[i], name, fn ? fn.call(nodes[i], d, i, nodes) : value);
  });
}

/**
 * Join `nodes` to a layer's elements by index, as `selectAll().data().join()`
 * does. With as many elements as nodes, each takes its new node and the DOM is
 * left alone: they are in order already.
 * @param selector what the join owns
 * @param type the tag to make
 * @returns the joined selection
 */
export function joinNodes(layer: Drawn, selector: string, type: string, nodes: FeatureNode[]): Drawn {
  const sel = layer.selectAll(selector);
  const els = sel.nodes();
  if (els.length !== nodes.length) return sel.data(nodes).join(type);
  for (let i = 0; i < els.length; i++) (els[i] as Element & { __data__?: FeatureNode }).__data__ = nodes[i];
  return sel;
}

/**
 * Write each path's `d`. A path's points are kept on its element, so a line that
 * did not move skips making its string, the dearest part of drawing it.
 */
export function putPath(sel: Drawn, pathOf: (d: FeatureNode) => string | null) {
  sel.each((d: FeatureNode, i: number, nodes: any) => {
    const el = nodes[i];
    if (d.d || !d.points) {
      el.__points = null;
      writeAttr(el, "d", pathOf(d));
      return;
    }
    const pts = d.points;
    const was = el.__points;
    if (was && was.curve === d.curve && was.closed === d.closed && was.at.length === pts.length * 2) {
      let k = 0;
      while (k < pts.length && pts[k] && was.at[2 * k] === pts[k][0] && was.at[2 * k + 1] === pts[k][1]) k++;
      if (k === pts.length) return;
    }
    writeAttr(el, "d", pathOf(d));
    const at: any[] = [];
    for (const p of pts) at.push(p ? p[0] : null, p ? p[1] : null);
    el.__points = { curve: d.curve, closed: d.closed, at };
  });
}

/**
 * Put a layer's elements in the order their nodes have in `nodes`, moving as few as
 * it can: moving an element blurs it, and costs a layout. An element whose node is
 * not in `nodes` stays where it is.
 * @param els the elements, in document order
 * @param nodes the layer's nodes, in scene order
 * @returns did any element move?
 */
export function sceneOrder(els: any[], nodes: FeatureNode[]): boolean {
  let k = 0, i = 0;
  for (; i < els.length; i++) {
    while (k < nodes.length && nodes[k] !== els[i].__data__) k++;
    if (k++ >= nodes.length) break;
  }
  if (i === els.length) return false; // in order already

  const rankOf = new Map(nodes.map((n, r) => [n, r]));
  const known = els.filter((el) => rankOf.has(el.__data__));
  const ranks = known.map((el) => (rankOf.get(el.__data__) as number));
  // The longest run already in order (patience sorting) stays; the rest move.
  /** the last element of the best run of each length */
  const tails: number[] = [];
  const before = new Int32Array(known.length).fill(-1);
  ranks.forEach((r, n) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ranks[tails[mid]] < r) lo = mid + 1; else hi = mid;
    }
    if (lo) before[n] = tails[lo - 1];
    tails[lo] = n;
  });
  const stays = new Uint8Array(known.length);
  for (let n = tails.length ? tails[tails.length - 1] : -1; n >= 0; n = before[n]) stays[n] = 1;
  const wanted = known.map((_, n) => n).sort((a, b) => ranks[a] - ranks[b]);
  let moved = false;
  let next: any = null;
  for (let w = wanted.length - 1; w >= 0; w--) {
    const el = known[wanted[w]];
    if (!stays[wanted[w]]) {
      el.parentNode.insertBefore(el, next);
      moved = true;
    }
    next = el;
  }
  return moved;
}
