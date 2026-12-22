// The SVG renderer's gestures: the plane's (a press, drag and hover on empty
// space), the marks' listeners and d3.drag, pointer tracking, the wheel and
// touch. D3Renderer extends this class, so the state survives re-renders.
import * as d3 from "d3";
import type { D3DragEvent } from "d3";
import { TOUCH_REACH } from "../../edit/pick.ts";
import {
  frameThrottle, MODIFIER_KEYS, CLICK_DISTANCE, PLANE_DRAG_THRESHOLD,
  TOUCH_TAP_DISTANCE, tapDistance, hasTouch, wheelDelta, cursorBeneath, heldCursor, keyGesture, focusAttrs,
} from "../shared.ts";
import { typableOf } from "../editor.ts";
import { putAttr, putStyle, writeAttr, writeStyle } from "./dom.ts";
import type { ClipRect, FeatureNode, GestureEvent } from '../../types.ts';
import type { Drawn } from "./dom.ts";

// Tells one renderer's held cursor from another's on the page.
let heldIds = 0;

/** What d3-drag hands a mark's drag handlers. */
type DragEvent = D3DragEvent<Element, FeatureNode, { x: number, y: number }>;

export class SvgGestures {
    declare _sceneG: Drawn | null;
    declare _onEvent: ((e: GestureEvent) => void) | null;
    declare _planeGesture: any;
    declare _planeTracking: { move: (e: PointerEvent) => void, end: (e: PointerEvent) => void } | null;
    declare _planePointer: ((event: Event) => [number, number]) | null;
    declare _planeNode: any;
    declare _planeRaised: boolean;
    declare _markDragLive: boolean;
    declare _held: any;
    declare _heldStyle: any;
    declare _heldId: number;
    declare _markModifierNode: any;
    declare _markModifierKey: ((event: KeyboardEvent) => void) | null;
    declare _drag: any;
    declare _touchReach: number;
    declare _pressReach: number;
    declare _sceneWidth: number;
    declare _emit: (e: GestureEvent) => void;
    declare _hoverOn: boolean;
    declare _drawn: { children: FeatureNode[], clip: ClipRect | null, planeCursor: string | null } | null;
    declare _focusOutline: boolean;
    declare _handlers: any;
    declare _trackPointer: ((event: Event) => [number, number]) | null;
    declare _track: ((event: PointerEvent) => void) & { cancel: () => void; };
    declare _trackSvg: Element | null;
    declare _wheelHandler: ((event: WheelEvent) => void) | null | undefined;
    declare _wheelNode: any;
    declare _wheelPointer: ((event: Event) => [number, number]) | null | undefined;
    declare _touchHandler: ((event: TouchEvent) => void) | null | undefined;
    declare _touchNode: any;
    declare _suppressClick: boolean | undefined;
    declare _modifierHover: { px: number; py: number; onEvent: (e: GestureEvent) => void; } | null | undefined;
    declare _modifierKey: ((event: KeyboardEvent) => void) | null | undefined;
    declare _pressHandler: ((event: PointerEvent) => void) | undefined;

