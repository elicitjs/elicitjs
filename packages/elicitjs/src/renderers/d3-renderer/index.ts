// The SVG renderer. Its gestures (gestures.ts) and <defs> (defs.ts) are in
// sibling files; the inline text editor (../editor.ts) is shared with the canvas.
import * as d3 from "d3";
import { DEFAULT_EFFECTS, ELEMENT_EFFECT_PROPS, focusNodes } from "../../core/effects.ts";
import { markCenter } from "../../edit/shared.ts";
import { rectHitBox, MIN_GRAB, HIT_TOLERANCE, PORT_MOUSE_REACH } from "../../edit/pick.ts";
import { lineGenerator, STYLE_FIELDS, partitionScene, hasTouch, warnUndrawn, LAYER_PAINT } from "../shared.ts";
import { putAttr, putStyle, putPath, joinNodes, sceneOrder, writeAttr, writeStyle } from "./dom.ts";
import { SvgGestures } from "./gestures.ts";
import { SvgDefs } from "./defs.ts";
import { TextEditor } from "../editor.ts";
import type { ClipRect, FeatureNode, RenderContext, RendererSupports, Theme } from '../../types.ts';
import type { EditorHost } from '../editor.ts';
import type { Drawn } from "./dom.ts";

// camelCase effect property -> CSS property name. Effects are CSS properties,
// not SVG attributes, so removing one restores the mark's own paint.
const cssProp = (k: string) =>
  k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());

// The effect properties but `cursor`, with their CSS names.
const EFFECT_CSS: [string, string][] = ELEMENT_EFFECT_PROPS.filter((k) => k !== "cursor").map((k) => [k, cssProp(k)]);

const { background: BG, marks: MARKS, guide: GUIDE, effect: EFFECT } = LAYER_PAINT;

/** A path node's `d`: its own, else its points through its curve. */
const pathD = (d: FeatureNode) => d.d || lineGenerator(d.curve, d.closed)(d.points || []);

/**
 * The joins of an inert layer, in join order: `[node type, class]`, where a
 * null class selects by tag alone. `all` selects every element they make.
 */
function inertJoins(list: [string, string | null][]) {
  const rows: [string, string | null, string][] = list.map(([type, cls]) => [type, cls, cls ? `${type}.${cls}` : type]);
  return { rows, all: rows.map((r) => r[2]).join(", ") };
}
const BG_JOINS = inertJoins([["rect", "bg-rect"], ["circle", "bg-circle"], ["line", null], ["text", null], ["path", "bg-path"]]);
const REGION_JOINS = inertJoins([["rect", "guide-region"]]);
const GUIDE_JOINS = inertJoins([["rect", "guide-rect"], ["line", "guide-line"], ["circle", "guide-circle"], ["path", "guide-path"], ["text", "guide-label"]]);
// Every shape `outlineNodes` can emit.
const EFFECT_JOINS = inertJoins(["circle", "rect", "ellipse", "line", "path"].map((t) => [t, "effect"]));

// The mark joins by node type: the class, `pointer-events` (the node's own,
// else this default) and the cursor an editable node shows. Rects, circles and
// ellipses are hit inside whatever their fill, as the canvas hit test takes
// them; a path is inert unless it is editable or hoverable.
const eventsOr = (fallback: string) => (d: FeatureNode) => d.pointerEvents || fallback;
const VISIBLE = eventsOr("visible");
const AUTO = eventsOr("auto");
const MARK_JOINS: Record<string, { selector: string, cls: string, events: (d: FeatureNode) => string, cursor: string }> = {
  path: { selector: "path.mark-line", cls: "mark-line", events: (d) => d.pointerEvents || (d.editable || d.hoverable ? "auto" : "none"), cursor: "pointer" },
  rect: { selector: "rect.mark", cls: "mark", events: VISIBLE, cursor: "move" },
  circle: { selector: "circle.mark", cls: "mark", events: VISIBLE, cursor: "move" },
  ellipse: { selector: "ellipse.mark", cls: "mark", events: VISIBLE, cursor: "move" },
  line: { selector: "line.mark", cls: "mark", events: AUTO, cursor: "move" },
  text: { selector: "text.mark", cls: "mark", events: AUTO, cursor: "move" },
};

/** The groups a scene is drawn into, bottom to top. */
type LayerName = 'bg' | 'guideBack' | 'marks' | 'chrome' | 'guideFront' | 'effects' | 'top' | 'topChrome' | 'editor';

