// @ts-check
import * as d3 from "d3";
import { DEFAULT_EFFECTS, ELEMENT_EFFECT_PROPS } from "../../core/effects.js";
import { markCenter } from "../../edit/shared.js";
import { rectHitBox, MIN_GRAB, TOUCH_REACH } from "../../edit/pick.js";
import {
  lineGenerator, STYLE_FIELDS, partitionScene, frameThrottle, MODIFIER_KEYS,
  CLICK_DISTANCE, PLANE_DRAG_THRESHOLD, TOUCH_TAP_DISTANCE, tapDistance, hasTouch,
  wheelDelta, fillBox, imageLayout, warnUndrawn,
} from "../shared.js";
import { warn } from "../../core/dev.js";
import { measureText, textBox } from "../../core/measure.js";

// camelCase effect property -> CSS property name. Effects are CSS properties,
// not SVG attributes, so removing one restores the mark's own paint.
const cssProp = (/** @type {string} */ k) =>
  k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

// Most of a frame's nodes are as they were, and writing an attribute costs even
// when it is given the value it has. These two write only a difference; the
// result is what d3's `attr` and `style` leave. Use them with
// `sel.call(putAttr, name, value)`.

/**
 * @param {any} sel
 * @param {string} name
 * @param {any} value a value, or a function of the datum; null removes
 */
