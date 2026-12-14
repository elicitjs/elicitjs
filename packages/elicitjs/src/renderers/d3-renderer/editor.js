// @ts-check
// The SVG renderer's inline text editor.
import { clamp } from "../../core/util.js";
import { measureText, wrapText } from "../../core/measure.js";

// Room around the frame for its focus ring, which the foreignObject would clip.
const RING = 3;
// A second press this soon and this near after the one that closed the editor
// is that press's double-click, and is swallowed with it.
const DOUBLE_MS = 500;
const DOUBLE_PX = 6;
// Every event of a press. While the editor is open, the first press outside it
// closes it and the chart sees none of these.
const PRESS_EVENTS = [
  "pointerdown", "pointerup", "pointermove", "mousedown", "mouseup", "click",
  "dblclick", "contextmenu", "touchstart", "touchmove", "touchend",
];

/**
 * The text nodes drawn for `d`, which the editor covers while it is open: a
 * text node itself, else the inert label of the same row in its mark or
 * glyph (a sticker's text over its box, a link's label).
 * @param {import('./index.js').D3Renderer} r
 * @param {any} d
 * @returns {any} a d3 selection of `<text>` elements
 */
function labelsOf(r, d) {
  const g = r._sceneG;
  const same = (/** @type {any} */ n) =>
    n.featureId === d.featureId && n.index === d.index;
  const all = g.selectAll("text").filter((/** @type {any} */ n) => {
    if (!n || n.type !== "text") return false;
    // A text node is its own label. `category` tells an axis's labels apart.
    if (d.type === "text") {
      return n === d || (same(n) && n.category === d.category && !!n.addCategory === !!d.addCategory);
    }
    if (n.editable || n.editText || n.index !== d.index) return false;
    return d.glyph ? n.glyph === d.glyph : n.featureId === d.featureId;
  });
  // In a multi-compartment glyph, match the label bound to the same column.
  if (d.type !== "text" && d.editField) {
    const byField = all.filter((/** @type {any} */ n) => n.textField === d.editField);
    if (byField.size()) return byField;
  }
  return all;
}

/**
 * The node drawn now for `d`. A frame drawn while typing (the live draft)
 * replaces the node, so the editor follows the box as it resizes.
 * @param {import('./index.js').D3Renderer} r
 * @param {any} d
 * @returns {any}
 */
function drawnNow(r, d) {
  /** @type {any} */
  let found = null;
  r._sceneG.selectAll(".mark, .mark-hit, .mark-line").each((/** @type {any} */ n) => {
    if (found || !n || n === d) return;
    if (n.featureId !== d.featureId || n.index !== d.index || n.type !== d.type || !n.editText) return;
    if (!!n.hit !== !!d.hit || n.category !== d.category || !!n.addCategory !== !!d.addCategory) return;
    found = n;
  });
  return found || d;
}

/**
 * Inline content editor for a node with `editText`: an HTML field in a
 * `<foreignObject>`, set in the text's own font, colour, alignment and wrap, so
 * it looks like the text it covers.
 * - In a box (a rect, `editBox`) and in wrapped text, it wraps where the text
 *   does and grows down. Otherwise it grows along its line from its anchor.
 * - `overflow: 'scroll'` (`node.editOverflow`) keeps it inside the box and scrolls.
 * - Each keystroke emits a `draft`: the engine draws the typed text in place,
 *   so a box follows its own size rule as you type. Nothing is written.
 * - Enter (single line) or Cmd/Ctrl+Enter, a blur, or a press outside commits.
 *   The press outside does nothing else. Esc cancels and drops the draft.
 * @param {import('./index.js').D3Renderer} r
 * @param {any} event
 * @param {any} d the node
 */