  constructor() {
    // Set by the renderer each frame.
    /** the scene group */
    this._sceneG = null;
    this._onEvent = null;
    // Plane gesture state lives on the renderer so it survives mid-drag re-renders.
    this._planeGesture = null;
    this._planeTracking = null;
    this._planePointer = null;
    this._planeNode = null;
    // Is the plane above the marks this frame? (_typableAt)
    this._planeRaised = false;
    // Is a direct-pick (d3.drag) stroke open? See _endMarkDrag.
    this._markDragLive = false;
    // The node that stroke took, and the style element its cursor is shown through.
    this._held = null;
    this._heldStyle = null;
    this._heldId = ++heldIds;
    // The gated node under the pointer, and the key listener that re-reports it.
    this._markModifierNode = null;
    this._markModifierKey = null;
    /** the d3.drag behaviour, made once (see render) */
    this._drag = null;
    // TOUCH_REACH in scene px for this frame, and the reach of the last press
    // (0 for a mouse), which plane events carry to the engine.
    this._touchReach = 0;
    this._pressReach = 0;
    this._sceneWidth = 0;
    // Every handler reports through this, so `destroy()` silences them all at once.
    this._emit = (e) => { if (this._onEvent) this._onEvent(e); };
    // The mark listeners, made once and bound to a node when it is first drawn
    // (see _wire). What changes by frame is read when one fires.
    this._hoverOn = true;
    /** The last frame's scene (set by render). */
    this._drawn = null;
    this._focusOutline = true;
    this._handlers = this._makeHandlers(this._emit);
    // One pointer-tracking throttle for the renderer's life: a `pointerleave`
    // must be able to cancel a move reported before the last render.
    this._trackPointer = null;
    this._track = frameThrottle((event: PointerEvent) => {
      if (!this._trackPointer) return;
      const [px, py] = this._trackPointer(event);
      this._emit({ type: "pointermove", x: px, y: py, rawEvent: event });
    });
  }

  /**
   * Remove every gesture listener: on the window, the svg and the drawn nodes.
   * @param g the scene group, or null before the first frame
   */
  _unbindGestures(g: Drawn | null) {
    this._abortPlaneGesture();
    this._unwatchModifiers();
    this._unwatchMarkModifiers();
    this._markDragLive = false;
    this._showHeld();
    this._track.cancel();
    this._trackPointer = null;
    const svg = g && g.node() ? d3.select(g.node().ownerSVGElement) : null;
    if (g) {
      g.select("rect.plane")
        .on("click", null).on("dblclick", null)
        .on("pointerdown", null).on("pointermove", null).on("pointerleave", null);
      g.selectAll(".mark, .mark-hit, path.mark-line")
        .on("click", null).on("dblclick", null).on("keydown", null)
        .on("pointerenter", null).on("pointermove", null).on("pointerleave", null).on(".drag", null)
        .property("__wired", null)
        .call(putAttr, "tabindex", null);
    }
    if (svg) svg.on("pointermove.track", null).on("pointerdown.track", null).on("pointerleave.track", null);
    this._trackSvg = null;
    if (this._wheelHandler && this._wheelNode) {
      this._wheelNode.removeEventListener("wheel", this._wheelHandler);
    }
    this._wheelHandler = null;
    this._wheelNode = null;
    this._wheelPointer = null;
    if (this._touchHandler && this._touchNode) {
      this._touchNode.removeEventListener("touchmove", this._touchHandler);
      this._touchNode.removeEventListener("pointerdown", this._pressHandler, true);
    }
    this._touchHandler = null;
    this._touchNode = null;
  }

  /** Open the inline text editor on `d`. The renderer provides it. */
  _editText(_event: MouseEvent, _d: FeatureNode) {}

  /** The topmost typable node under a press on the plane, or null. */
  _typableAt(event: MouseEvent): FeatureNode | null {
    // Only under a raised plane: otherwise a press on the plane is on empty space.
    if (!this._planeRaised || !this._sceneG || event.clientX == null) return null;
    // The plane takes the marks' pointer events, so test their boxes; the last drawn is on top.
    let found: FeatureNode | null = null;
    this._sceneG.selectAll(".mark, .mark-hit, .mark-line").each(function (n: any, i: number, group: any) {
      // A path's box is not its shape.
      if (!n || !n.editText || n.locked || n.type === "path") return;
      const b = group[i].getBoundingClientRect();
      if (event.clientX >= b.left && event.clientX <= b.right && event.clientY >= b.top && event.clientY <= b.bottom) found = n;
    });
    return found;
  }