function putAttr(sel, name, value) {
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
function writeStyle(el, name, v) {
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
function putStyle(sel, name, value) {
  const fn = typeof value === "function" ? value : null;
  sel.each((/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ nodes) => {
    writeStyle(nodes[i], name, fn ? fn.call(nodes[i], d, i, nodes) : value);
  });
}

// The effect properties but `cursor`, with their CSS names.
/** @type {[string, string][]} */
const EFFECT_CSS = ELEMENT_EFFECT_PROPS.filter((k) => k !== "cursor").map((k) => [k, cssProp(k)]);

export class D3Renderer {
  constructor() {
    // node field -> [SVG attribute, base default], read by `_applyStyle`.
    // From STYLE_FIELDS in renderers/shared.js.
    /** @type {[string, string, any][]} */
    this.STYLE_ATTRS = STYLE_FIELDS.map(({ field, svgAttr, base }) => [
      field,
      svgAttr,
      base,
    ]);
    // Plane gesture state lives on the renderer so it survives mid-drag re-renders.
    /** @type {any} */
    this._planeGesture = null;
    /** @type {{ move: (e: any) => void, end: (e: any) => void } | null} */
    this._planeTracking = null;
    /** @type {((event: any) => [number, number]) | null} */
    this._planePointer = null;
    /** @type {any} */
    this._planeNode = null;
    // Is a direct-pick (d3.drag) stroke open? See _endMarkDrag.
    this._markDragLive = false;
    /** @type {any} the d3.drag behaviour, made once (see render) */
    this._drag = null;
    // TOUCH_REACH in scene px for this frame, and the reach of the last press
    // (0 for a mouse), which plane events carry to the engine.
    this._touchReach = 0;
    this._pressReach = 0;
    this._sceneWidth = 0;
    // Every handler reports through this, so `destroy()` silences them all at once.
    /** @type {(e: any) => void} */
    this._emit = (e) => { if (this._onEvent) this._onEvent(e); };
    // The mark listeners, made once and bound to a node when it is first drawn
    // (see _wire). What changes by frame is read when one fires.
    this._hoverOn = true;
    this._focusOutline = false;
    this._handlers = this._makeHandlers(this._emit);
    // One pointer-tracking throttle for the renderer's life: a `pointerleave`
    // must be able to cancel a move reported before the last render.
    /** @type {((event: any) => [number, number]) | null} */
    this._trackPointer = null;
    this._track = frameThrottle((/** @type {any} */ event) => {
      if (!this._trackPointer) return;
      const [px, py] = this._trackPointer(event);
      this._emit({ type: "pointermove", x: px, y: py, rawEvent: event });
    });
  }

  /**
   * Focusable nodes, the inline editor, CSS filters, and drawing past its own
   * edge. SVG has no pixels to run a shader look over.
   * @returns {import('../../types').RendererSupports}
   */
  get supports() {
    return { keyboard: true, textEditor: true, filter: true, overflow: true, shaders: false };
  }

  /**
   * Release what outlives a frame: every listener, on the window and on the
   * drawn nodes. The last frame stays in the container, inert.
   */
  destroy() {
    // First, so nothing below (an editor's blur, a late frame) reaches the engine.
    this._onEvent = null;
    this._abortPlaneGesture();
    this._unwatchModifiers();
    this._track.cancel();
    this._trackPointer = null;
    const g = this._sceneG;
    const svg = g && g.node() ? d3.select(g.node().ownerSVGElement) : null;
    if (g) {
      g.selectAll("foreignObject.text-editor").remove();
      this._editor = null;
      g.select("rect.plane")
        .on("click", null).on("dblclick", null)
        .on("pointerdown", null).on("pointermove", null).on("pointerleave", null);
      g.selectAll(".mark, .mark-hit, path.mark-line")
        .on("click", null).on("dblclick", null).on("keydown", null)
        .on("pointerenter", null).on("pointerleave", null).on(".drag", null)
        .property("__wired", null)
        .attr("tabindex", null);
    }
    if (svg) svg.on("pointermove.track", null).on("pointerdown.track", null).on("pointerleave.track", null);
    if (this._wheelHandler && this._wheelNode) {
      this._wheelNode.removeEventListener("wheel", this._wheelHandler);
    }
    this._wheelHandler = null;
    this._wheelNode = null;
    if (this._touchHandler && this._touchNode) {
      this._touchNode.removeEventListener("touchmove", this._touchHandler);
      this._touchNode.removeEventListener("pointerdown", this._pressHandler, true);
    }
    this._touchHandler = null;
    this._touchNode = null;
  }

  /** The theme's default text size (fallback for a text node with no fontSize). */
  _themeFontSize() {
    return (this._theme && this._theme.font && this._theme.font.size) || 10;
  }

  /**
   * @param {any} context
   */
  render(context) {
    const {
      container,
      scene,
      width,
      height,
      margins,
      planeOnTop = false,
      planeCursor = "pointer",
      responsive = "fixed",
      overflow = "hidden",
      focusOutline = false,
    } = context;
    const effects = context.effects || DEFAULT_EFFECTS;

    const innerWidth = width - margins.left - margins.right;
    const innerHeight = height - margins.top - margins.bottom;

    const { g, plane } = this._ensureScene(container, {
      width,
      height,
      margins,
      innerWidth,
      innerHeight,
      responsive,
      overflow,
      clip: context.clip || null,
    });

    // Stashed for _editText, which runs outside this closure.
    this._sceneG = g;
    // The svg's own width in scene pixels: the editor stays inside it.
    this._sceneSpan = { x0: -margins.left, x1: width - margins.left };
    this._onEvent = context.onEvent;
    const onEvent = this._emit;
    // The theme's font family goes on the root svg; null keeps the host page's font.
    this._theme = context.theme || null;
    const themeFont = this._theme && this._theme.font;
    d3.select(container).select("svg")
      .style("font-family", (themeFont && themeFont.family) || null)
      // The chart backdrop, margins included (null => transparent).
      .style("background", (this._theme && this._theme.background) || null);

    /** @param {any} event */
    const pointer = (event) => d3.pointer(event, g.node());

    this._bindPlaneGestures(plane, pointer, onEvent, planeOnTop);
    this._bindPointerTracking(d3.select(container).select("svg"), pointer, onEvent, !!context.tracksPointer);
    this._bindWheel(d3.select(container).select("svg"), pointer, onEvent, !!context.hasWheel);
    this._bindTouch(d3.select(container).select("svg"));
    // Only a touch screen draws touch targets. Measuring forces a layout, so a
    // device without one skips it; a touch press measures for itself.
    this._sceneWidth = width;
    if (hasTouch()) this._touchReach = this._measureReach();

    // One drag behaviour for the renderer's life. d3.drag follows a touch with
    // listeners on the mark itself, so a behaviour rebuilt each render would
    // replace them mid-stroke and drop every touch drag.
    if (!this._drag) this._drag = this._makeDrag(this._emit);
    // Read by the mark listeners when they fire.
    this._hoverOn = !effects.hovered || effects.hovered.enabled !== false;
    // focusOutline gates only the native focus ring.
    this._focusOutline = focusOutline;

    // Role layers are fixed; within the mark layer, scene order is z-order.
    const parts = partitionScene(scene.children, { clip: !!context.clip });
    warnUndrawn(parts);
    const { background, guideRegions, guideRegionsChrome, marks, chrome, guideFront, guideFrontChrome, effects: effectNodes, effectsChrome } = parts;
    /** @param {any[]} list @param {string} t */
    const ofType = (list, t) =>
      list.filter((/** @type {any} */ n) => n.type === t);

    const layers = this._sceneLayers(g);
    // Picture fills claim pattern slots as they are styled; written after the draw.
    /** @type {any[]} */
    this._imageFills = [];

    this._drawBackground(layers.bg, background);

    // Guides: clipped with the marks, and `unclipped` ones above them, free of it.
    this._drawGuideRegions(this._subLayer(layers.guideBack, "guides-data"), guideRegions);
    this._drawGuideRegions(this._subLayer(layers.guideBack, "guides-chrome"), guideRegionsChrome);

    // Join by shape type, then reorder to scene order.
    this._drawPaths(layers.marks, ofType(marks, "path"));
    this._drawMarks(layers.marks, ofType(marks, "rect"), ofType(marks, "circle"));
    this._drawEllipses(layers.marks, ofType(marks, "ellipse"));
    this._drawLines(layers.marks, ofType(marks, "line"));
    this._drawTextMarks(layers.marks, ofType(marks, "text"));
    this._drawTouchTargets(layers.marks, marks);
    this._orderMarkLayer(layers.marks, marks);

    // Unclipped chrome (axis handles, interactive legends); empty without `clip`.
    this._drawPaths(layers.chrome, ofType(chrome, "path"));
    this._drawMarks(layers.chrome, ofType(chrome, "rect"), ofType(chrome, "circle"));
    this._drawEllipses(layers.chrome, ofType(chrome, "ellipse"));
    this._drawLines(layers.chrome, ofType(chrome, "line"));
    this._drawTextMarks(layers.chrome, ofType(chrome, "text"));
    this._drawTouchTargets(layers.chrome, chrome);
    this._orderMarkLayer(layers.chrome, chrome);

    // Rules / constraint ticks / guide labels — in front of marks.
    this._drawGuideFront(this._subLayer(layers.guideFront, "guides-data"), guideFront);
    this._drawGuideFront(this._subLayer(layers.guideFront, "guides-chrome"), guideFrontChrome);

    // Effect overlays: clipped data effects and unclipped chrome effects, as two
    // groups in the one topmost effects layer.
    this._drawEffects(this._subLayer(layers.effects, "effects-data"), effectNodes);
    this._drawEffects(this._subLayer(layers.effects, "effects-chrome"), effectsChrome);
    this._writeImageFills();

    // Plane-on-top (proximity) mode: the plane sits above the marks and owns
    // every pointer event.
    if (planeOnTop) {
      g.selectAll(".mark, .mark-hit").style("pointer-events", "none");
      // Target order [..., plane, effects, editor]. Skip the DOM move when it
      // already holds: re-insertion drops pointer capture and blurs. The editor
      // layer never moves, so an open editor keeps its focus.
      const planeNode = plane.node();
      const effectsNode = layers.effects.node();
      const editorNode = layers.editor.node();
      const parent = planeNode && planeNode.parentNode;
      const stacked =
        parent &&
        parent.lastElementChild === editorNode &&
        editorNode.previousElementSibling === effectsNode &&
        effectsNode.previousElementSibling === planeNode;
      if (!stacked && parent) {
        parent.insertBefore(planeNode, editorNode);
        parent.insertBefore(effectsNode, editorNode);
      }
      plane.style("cursor", planeCursor || "pointer");
    } else {
      // Lower the plane again when the mode flips back, or it blocks direct edits.
      // Skip the DOM move when it already holds.
      const planeNode = plane.node();
      const parent = planeNode && planeNode.parentNode;
      if (parent && parent.firstElementChild !== planeNode) plane.lower();
      plane.style("cursor", null);
    }
    // A frame drawn while the editor is open repaints the text it covers.
    if (this._editor) this._editor.hideLabel();
  }

  /**
   * The id of the <linearGradient> for a gradient spec, created in <defs> on
   * first use. Keyed by the spec's JSON; prefixed per renderer instance.
   * @param {{ stops: [number, string][], direction?: 'vertical' | 'horizontal' }} spec
   * @returns {string}
   */
  _gradientId(spec) {
    if (!this._gradients) {
      this._gradients = new Map();
      this._gradPrefix = `eg${Math.random().toString(36).slice(2, 8)}`;
    }
    const key = JSON.stringify(spec);
    const hit = this._gradients.get(key);
    if (hit) return hit;
    const id = `${this._gradPrefix}-${this._gradients.size}`;
    this._gradients.set(key, id);
    const svg = this._sceneG ? d3.select(this._sceneG.node().ownerSVGElement) : null;
    if (svg) {
      /** @type {any} */
      let defs = svg.select("defs");
      if (defs.empty()) defs = /** @type {any} */ (svg).insert("defs", ":first-child");
      const horizontal = spec.direction === "horizontal";
      const g = defs.append("linearGradient")
        .attr("id", id)
        .attr("gradientUnits", "objectBoundingBox")
        .attr("x1", 0).attr("y1", horizontal ? 0 : 1)
        .attr("x2", horizontal ? 1 : 0).attr("y2", 0);
      for (const [offset, color] of spec.stops || []) {
        g.append("stop").attr("offset", `${Math.round(offset * 100)}%`).attr("stop-color", color);
      }
    }
    return id;
  }

  /**
   * The fill for a node's `fillImage`: `url(#…)` of the pattern slot it claims
   * this frame, or "none" when it has no box. Slots are claimed in draw order,
   * so a node keeps its slot (and its loaded <image>) from frame to frame.
   * @param {any} d
   * @returns {string}
   */
  _imageFillPaint(d) {
    const box = fillBox(d);
    if (!box || !(box.width > 0 && box.height > 0)) return "none";
    if (!this._imagePrefix) this._imagePrefix = `ei${Math.random().toString(36).slice(2, 8)}`;
    const fills = this._imageFills || (this._imageFills = []);
    const id = `${this._imagePrefix}-${fills.length}`;
    fills.push({ id, box, image: d.fillImage });
    return `url(#${id})`;
  }

  /**
   * A picture's own size in px, or null until it loads. A miss starts the load
   * and writes the patterns again when it arrives; a failed load warns once.
   * @param {string} href
   * @returns {{ w: number, h: number } | null}
   */
  _imageSize(href) {
    if (!this._imageSizes) this._imageSizes = new Map();
    const known = this._imageSizes.get(href);
    if (known !== undefined) return known;
    this._imageSizes.set(href, null);
    if (typeof Image === "undefined") return null;
    const img = new Image();
    img.onload = () => {
      /** @type {Map<string, any>} */ (this._imageSizes).set(href, { w: img.naturalWidth, h: img.naturalHeight });
      this._writeImageFills();
    };
    img.onerror = () => warn('load-failed', "image:load", `could not load the image "${href}" (later failures are not reported).`);
    img.src = href;
    return null;
  }

  /**
   * Write this frame's picture fills as <pattern>s in <defs>. A pattern tile is
   * one picture (repeating) or the picture plus the box (not), so only the
   * tiles CSS would draw show.
   */
  _writeImageFills() {
    const fills = this._imageFills || [];
    const svg = this._sceneG ? d3.select(this._sceneG.node().ownerSVGElement) : null;
    if (!svg) return;
    /** @type {any} */
    let defs = svg.select("defs");
    if (defs.empty()) {
      if (!fills.length) return;
      defs = /** @type {any} */ (svg).insert("defs", ":first-child");
    }
    const self = this;
    defs.selectAll("pattern.image-fill")
      .data(fills, (/** @type {any} */ f) => f.id)
      .join((/** @type {any} */ enter) => {
        const p = enter.append("pattern").attr("class", "image-fill").attr("patternUnits", "userSpaceOnUse");
        p.append("image").attr("preserveAspectRatio", "none");
        return p;
      })
      .attr("id", (/** @type {any} */ f) => f.id)
      .each(/** @this {any} */ function (/** @type {any} */ f) {
        const { box, image } = f;
        const size = image.fit === "fill" ? { w: 0, h: 0 } : self._imageSize(image.href);
        const pattern = d3.select(this);
        pattern.select("image").attr("href", image.href);
        // Not loaded yet: a zero-size pattern paints nothing.
        if (!size) {
          pattern.attr("width", 0).attr("height", 0);
          return;
        }
        const at = imageLayout(image, box, size.w, size.h);
        pattern
          .attr("x", at.x)
          .attr("y", at.y)
          .attr("width", at.repeatX ? at.width : box.width + at.width)
          .attr("height", at.repeatY ? at.height : box.height + at.height)
          .select("image")
          .attr("x", 0)
          .attr("y", 0)
          .attr("width", at.width)
          .attr("height", at.height);
      });
  }

  // -- setup ---------------------------------------------------------------

  /**
   * Create (once) and size the svg, scene group and interaction plane.
   * @param {any} container
   * @param {{ width: number, height: number, margins: any, innerWidth: number, innerHeight: number, responsive?: string, overflow?: string, clip?: { x: number, y: number, width: number, height: number } | null }} dims
   * @returns {{ g: any, plane: any }}
   */
  _ensureScene(
    container,
    {
      width,
      height,
      margins,
      innerWidth,
      innerHeight,
      responsive = "fixed",
      overflow = "hidden",
      clip = null,
    },
  ) {
    /** @type {any} */
    let svg = d3.select(container).select("svg");
    if (svg.empty()) {
      svg = d3
        .select(container)
        .append("svg")
        .style("user-select", "none") // prevent text selection during drag
        .style("display", "block"); // no inline-baseline gap under the svg

      const g = svg.append("g").attr("class", "scene-container");

      // Transparent plane that catches gestures on empty space (plane-pick edits).
      g.append("rect")
        .attr("class", "plane")
        .attr("x", 0)
        .attr("y", 0)
        .style("fill", "transparent")
        .style("pointer-events", "all");
    }

    // 'scale' uses a viewBox at 100% width; other modes size in pixels.
    if (responsive === "scale") {
      svg
        .call(putAttr, "viewBox", `0 0 ${width} ${height}`)
        .call(putAttr, "preserveAspectRatio", "xMidYMid meet")
        .call(putAttr, "width", null)
        .call(putAttr, "height", null)
        .call(putStyle, "width", "100%")
        .call(putStyle, "height", "auto");
    } else {
      svg
        .call(putAttr, "viewBox", null)
        .call(putAttr, "width", width)
        .call(putAttr, "height", height)
        .call(putStyle, "width", null)
        .call(putStyle, "height", null);
    }

    svg.call(putStyle, "overflow", overflow === "visible" ? "visible" : null);
    // `clip` confines the marks, guides and effects (not chrome) to its rect.
    if (clip) {
      let defs = svg.select("defs");
      if (defs.empty()) defs = /** @type {any} */ (svg).insert("defs", ":first-child");
      if (!this._clipId) this._clipId = `ec${Math.random().toString(36).slice(2, 8)}`;
      let cp = defs.select(`#${this._clipId}`);
      if (cp.empty()) cp = defs.append("clipPath").call(putAttr, "id", this._clipId);
      let r = cp.select("rect");
      if (r.empty()) r = cp.append("rect");
      r.call(putAttr, "x", clip.x).call(putAttr, "y", clip.y).call(putAttr, "width", clip.width).call(putAttr, "height", clip.height);
    }
    // Applied to the mark layer, guides and data effects; chrome stays unclipped.
    this._clipUrl = clip ? `url(#${this._clipId})` : null;

    const g = svg
      .select(".scene-container")
      .call(putAttr, "transform", `translate(${margins.left},${margins.top})`);
    g.select("rect.plane")
      .call(putAttr, "width", innerWidth)
      .call(putAttr, "height", innerHeight);
    const layers = this._sceneLayers(g);
    layers.marks.call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.guideBack, "guides-data").call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.guideFront, "guides-data").call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.effects, "effects-data").call(putAttr, "clip-path", this._clipUrl);
    return { g, plane: g.select("rect.plane") };
  }

  /**
   * Role-layer groups, in paint order:
   * plane → bg → guide-back → marks → chrome → guide-front → effects → editor.
   * Reorders only when a group is created; re-appending would blur a focused mark.
   * @param {any} g scene container
   * @returns {{ bg: any, guideBack: any, marks: any, chrome: any, guideFront: any, effects: any, editor: any }}
   */
  _sceneLayers(g) {
    const hadMarkLayer = !g.select("g.mark-layer").empty();
    /** @type {string[]} */
    const created = [];
    /** @param {string} cls */
    const ensure = (cls) => {
      let layer = g.select(`g.${cls}`);
      if (layer.empty()) {
        layer = g.append("g").attr("class", cls);
        created.push(cls);
      }
      return layer;
    };
    const bg = ensure("bg-layer");
    const guideBack = ensure("guide-back-layer");
    const marks = ensure("mark-layer");
    const chrome = ensure("chrome-layer");
    const guideFront = ensure("guide-front-layer");
    const effects = ensure("effects-layer");
    // The inline text editor: always on top, so a raised plane never covers it.
    const editor = ensure("editor-layer");
    // Drop marks joined directly under `g` before the mark layer existed.
    if (!hadMarkLayer) {
      g.selectAll(
        ":scope > .mark, :scope > path.mark-line, :scope > .guide-region, :scope > .guide-circle, :scope > .guide-label",
      ).remove();
    }
    if (created.length) {
      // Pin bottom→top order only when the structure changed.
      const root = /** @type {SVGGElement} */ (g.node());
      const plane = g.select("rect.plane").node();
      for (const el of [
        plane,
        bg.node(),
        guideBack.node(),
        marks.node(),
        chrome.node(),
        guideFront.node(),
        effects.node(),
        editor.node(),
      ]) {
        if (el) root.appendChild(/** @type {Node} */ (el));
      }
    }
    return { bg, guideBack, marks, chrome, guideFront, effects, editor };
  }

  /**
   * A named child group of a layer, created once (in call order) and reused.
   * @param {any} layer @param {string} cls @returns {any}
   */
  _subLayer(layer, cls) {
    let sub = layer.select(`:scope > g.${cls}`);
    if (sub.empty()) sub = layer.append("g").attr("class", cls);
    return sub;
  }

  /**
   * Sort a layer's joined elements into the order their nodes have in `nodes`.
   * @param {any} sel the elements of every type join in the layer
   * @param {any[]} nodes the layer's nodes, in scene order
   */
  _sceneOrder(sel, nodes) {
    const order = new Map(
      nodes.map((/** @type {any} */ n, /** @type {number} */ i) => [n, i]),
    );
    sel
      .filter((/** @type {any} */ d) => order.has(d))
      .sort(
        (/** @type {any} */ a, /** @type {any} */ b) =>
          /** @type {number} */ (order.get(a)) -
          /** @type {number} */ (order.get(b)),
      );
  }

  /**
   * Reorder mark-layer children to scene order. Restores focus if the sort
   * moved the active element.
   * @param {any} markLayer
   * @param {any[]} marks
   */
  _orderMarkLayer(markLayer, marks) {
    const order = new Map(
      marks.map((/** @type {any} */ n, /** @type {number} */ i) => [n, i]),
    );
    const sel = markLayer
      .selectAll(".mark, path.mark-line")
      .filter((/** @type {any} */ d) => order.has(d));
    // Skip the DOM move when already sorted: re-insertion blurs a focused node.
    const nodes = /** @type {Element[]} */ (sel.nodes());
    let prev = -1;
    let needsSort = false;
    for (const el of nodes) {
      const i = /** @type {number} */ (
        order.get(d3.select(el).datum())
      );
      if (i < prev) {
        needsSort = true;
        break;
      }
      prev = i;
    }
    if (!needsSort) return;

    const active = typeof document !== "undefined" ? document.activeElement : null;
    const root = /** @type {Element | null} */ (markLayer.node());
    sel.sort(
      (/** @type {any} */ a, /** @type {any} */ b) =>
        /** @type {number} */ (order.get(a)) -
        /** @type {number} */ (order.get(b)),
    );
    if (
      active &&
      root &&
      root.contains(active) &&
      typeof (/** @type {any} */ (active).focus) === "function"
    ) {
      /** @type {HTMLElement} */ (active).focus();
    }
  }

  /**
   * Wire plane gestures. `click`/`dblclick` are always bound. In plane-on-top
   * mode hover and drag are tracked by hand, not d3.drag (whose preventDefault
   * suppresses dblclick).
   * @param {any} plane
   * @param {(event: any) => [number, number]} pointer
   * @param {(e: any) => void} onEvent
   * @param {boolean} planeOnTop
   */
  _bindPlaneGestures(plane, pointer, onEvent, planeOnTop) {
    plane
      .on("click", (/** @type {any} */ event) => {
        // Swallow the native click that follows a plane drag.
        if (this._suppressClick) {
          this._suppressClick = false;
          return;
        }
        const [px, py] = pointer(event);
        onEvent({ type: "click", x: px, y: py, reach: this._pressReach, rawEvent: event });
      })
      .on("dblclick", (/** @type {any} */ event) => {
        const [px, py] = pointer(event);
        onEvent({ type: "dblclick", x: px, y: py, reach: this._pressReach, rawEvent: event });
      });

    if (!planeOnTop) {
      // The mode can flip between renders: abandon any in-flight plane gesture.
      this._abortPlaneGesture();
      this._unwatchModifiers();
      plane.on("pointerdown", null).on("pointermove", null).on("pointerleave", null);
      return;
    }

    // Read by the window handlers, which outlive one render.
    this._planePointer = pointer;
    this._planeNode = plane.node();

    plane
      .on("pointerdown", (/** @type {any} */ event) => {
        // Only the primary button starts a gesture; a right-press is the page's.
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const [px, py] = pointer(event);
        this._planeGesture = {
          startX: px,
          startY: py,
          down: true,
          dragging: false,
          pointerId: event.pointerId,
          pointerType: event.pointerType,
        };
        // No setPointerCapture: `plane.raise()` on re-render releases it. Window
        // listeners track the gesture instead.
        this._trackPlaneGesture();
      })
      .on("pointermove", (/** @type {any} */ event) => {
        // During a gesture the window handler owns movement.
        if (this._planeGesture) return;
        const [px, py] = pointer(event);
        this._watchModifiers(px, py, onEvent);
        onEvent({ type: "hover", x: px, y: py, rawEvent: event });
      })
      .on("pointerleave", (/** @type {any} */ event) => {
        this._unwatchModifiers();
        if (!this._planeGesture) onEvent({ type: "hoverout", rawEvent: event });
      });
  }

  /**
   * Re-report the plane hover when a modifier key changes under a still pointer,
   * so `when`-gated edits re-arbitrate. Bound only while over the plane.
   * @param {number} px @param {number} py
   * @param {(e: any) => void} onEvent
   */
  _watchModifiers(px, py, onEvent) {
    this._modifierHover = { px, py, onEvent };
    if (this._modifierKey || typeof window === "undefined") return;
    this._modifierKey = (/** @type {KeyboardEvent} */ event) => {
      if (!MODIFIER_KEYS.has(event.key) || this._planeGesture || !this._modifierHover) return;
      const at = this._modifierHover;
      at.onEvent({ type: "hover", x: at.px, y: at.py, rawEvent: event });
    };
    window.addEventListener("keydown", this._modifierKey);
    window.addEventListener("keyup", this._modifierKey);
  }

  _unwatchModifiers() {
    this._modifierHover = null;
    if (!this._modifierKey || typeof window === "undefined") return;
    window.removeEventListener("keydown", this._modifierKey);
    window.removeEventListener("keyup", this._modifierKey);
    this._modifierKey = null;
  }

  /**
   * Report the pointer position from the svg root, once per frame, for guides
   * that follow it. Bound only when `tracksPointer`; not a gesture.
   * @param {any} svg
   * @param {(event: any) => [number, number]} pointer
   * @param {(e: any) => void} onEvent
   * @param {boolean} tracks
   */
  _bindPointerTracking(svg, pointer, onEvent, tracks) {
    if (!tracks) {
      this._track.cancel();
      this._trackPointer = null;
      svg.on("pointermove.track", null).on("pointerdown.track", null).on("pointerleave.track", null);
      return;
    }
    this._trackPointer = pointer;
    const report = this._track;
    // A press reports too: a finger has no hover, so a tap shows what is under it.
    svg
      .on("pointermove.track", (/** @type {any} */ event) => report(event))
      .on("pointerdown.track", (/** @type {any} */ event) => report(event))
      .on("pointerleave.track", (/** @type {any} */ event) => {
        // A lifted finger leaves at once; a move still waiting for its frame must not bring the guide back.
        report.cancel();
        onEvent({ type: "pointerleave", rawEvent: event });
      });
  }

  /**
   * Report the wheel as a `wheel` gesture, deltas in pixels. Bound (and page
   * scroll prevented) only when an active edit listens.
   * @param {any} svg
   * @param {(event: any) => [number, number]} pointer
   * @param {(e: any) => void} onEvent
   * @param {boolean} wants
   */
  _bindWheel(svg, pointer, onEvent, wants) {
    const node = svg.node();
    if (!node) return;
    if (this._wheelHandler) {
      node.removeEventListener("wheel", this._wheelHandler);
      this._wheelHandler = null;
    }
    if (!wants) return;
    this._wheelHandler = (/** @type {any} */ event) => {
      event.preventDefault();
      const [px, py] = pointer(event);
      onEvent({ type: "wheel", x: px, y: py, ...wheelDelta(event), rawEvent: event });
    };
    // Kept for destroy().
    this._wheelNode = node;
    node.addEventListener("wheel", this._wheelHandler, { passive: false });
  }

  /**
   * TOUCH_REACH screen px in scene px: a 'scale' chart may be drawn smaller.
   * @returns {number}
   */
  _measureReach() {
    const svg = this._sceneG && this._sceneG.node() && this._sceneG.node().ownerSVGElement;
    const box = svg && svg.getBoundingClientRect();
    return TOUCH_REACH * (box && box.width ? this._sceneWidth / box.width : 1);
  }

  /**
   * Bound once per svg, before any touch starts.
   * - A plane gesture runs on pointer events, which don't stop the browser from
   *   panning, so cancel the touchmove while one is open. Every other touch over
   *   the chart still scrolls.
   * - Note each press's reach (a finger's, or 0), read by the plane events.
   * @param {any} svg
   */
  _bindTouch(svg) {
    const node = svg.node();
    if (!node || this._touchNode === node) return;
    this._touchHandler = (/** @type {any} */ event) => {
      if (this._planeGesture && event.cancelable) event.preventDefault();
    };
    this._pressHandler = (/** @type {any} */ event) => {
      this._pressReach = event.pointerType === "touch" ? this._measureReach() : 0;
    };
    this._touchNode = node;
    node.addEventListener("touchmove", this._touchHandler, { passive: false });
    node.addEventListener("pointerdown", this._pressHandler, true);
  }

  /**
   * Follow a live plane drag on the window until release or cancel. Bound once
   * per gesture, removed on release.
   */
  _trackPlaneGesture() {
    if (this._planeTracking || typeof window === "undefined") return;
    const move = (/** @type {any} */ event) => this._planeMoved(event);
    const end = (/** @type {any} */ event) => this._planeReleased(event);
    this._planeTracking = { move, end };
    // Capture phase, so this sees the release before anything else on the page.
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
  }

  _releasePlaneTracking() {
    const t = this._planeTracking;
    if (!t || typeof window === "undefined") return;
    window.removeEventListener("pointermove", t.move, true);
    window.removeEventListener("pointerup", t.end, true);
    window.removeEventListener("pointercancel", t.end, true);
    this._planeTracking = null;
  }

  /** Drop an in-flight plane gesture without emitting a dragend (mode change / teardown). */
  _abortPlaneGesture() {
    this._releasePlaneTracking();
    this._planeGesture = null;
  }

  /** @param {any} event */
  _planeMoved(event) {
    const gesture = this._planeGesture;
    if (!gesture || !this._planePointer || !this._onEvent) return;
    if (gesture.pointerId != null && event.pointerId !== gesture.pointerId) return;
    // No button held: the release was missed. Close the gesture here.
    if (event.pointerType === "mouse" && event.buttons === 0) {
      return this._planeReleased(event);
    }
    const [px, py] = this._planePointer(event);
    if (
      !gesture.dragging &&
      Math.hypot(px - gesture.startX, py - gesture.startY) >
        tapDistance(gesture.pointerType, PLANE_DRAG_THRESHOLD)
    ) {
      gesture.dragging = true;
      this._onEvent({
        type: "dragstart",
        x: gesture.startX,
        y: gesture.startY,
        reach: this._pressReach,
        rawEvent: event,
      });
    }
    if (gesture.dragging) {
      this._onEvent({ type: "drag", x: px, y: py, rawEvent: event });
    }
  }

  /** @param {any} event */
  _planeReleased(event) {
    const gesture = this._planeGesture;
    if (!gesture) return this._releasePlaneTracking();
    if (gesture.pointerId != null && event.pointerId !== gesture.pointerId) return;
    this._releasePlaneTracking();
    this._planeGesture = null;
    if (!this._planePointer || !this._onEvent) return;
    const [px, py] = this._planePointer(event);
    if (gesture.dragging) {
      this._onEvent({ type: "dragend", x: px, y: py, rawEvent: event });
      // Suppress the native click the browser fires next (see 'click'). A finger
      // drag fires no click, so the flag must not outlive this event.
      this._suppressClick = true;
      setTimeout(() => { this._suppressClick = false; }, 0);
    }
    // Released off the chart: pointerleave was suppressed during the drag, so end hover here.
    if (!this._pointerOverPlane(event)) {
      this._onEvent({ type: "hoverout", rawEvent: event });
    }
  }

  /** @param {any} event @returns {boolean} */
  _pointerOverPlane(event) {
    const node = this._planeNode;
    if (!node || typeof node.getBoundingClientRect !== "function") return false;
    const r = node.getBoundingClientRect();
    return (
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom
    );
  }

  /**
   * The listeners every interactive mark shares, made once for the renderer's
   * life. Each reads the node's datum when it fires.
   * - click, and dblclick: the inline editor when the node has `editText`, else
   *   a `dblclick` kept off the plane, where a create edit would add a row.
   * - keydown: arrow keys emit a `nudge` (one step, not a pixel delta; the engine
   *   sizes it from the scale). Enter and Space press the node as a button: a
   *   `click` at its centre. Only `editable` and `focusable` nodes answer.
   * - enter and leave report hover. They do not paint: the engine resolves the
   *   `hovered` effect and returns it as `node.effectStyle`.
   * @param {(e: any) => void} onEvent
   */
  _makeHandlers(onEvent) {
    /** @type {Record<string, [-1 | 0 | 1, -1 | 0 | 1]>} */
    const ARROWS = {
      // [dx, dy] in pixel space: ArrowUp is negative y.
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    /** @param {any} event */
    const pointer = (event) => d3.pointer(event, this._sceneG.node());
    /** @param {any} d */
    const hovers = (d) => this._hoverOn && d && (d.editable || d.hoverable);
    return {
      // d3.drag suppresses the click after a real drag.
      click: (/** @type {any} */ event, /** @type {any} */ d) => {
        const [px, py] = pointer(event);
        onEvent({ type: "click", x: px, y: py, node: d, rawEvent: event });
      },
      dblclick: (/** @type {any} */ event, /** @type {any} */ d) => {
        // Also keeps dblclick from racing a dragstart on the same mark.
        event.preventDefault();
        event.stopPropagation();
        if (d && d.editText) {
          this._editText(event, d);
          return;
        }
        const [px, py] = pointer(event);
        onEvent({ type: "dblclick", x: px, y: py, node: d, rawEvent: event });
      },
      keydown: (/** @type {any} */ event, /** @type {any} */ d) => {
        if (!d || !(d.editable || d.focusable)) return;
        if (event.key === "Enter" || event.key === " ") {
          // A held key repeats; one press is one click.
          if (event.repeat) return;
          event.preventDefault(); // Space would scroll the page
          const c = markCenter(d);
          if (c) onEvent({ type: "click", x: c.cx, y: c.cy, node: d, rawEvent: event });
          return;
        }
        const arrow = ARROWS[event.key];
        if (!arrow) return;
        event.preventDefault(); // don't scroll the page out from under it
        const [dx, dy] = arrow;
        onEvent({
          type: "nudge",
          node: d,
          dx,
          dy,
          coarse: !!event.shiftKey,
          rawEvent: event,
        });
      },
      enter: (/** @type {any} */ _event, /** @type {any} */ d) => {
        if (hovers(d)) onEvent({ type: "pointerover", node: d });
      },
      leave: (/** @type {any} */ _event, /** @type {any} */ d) => {
        if (hovers(d)) onEvent({ type: "pointerout", node: d });
      },
    };
  }

  /**
   * Wire marks to the engine: click, double click, drag, hover and, with
   * `keys`, the keyboard. A node gets its listeners once, when it is first
   * drawn: binding them again every frame was a large share of a redraw.
   * The focus attributes follow the datum, so they are written each frame.
   * @param {any} sel
   * @param {boolean} [keys]
   * @returns {any} sel
   */
  _wire(sel, keys = true) {
    const fresh = sel.filter((/** @type {any} */ _d, /** @type {number} */ i, /** @type {any} */ nodes) => nodes[i].__wired !== this);
    if (!fresh.empty()) {
      const h = this._handlers;
      fresh
        // The owner, so a second renderer on the same svg wires its own.
        .property("__wired", this)
        .on("click", h.click)
        .on("dblclick", h.dblclick)
        .on("pointerenter", h.enter)
        .on("pointerleave", h.leave)
        .call(this._drag);
      if (keys) fresh.on("keydown", h.keydown);
    }
    if (keys) {
      sel
        .call(putAttr, "tabindex", (/** @type {any} */ d) => (d.editable || d.focusable ? 0 : null))
        .call(putAttr, "role", (/** @type {any} */ d) => (d.editable || d.focusable ? "button" : null))
        // Hide the browser focus ring unless `focusOutline`.
        .call(putStyle, "outline", this._focusOutline ? null : "none");
    }
    return sel;
  }

  /**
   * The drag behaviour for every interactive mark. dragstart/dragend bracket the
   * stroke so undo steps back a whole drag. Grab feedback is the engine's
   * `grabbed` effect, not painted here. clickDistance lets a small move still click.
   * @param {(e: any) => void} onEvent
   * @returns {any}
   */
  _makeDrag(onEvent) {
    return d3
      .drag()
      // A finger wobbles more than a mouse, so a tap may move further and stay a click.
      .clickDistance(hasTouch() ? TOUCH_TAP_DISTANCE : CLICK_DISTANCE)
      // Subject is the pointer, not the datum: the default subject offsets a rect
      // drag by its top-left. `event.x/y` is the pointer in scene coordinates.
      .subject((/** @type {any} */ event) => ({ x: event.x, y: event.y }))
      .on("start", (/** @type {any} */ event, /** @type {any} */ d) => {
        this._markDragLive = true;
        onEvent({
          type: "dragstart",
          x: event.x,
          y: event.y,
          node: d,
          rawEvent: event.sourceEvent,
        });
      })
      .on("drag", (/** @type {any} */ event, /** @type {any} */ d) => {
        // No button held: the release was missed (let go outside the window).
        // End the stroke here; d3's own `end` is then a no-op.
        const src = event.sourceEvent;
        if (src && src.type === "mousemove" && src.buttons === 0) {
          this._endMarkDrag(onEvent, event, d);
          return;
        }
        if (!this._markDragLive) return;
        // event.x/event.y are relative to the SVG scene group.
        onEvent({
          type: "drag",
          x: event.x,
          y: event.y,
          node: d,
          rawEvent: event.sourceEvent,
        });
      })
      .on("end", (/** @type {any} */ event, /** @type {any} */ d) => {
        this._endMarkDrag(onEvent, event, d);
      });
  }

  /**
   * Close a mark drag exactly once (real release or missed release).
   * @param {(e: any) => void} onEvent
   * @param {any} event
   * @param {any} d
   */
  _endMarkDrag(onEvent, event, d) {
    if (!this._markDragLive) return;
    this._markDragLive = false;
    onEvent({
      type: "dragend",
      x: event.x,
      y: event.y,
      node: d,
      rawEvent: event.sourceEvent,
    });
  }

  // -- style + geometry primitives -----------------------------------------

  /**
   * Apply STYLE_ATTRS to a selection: node value, else `defaults[field]`, else base.
   * @param {any} sel
   * @param {Record<string, any>} [defaults]
   * @returns {any}
   */
  _applyStyle(sel, defaults = {}) {
    for (const [field, attr, base] of this.STYLE_ATTRS) {
      const def = field in defaults ? defaults[field] : base;
      sel.call(putAttr, attr, (/** @type {any} */ d) =>
        d[field] != null ? d[field] : def,
      );
    }
    // Gradient fill via url(); an effect restyle still wins.
    sel.filter((/** @type {any} */ d) => !!(d && d.fillGradient))
      .call(putAttr, "fill", (/** @type {any} */ d) => `url(#${this._gradientId(d.fillGradient)})`);
    // A picture fill, the same way: a <pattern> over the node's box.
    sel.filter((/** @type {any} */ d) => !!(d && d.fillImage))
      .call(putAttr, "fill", (/** @type {any} */ d) => this._imageFillPaint(d));
    // DOM tags for tests and stylesheets: ghost preview, hit-only node, handle channel.
    sel.call(putAttr, "data-ghost", (/** @type {any} */ d) => (d.ghost ? "" : null));
    sel.call(putAttr, "data-hit", (/** @type {any} */ d) => (d.hit ? "" : null));
    sel.call(putAttr, "data-channel", (/** @type {any} */ d) => (d.channel != null ? d.channel : null));
    return sel;
  }

  /**
   * Apply `node.effectStyle` as CSS properties, after `_applyStyle`. Properties
   * override the paint attributes; a null value removes the property. `cursor`
   * falls back to the mark's own.
   * @param {any} sel
   * @param {string} [cursorDefault] the join's own cursor for an editable node
   * @returns {any}
   */
  _applyEffectStyle(sel, cursorDefault = "move") {
    sel.each((/** @type {any} */ d, /** @type {number} */ i, /** @type {any} */ nodes) => {
      const el = nodes[i];
      const fx = d.effectStyle || null;
      // Most nodes are in no state: nothing to write, and nothing left to
      // remove unless the last frame wrote some (`__fx`). Only this method
      // writes these properties on a mark.
      if (!fx && !el.__fx) return;
      for (const [key, prop] of EFFECT_CSS) {
        writeStyle(el, prop, fx && fx[key] != null ? fx[key] : null);
      }
      el.__fx = !!fx;
    });
    sel.call(putStyle, "cursor", (/** @type {any} */ d) => {
      if (d.effectStyle && d.effectStyle.cursor != null) return d.effectStyle.cursor;
      return d.editable ? d.cursor || cursorDefault : "default";
    });
    return sel;
  }

  /**
   * SVG rotate for a node's math-degree `angle` (CCW), negated for SVG's
   * clockwise rotate. Pivots on markCenter.
   * @param {any} d
   * @returns {string | null}
   */
  _angleTransform(d) {
    if (d == null || d.angle == null || d.angle === 0) return null;
    const c = markCenter(d);
    if (!c) return null;
    return `rotate(${-d.angle} ${c.cx} ${c.cy})`;
  }

  /** @param {any} sel */
  _geomRect(sel) {
    sel
      .call(putAttr, "x", (/** @type {any} */ d) => d.x)
      .call(putAttr, "y", (/** @type {any} */ d) => d.y)
      .call(putAttr, "width", (/** @type {any} */ d) => d.width)
      .call(putAttr, "height", (/** @type {any} */ d) => Math.max(0, d.height)) // no negative height
      // Corner radius; `ry` defaults to `rx`.
      .call(putAttr, "rx", (/** @type {any} */ d) => (d.rx != null ? d.rx : null))
      .call(putAttr, "ry", (/** @type {any} */ d) =>
        d.ry != null ? d.ry : d.rx != null ? d.rx : null,
      )
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d));
  }

  /** @param {any} sel */
  _geomCircle(sel) {
    sel
      .call(putAttr, "cx", (/** @type {any} */ d) => d.cx)
      .call(putAttr, "cy", (/** @type {any} */ d) => d.cy)
      .call(putAttr, "r", (/** @type {any} */ d) => Math.max(0, d.r != null ? d.r : 5))
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d));
  }

  /** @param {any} sel */
  _geomEllipse(sel) {
    sel
      .call(putAttr, "cx", (/** @type {any} */ d) => d.cx)
      .call(putAttr, "cy", (/** @type {any} */ d) => d.cy)
      .call(putAttr, "rx", (/** @type {any} */ d) => Math.max(0, d.rx != null ? d.rx : 5))
      .call(putAttr, "ry", (/** @type {any} */ d) => Math.max(0, d.ry != null ? d.ry : 5))
      // markCenter reads cx/cy first, so an ellipse rotates about its own centre.
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d));
  }

  /** @param {any} sel */
  _geomLine(sel) {
    sel
      .call(putAttr, "x1", (/** @type {any} */ d) => d.x1)
      .call(putAttr, "x2", (/** @type {any} */ d) => d.x2)
      .call(putAttr, "y1", (/** @type {any} */ d) => d.y1)
      .call(putAttr, "y2", (/** @type {any} */ d) => d.y2)
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d));
  }

  /**
   * @param {any} sel
   * @param {string} [anchorDefault]
   */
  _geomText(sel, anchorDefault = "start") {
    // A stroke on text is a halo behind the glyphs.
    sel.call(putStyle, "paint-order", "stroke");
    sel
      .call(putAttr, "x", (/** @type {any} */ d) => d.x)
      .call(putAttr, "y", (/** @type {any} */ d) => d.y)
      .call(putAttr, "text-anchor",
        (/** @type {any} */ d) => d.textAnchor || anchorDefault,
      )
      // Vertical anchor (`lineAnchor` → dominant-baseline).
      .call(putAttr, "dominant-baseline",
        (/** @type {any} */ d) => d.dominantBaseline || null,
      )
      .call(putAttr, "font-size", (/** @type {any} */ d) =>
        d.fontSize != null ? d.fontSize : this._themeFontSize(),
      )
      .call(putAttr, "font-weight", (/** @type {any} */ d) => (d.fontWeight != null ? d.fontWeight : null))
      // Unset inherits the root svg's theme family.
      .call(putAttr, "font-family", (/** @type {any} */ d) => (d.fontFamily != null ? d.fontFamily : null))
      .call(putAttr, "font-style", (/** @type {any} */ d) => (d.fontStyle != null ? d.fontStyle : null))
      // Math degrees on the node; _angleTransform converts to SVG rotate.
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d));

    // A wrapped label paints `lines` as tspans; `text` stays the whole string.
    sel.each(/** @this {SVGTextElement} */ function (/** @type {any} */ d) {
      const node = d3.select(this);
      const lines = Array.isArray(d.lines) ? d.lines : null;
      if (!lines || lines.length <= 1) {
        const text = lines ? lines[0] || "" : d.text;
        // Setting the text also drops any tspans. Equal text is left alone:
        // writing it makes a new text node, which is laid out again.
        if (this.firstElementChild || this.textContent !== (text == null ? "" : String(text))) node.text(text);
        return;
      }
      const size = d.fontSize != null ? d.fontSize : 12;
      const step = d.lineHeight != null ? d.lineHeight : Math.round(size * 1.35);
      // Block placement follows `lineAnchor` (top / bottom / centred); matches
      // nodeBox in plot/text.js.
      const first = d.lineAnchor === "top" ? 0
        : d.lineAnchor === "bottom" ? -(lines.length - 1) * step
        : (-(lines.length - 1) * step) / 2;
      // Plain text from a one-line frame goes; tspans stay for the join.
      if (!this.firstElementChild) node.text(null);
      node
        .selectAll("tspan")
        .data(lines)
        .join("tspan")
        .call(putAttr, "x", d.x)
        .call(putAttr, "dy", (/** @type {any} */ _l, /** @type {number} */ i) =>
          i === 0 ? first : step,
        )
        .each((/** @type {any} */ l, /** @type {number} */ i, /** @type {any} */ spans) => {
          if (spans[i].textContent !== String(l)) spans[i].textContent = l;
        });
    });
  }

  // -- semantic draws ------------------------------------------------------

  /**
   * Non-interactive background nodes (tiles, axes, grids, legends, basemaps)
   * behind the marks. Image tiles are keyed and lowered to the back; the rest
   * are sorted to scene order.
   * @param {any} bgLayer
   * @param {any[]} nodes the background nodes, in scene order
   */
  _drawBackground(bgLayer, nodes) {
    /** @param {string} t */
    const ofType = (t) =>
      nodes.filter((/** @type {any} */ n) => n.type === t);

    const imgSel = bgLayer
      .selectAll("image")
      .data(ofType("image"), (/** @type {any} */ d) => d.key)
      .join("image")
      .call(putStyle, "pointer-events", "none")
      .call(putAttr, "x", (/** @type {any} */ d) => d.x)
      .call(putAttr, "y", (/** @type {any} */ d) => d.y)
      .call(putAttr, "width", (/** @type {any} */ d) => d.width)
      .call(putAttr, "height", (/** @type {any} */ d) => d.height)
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d))
      .call(putAttr, "preserveAspectRatio", "none")
      .call(putAttr, "href", (/** @type {any} */ d) => d.href)
      .call(putAttr, "opacity", (/** @type {any} */ d) =>
        d.opacity != null ? d.opacity : null,
      );
    imgSel.lower();

    // Legend chips / ramp slices.
    const rectSel = bgLayer
      .selectAll("rect.bg-rect")
      .data(ofType("rect"))
      .join("rect")
      .call(putAttr, "class", "bg-rect")
      .call(putStyle, "pointer-events", "none");
    this._geomRect(rectSel);
    this._applyStyle(rectSel, { fill: "none", stroke: "none", strokeWidth: 1, opacity: 1 });

    // Legend size dots.
    const circleSel = bgLayer
      .selectAll("circle.bg-circle")
      .data(ofType("circle"))
      .join("circle")
      .call(putAttr, "class", "bg-circle")
      .call(putStyle, "pointer-events", "none");
    this._geomCircle(circleSel);
    this._applyStyle(circleSel, { fill: "none", stroke: "none", strokeWidth: 1, opacity: 1 });

    const lineSel = bgLayer
      .selectAll("line")
      .data(ofType("line"))
      .join("line")
      .call(putStyle, "pointer-events", "none");
    this._geomLine(lineSel);
    this._applyStyle(lineSel, {
      stroke: "#6b7280",
      strokeWidth: 1,
      opacity: 1,
    });

    const textSel = bgLayer
      .selectAll("text")
      .data(ofType("text"))
      .join("text")
      .call(putStyle, "pointer-events", "none");
    this._geomText(textSel, "middle");
    this._applyStyle(textSel, { fill: "#374151", opacity: 1 });

    const pathSel = bgLayer
      .selectAll("path.bg-path")
      .data(ofType("path"))
      .join("path")
      .call(putAttr, "class", "bg-path")
      .call(putStyle, "pointer-events", "none")
      .call(putAttr, "d", (/** @type {any} */ d) => {
        if (d.d) return d.d;
        return lineGenerator(d.curve, d.closed)(d.points || []);
      });
    this._applyStyle(pathSel, {
      fill: "none",
      stroke: "black",
      strokeWidth: 1,
      opacity: 1,
    });

    // Joins append by type; restore scene order (images stay at the back).
    this._sceneOrder(bgLayer.selectAll("rect.bg-rect, circle.bg-circle, line, text, path.bg-path"), nodes);
  }

  /**
   * Non-interactive guide regions (shaded bands / outlines), drawn behind marks.
   * @param {any} layer
   * @param {any[]} guideRects
   */
  _drawGuideRegions(layer, guideRects) {
    const rectSel = layer
      .selectAll("rect.guide-region")
      .data(guideRects)
      .join("rect")
      .call(putAttr, "class", "guide-region")
      .call(putStyle, "pointer-events", "none");
    this._geomRect(rectSel);
    this._applyStyle(rectSel, {
      fill: "none",
      stroke: "none",
      strokeWidth: 1,
      opacity: 1,
    });
  }

  /**
   * Non-interactive guide nodes in front of marks, in scene order.
   * @param {any} layer
   * @param {any[]} nodes
   */
  _drawGuideFront(layer, nodes) {
    /** @param {string} t */
    const ofType = (t) =>
      nodes.filter((/** @type {any} */ n) => n.type === t);

    // Boxes above the marks (a tip's background).
    const rectSel = layer
      .selectAll("rect.guide-rect")
      .data(ofType("rect"))
      .join("rect")
      .call(putAttr, "class", "guide-rect")
      .call(putStyle, "pointer-events", "none");
    this._geomRect(rectSel);
    this._applyStyle(rectSel, { fill: "none", stroke: "none", strokeWidth: 1, opacity: 1 });

    const lineSel = layer
      .selectAll("line.guide-line")
      .data(ofType("line"))
      .join("line")
      .call(putAttr, "class", "guide-line")
      .call(putStyle, "pointer-events", "none");
    this._geomLine(lineSel);
    this._applyStyle(lineSel, {
      stroke: "black",
      strokeWidth: 1,
      opacity: 1,
    });

    const circleSel = layer
      .selectAll("circle.guide-circle")
      .data(ofType("circle"))
      .join("circle")
      .call(putAttr, "class", "guide-circle")
      .call(putStyle, "pointer-events", "none");
    this._geomCircle(circleSel);
    this._applyStyle(circleSel, {
      fill: "none",
      stroke: "none",
      strokeWidth: 1,
      opacity: 1,
    });

    const pathSel = layer
      .selectAll("path.guide-path")
      .data(ofType("path"))
      .join("path")
      .call(putAttr, "class", "guide-path")
      .call(putStyle, "pointer-events", "none")
      .call(putAttr, "d", (/** @type {any} */ d) => {
        if (d.d) return d.d;
        return lineGenerator(d.curve, d.closed)(d.points || []);
      });
    this._applyStyle(pathSel, {
      fill: "none",
      stroke: "black",
      strokeWidth: 1,
      opacity: 1,
    });

    const textSel = layer
      .selectAll("text.guide-label")
      .data(ofType("text"))
      .join("text")
      .call(putAttr, "class", "guide-label")
      .call(putStyle, "pointer-events", "none");
    this._geomText(textSel, "start");
    this._applyStyle(textSel, { fill: "black", opacity: 1 });

    // Joins append by type; restore scene order.
    this._sceneOrder(
      layer.selectAll("rect.guide-rect, line.guide-line, circle.guide-circle, path.guide-path, text.guide-label"),
      nodes,
    );
  }

  /**
   * Effect overlays (proximity ring, state outlines), topmost and pointer-transparent.
   * Joins every shape `outlineNodes` can emit; rotation follows the overlay's `angle`.
   * @param {any} layer
   * @param {any[]} nodes
   */
  _drawEffects(layer, nodes) {
    /** @param {string} t */
    const ofType = (t) =>
      nodes.filter((/** @type {any} */ n) => n.type === t);
    const effectPaint = {
      fill: "none",
      stroke: "none",
      strokeWidth: 1,
      opacity: 1,
    };

    const circleSel = layer
      .selectAll("circle.effect")
      .data(ofType("circle"))
      .join("circle")
      .call(putAttr, "class", "effect")
      .call(putStyle, "pointer-events", "none");
    this._geomCircle(circleSel);
    this._applyStyle(circleSel, effectPaint);

    const rectSel = layer
      .selectAll("rect.effect")
      .data(ofType("rect"))
      .join("rect")
      .call(putAttr, "class", "effect")
      .call(putStyle, "pointer-events", "none");
    this._geomRect(rectSel);
    this._applyStyle(rectSel, effectPaint);

    const ellipseSel = layer
      .selectAll("ellipse.effect")
      .data(ofType("ellipse"))
      .join("ellipse")
      .call(putAttr, "class", "effect")
      .call(putStyle, "pointer-events", "none");
    this._geomEllipse(ellipseSel);
    this._applyStyle(ellipseSel, effectPaint);

    const lineSel = layer
      .selectAll("line.effect")
      .data(ofType("line"))
      .join("line")
      .call(putAttr, "class", "effect")
      .call(putStyle, "pointer-events", "none");
    this._geomLine(lineSel);
    this._applyStyle(lineSel, effectPaint);

    const pathSel = layer
      .selectAll("path.effect")
      .data(ofType("path"))
      .join("path")
      .call(putAttr, "class", "effect")
      .call(putStyle, "pointer-events", "none")
      .call(putAttr, "d", (/** @type {any} */ d) =>
        d.d ? d.d : lineGenerator(d.curve, d.closed)(d.points || []),
      );
    this._applyStyle(pathSel, effectPaint);

    // Joins append by type; restore scene order.
    this._sceneOrder(
      layer.selectAll("circle.effect, rect.effect, ellipse.effect, line.effect, path.effect"),
      nodes,
    );
  }

  /**
   * Interactive rects and circles. Only `editable` nodes show a drag cursor;
   * z-order is fixed later by `_orderMarkLayer`.
   * @param {any} layer
   * @param {any[]} markRects
   * @param {any[]} markCircles
   */
  _drawMarks(layer, markRects, markCircles) {
    // Honour `pointerEvents: 'none'` so inert nodes don't swallow plane gestures.
    const rectSel = layer
      .selectAll("rect.mark")
      .data(markRects)
      .join("rect")
      .call(putAttr, "class", "mark")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) => d.pointerEvents || "visible",
      )
      .call((/** @type {any} */ s) => this._wire(s));
    this._geomRect(rectSel);
    this._applyStyle(rectSel, { fill: "black" });
    this._applyEffectStyle(rectSel, "move");

    // A zero-area rect can't be hit, so an editable collapsed bar gets a transparent
    // min-sized hit rect (rectHitBox) with the same drag/click. Keys stay on the bar.
    // On a touch screen the minimum is a finger's target.
    const minGrab = hasTouch() ? Math.max(MIN_GRAB, 2 * this._touchReach) : MIN_GRAB;
    const hitRects = markRects.filter(
      (/** @type {any} */ d) =>
        d.editable &&
        !d.locked &&
        d.pointerEvents !== "none" &&
        ((d.width || 0) < minGrab || (d.height || 0) < minGrab),
    );
    const hitSel = layer
      .selectAll("rect.mark-hit")
      .data(hitRects)
      .join("rect")
      .call(putAttr, "class", "mark-hit")
      .call(putStyle, "pointer-events", "all")
      .call(putStyle, "fill", "transparent")
      .call(putStyle, "cursor", (/** @type {any} */ d) => d.cursor || "move")
      .call(putAttr, "x", (/** @type {any} */ d) => rectHitBox(d, minGrab).x)
      .call(putAttr, "y", (/** @type {any} */ d) => rectHitBox(d, minGrab).y)
      .call(putAttr, "width", (/** @type {any} */ d) => rectHitBox(d, minGrab).w)
      .call(putAttr, "height", (/** @type {any} */ d) => rectHitBox(d, minGrab).h)
      // rectHitBox is unrotated; follow the bar's rotation.
      .call(putAttr, "transform", (/** @type {any} */ d) => this._angleTransform(d))
      .call((/** @type {any} */ s) => this._wire(s, false));
    // Keep the hit rect at the bottom: it is a fallback and must not cover real
    // nodes (e.g. stack boundary handles). Never raise() it.
    hitSel.lower();

    const circleSel = layer
      .selectAll("circle.mark")
      .data(markCircles)
      .join("circle")
      .call(putAttr, "class", "mark")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) => d.pointerEvents || "visible",
      )
      .call((/** @type {any} */ s) => this._wire(s));
    this._geomCircle(circleSel);
    this._applyStyle(circleSel, { fill: "black" });
    this._applyEffectStyle(circleSel, "move");
  }

  /**
   * On a touch screen, an invisible target under each small editable circle,
   * ellipse, line and path, so a finger can take it: a circle at least
   * TOUCH_REACH in radius, or a stroke that wide each side. Rects get theirs in
   * `_drawMarks`. Same shapes as `hitTestTouch` (canvas). Kept beneath the marks.
   * @param {any} layer
   * @param {any[]} nodes
   */
  _drawTouchTargets(layer, nodes) {
    const reach = hasTouch() ? this._touchReach : 0;
    const takes = (/** @type {any} */ d) =>
      reach > 0 && d.editable && !d.locked && d.pointerEvents !== "none";
    const radius = (/** @type {any} */ d) =>
      d.type === "circle"
        ? (d.r != null ? d.r : 5)
        : Math.max(d.rx != null ? d.rx : 5, d.ry != null ? d.ry : 5);
    const dots = nodes.filter((d) =>
      (d.type === "circle" || d.type === "ellipse") && takes(d) && radius(d) < reach);
    const strokes = nodes.filter((d) =>
      (d.type === "line" || (d.type === "path" && (d.d || d.points))) &&
      takes(d) && (d.strokeWidth || 1) / 2 < reach);

    /** @param {any} sel */
    const wire = (sel) => sel
      .call(putAttr, "class", "mark-hit")
      .call(putStyle, "cursor", (/** @type {any} */ d) => d.cursor || "move")
      .call((/** @type {any} */ s) => this._wire(s, false))
      .lower();

    layer.selectAll("circle.mark-hit").data(dots).join("circle")
      .call(putAttr, "cx", (/** @type {any} */ d) => d.cx)
      .call(putAttr, "cy", (/** @type {any} */ d) => d.cy)
      .call(putAttr, "r", reach)
      .call(putStyle, "fill", "transparent")
      .call(putStyle, "pointer-events", "all")
      .call(wire);

    layer.selectAll("line.mark-hit").data(strokes.filter((d) => d.type === "line")).join("line")
      .call((/** @type {any} */ sel) => this._geomLine(sel))
      .call(putStyle, "stroke", "transparent")
      .call(putStyle, "stroke-width", 2 * reach)
      .call(putStyle, "stroke-linecap", "round")
      .call(putStyle, "pointer-events", "stroke")
      .call(wire);

    layer.selectAll("path.mark-hit").data(strokes.filter((d) => d.type === "path")).join("path")
      .call(putAttr, "d", (/** @type {any} */ d) => d.d || lineGenerator(d.curve, d.closed)(d.points || []))
      .call(putStyle, "fill", "none")
      .call(putStyle, "stroke", "transparent")
      .call(putStyle, "stroke-width", 2 * reach)
      .call(putStyle, "stroke-linecap", "round")
      .call(putStyle, "stroke-linejoin", "round")
      .call(putStyle, "pointer-events", "stroke")
      .call(wire);
  }

  /**
   * Interactive ellipses. Same wiring as the circles in `_drawMarks`: hit inside
   * whatever their fill, as the canvas hit test takes them.
   * @param {any} layer
   * @param {any[]} ellipses
   */
  _drawEllipses(layer, ellipses) {
    const sel = layer
      .selectAll("ellipse.mark")
      .data(ellipses)
      .join("ellipse")
      .call(putAttr, "class", "mark")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) => d.pointerEvents || "visible",
      )
      .call((/** @type {any} */ s) => this._wire(s));
    this._geomEllipse(sel);
    this._applyStyle(sel, { fill: "black" });
    this._applyEffectStyle(sel, "move");
  }

  /**
   * Line marks, interactive or not. Only `editable` nodes show a drag cursor.
   * @param {any} layer
   * @param {any[]} lines
   */
  _drawLines(layer, lines) {
    const sel = layer
      .selectAll("line.mark")
      .data(lines)
      .join("line")
      .call(putAttr, "class", "mark")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) => d.pointerEvents || "auto",
      )
      .call((/** @type {any} */ s) => this._wire(s));
    this._geomLine(sel);
    this._applyStyle(sel, { stroke: "black", strokeWidth: 1, opacity: 1 });
    this._applyEffectStyle(sel, "move");
  }

  /**
   * Path marks: points + curve, or an SVG `d` string. Inert unless `editable`.
   * @param {any} layer
   * @param {any[]} paths
   */
  _drawPaths(layer, paths) {
    const sel = layer
      .selectAll("path.mark-line")
      .data(paths)
      .join("path")
      .call(putAttr, "class", "mark-line")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) =>
          d.pointerEvents || (d.editable || d.hoverable ? "auto" : "none"),
      )
      .call(putAttr, "d", (/** @type {any} */ d) => {
        if (d.d) return d.d;
        return lineGenerator(d.curve, d.closed)(d.points || []);
      });
    this._applyStyle(sel, {
      fill: "none",
      stroke: "black",
      strokeWidth: 1,
      opacity: 1,
    });
    this._applyEffectStyle(sel, "pointer");
    this._wire(sel);
  }

  /**
   * Text marks. Same wiring as _drawMarks; dblclick may open _editText.
   * @param {any} layer
   * @param {any[]} texts
   */
  _drawTextMarks(layer, texts) {
    const sel = layer
      .selectAll("text.mark")
      .data(texts)
      .join("text")
      .call(putAttr, "class", "mark")
      .call(putStyle, "pointer-events",
        (/** @type {any} */ d) => d.pointerEvents || "auto",
      )
      .call((/** @type {any} */ s) => this._wire(s));
    this._geomText(sel, "middle");
    this._applyStyle(sel, { fill: "black", opacity: 1 });
    this._applyEffectStyle(sel, "move");
  }

  /**
   * The text nodes drawn for `d`, which the editor covers while it is open: a
   * text node itself, else the inert label of the same row in its mark or
   * glyph (a sticker's text over its box, a link's label).
   * @param {any} d
   * @returns {any} a d3 selection of `<text>` elements
   */
  _labelsOf(d) {
    const g = this._sceneG;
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
   * @param {any} event
   * @param {any} d the node
   */
  _editText(event, d) {
    if (!d || !d.editText) return;
    const g = this._sceneG;
    const onEvent = this._emit;
    if (!g || !this._onEvent) return;

    // Only one editor at a time.
    if (this._editor) this._editor.close();
    g.selectAll("foreignObject.text-editor").remove();

    const theme = this._theme || {};
    const accent = theme.accent || "#2563eb";
    const svgNode = /** @type {any} */ (g.node()).ownerSVGElement;
    const label = this._labelsOf(d);
    // The typography comes from the text being replaced.
    const t = label.size() ? label.datum() : d.type === "text" ? d : {};
    const size = +(t.fontSize != null ? t.fontSize : d.fontSize != null ? d.fontSize : this._themeFontSize()) || 12;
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
    const span = this._sceneSpan;
    const inside = (/** @type {number} */ x, /** @type {number} */ w) =>
      !span || d.angle ? x : Math.max(span.x0 + RING, Math.min(x, span.x1 - w - RING));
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
      .attr("transform", d.type === "path" ? null : this._angleTransform(d));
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
        field.style.top = Math.max(-room, Math.min(room, shift)) + "px";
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
        hidden = this._labelsOf(d).style("visibility", "hidden");
      },
      close: () => {
        hidden.style("visibility", null);
        fo.remove();
        if (this._editor === editor) this._editor = null;
      },
    };
    this._editor = editor;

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

}