export function editText(r, event, d) {
  if (!d || !d.editText) return;
  const g = r._sceneG;
  const onEvent = r._emit;
  if (!g || !r._onEvent) return;

  // Only one editor at a time.
  if (r._editor) r._editor.dispose();
  g.selectAll("foreignObject.text-editor").remove();

  const theme = r._theme || {};
  const accent = theme.accent || "#2563eb";
  const svgNode = /** @type {any} */ (g.node()).ownerSVGElement;
  const doc = svgNode ? svgNode.ownerDocument : document;
  const host = r._host || (svgNode && svgNode.parentNode);

  // The node and its label as drawn now. Both change while typing.
  let node = d;
  let label = labelsOf(r, d);
  const textOf = () => (label.size() ? label.datum() : node.type === "text" ? node : {});
  const t = textOf();

  // The typography comes from the text being replaced, as the browser drew it.
  const drawnStyle = label.size() && typeof getComputedStyle === "function" ? getComputedStyle(label.node()) : null;
  const rootStyle = svgNode && typeof getComputedStyle === "function" ? getComputedStyle(svgNode) : null;
  const size = +(t.fontSize != null ? t.fontSize : d.fontSize != null ? d.fontSize : r._themeFontSize()) || 12;
  const step = t.lineHeight != null ? +t.lineHeight : Math.round(size * 1.35);
  const family = t.fontFamily || (drawnStyle && drawnStyle.fontFamily) || (rootStyle && rootStyle.fontFamily) || "sans-serif";
  const weight = t.fontWeight != null ? String(t.fontWeight) : null;
  const font = { fontSize: size, fontFamily: family, fontWeight: t.fontWeight };
  const color = t.fill && t.fill !== "none" ? t.fill : null;
  const multiline = !!d.multiline;
  const scroll = d.editOverflow === "scroll";

  // Box: `editBox`, else a rect's own box. Neither: the text itself.
  /** @param {any} n */
  const boxOf = (n) =>
    n.editBox ||
    (n.type === "rect" && n.width != null
      ? { x: n.x, y: n.y, width: n.width, height: Math.max(0, n.height) }
      : null);
  // A rect is the box its text lives in; `editBox` only says where to type.
  const inRect = !d.editBox && d.type === "rect" && d.width != null;
  const anchor = (d.editBox && d.editBox.textAnchor) || t.textAnchor || "middle";
  // Where the text wraps: where its label does, else the rect's inner width.
  // Anything else grows along its line.
  /** @returns {number | null} */
  const wrapAt = () => {
    const tw = textOf().wrapWidth;
    if (Number.isFinite(tw) && tw > 0) return tw;
    const box = boxOf(node);
    if (inRect && box) return Math.max(size, box.width - 2 * padOf(box));
    return null;
  };
  /** @param {{ width: number, height: number }} box */
  const padOf = (box) => Math.min(10, box.width / 6, box.height / 4);
  const wraps = wrapAt() != null;

  // A one-line field grows along its line; anything that wraps or takes new lines is a textarea.
  const area = multiline || wraps;
  // A rect shows through the field and bare text sits on what it sat on;
  // an `editBox` (a link's or a legend's label) is backed so its text reads.
  const background = d.editBox
    ? (theme.background || theme.handleStroke || (theme.widget && theme.widget.surface) || "#fff")
    : "transparent";

  const fo = g.select(":scope > g.editor-layer")
    .append("foreignObject")
    .attr("class", "text-editor");
  const root = fo.append("xhtml:div")
    .style("position", "relative")
    .style("margin", RING + "px");
  const frame = root.append("xhtml:div")
    .style("position", "absolute")
    .style("box-sizing", "border-box")
    .style("background", background)
    .style("border-radius", (d.rx != null ? d.rx : 3) + "px")
    .style("box-shadow", `0 0 0 1.5px ${accent}`);
  const field = /** @type {HTMLInputElement | HTMLTextAreaElement} */ (
    root
      .append(area ? "xhtml:textarea" : "xhtml:input")
      .attr("type", area ? null : "text")
      .attr("rows", area ? 1 : null)
      .attr("spellcheck", "false")
      .style("position", "absolute")
      .style("box-sizing", "border-box")
      .style("display", "block")
      .style("margin", "0")
      .style("padding", "0")
      .style("border", "0")
      .style("outline", "none")
      .style("background", "transparent")
      .style("color", color || "inherit")
      .style("caret-color", color || accent)
      .style("font-family", family)
      .style("font-size", size + "px")
      .style("font-weight", weight)
      .style("font-style", t.fontStyle || (drawnStyle && drawnStyle.fontStyle) || null)
      .style("letter-spacing", (drawnStyle && drawnStyle.letterSpacing) || null)
      .style("line-height", step + "px")
      .style("height", step + "px")
      .style("text-align", anchor === "start" ? "left" : anchor === "end" ? "right" : "center")
      .style("resize", area ? "none" : null)
      // Wrapped text breaks a long word as the drawing does; the rest keeps its line.
      .style("white-space", area ? (wraps ? "pre-wrap" : "pre") : null)
      .style("overflow-wrap", wraps ? "anywhere" : null)
      .style("overflow", "hidden")
      .style("scrollbar-width", "none")
      .style("user-select", "text")
      .style("-webkit-user-select", "text")
      .node()
  );
  // Seed with the painted text, else `editValue` (the column the edit writes).
  const seed = d.text != null ? String(d.text) : d.editValue != null ? String(d.editValue) : "";
  field.value = seed;

  // Slide a box of width `w` at `x` back inside the svg, which clips what overflows.
  const span = r._sceneSpan;
  /** @param {number} x @param {number} w */
  const inside = (x, w) => (!span || d.angle || inRect ? x : clamp(x, span.x0 + RING, span.x1 - w - RING));
  /** @param {string} s */
  const widest = (s) => Math.max(0, ...s.split("\n").map((l) => measureText(l, font)));
  // The label is wrapped by measuring in its own family, else the theme's; the
  // browser draws it in the family the svg inherits. So the field wraps by the
  // drawing's lines: as wide as the widest of them, in the font it is drawn in.
  const measured = {
    fontSize: size,
    fontFamily: t.fontFamily || (theme.font && theme.font.family) || undefined,
    fontWeight: t.fontWeight,
  };
  /** @param {string} s @param {number} wrap */
  const wrapWidth = (s, wrap) => {
    let w = 0;
    for (const paragraph of s.split("\n")) {
      for (const line of wrapText(paragraph, { maxWidth: wrap, ...measured })) w = Math.max(w, measureText(line, font));
    }
    return w;
  };

  // Lay the field out for what it holds now, over the node as drawn now.
  const layout = () => {
    const box = boxOf(node);
    const tt = textOf();
    const wrap = wrapAt();
    // Width first: the textarea's height depends on where it wraps.
    const emptyFloor = wrap != null && !field.value ? Math.min(wrap, 96) : size;
    const w = (wrap != null ? Math.max(wrapWidth(field.value, wrap), emptyFloor) : Math.max(widest(field.value), size)) + 2;
    field.style.width = w + "px";
    field.style.height = "auto";
    const full = Math.max(step, area ? field.scrollHeight : step);
    // The anchor the text is drawn from: its label, else the box's middle.
    // An element's labels share one index, so a label counts only inside its box.
    const labelled = tt && tt.x != null && tt.y != null
      && (!box || (tt.x >= box.x - size && tt.x <= box.x + box.width + size
        && tt.y >= box.y - size && tt.y <= box.y + box.height + size));
    const ax = labelled ? tt.x
      : box ? (anchor === "start" ? box.x + 3 : anchor === "end" ? box.x + box.width - 3 : box.x + box.width / 2)
        : node.x;
    const ay = labelled ? tt.y : box ? box.y + box.height / 2 : node.y;
    const lineAnchor = labelled ? tt.lineAnchor || (tt.dominantBaseline ? "middle" : null) : "middle";
    // Scroll keeps the field inside the box: as many lines as the box holds.
    let h = full;
    if (scroll && box) {
      const fits = tt && tt.clipLines != null ? tt.clipLines
        : Math.floor((box.height - 2 * padOf(box)) / step);
      h = Math.min(full, Math.max(1, fits) * step);
    }
    // The text's block, placed as the renderer places its lines.
    const half = (step - size) / 2;
    let top = lineAnchor === "top" ? ay - half
      : lineAnchor === "bottom" ? ay - h + half
        : lineAnchor === "middle" ? ay - h / 2
          : ay - size * 0.32 - h / 2;
    let left = anchor === "start" ? ax : anchor === "end" ? ax - w : ax - w / 2;

    // The frame: the box, grown down to hold the text; else the text, padded.
    /** @type {{ x: number, y: number, width: number, height: number }} */
    let fr;
    if (box && (inRect || wrap != null)) {
      const pad = padOf(box);
      if (box.height >= h + 2 * pad || scroll) {
        top = clamp(top, box.y + pad, Math.max(box.y + pad, box.y + box.height - pad - h));
      } else {
        // Taller than the box: the text starts at its top and the frame grows down.
        top = box.y + pad;
      }
      fr = { x: box.x, y: box.y, width: box.width, height: Math.max(box.height, top + h + pad - box.y) };
    } else if (box) {
      const fw = Math.max(box.width, w + 6);
      const fx = anchor === "start" ? box.x : anchor === "end" ? box.x + box.width - fw : box.x + box.width / 2 - fw / 2;
      fr = { x: fx, y: Math.min(box.y, top - 1), width: fw, height: Math.max(box.height, h + 2) };
      fr.y = Math.min(fr.y, top - 1);
      fr.height = Math.max(fr.height, top + h + 1 - fr.y);
    } else {
      fr = { x: left - 4, y: top - 1, width: w + 8, height: h + 2 };
    }
    // Slide back inside the svg, field and frame together.
    const shift = inside(fr.x, fr.width) - fr.x;
    fr.x += shift;
    left += shift;
    // The foreignObject spans both: a wrap wider than a narrow box is still the field's.
    const x0 = Math.min(fr.x, left);
    const y0 = Math.min(fr.y, top);
    const x1 = Math.max(fr.x + fr.width, left + w);
    const y1 = Math.max(fr.y + fr.height, top + h);
    fo.attr("x", x0 - RING).attr("y", y0 - RING)
      .attr("width", x1 - x0 + 2 * RING).attr("height", y1 - y0 + 2 * RING)
      .attr("transform", node.type === "path" ? null : r._angleTransform(node));
    root.style("width", x1 - x0 + "px").style("height", y1 - y0 + "px");
    frame.style("left", fr.x - x0 + "px").style("top", fr.y - y0 + "px")
      .style("width", fr.width + "px").style("height", fr.height + "px")
      .style("border-radius", (node.rx != null ? node.rx : 3) + "px");
    field.style.left = left - x0 + "px";
    field.style.top = top - y0 + "px";
    field.style.height = h + "px";
    field.style.overflowY = h < full ? "auto" : "hidden";
  };
  layout();

  // The text the field replaces is hidden while it is open.
  let hidden = label.style("visibility", "hidden");
  /** @type {(() => void) | null} */
  let unguard = null;
  let done = false;
  // Chrome reveals the caret of a field in a scaled svg at the wrong place and
  // scrolls the page. Typing never scrolls the page: put back what it moved.
  const held = holdScroll(host);
  // Close without a word to the engine (teardown, or after commit / cancel).
  const close = () => {
    if (r._editor === editor) r._editor = null;
    held.release();
    field.removeEventListener("blur", onBlur);
    hidden.style("visibility", null);
    const el = /** @type {any} */ (fo.node());
    if (el && el.parentNode) el.parentNode.removeChild(el);
  };
  const editor = {
    // A frame was drawn: follow the node and hide its label again.
    refresh: () => {
      if (done) return;
      node = drawnNow(r, d);
      hidden.style("visibility", null);
      label = labelsOf(r, d);
      hidden = label.style("visibility", "hidden");
      layout();
    },
    // Teardown (`chart.destroy()`, another editor): no commit, no draft.
    dispose: () => {
      if (done) return;
      done = true;
      if (unguard) unguard();
      close();
    },
  };
  r._editor = editor;

  // `fromPress`: the guard closed it, and goes on swallowing that press.
  const commit = (fromPress = false) => {
    if (done) return;
    done = true;
    const value = field.value;
    if (!fromPress && unguard) unguard();
    close();
    onEvent({ type: "commit", node: d, value, x: d.x, y: d.y, rawEvent: event });
  };
  const cancel = () => {
    if (done) return;
    done = true;
    if (unguard) unguard();
    close();
    // Drop the draft: the drawing goes back to the row as it is.
    if (field.value !== seed) onEvent({ type: "draft", node: d, value: null });
  };
  // A blur while the window is away (another app, a devtools click) is not a
  // commit: the field gets its focus back when the window does.
  const onBlur = () => {
    if (typeof doc.hasFocus === "function" && !doc.hasFocus()) return;
    commit(false);
  };

  field.addEventListener("keydown", held.note, true);
  field.addEventListener("beforeinput", held.note);
  // A caret moved by the arrows is revealed too.
  field.addEventListener("keyup", held.restore);
  field.addEventListener("input", () => {
    held.restore();
    // A single line takes no newline, even pasted.
    if (!multiline && field.value.includes("\n")) field.value = field.value.replace(/\n+/g, " ");
    onEvent({ type: "draft", node: d, value: field.value });
    if (!done) layout();
  });
  field.addEventListener("keydown", (/** @type {any} */ e) => {
    e.stopPropagation();
    // Enter that picks an IME candidate is not a commit.
    if (e.isComposing) return;
    if (e.key === "Enter") {
      // Multi-line: Enter is a newline; Cmd/Ctrl+Enter commits.
      if (!multiline || e.metaKey || e.ctrlKey) {
        e.preventDefault();
        commit(false);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  });
  field.addEventListener("blur", onBlur);
  // Pointer work inside the editor (placing the caret, selecting a word) is the
  // field's own, never a gesture on the chart beneath.
  const foNode = /** @type {any} */ (fo.node());
  for (const type of ["pointerdown", "pointermove", "mousedown", "click", "dblclick", "wheel", "touchstart", "contextmenu"]) {
    foNode.addEventListener(type, (/** @type {Event} */ e) => e.stopPropagation());
  }
  // A press on the frame around the field keeps the caret where it is.
  foNode.addEventListener("mousedown", (/** @type {Event} */ e) => {
    if (e.target !== field) e.preventDefault();
  });
  unguard = guardPresses(r, host, foNode, () => commit(true));

  field.focus();
  // Single-line opens selected (rename); multi-line puts the caret at the end (amend).
  if (multiline) field.setSelectionRange(field.value.length, field.value.length);
  else field.select();
}

/**
 * While the editor is open, take the first press outside it: it commits, and
 * that press (and its double-click) never reaches the chart or a `ui` part.
 * A press elsewhere on the page commits and goes on as usual.
 * @param {import('./index.js').D3Renderer} r
 * @param {any} host the chart's container
 * @param {any} editorNode
 * @param {() => void} commit
 * @returns {() => void} release
 */
function guardPresses(r, host, editorNode, commit) {
  const win = host && host.ownerDocument && host.ownerDocument.defaultView;
  if (!win) return () => {};
  let swallowing = false;
  let pressed = false;
  /** @type {{ x: number, y: number } | null} */
  let at = null;
  let lastUp = 0;
  /** @type {any} */
  let timer = null;
  const now = () => Date.now();
  const release = () => {
    for (const type of PRESS_EVENTS) win.removeEventListener(type, onPress, true);
    if (timer) clearTimeout(timer);
    timer = null;
    if (r._typingGuard === release) r._typingGuard = null;
  };
  /** @param {any} e */
  const point = (e) => {
    const p = e.touches && e.touches[0] ? e.touches[0] : e;
    return { x: +p.clientX || 0, y: +p.clientY || 0 };
  };
  /** @param {any} e */
  function onPress(e) {
    const target = e.target;
    const inChart = !!(host && target && host.contains(target));
    const starts = e.type === "pointerdown" || e.type === "mousedown" || e.type === "touchstart";
    if (!swallowing) {
      // The editor's own presses are the field's.
      if (!starts || (editorNode && editorNode.contains(target))) return;
      commit();
      if (!inChart) { release(); return; }
      swallowing = true;
      at = point(e);
    } else if (starts && !pressed) {
      // A new press: the second click of the closing double-click, or something else.
      const p = point(e);
      const double = at && now() - lastUp < DOUBLE_MS
        && Math.hypot(p.x - at.x, p.y - at.y) <= DOUBLE_PX;
      if (!double || !inChart) { release(); return; }
    }
    if (starts) pressed = true;
    // Moves between presses are hover, not part of the press.
    if (!pressed && (e.type === "pointermove" || e.type === "touchmove")) return;
    if (!inChart && e.type !== "pointerup" && e.type !== "mouseup" && e.type !== "touchend") return;
    e.stopImmediatePropagation();
    if (e.cancelable) e.preventDefault();
    if (e.type === "pointerup" || e.type === "mouseup" || e.type === "touchend") {
      pressed = false;
      lastUp = now();
      if (timer) clearTimeout(timer);
      // The click after the release is still this press's; a double-click may follow.
      timer = setTimeout(release, DOUBLE_MS);
    }
    if (e.type === "dblclick") release();
  }
  for (const type of PRESS_EVENTS) win.addEventListener(type, onPress, true);
  if (r._typingGuard) r._typingGuard();
  r._typingGuard = release;
  return release;
}

/**
 * The scroll offsets of the page and the host's scrolled ancestors, noted at a
 * keystroke. A scroll that follows within a moment is the caret's reveal, and
 * is put back.
 * @param {any} host
 */
function holdScroll(host) {
  const win = host && host.ownerDocument && host.ownerDocument.defaultView;
  /** @type {[any, number, number][]} */
  let noted = [];
  let until = 0;
  const put = () => {
    for (const [el, x, y] of noted) {
      const at = el === win ? [win.scrollX, win.scrollY] : [el.scrollLeft, el.scrollTop];
      if (at[0] !== x || at[1] !== y) el.scrollTo({ left: x, top: y, behavior: "instant" });
    }
  };
  const onScroll = () => { if (Date.now() < until) put(); };
  if (win) win.addEventListener("scroll", onScroll, true);
  return {
    note: () => {
      if (!win) return;
      noted = [[win, win.scrollX, win.scrollY]];
      for (let el = host.parentElement; el; el = el.parentElement) {
        if (el.scrollTop || el.scrollLeft) noted.push([el, el.scrollLeft, el.scrollTop]);
      }
      until = Date.now() + 400;
    },
    restore: () => { if (Date.now() < until) put(); },
    release: () => { if (win) win.removeEventListener("scroll", onScroll, true); },
  };
}