  /**
   * Wire plane gestures. `click`/`dblclick` are always bound. In plane-on-top
   * mode hover and drag are tracked by hand, not d3.drag (whose preventDefault
   * suppresses dblclick).
   * @param planeGated a plane edit has a `when`: report hover on the
   *   lowered plane too, so the engine can ask it for the cursor
   */
  _bindPlaneGestures(
      plane: Drawn,
      pointer: (event: Event) => [number, number],
      onEvent: (e: GestureEvent) => void,
      planeOnTop: boolean,
      planeGated: boolean = false,
  ) {
    this._planeRaised = planeOnTop;
    plane
      .on("click", (event: MouseEvent) => {
        // Swallow the native click that follows a plane drag.
        if (this._suppressClick) {
          this._suppressClick = false;
          return;
        }
        const [px, py] = pointer(event);
        onEvent({ type: "click", x: px, y: py, reach: this._pressReach, rawEvent: event });
      })
      .on("dblclick", (event: MouseEvent) => {
        // A raised plane covers the marks: a typable one beneath still types.
        const typed = this._typableAt(event);
        if (typed) {
          this._editText(event, typed);
          return;
        }
        const [px, py] = pointer(event);
        onEvent({ type: "dblclick", x: px, y: py, reach: this._pressReach, rawEvent: event });
      });

    if (!planeOnTop) {
      // The mode can flip between renders: abandon any in-flight plane gesture.
      this._abortPlaneGesture();
      plane.on("pointerdown", null);
      if (planeGated) {
        // Hover only: a lowered plane's press is the native click.
        plane
          .on("pointermove", (event: PointerEvent) => {
            const [px, py] = pointer(event);
            this._watchModifiers(px, py, onEvent);
            onEvent({ type: "hover", x: px, y: py, rawEvent: event });
          })
          .on("pointerleave", (event: PointerEvent) => {
            this._unwatchModifiers();
            onEvent({ type: "hoverout", rawEvent: event });
          });
      } else {
        this._unwatchModifiers();
        plane.on("pointermove", null).on("pointerleave", null);
      }
      return;
    }

    // Read by the window handlers, which outlive one render.
    this._planePointer = pointer;
    this._planeNode = plane.node();

    plane
      .on("pointerdown", (event: PointerEvent) => {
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
      .on("pointermove", (event: PointerEvent) => {
        // During a gesture the window handler owns movement.
        if (this._planeGesture) return;
        const [px, py] = pointer(event);
        this._watchModifiers(px, py, onEvent);
        onEvent({ type: "hover", x: px, y: py, rawEvent: event });
      })
      .on("pointerleave", (event: PointerEvent) => {
        this._unwatchModifiers();
        if (!this._planeGesture) onEvent({ type: "hoverout", rawEvent: event });
      });
  }

  /**
   * Re-report the plane hover when a modifier key changes under a still pointer,
   * so `when`-gated edits re-arbitrate. Bound only while over the plane.
   */
  _watchModifiers(px: number, py: number, onEvent: (e: GestureEvent) => void) {
    this._modifierHover = { px, py, onEvent };
    if (this._modifierKey || typeof window === "undefined") return;
    this._modifierKey = (event: KeyboardEvent) => {
      if (!MODIFIER_KEYS.has(event.key) || this._planeGesture || !this._modifierHover) return;
      const at = this._modifierHover;
      at.onEvent({ type: "hover", x: at.px, y: at.py, rawEvent: event });
    };
    window.addEventListener("keydown", this._modifierKey);
    window.addEventListener("keyup", this._modifierKey);
  }

  /**
   * Over a `gated` node, re-report its hover when a modifier key changes, so
   * the engine asks its edits' `when` again (Alt over a mark → `copy`).
   */
  _watchMarkModifiers(node: FeatureNode, onEvent: (e: GestureEvent) => void) {
    this._markModifierNode = node;
    if (this._markModifierKey || typeof window === "undefined") return;
    this._markModifierKey = (event: KeyboardEvent) => {
      if (!MODIFIER_KEYS.has(event.key) || this._markDragLive || !this._markModifierNode) return;
      onEvent({ type: "pointerover", node: this._markModifierNode, rawEvent: event });
    };
    window.addEventListener("keydown", this._markModifierKey);
    window.addEventListener("keyup", this._markModifierKey);
  }

  _unwatchMarkModifiers() {
    this._markModifierNode = null;
    if (!this._markModifierKey || typeof window === "undefined") return;
    window.removeEventListener("keydown", this._markModifierKey);
    window.removeEventListener("keyup", this._markModifierKey);
    this._markModifierKey = null;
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
   */
  _bindPointerTracking(
      svg: Drawn,
      pointer: (event: Event) => [number, number],
      onEvent: (e: GestureEvent) => void,
      tracks: boolean,
  ) {
    const node = svg.node();
    if (!tracks) {
      this._track.cancel();
      this._trackPointer = null;
      if (this._trackSvg) {
        d3.select(this._trackSvg).on("pointermove.track", null).on("pointerdown.track", null).on("pointerleave.track", null);
        this._trackSvg = null;
      }
      return;
    }
    this._trackPointer = pointer;
    if (this._trackSvg === node) return;
    if (this._trackSvg) {
      d3.select(this._trackSvg).on("pointermove.track", null).on("pointerdown.track", null).on("pointerleave.track", null);
    }
    this._trackSvg = node;
    const report = this._track;
    // A press reports too: a finger has no hover, so a tap shows what is under it.
    svg
      .on("pointermove.track", (event: PointerEvent) => report(event))
      .on("pointerdown.track", (event: PointerEvent) => report(event))
      .on("pointerleave.track", (event: PointerEvent) => {
        // A lifted finger leaves at once; a move still waiting for its frame must not bring the guide back.
        report.cancel();
        this._emit({ type: "pointerleave", rawEvent: event });
      });
  }

  /**
   * Report the wheel as a `wheel` gesture, deltas in pixels. Bound (and page
   * scroll prevented) only when an active edit listens.
   */
  _bindWheel(svg: Drawn, pointer: (event: Event) => [number, number], onEvent: (e: GestureEvent) => void, wants: boolean) {
    const node = svg.node();
    if (!node) return;
    if (!wants) {
      if (this._wheelHandler && this._wheelNode) {
        this._wheelNode.removeEventListener("wheel", this._wheelHandler);
        this._wheelHandler = null;
        this._wheelNode = null;
      }
      this._wheelPointer = null;
      return;
    }
    this._wheelPointer = pointer;
    if (this._wheelHandler && this._wheelNode === node) return;
    if (this._wheelHandler && this._wheelNode) {
      this._wheelNode.removeEventListener("wheel", this._wheelHandler);
    }
    this._wheelHandler = (event: WheelEvent) => {
      if (!this._wheelPointer) return;
      event.preventDefault();
      const [px, py] = this._wheelPointer(event);
      this._emit({ type: "wheel", x: px, y: py, ...wheelDelta(event), rawEvent: event });
    };
    // Kept for destroy().
    this._wheelNode = node;
    node.addEventListener("wheel", this._wheelHandler, { passive: false });
  }

  /** Shown SVG width over scene width (1 when unscaled or unmeasured). */
  _measureScale(): number {
    const svg = this._sceneG && this._sceneG.node() && this._sceneG.node().ownerSVGElement;
    const box = svg && svg.getBoundingClientRect();
    return box && box.width && this._sceneWidth ? box.width / this._sceneWidth : 1;
  }

  /** TOUCH_REACH screen px in scene px: a 'scale' chart may be drawn smaller. */
  _measureReach(): number {
    return TOUCH_REACH / this._measureScale();
  }

  /**
   * Bound once per svg, before any touch starts.
   * - A plane gesture runs on pointer events, which don't stop the browser from
   *   panning, so cancel the touchmove while one is open. Every other touch over
   *   the chart still scrolls.
   * - Note each press's reach (a finger's, or 0), read by the plane events.
   */
  _bindTouch(svg: Drawn) {
    const node = svg.node();
    if (!node || this._touchNode === node) return;
    this._touchHandler = (event: TouchEvent) => {
      if (this._planeGesture && event.cancelable) event.preventDefault();
    };
    this._pressHandler = (event: PointerEvent) => {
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
    const move = (event: PointerEvent) => this._planeMoved(event);
    const end = (event: PointerEvent) => this._planeReleased(event);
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

  _planeMoved(event: PointerEvent) {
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

  _planeReleased(event: PointerEvent) {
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

  _pointerOverPlane(event: PointerEvent): boolean {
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
   * - click: a plain `click` event.
   * - dblclick: the inline editor when the node has `editText`, else a `dblclick`
   *   kept off the plane, where a create edit would add a row.
   * - keydown: the gesture of the key (`keyGesture`).
   * - enter and leave report hover. They do not paint: the engine resolves the
   *   `hovered` effect and returns it as `node.effectStyle`.
   */
  _makeHandlers(onEvent: (e: GestureEvent) => void) {
    const pointer = (event: Event) => d3.pointer(event, this._sceneG!.node());
    // A `gated` node (an edit with a `when`) reports hover even with the
    // `hovered` effect off: its cursor follows the keys held over it.
    const hovers = (d: FeatureNode) => !!d && ((this._hoverOn && (d.editable || d.hoverable)) || !!d.gated);
    return {
      // d3.drag suppresses the click after a real drag.
      click: (event: MouseEvent, d: FeatureNode) => {
        const [px, py] = pointer(event);
        onEvent({ type: "click", x: px, y: py, node: d, rawEvent: event });
      },
      dblclick: (event: MouseEvent, d: FeatureNode) => {
        // Also keeps dblclick from racing a dragstart on the same mark.
        event.preventDefault();
        event.stopPropagation();
        // A label that only answers hover sits over its glyph's box: the box types.
        const typed = typableOf(this._drawn ? this._drawn.children : [], d);
        if (typed) {
          this._editText(event, typed);
          return;
        }
        const [px, py] = pointer(event);
        onEvent({ type: "dblclick", x: px, y: py, node: d, rawEvent: event });
      },
      keydown: (event: KeyboardEvent, d: FeatureNode) => {
        const gesture = keyGesture(event, d);
        if (gesture) onEvent(gesture);
      },
      enter: (event: PointerEvent, d: FeatureNode) => {
        if (!hovers(d)) return;
        if (d.gated) this._watchMarkModifiers(d, onEvent);
        onEvent({ type: "pointerover", node: d, rawEvent: event });
      },
      // Over a node that only answers hover, the cursor shows what a press reaches.
      move: (event: PointerEvent, d: FeatureNode) => {
        const scene = this._drawn;
        if (!d || d.editable || !d.hoverable || !scene || !this._sceneG) return;
        if (d.effectStyle && d.effectStyle.cursor != null) return;
        const [x, y] = pointer(event);
        const el = event.currentTarget as Element & { __beneath?: string };
        el.__beneath = cursorBeneath(scene.children, scene.clip, x, y, scene.planeCursor);
        writeStyle(el, "cursor", el.__beneath);
      },
      leave: (event: PointerEvent, d: FeatureNode) => {
        this._unwatchMarkModifiers();
        if (hovers(d)) onEvent({ type: "pointerout", node: d, rawEvent: event });
      },
    };
  }

  /**
   * Wire marks to the engine: click, double click, drag, hover and, with
   * `keys`, the keyboard. A node gets its listeners once, when it is first
   * drawn: binding them again every frame was a large share of a redraw.
   * The focus attributes follow the datum, so they are written each frame.
   * @returns sel
   */
  _wire(sel: Drawn, keys: boolean = true): any {
    const fresh = sel.filter((_d: FeatureNode, i: number, nodes: any) => nodes[i].__wired !== this);
    if (!fresh.empty()) {
      const h = this._handlers;
      fresh
        // The owner, so a second renderer on the same svg wires its own.
        .property("__wired", this)
        .on("click", h.click)
        .on("dblclick", h.dblclick)
        .on("pointerenter", h.enter)
        .on("pointermove", h.move)
        .on("pointerleave", h.leave)
        .call(this._drag);
      if (keys) fresh.on("keydown", h.keydown);
    }
    if (keys) {
      const outline = this._focusOutline ? null : "none";
      sel.each((d: FeatureNode, i: number, nodes: any) => {
        const el = nodes[i];
        const { tabindex, role, label } = focusAttrs(d);
        writeAttr(el, "tabindex", tabindex);
        writeAttr(el, "role", role);
        writeAttr(el, "aria-label", label);
        // Respect the explicit opt-out for hosts that supply their own ring.
        writeStyle(el, "outline", outline);
      });
    }
    return sel;
  }

  /**
   * The drag behaviour for every interactive mark. dragstart/dragend bracket the
   * stroke so undo steps back a whole drag. Grab feedback is the engine's
   * `grabbed` effect, not painted here. clickDistance lets a small move still click.
   */
  _makeDrag(onEvent: (e: GestureEvent) => void): any {
    return d3
      .drag<Element, FeatureNode>()
      // A finger wobbles more than a mouse, so a tap may move further and stay a click.
      .clickDistance(hasTouch() ? TOUCH_TAP_DISTANCE : CLICK_DISTANCE)
      // Subject is the pointer, not the datum: the default subject offsets a rect
      // drag by its top-left. `event.x/y` is the pointer in scene coordinates.
      .subject((event: DragEvent) => ({ x: event.x, y: event.y }))
      .on("start", (event: DragEvent, d: FeatureNode) => {
        this._markDragLive = true;
        this._held = d;
        onEvent({
          type: "dragstart",
          x: event.x,
          y: event.y,
          node: d,
          rawEvent: event.sourceEvent,
        });
        this._showHeld();
      })
      .on("drag", (event: DragEvent, d: FeatureNode) => {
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
      .on("end", (event: DragEvent, d: FeatureNode) => {
        this._endMarkDrag(onEvent, event, d);
      });
  }

  /**
   * Through a mark drag, show the held mark's cursor over the whole chart: the
   * pointer leaves a mark that is clamped, or a port while it draws a link. Each
   * mark has a cursor of its own, so a style rule covers them all.
   */
  _showHeld() {
    const svg = this._sceneG && this._sceneG.node() && this._sceneG.node().ownerSVGElement;
    const cursor = svg && this._markDragLive ? heldCursor(this._drawn ? this._drawn.children : [], this._held) : null;
    if (!cursor) {
      // A frame that did not draw the held mark keeps the last cursor.
      if (this._markDragLive || !this._heldStyle) return;
      this._heldStyle.remove();
      this._heldStyle = null;
      if (svg) svg.removeAttribute("data-held");
      return;
    }
    if (!this._heldStyle) {
      this._heldStyle = svg.ownerDocument.createElementNS(svg.namespaceURI, "style");
      svg.appendChild(this._heldStyle);
      svg.setAttribute("data-held", this._heldId);
    }
    const at = `[data-held="${this._heldId}"]`;
    const rule = `${at}, ${at} * { cursor: ${cursor} !important; }`;
    if (this._heldStyle.textContent !== rule) this._heldStyle.textContent = rule;
  }

  /** Close a mark drag exactly once (real release or missed release). */
  _endMarkDrag(onEvent: (e: GestureEvent) => void, event: DragEvent, d: FeatureNode) {
    if (!this._markDragLive) return;
    this._markDragLive = false;
    this._showHeld();
    onEvent({
      type: "dragend",
      x: event.x,
      y: event.y,
      node: d,
      rawEvent: event.sourceEvent,
    });
  }
}