export class D3Renderer extends SvgGestures {
    declare STYLE_ATTRS: [string, string][];
    declare _defs: SvgDefs;
    declare _editor: TextEditor;
    declare _host: HTMLElement | null;
    declare _focused: any;
    declare _focusVisible: boolean;
    declare _forcedColors: MediaQueryList | undefined;
    declare _focusEffect: any;
    declare _refreshFocus: () => void;
    declare _layersFor: Element | null;
    declare _layersCache: Record<LayerName, Drawn> | null;
    declare _subLayers: Map<Element, Map<string, Drawn>>;
    declare _sceneSpan: { x0: number; x1: number; } | undefined;
    declare _theme: Theme | null | undefined;
    declare _clipUrl: string | null | undefined;

  constructor() {
    super();
    // node field -> SVG attribute, read by `_applyStyle`.
    // From STYLE_FIELDS in renderers/shared.ts.
    this.STYLE_ATTRS = STYLE_FIELDS.map(({ field, svgAttr }) => [field, svgAttr]);
    this._defs = new SvgDefs(() => (this._sceneG ? d3.select(this._sceneG.node().ownerSVGElement) : null));
    this._editor = new TextEditor(this._editorHost());
    /** the chart's container, which a press closing the editor must stay out of */
    this._host = null;
    /** The focused SVG element. Its bound scene node changes on every draw. */
    this._focused = null;
    this._focusVisible = false;
    this._forcedColors = undefined;
    this._focusEffect = null;
    this._refreshFocus = () => this._drawFocus(this._focused, this._focusVisible);
    // Cached layer selections keyed by scene group element, avoiding ~25 querySelectors per frame.
    this._layersFor = null;
    this._layersCache = null;
    this._subLayers = new Map();
  }

  /**
   * Focusable nodes, the inline editor, CSS filters, and drawing past its own
   * edge. SVG has no pixels to run a shader look over.
   */
  get supports(): RendererSupports {
    return { keyboard: true, textEditor: true, filter: true, overflow: true, shaders: false };
  }

  /**
   * Release what outlives a frame: every listener, on the window and on the
   * drawn nodes. The last frame stays in the container, inert.
   */
  destroy() {
    // First, so nothing below (an editor's blur, a late frame) reaches the engine.
    this._onEvent = null;
    // An open editor goes without a commit.
    this._editor.dispose();
    const g = this._sceneG;
    this._drawFocus(null);
    if (this._host) d3.select(this._host).on(".keyboardFocus", null);
    this._unbindGestures(g);
  }

  _editText(event: MouseEvent, d: FeatureNode) {
    if (this._onEvent) this._editor.open(event, d);
  }

  /**
   * What the text editor needs of this renderer: it lives in a `<foreignObject>`
   * in the topmost layer, over a `<text>` it hides.
   */
  _editorHost(): EditorHost {
    /** the `<text>` elements hidden under the open editor */
    let hidden: Drawn | null = null;
    const drawnAs = (labels: FeatureNode[]): Drawn => this._sceneG!.selectAll("text").filter((n: any) => labels.includes(n));
    return {
      container: () => (this._sceneG ? this._host : null),
      theme: () => this._theme,
      fontSize: () => this._themeFontSize(),
      span: () => this._sceneSpan || null,
      nodes: () => (this._drawn ? this._drawn.children : []),
      hide: (labels) => {
        if (hidden) hidden.style("visibility", null);
        hidden = labels.length ? drawnAs(labels).style("visibility", "hidden") : null;
      },
      type: (label) => {
        if (typeof getComputedStyle !== "function") return {};
        const el = label ? drawnAs([label]).node() : null;
        if (el) return getComputedStyle(el);
        return { fontFamily: getComputedStyle(this._sceneG!.node().ownerSVGElement).fontFamily };
      },
      mount: () => {
        const fo = this._sceneG!.select(":scope > g.editor-layer").append("foreignObject").attr("class", "text-editor");
        return {
          element: fo.node()!,
          root: fo.append<HTMLElement>("xhtml:div").node()!,
          place: (box, turn) => fo
            .attr("x", box.x).attr("y", box.y).attr("width", box.width).attr("height", box.height)
            .attr("transform", turn ? `rotate(${-turn.angle} ${turn.cx} ${turn.cy})` : null),
          remove: () => fo.remove(),
        };
      },
      emit: this._emit,
    };
  }

  /** The theme's default text size (fallback for a text node with no fontSize). */
  _themeFontSize() {
    return (this._theme && this._theme.font && this._theme.font.size) || 10;
  }

