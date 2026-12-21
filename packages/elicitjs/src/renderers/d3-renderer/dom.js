// @ts-check
// Most of a frame's nodes are as they were, and writing an attribute costs even
// when it is given the value it has. Cache written values on the element so
// unchanged frames skip both DOM reads (`getAttribute`/`getPropertyValue`) and writes.

/**
 * @param {any} el
 * @param {string} name
 * @param {any} v null removes
 */
export function writeAttr(el, name, v) {
  let a = el.__a;
  if (!a) a = el.__a = Object.create(null);
  const next = v == null ? null : String(v);
  if (name in a) {
    if (a[name] === next) return;
  } else {
    const now = el.hasAttribute(name) ? el.getAttribute(name) : null;
    a[name] = now;
    if (now === next) return;
  }
  a[name] = next;
  if (next === null) el.removeAttribute(name);
  else el.setAttribute(name, next);
}

/**
 * @param {any} sel
 * @param {string} name
 * @param {any} value a value, or a function of the datum; null removes
 */
export function putAttr(sel, name, value) {
  const fn = typeof value === "function" ? value : null;
  sel.each((/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ nodes) => {
    const el = nodes[i];
    writeAttr(el, name, fn ? fn.call(el, d, i, nodes) : value);
  });
}

/**
 * @param {any} el
 * @param {string} name a CSS property
 * @param {any} v null removes
 */
export function writeStyle(el, name, v) {
  let s = el.__s;
  if (!s) s = el.__s = Object.create(null);
  const next = v == null ? "" : String(v);
  if (name in s) {
    if (s[name] === next) return;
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
 * @param {any} sel
 * @param {string} name a CSS property
 * @param {any} value a value, or a function of the datum; null removes
 */
export function putStyle(sel, name, value) {
  const fn = typeof value === "function" ? value : null;
  sel.each((/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ nodes) => {
    writeStyle(nodes[i], name, fn ? fn.call(nodes[i], d, i, nodes) : value);
  });
}
