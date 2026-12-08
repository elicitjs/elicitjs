// @ts-check
// The SVG renderer's inline text editor.
import { clamp } from "../../core/util.js";
import { measureText, textBox } from "../../core/measure.js";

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
  return g.selectAll("text").filter((/** @type {any} */ n) => {
    if (!n || n.type !== "text") return false;
    // A text node is its own label. `category` tells an axis's labels apart.
    if (d.type === "text") {
      return n === d || (same(n) && n.category === d.category && !!n.addCategory === !!d.addCategory);
    }
    if (n.editable || n.editText || n.index !== d.index) return false;
    return d.glyph ? n.glyph === d.glyph : n.featureId === d.featureId;
  });
}

/**
 * Inline content editor for a node with `editText`: an HTML field in a
 * `<foreignObject>`, set in the text's own font, colour and place. It covers
 * the text it replaces and grows as you type. Enter/blur emits a `commit`
 * gesture with the typed string; Esc cancels.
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
  if (r._editor) r._editor.close();
  g.selectAll("foreignObject.text-editor").remove();

  const theme = r._theme || {};
  const accent = theme.accent || "#2563eb";
  const svgNode = /** @type {any} */ (g.node()).ownerSVGElement;
  const label = labelsOf(r, d);
  // The typography comes from the text being replaced.
  const t = label.size() ? label.datum() : d.type === "text" ? d : {};
  const size = +(t.fontSize != null ? t.fontSize : d.fontSize != null ? d.fontSize : r._themeFontSize()) || 12;
  const step = t.lineHeight != null ? +t.lineHeight : Math.round(size * 1.35);
  const family = t.fontFamily || (svgNode && getComputedStyle(svgNode).fontFamily) || "sans-serif";
  const font = { fontSize: size, fontFamily: family, fontWeight: t.fontWeight };
  const color = t.fill && t.fill !== "none" ? t.fill : null;
  const multiline = !!d.multiline;
  const widest = (/** @type {string} */ s) =>
    Math.max(0, ...s.split("\n").map((l) => measureText(l, font)));

  // Room around the field for its focus ring, which the foreignObject would clip.
  const RING = 3;
  // Slide a box of width `w` at `x` back inside the svg, which clips what overflows.
  const span = r._sceneSpan;
  const inside = (/** @type {number} */ x, /** @type {number} */ w) =>
    !span || d.angle ? x : clamp(x, span.x0 + RING, span.x1 - w - RING);
  // Box: `editBox`, else a rect's own box. With neither, the field wraps the text.
  const box =
    d.editBox ||
    (d.type === "rect" && d.width != null
      ? { x: d.x, y: d.y, width: d.width, height: Math.max(0, d.height) }
      : null);
  // A rect shows through the field; any other box is backed so its text reads.
  const backed = !(d.type === "rect" && !d.editBox);
  const background = backed ? theme.background || "#fff" : "transparent";

  const fo = g.select(":scope > g.editor-layer")
    .append("foreignObject")
    .attr("class", "text-editor")
    .attr("transform", d.type === "path" ? null : r._angleTransform(d));
  const frame = fo
    .append("xhtml:div")
    .style("box-sizing", "border-box")
    .style("margin", RING + "px")
    .style("display", "flex")
    .style("align-items", "center")
    .style("background", background)
    .style("border-radius", (d.rx != null ? d.rx : 3) + "px")
    .style("box-shadow", `0 0 0 1.5px ${accent}`)
    .style("user-select", "text")
    .style("-webkit-user-select", "text");
  const field = /** @type {HTMLInputElement | HTMLTextAreaElement} */ (
    frame
      .append(multiline ? "xhtml:textarea" : "xhtml:input")
      .attr("type", multiline ? null : "text")
      .attr("rows", multiline ? 1 : null)
      .attr("spellcheck", "false")
      .style("box-sizing", "border-box")
      .style("display", "block")
      .style("width", "100%")
      .style("margin", "0")
      .style("padding", "0")
      .style("border", "0")
      .style("outline", "none")
      .style("background", "transparent")
      .style("color", color || "inherit")
      .style("caret-color", color || accent)
      .style("font-family", family)
      .style("font-size", size + "px")
      .style("font-weight", t.fontWeight != null ? String(t.fontWeight) : null)
      .style("font-style", t.fontStyle || null)
      .style("line-height", step + "px")
      .style("height", step + "px")
      .style("resize", multiline ? "none" : null)
      .style("overflow", "hidden")
      .node()
  );
  // Seed with the painted text, else `editValue` (the column the edit writes).
  field.value =
    d.text != null
      ? String(d.text)
      : d.editValue != null
        ? String(d.editValue)
        : "";

  // Lay the field out for what it holds now. Called again on every keystroke.
  /** @type {() => void} */
  let layout;
  if (box) {
    // In a box: centred and wrapped at the box's inner width, as a sticker draws
    // it. A box anchored at one side hugs its text and grows away from that side.
    const anchor = box.textAnchor || "middle";
    const pad = anchor === "middle" ? Math.min(10, box.width / 6) : 3;
    field.style.textAlign = anchor === "start" ? "left" : anchor === "end" ? "right" : "center";
    field.style.position = "relative";
    // Wide enough for every line the label draws, so the field wraps where it does.
    const drawn = Array.isArray(t.lines) ? t.lines : t.text != null ? [String(t.text)] : [];
    const inner = Math.max(box.width - 2 * pad, ...drawn.map((/** @type {string} */ l) => Math.ceil(measureText(l, font)) + 2));
    // The field sits where the label is drawn, which need not be the box's middle.
    const labelBox = label.size() ? textBox(t) : null;
    const shift = labelBox ? labelBox.y + labelBox.height / 2 - (box.y + box.height / 2) : 0;
    layout = () => {
      // A box too small to type in (a legend chip) widens about its centre, and a
      // single line widens to its text. Multi-line text wraps at the box.
      const fit = multiline ? 0 : Math.min(widest(field.value) + 2 * pad + 4, 240);
      const w = Math.max(box.width, fit, anchor === "middle" ? size * 6 : 0);
      // Width first: the textarea's height depends on where it wraps.
      frame.style("width", w + "px").style("padding", `0 ${Math.max(0, (w - Math.max(inner, w - 2 * pad)) / 2)}px`);
      fo.attr("width", w + 2 * RING);
      if (multiline) {
        field.style.height = "auto";
        field.style.height = Math.max(step, field.scrollHeight) + "px";
      }
      const h = Math.max(box.height, field.offsetHeight + 8);
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      const x = anchor === "start" ? box.x : anchor === "end" ? box.x + box.width - w : cx - w / 2;
      fo.attr("x", inside(x, w) - RING).attr("y", cy - h / 2 - RING)
        .attr("height", h + 2 * RING);
      frame.style("height", h + "px");
      const room = Math.max(0, (h - field.offsetHeight) / 2 - 2);
      field.style.top = clamp(shift, -room, room) + "px";
    };
  } else {
    // Bare text: the field sits where the text is drawn and grows from its anchor.
    const anchor = d.textAnchor || "middle";
    const padX = 4;
    field.style.textAlign = anchor === "start" ? "left" : anchor === "end" ? "right" : "center";
    frame.style("padding", `1px ${padX}px`);
    // A wrapped label keeps its wrap width; anything else grows with the text.
    const wrapAt = Array.isArray(d.lines) && d.lines.length > 1
      ? Math.max(...d.lines.map((/** @type {string} */ l) => measureText(l, font)))
      : null;
    // No lineAnchor means an alphabetic baseline at y: the text's middle sits above it.
    const middle = d.lineAnchor || d.dominantBaseline ? d.y : d.y - size * 0.32;
    layout = () => {
      const textW = Math.max(widest(field.value), size * 2);
      const w = (wrapAt != null ? wrapAt : textW) + 2 * padX + 2;
      frame.style("width", w + "px");
      fo.attr("width", w + 2 * RING);
      if (multiline) {
        field.style.height = "auto";
        field.style.height = Math.max(step, field.scrollHeight) + "px";
      }
      const h = field.offsetHeight + 2;
      const x = anchor === "start" ? d.x - padX : anchor === "end" ? d.x - w + padX : d.x - w / 2;
      const y = d.lineAnchor === "top" ? d.y - 1
        : d.lineAnchor === "bottom" ? d.y - h + 1
          : middle - h / 2;
      fo.attr("x", inside(x, w) - RING).attr("y", y - RING).attr("height", h + 2 * RING);
      frame.style("height", h + "px");
    };
  }
  layout();

  // The text the field replaces is hidden while it is open.
  let hidden = label.style("visibility", "hidden");
  const editor = {
    hideLabel: () => {
      hidden.style("visibility", null);
      hidden = labelsOf(r, d).style("visibility", "hidden");
    },
    close: () => {
      hidden.style("visibility", null);
      fo.remove();
      if (r._editor === editor) r._editor = null;
    },
  };
  r._editor = editor;

  field.focus();
  // Single-line opens selected (rename); multi-line puts the caret at the end (amend).
  if (multiline) field.setSelectionRange(field.value.length, field.value.length);
  else field.select();

  let done = false;
  const commit = () => {
    if (done) return;
    done = true;
    const value = field.value;
    editor.close();
    onEvent({
      type: "commit",
      node: d,
      value,
      x: d.x,
      y: d.y,
      rawEvent: event,
    });
  };
  const cancel = () => {
    if (done) return;
    done = true;
    editor.close();
  };
  field.addEventListener("input", layout);
  field.addEventListener("keydown", (/** @type {any} */ e) => {
    e.stopPropagation();
    // Enter that picks an IME candidate is not a commit.
    if (e.isComposing) return;
    if (e.key === "Enter") {
      // Multi-line: Enter is a newline; Cmd/Ctrl+Enter commits.
      if (!multiline || e.metaKey || e.ctrlKey) {
        e.preventDefault();
        commit();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
  });
  field.addEventListener("blur", commit);
  // Pointer work inside the field (placing the caret, selecting a word) is the
  // field's own, never a gesture on the chart beneath.
  for (const type of ["pointerdown", "pointermove", "mousedown", "click", "dblclick", "wheel", "touchstart"]) {
    /** @type {any} */ (fo.node()).addEventListener(type, (/** @type {Event} */ e) => e.stopPropagation());
  }
}