  render(context: RenderContext) {
    const {
      container,
      scene,
      width,
      height,
      margins,
      planeOnTop = false,
      planeCursor = null,
      planeGated = false,
      responsive = "fixed",
      overflow = "hidden",
      focusOutline = true,
    } = context;
    const effects = context.effects || DEFAULT_EFFECTS;

    const innerWidth = width - margins.left - margins.right;
    const innerHeight = height - margins.top - margins.bottom;

    const { svg, g, plane } = this._ensureScene(container, {
      width,
      height,
      margins,
      innerWidth,
      innerHeight,
      responsive,
      overflow,
      clip: context.clip || null,
    });

    // A focus listener on an SVG group gives the group its own Tab stop in Chromium.
    if (this._host !== container) {
      if (this._host) d3.select(this._host).on(".keyboardFocus", null);
      d3.select(container).on("focusin.keyboardFocus", (e: FocusEvent) => this._drawFocus(e.target as Element))
        .on("focusout.keyboardFocus", () => this._drawFocus(null))
        .on("keydown.keyboardFocus", () => this._drawFocus(this._focused))
        // Pressing the already focused mark can leave :focus-visible set.
        .on("pointerdown.keyboardFocus", () => this._drawFocus(this._focused, false), true);
    }
    // Stashed for _editText, which runs outside this closure.
    this._sceneG = g;
    // Read between frames: by a hover-only node's pointermove, for the cursor a
    // press there reaches, and by the text editor.
    this._drawn = { children: scene.children, clip: context.clip || null, planeCursor };
    // The svg's own width in scene pixels: the editor stays inside it.
    this._sceneSpan = { x0: -margins.left, x1: width - margins.left };
    this._onEvent = context.onEvent;
    this._host = container;
    const onEvent = this._emit;
    // The theme's font family goes on the root svg; null keeps the host page's font.
    this._theme = context.theme || null;
    const themeFont = this._theme && this._theme.font;
    const svgEl = svg.node();
    if (svgEl) {
      writeStyle(svgEl, "font-family", (themeFont && themeFont.family) || null);
      // The chart backdrop, margins included (null => transparent).
      writeStyle(svgEl, "background", (this._theme && this._theme.background) || null);
    }

    const pointer = (event: Event) => d3.pointer(event, g.node());

    this._bindPlaneGestures(plane, pointer, onEvent, planeOnTop, planeGated);
    this._bindPointerTracking(svg, pointer, onEvent, !!context.tracksPointer);
    this._bindWheel(svg, pointer, onEvent, !!context.hasWheel);
    this._bindTouch(svg);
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
    this._focusEffect = effects.hovered;
    this._focusOutline = focusOutline;

    // Role layers are fixed; within the mark layer, scene order is z-order.
    const parts = partitionScene(scene.children, { clip: !!context.clip });
    warnUndrawn(parts);
    const { background, guideRegions, guideRegionsChrome, marks, chrome, guideFront, guideFrontChrome, effects: effectNodes, effectsChrome, top, topChrome } = parts;

    const layers = this._sceneLayers(g);
    // Picture fills claim pattern slots as they are styled; written after the draw.
    this._defs.imageFills = [];

    this._drawBackground(layers.bg, background);

    // Guides: clipped with the marks, and `unclipped` ones above them, free of it.
    this._drawInert(this._subLayer(layers.guideBack, "guides-data"), guideRegions, REGION_JOINS, GUIDE);
    this._drawInert(this._subLayer(layers.guideBack, "guides-chrome"), guideRegionsChrome, REGION_JOINS, GUIDE);

    this._drawMarkLayer(layers.marks, marks);
    // Unclipped chrome (axis handles, interactive legends); empty without `clip`.
    this._drawMarkLayer(layers.chrome, chrome);

    // Rules / constraint ticks / guide labels — in front of marks.
    this._drawInert(this._subLayer(layers.guideFront, "guides-data"), guideFront, GUIDE_JOINS, GUIDE);
    this._drawInert(this._subLayer(layers.guideFront, "guides-chrome"), guideFrontChrome, GUIDE_JOINS, GUIDE);

    // Effect overlays: clipped data effects and unclipped chrome effects, as two
    // groups in the one topmost effects layer.
    this._drawInert(this._subLayer(layers.effects, "effects-data"), effectNodes, EFFECT_JOINS, EFFECT);
    this._drawInert(this._subLayer(layers.effects, "effects-chrome"), effectsChrome, EFFECT_JOINS, EFFECT);
    // Above the overlays: what sits on a node's outline (ports, a link's end handles).
    this._drawMarkLayer(layers.top, top);
    this._drawMarkLayer(layers.topChrome, topChrome);
    this._defs.writeImageFills();

    // Plane-on-top (proximity) mode: the plane sits above the marks and owns
    // pointer events inside the plot; unclipped chrome in the margins (legend
    // swatches, axis handles) stays interactive outside the plane.
    if (planeOnTop) {
      g.selectAll(".mark, .mark-hit")
        .filter((d: any) => !(d && d.unclipped))
        .call(putStyle, "pointer-events", "none");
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
      // Plane-on-top moved the effects above the top layer: put them back beneath it.
      const effectsNode = layers.effects.node();
      const topNode = layers.top.node();
      if (parent && topNode && topNode.previousElementSibling !== effectsNode) parent.insertBefore(effectsNode, topNode);
      // Empty space shows what a click there does (create → crosshair).
      plane.style("cursor", (planeCursor || null)!);
    }
    // A frame drawn while the editor is open repaints the text it covers, and
    // may resize the box it types in (a draft).
    this._editor.refresh();
    if (this._focused) this._refreshFocus();
    if (this._markDragLive) this._showHeld();
  }

