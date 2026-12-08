// @ts-check
// Most of a frame's nodes are as they were, and writing an attribute costs even
// when it is given the value it has. These two write only a difference; the
// result is what d3's `attr` and `style` leave. Use them with
// `sel.call(putAttr, name, value)`.

/**
 * @param {any} sel
 * @param {string} name
 * @param {any} value a value, or a function of the datum; null removes
 */
export function putAttr(sel, name, value) {
  const fn = typeof value === "function" ? value : null;
  sel.each((/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ nodes) => {
    const el = nodes[i];
    const v = fn ? fn.call(el, d, i, nodes) : value;
    if (v == null) {
      if (el.hasAttribute(name)) el.removeAttribute(name);
    } else if (el.getAttribute(name) !== String(v)) {
      el.setAttribute(name, v);
    }
  });
}

/**
 * @param {any} el
 * @param {string} name a CSS property
 * @param {any} v null removes
 */
export function writeStyle(el, name, v) {
  const now = el.style.getPropertyValue(name);
  if (v == null) {
    if (now !== "") el.style.removeProperty(name);
  } else if (now !== String(v)) {
    el.style.setProperty(name, v);
  }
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