  /**
   * Trace the actual keyboard target using the resolved hover outline. Focus is
   * local to the DOM: it never publishes hover, mutes neighbours or changes selection.
   * Keep the browser fallback for keyboard focus only. Chromium outlines
   * pointer-focused SVG paths even when they don't match :focus-visible.
   */
  _drawFocus(el: any, visible: boolean = el?.matches(":focus-visible")) {
    const previous = this._focused;
    if (!this._focusOutline || !el?.__data__?.focusable || !this._sceneG!.node().contains(el)) el = null;
    if (!previous && !el) return;
    if (previous !== el) {
      if (previous) writeStyle(previous, "outline", this._focusOutline ? null : "none");
      this._forcedColors?.removeEventListener?.("change", this._refreshFocus);
      this._forcedColors = el?.ownerDocument.defaultView?.matchMedia?.("(forced-colors: active)");
      this._forcedColors?.addEventListener?.("change", this._refreshFocus);
    }
    this._focused = el;
    this._focusVisible = !!el && visible;
    const layer = this._subLayer(this._sceneG!.select("g.effects-layer"), "effects-focus");
    const trace = this._focusVisible && !this._forcedColors?.matches
      ? focusNodes(el.__data__, this._focusEffect)
      : [];
    this._drawInert(layer, trace, EFFECT_JOINS, EFFECT);
    if (el) writeStyle(el, "outline", this._focusVisible && !trace.length ? null : "none");
  }

  // -- setup ---------------------------------------------------------------

  /** Create (once) and size the svg, scene group and interaction plane. */
  _ensureScene(
    container: HTMLElement,
    {
      width,
      height,
      margins,
      innerWidth,
      innerHeight,
      responsive = "fixed",
      overflow = "hidden",
      clip = null,
    }: { width: number, height: number, margins: { top: number, right: number, bottom: number, left: number }, innerWidth: number, innerHeight: number, responsive?: string, overflow?: string, clip?: ClipRect | null },
  ): { svg: Drawn, g: Drawn, plane: Drawn } {
    let svg: Drawn = d3.select(container).select("svg");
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
    // `clip` confines the marks, guides and effects (not chrome) to its rect:
    // applied to the mark layer, guides and data effects; chrome stays unclipped.
    this._clipUrl = this._defs.clipUrl(svg, clip);

    const g = svg
      .select(".scene-container")
      .call(putAttr, "transform", `translate(${margins.left},${margins.top})`);
    g.select("rect.plane")
      .call(putAttr, "width", innerWidth)
      .call(putAttr, "height", innerHeight);
    const layers = this._sceneLayers(g);
    layers.marks.call(putAttr, "clip-path", this._clipUrl);
    layers.top.call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.guideBack, "guides-data").call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.guideFront, "guides-data").call(putAttr, "clip-path", this._clipUrl);
    this._subLayer(layers.effects, "effects-data").call(putAttr, "clip-path", this._clipUrl);
    return { svg, g, plane: g.select("rect.plane") };
  }

  /**
   * Role-layer groups, in paint order:
   * plane → bg → guide-back → marks → chrome → guide-front → effects → top → top-chrome → editor.
   * Reorders only when a group is created; re-appending would blur a focused mark.
   * @param g scene container
   */
  _sceneLayers(g: Drawn): Record<LayerName, Drawn> {
    const gNode = g.node();
    if (this._layersFor === gNode && this._layersCache) return this._layersCache;
    const hadMarkLayer = !g.select("g.mark-layer").empty();
    const created: string[] = [];
    const ensure = (cls: string) => {
      let layer: Drawn = g.select(`g.${cls}`);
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
    // Marks that sit on a node's outline, above the effect overlays.
    const top = ensure("top-layer");
    const topChrome = ensure("top-chrome-layer");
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
      const root = gNode as SVGGElement;
      const plane = g.select("rect.plane").node();
      for (const el of [
        plane,
        bg.node(),
        guideBack.node(),
        marks.node(),
        chrome.node(),
        guideFront.node(),
        effects.node(),
        top.node(),
        topChrome.node(),
        editor.node(),
      ]) {
        if (el) root.appendChild(el as Node);
      }
    }
    const layers = { bg, guideBack, marks, chrome, guideFront, effects, top, topChrome, editor };
    this._layersFor = gNode;
    this._layersCache = layers;
    return layers;
  }

  /** A named child group of a layer, created once (in call order) and reused. */
  _subLayer(layer: Drawn, cls: string): Drawn {
    const parent = layer.node();
    let map = this._subLayers.get(parent);
    if (map) {
      const cached = map.get(cls);
      if (cached && cached.node()?.parentNode === parent) return cached;
    } else {
      map = new Map();
      this._subLayers.set(parent, map);
    }
    let sub: Drawn = layer.select(`:scope > g.${cls}`);
    if (sub.empty()) sub = layer.append("g").attr("class", cls);
    map.set(cls, sub);
    return sub;
  }

  /**
   * Reorder mark-layer children to scene order. Restores focus if the sort
   * moved the active element.
   */
  _orderMarkLayer(markLayer: Drawn, marks: FeatureNode[]) {
    const drawn = markLayer.selectAll(".mark, path.mark-line, .effect").nodes();
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (
      sceneOrder(drawn, marks) &&
      active &&
      markLayer.node().contains(active) &&
      typeof ((active as any).focus) === "function"
    ) {
      (active as HTMLElement).focus();
    }
  }

  // -- style + geometry primitives -----------------------------------------

  /** Apply STYLE_ATTRS to a selection: node value, else `defaults[field]`, else none. */
  _applyStyle(sel: Drawn, defaults: Record<string, any> = {}): any {
    const styleAttrs = this.STYLE_ATTRS;
    const nAttrs = styleAttrs.length;
    const defs = this._defs;
    sel.each((d: FeatureNode, i: number, nodes: any) => {
      const el = nodes[i];
      for (let k = 0; k < nAttrs; k++) {
        const pair = styleAttrs[k];
        const field = pair[0];
        const v = d[field] != null ? d[field] : (field in defaults ? defaults[field] : null);
        writeAttr(el, pair[1], v);
      }
      if (d.fillGradient) writeAttr(el, "fill", `url(#${defs.gradientId(d.fillGradient)})`);
      if (d.fillImage) writeAttr(el, "fill", defs.imageFill(d));
      writeAttr(el, "data-ghost", d.ghost ? "" : null);
      writeAttr(el, "data-hit", d.hit ? "" : null);
      writeAttr(el, "data-channel", d.channel != null ? d.channel : null);
    });
    return sel;
  }

  /**
   * Apply `node.effectStyle` as CSS properties, after `_applyStyle`. Properties
   * override the paint attributes; a null value removes the property. `cursor`
   * falls back to the mark's own.
   * @param cursorDefault the join's own cursor for an editable node
   */
  _applyEffectStyle(sel: Drawn, cursorDefault: string = "move"): any {
    sel.each((d: FeatureNode, i: number, nodes: any) => {
      const el = nodes[i];
      const fx = d.effectStyle || null;
      // Most nodes are in no state: nothing to write, and nothing left to
      // remove unless the last frame wrote some (`__fx`). Only this method
      // writes these properties on a mark.
      if (fx || el.__fx) {
        for (const [key, prop] of EFFECT_CSS) {
          writeStyle(el, prop, fx && fx[key] != null ? fx[key] : null);
        }
        el.__fx = !!fx;
      }
      const cur = fx && fx.cursor != null
        ? fx.cursor
        : d.editable
          ? (d.cursor || cursorDefault)
          : ((d.hoverable && el.__beneath) || "default");
      writeStyle(el, "cursor", cur);
    });
    return sel;
  }

  /**
   * SVG rotate for a node's math-degree `angle` (CCW), negated for SVG's
   * clockwise rotate. Pivots on markCenter.
   */
  _angleTransform(d: FeatureNode): string | null {
    if (d == null || d.angle == null || d.angle === 0) return null;
    const c = markCenter(d);
    if (!c) return null;
    return `rotate(${-d.angle} ${c.cx} ${c.cy})`;
  }

  _geomRect(sel: Drawn) {
    sel.each((d: any, i: number, nodes: any) => {
      const el = nodes[i];
      writeAttr(el, "x", d.x);
      writeAttr(el, "y", d.y);
      writeAttr(el, "width", d.width);
      writeAttr(el, "height", Math.max(0, d.height));
      writeAttr(el, "rx", d.rx != null ? d.rx : null);
      writeAttr(el, "ry", d.ry != null ? d.ry : d.rx != null ? d.rx : null);
      writeAttr(el, "transform", this._angleTransform(d));
    });
  }

  _geomCircle(sel: Drawn) {
    sel.each((d: FeatureNode, i: number, nodes: any) => {
      const el = nodes[i];
      writeAttr(el, "cx", d.cx);
      writeAttr(el, "cy", d.cy);
      writeAttr(el, "r", Math.max(0, d.r != null ? d.r : 5));
      writeAttr(el, "transform", this._angleTransform(d));
    });
  }

  _geomEllipse(sel: Drawn) {
    sel.each((d: FeatureNode, i: number, nodes: any) => {
      const el = nodes[i];
      writeAttr(el, "cx", d.cx);
      writeAttr(el, "cy", d.cy);
      writeAttr(el, "rx", Math.max(0, d.rx != null ? d.rx : 5));
      writeAttr(el, "ry", Math.max(0, d.ry != null ? d.ry : 5));
      writeAttr(el, "transform", this._angleTransform(d));
    });
  }

  _geomLine(sel: Drawn) {
    sel.each((d: FeatureNode, i: number, nodes: any) => {
      const el = nodes[i];
      writeAttr(el, "x1", d.x1);
      writeAttr(el, "x2", d.x2);
      writeAttr(el, "y1", d.y1);
      writeAttr(el, "y2", d.y2);
      writeAttr(el, "transform", this._angleTransform(d));
    });
  }

  _geomText(sel: Drawn, anchorDefault: string = "start") {
    // A stroke on text is a halo behind the glyphs.
    sel.call(putStyle, "paint-order", "stroke");
    sel
      .call(putAttr, "x", (d: FeatureNode) => d.x)
      .call(putAttr, "y", (d: FeatureNode) => d.y)
      .call(putAttr, "text-anchor",
        (d: FeatureNode) => d.textAnchor || anchorDefault,
      )
      // Vertical anchor (`lineAnchor` → dominant-baseline).
      .call(putAttr, "dominant-baseline",
        (d: FeatureNode) => d.dominantBaseline || null,
      )
      .call(putAttr, "font-size", (d: FeatureNode) =>
        d.fontSize != null ? d.fontSize : this._themeFontSize(),
      )
      .call(putAttr, "font-weight", (d: FeatureNode) => (d.fontWeight != null ? d.fontWeight : null))
      // Unset inherits the root svg's theme family.
      .call(putAttr, "font-family", (d: FeatureNode) => (d.fontFamily != null ? d.fontFamily : null))
      .call(putAttr, "font-style", (d: FeatureNode) => (d.fontStyle != null ? d.fontStyle : null))
      // Math degrees on the node; _angleTransform converts to SVG rotate.
      .call(putAttr, "transform", (d: FeatureNode) => this._angleTransform(d));

    // A wrapped label paints `lines` as tspans; `text` stays the whole string.
    sel.each(function (this: SVGTextElement, d: any) {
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
      // nodeBox in plot/text.ts.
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
        .call(putAttr, "dy", (_l: any, i: number) =>
          i === 0 ? first : step,
        )
        .each((l: any, i: number, spans: any) => {
          if (spans[i].textContent !== String(l)) spans[i].textContent = l;
        });
    });
  }

  /**
   * Write a join's geometry by its node type.
   * @param paint the type's LAYER_PAINT row
   */
  _geom(sel: Drawn, type: string, paint: Record<string, any>) {
    switch (type) {
      case "rect": this._geomRect(sel); break;
      case "circle": this._geomCircle(sel); break;
      case "ellipse": this._geomEllipse(sel); break;
      case "line": this._geomLine(sel); break;
      case "text": this._geomText(sel, paint.textAnchor); break;
      case "path": putPath(sel, pathD); break;
    }
  }

  // -- semantic draws ------------------------------------------------------

  /**
   * Non-interactive background nodes (tiles, axes, grids, legends, basemaps)
   * behind the marks. Image tiles are keyed and lowered to the back; the rest
   * are sorted to scene order.
   * @param nodes the background nodes, in scene order
   */
  _drawBackground(bgLayer: Drawn, nodes: FeatureNode[]) {
    const imgSel = bgLayer
      .selectAll("image")
      .data(nodes.filter((n: FeatureNode) => n.type === "image"), (d: any) => d.key)
      .join("image")
      .call(putStyle, "pointer-events", "none")
      .call(putAttr, "x", (d: FeatureNode) => d.x)
      .call(putAttr, "y", (d: FeatureNode) => d.y)
      .call(putAttr, "width", (d: FeatureNode) => d.width)
      .call(putAttr, "height", (d: FeatureNode) => d.height)
      .call(putAttr, "transform", (d: FeatureNode) => this._angleTransform(d))
      .call(putAttr, "preserveAspectRatio", "none")
      .call(putAttr, "href", (d: FeatureNode) => d.href)
      .call(putAttr, "opacity", (d: FeatureNode) =>
        d.opacity != null ? d.opacity : null,
      );
    imgSel.lower();
    // Legend chips and ramp slices, size dots, axes, labels, basemap paths.
    this._drawInert(bgLayer, nodes, BG_JOINS, BG);
  }

  /**
   * Draw a layer's non-interactive nodes: one join per `[type, class]` row,
   * then the elements sorted to scene order.
   * @param nodes the layer's nodes, in scene order
   * @param paint the layer's LAYER_PAINT row
   */
  _drawInert(
      layer: Drawn,
      nodes: FeatureNode[],
      joins: ReturnType<typeof inertJoins>,
      paint: Record<string, Record<string, any>>,
  ) {
    // Nothing to draw and nothing drawn: skip the joins.
    if (!nodes.length && !layer.node().firstChild) return;
    for (const [type, cls, selector] of joins.rows) {
      const own = nodes.filter((n: FeatureNode) => n.type === type);
      const sel = joinNodes(layer, selector, type, own);
      if (!own.length) continue;
      if (cls) sel.call(putAttr, "class", cls);
      sel.call(putStyle, "pointer-events", "none");
      this._geom(sel, type, paint[type]);
      this._applyStyle(sel, paint[type]);
    }
    // Joins append by type; restore scene order. One join is in order already.
    if (joins.rows.length > 1) sceneOrder(layer.selectAll(joins.all).nodes(), nodes);
  }

  /**
   * The mark layer, or the unclipped chrome: one join for each node type, the
   * hit and touch targets beneath, then the elements in scene order.
   * @param nodes the layer's nodes, in scene order
   */
  _drawMarkLayer(layer: Drawn, nodes: FeatureNode[]) {
    // Nothing to draw and nothing drawn: skip the joins (the chrome and top layers are mostly empty).
    if (!nodes.length && !layer.node().firstChild) return;
    // A glyph part's outline (`inPlace`) is drawn here too, in its own join so
    // the marks keep their elements.
    const outlines = nodes.filter((n: FeatureNode) => n.effect);
    const own = outlines.length ? nodes.filter((n: FeatureNode) => !n.effect) : nodes;
    const byType: Record<string, any[]> = { path: [], rect: [], circle: [], ellipse: [], line: [], text: [] };
    for (const n of own) if (byType[n.type]) byType[n.type].push(n);
    this._drawMarkJoin(layer, "path", byType.path);
    this._drawMarkJoin(layer, "rect", byType.rect);
    this._drawHitRects(layer, byType.rect);
    this._drawMarkJoin(layer, "circle", byType.circle);
    this._drawMarkJoin(layer, "ellipse", byType.ellipse);
    this._drawMarkJoin(layer, "line", byType.line);
    this._drawMarkJoin(layer, "text", byType.text);
    this._drawTouchTargets(layer, own);
    if (outlines.length || !layer.select(".effect").empty()) this._drawInert(layer, outlines, EFFECT_JOINS, EFFECT);
    this._orderMarkLayer(layer, nodes);
  }

  /**
   * One join of mark nodes, interactive or not (`MARK_JOINS`). Only `editable`
   * nodes show a drag cursor; z-order is fixed later by `_orderMarkLayer`.
   */
  _drawMarkJoin(layer: Drawn, type: string, nodes: FeatureNode[]) {
    const { selector, cls, events, cursor } = MARK_JOINS[type];
    const paint = MARKS[type];
    const sel = joinNodes(layer, selector, type, nodes);
    if (!nodes.length) return;
    sel
      .call(putAttr, "class", cls)
      .call(putStyle, "pointer-events", events);
    this._wire(sel);
    this._geom(sel, type, paint);
    this._applyStyle(sel, paint);
    this._applyEffectStyle(sel, cursor);
  }

  /**
   * A zero-area rect can't be hit, so an editable collapsed bar gets a transparent
   * min-sized hit rect (rectHitBox) with the same drag/click. Keys stay on the bar.
   * On a touch screen the minimum is a finger's target.
   */
  _drawHitRects(layer: Drawn, markRects: FeatureNode[]) {
    const minGrab = hasTouch() ? Math.max(MIN_GRAB, 2 * this._touchReach) : MIN_GRAB;
    const hitRects = markRects.filter(
      (d: FeatureNode) =>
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
      .call(putStyle, "cursor", (d: FeatureNode) => d.cursor || "move")
      .call(putAttr, "x", (d: FeatureNode) => rectHitBox(d, minGrab).x)
      .call(putAttr, "y", (d: FeatureNode) => rectHitBox(d, minGrab).y)
      .call(putAttr, "width", (d: FeatureNode) => rectHitBox(d, minGrab).w)
      .call(putAttr, "height", (d: FeatureNode) => rectHitBox(d, minGrab).h)
      // rectHitBox is unrotated; follow the bar's rotation.
      .call(putAttr, "transform", (d: FeatureNode) => this._angleTransform(d))
      .call((s: Drawn) => this._wire(s, false));
    // Keep the hit rect at the bottom: it is a fallback and must not cover real
    // nodes (e.g. stack boundary handles). Never raise() it.
    hitSel.lower();
  }

  /**
   * Invisible targets beneath the marks, for what is too small to point at:
   * - a thin line or path answers `HIT_TOLERANCE` px either side, as the canvas
   *   hit test does;
   * - a visible port, `PORT_MOUSE_REACH` screen px around, so it stays clickable
   *   when the chart is scaled down;
   * - on a touch screen, each small editable circle, ellipse, line and path,
   *   `TOUCH_REACH` around, so a finger can take it.
   */
  _drawTouchTargets(layer: Drawn, nodes: FeatureNode[]) {
    const touchReach = hasTouch() ? this._touchReach : 0;
    const active = (d: FeatureNode) => d.editable && !d.locked && d.pointerEvents !== "none";
    const hasVisiblePort = nodes.some((d) => d.portRole && active(d));
    const portReach = hasVisiblePort ? PORT_MOUSE_REACH / Math.min(1, this._measureScale()) : 0;
    const radius = (d: FeatureNode) =>
      d.type === "circle"
        ? (d.r != null ? d.r : 5)
        : Math.max(d.rx != null ? d.rx : 5, d.ry != null ? d.ry : 5);
    const dotReach = (d: FeatureNode) => (d.portRole ? Math.max(touchReach, portReach) : touchReach);
    const dots = (touchReach > 0 || portReach > 0)
      ? nodes.filter((d) => (d.type === "circle" || d.type === "ellipse") && active(d) && radius(d) < dotReach(d))
      : [];
    // A row with a wide `hit` line of its own (a link) needs no target under its thin one.
    const rowOf = (d: FeatureNode) => `${d.featureId}:${d.index}`;
    const wide = new Set(nodes.filter((d) => d.hit && d.type === "path").map(rowOf));
    // How far a stroke answers either side of its middle.
    const strokeReach = (d: FeatureNode) => {
      const half = (d.strokeWidth || 1) / 2;
      const near = d.hit || wide.has(rowOf(d)) ? half : half + HIT_TOLERANCE;
      return active(d) ? Math.max(near, touchReach) : near;
    };
    const strokes = nodes.filter((d) =>
      (d.type === "line" || (d.type === "path" && (d.d || d.points))) &&
      (active(d) || (d.hoverable && d.pointerEvents !== "none")) && (d.strokeWidth || 1) / 2 < strokeReach(d));

    const wire = (sel: Drawn) => sel
      .call(putAttr, "class", "mark-hit")
      .call(putStyle, "cursor", (d: FeatureNode) => d.cursor || "move")
      .call((s: Drawn) => this._wire(s, false))
      .lower();

    if (dots.length || !layer.select("circle.mark-hit").empty()) {
      layer.selectAll("circle.mark-hit").data(dots).join("circle")
        .call(putAttr, "cx", (d: FeatureNode) => d.cx)
        .call(putAttr, "cy", (d: FeatureNode) => d.cy)
        .call(putAttr, "r", dotReach)
        .call(putStyle, "fill", "transparent")
        .call(putStyle, "pointer-events", "all")
        .call(wire);
    }

    if (strokes.length || !layer.select("line.mark-hit, path.mark-hit").empty()) {
      layer.selectAll("line.mark-hit").data(strokes.filter((d) => d.type === "line")).join("line")
        .call((sel: Drawn) => this._geomLine(sel))
        .call(putStyle, "stroke", "transparent")
        .call(putStyle, "stroke-width", (d: FeatureNode) => 2 * strokeReach(d))
        .call(putStyle, "stroke-linecap", "round")
        .call(putStyle, "pointer-events", "stroke")
        .call(wire);

      layer.selectAll("path.mark-hit").data(strokes.filter((d) => d.type === "path")).join("path")
        .call(putPath, pathD)
        .call(putStyle, "fill", "none")
        .call(putStyle, "stroke", "transparent")
        .call(putStyle, "stroke-width", (d: FeatureNode) => 2 * strokeReach(d))
        .call(putStyle, "stroke-linecap", "round")
        .call(putStyle, "stroke-linejoin", "round")
        .call(putStyle, "pointer-events", "stroke")
        .call(wire);
    }
  }
}
