# View Pan Interactions: Panning Over Marks & Trackpad Wheel Pan

**Status:** Exploring (safety analysis before design commitment)  
**Date:** 2026-12-21  
**Scope:** Core library (`packages/elicitjs`: `src/edit/view.js`, `src/core/engine/dispatch.js`, `src/core/engine/render/plane.js`, `src/renderers/d3-renderer/gestures.js`, `src/renderers/shared.js`, `src/edit/when.js`, `src/vocabulary.js`)

---

## Problem / Motivation

Elicit.js already provides `edit.view.zoom()` (wheel zoom), `edit.view.pan()` (background drag pan), and `chart.view` (programmatic `zoomBy`, `panBy`, `reset`, `get`). Two natural next interactions come up on dense boards, node-link diagrams, and zoomed-in canvases:

1. **Panning over marks** — On a crowded board where marks cover most of the plot area, finding empty background to drag can be tedious. Users of canvas tools (Figma, Miro, Excalidraw) expect a modifier-held drag (such as Space+drag or middle-button drag) to pan even when the press starts on top of an editable mark.
2. **Trackpad two-finger wheel pan** — On laptops with touchpads, users of map and canvas apps often expect two-finger scrolling to pan the plot (`deltaX`, `deltaY`) and two-finger pinching (`wheel` with `ctrlKey: true`) to zoom.

Both features touch low-level event routing (`dispatch.js`, `gestures.js`), modifier arbitration (`when`), and host-page scroll behaviour. Implementing either naively risks breaking direct mark edits, inline text editing, Shift/Alt mark modifiers, or scrolling on embedded pages. This proposal documents the interaction hazards and candidate safe designs so we can evaluate them deliberately before writing code.

---

## Part 1: Panning Over Marks (`edit.view.pan` Press Priority)

### How dispatch works today

- `edit.view.pan()` uses `pick: 'pan'` and `panDriver`, so `needsPlaneOnTop(edits)` returns `true` (`packages/elicitjs/src/edit/drivers/index.js`). The interaction plane sits above the marks (`chart.planeRaised = true`).
- On `dragstart`, `click`, `dblclick`, and `hover`, `packages/elicitjs/src/core/engine/dispatch.js` calls `grabbableAt(event)` **before** checking `livePlaneEdits(feature, event)`.
- As a result, any mark whose direct edit accepts the press always wins over `edit.view.pan()`. Even if an author writes `edit.view.pan({ when: when.shift })`, a mark's plain `move()` has no `when` guard, so `move()` also accepts Shift+drag and captures the press. To pan over marks today, the author must add `when.noShift` to every mark edit on the chart.

### Safety hazards

1. **Unconditional priority breaks mark editing.**  
   Giving `edit.view.pan()` (with no `when` guard) priority over `grabbableAt()` would make every editable mark ungrabbable whenever pan is enabled. Any priority override must be strictly opt-in or gated by an explicit condition.

2. **Modifier collisions with existing mark gestures.**  
   Suppose a gated `edit.view.pan({ when })` automatically preempted `grabbableAt()` whenever its `when` returned `true`:
   - `when.shift` collides with `edit.select()` (Shift+click toggles selection; Shift+drag extends a brush) and any mark edit using Shift for axis locking or secondary drag.
   - `when.alt` collides with `edit.duplicate` / `copy` (`when.alt` on a mark duplicates a row on drag).
   - Silently letting `view.pan` preempt direct mark edits on `when.shift` or `when.alt` would break existing specs that rely on direct edits winning when both match.

3. **Non-drag gestures (`click`, `dblclick`, inline text editing).**  
   - `edit.view.pan()` is a drag gesture (`gesture: 'drag'`). It must never swallow `click` or `dblclick` events (for example, Shift+click selection on a mark, or double-clicking a note to edit its text).
   - In `packages/elicitjs/src/renderers/d3-renderer/gestures.js`, `dblclick` on a raised plane checks `_typableAt(event)` before routing to `onEvent`, which stays safe as long as `pan` only preempts `dragstart` (and matching `hover` cursor).

4. **Spacebar is not a standard pointer modifier.**  
   Space+drag is the cleanest UX convention because Space never collides with Shift/Alt/Control/Meta mark edits. However, Space introduces browser-level hazards:
   - `PointerEvent` and `MouseEvent` expose `shiftKey`, `altKey`, `ctrlKey`, `metaKey`, but **not** `spaceKey`. Tracking Space requires window `keydown`/`keyup` state in the renderer.
   - `MODIFIER_KEYS` in `packages/elicitjs/src/renderers/shared.js` currently contains only `Shift`, `Alt`, `Control`, `Meta`. Adding `' '` requires guarding against stuck keys on `window.blur` and `document.visibilitychange`.
   - **Form and inline-editor conflict:** Holding or pressing Space while focus is inside an `<input>`, `<textarea>`, `[contenteditable]`, or Elicit.js's own inline text editor (`d3-renderer/editor.js`) must never enter pan mode or call `preventDefault()`.
   - **Page-scroll conflict:** Pressing Space scrolls the page by default. Calling `event.preventDefault()` globally on Space breaks host page scrolling; calling it only while the pointer hovers the chart (or the chart has focus) is safer, but still surprising if a reader happens to rest the pointer on a chart while reading an article.

5. **Hover and cursor parity.**  
   `dispatch.js` runs `grabbableAt(event, 'dragstart')` on `hover`, and `packages/elicitjs/src/core/engine/render/plane.js` overrides `planeCursor` with `hoveredNode.cursor` when a mark is hovered. Any rule that lets `pan` preempt marks on `dragstart` **must** apply the exact same check during `hover` so the cursor flips to `grab` over marks when pan will win, and stays `move` when the mark will win.

6. **Middle-button drag (`event.button === 1`).**  
   `d3-renderer/gestures.js` currently ignores non-primary buttons (`if (event.pointerType === "mouse" && event.button !== 0) return;`). Middle-button pan never collides with left-click mark edits, never needs keyboard focus, and never hijacks Spacebar—but on Windows/Linux browsers, middle-click opens native autoscroll unless `mousedown`/`auxclick` calls `preventDefault()`, and laptops without a physical middle button cannot use it.

### Candidate safe designs for Part 1

- **Option A — Explicit `priority: 'over-marks'` (or `overMarks: true`) on `edit.view.pan()`:**  
  Require an explicit opt-in option, and log a dev warning (or refuse) if set without a `when` guard (so an unguarded `edit.view.pan()` can never accidentally disable every mark). Apply the preemption only to `dragstart` (and cursor resolution on `hover`), never to `click` or `dblclick`.
- **Option B — Dedicated `when.space` / Space-pan mode:**  
  Track Space only while the chart is hovered or focused and no editable text control is active; clear on `blur`/`visibilitychange`; support in JSON specs via `"when": "space"`. Pairs cleanly with Option A (or implies over-marks only for Space).
- **Option C — Middle-button pan (`button: 'middle'` or built-in secondary trigger):**  
  Opt-in option on `edit.view.pan()` that accepts `event.button === 1` over marks as well as background, calling `preventDefault()` on `mousedown` only when enabled. Zero keyboard or left-button collision, though desktop-mouse only.

---

## Part 2: Trackpad Two-Finger Wheel Pan (`edit.view.pan({ gesture: 'wheel' })`)

### How browsers report wheel and trackpad events

| Input device & gesture | DOM event | `ctrlKey` | `deltaX` / `deltaY` |
| --- | --- | --- | --- |
| Trackpad pinch-to-zoom (macOS, Windows Precision, ChromeOS) | `wheel` | `true` | `deltaY` (small fractional px) |
| Trackpad two-finger scroll | `wheel` | `false` | `deltaX`, `deltaY` (smooth px, `deltaMode === 0`) |
| Physical mouse wheel (vertical) | `wheel` | `false` | `deltaY` (typically ±100/±120 or `deltaMode === 1`), `deltaX === 0` |
| Physical mouse tilt / horizontal wheel | `wheel` | `false` | `deltaX` non-zero |

Crucially, **browsers provide no reliable flag separating a trackpad two-finger scroll from a physical mouse wheel.** Heuristics based on `deltaMode`, fractional deltas, or `Math.abs(deltaY) < 50` fail on Windows smooth-scroll mice, macOS Magic Mouse, high-resolution Logitech mice, and browser zoom levels.

### Safety hazards

1. **Direct conflict with `edit.view.zoom()`.**  
   Today `edit.view.zoom()` listens to plain `wheel` (`ctrlKey: false`). If a chart declares both `edit.view.zoom()` and `edit.view.pan({ gesture: 'wheel' })` without `when` predicates, every wheel tick runs **both** edits simultaneously, zooming and panning at once.

2. **Breaking change if default behaviour switches to pinch-to-zoom.**  
   In canvas apps (Figma, tldraw), plain `wheel` pans and `ctrlKey` + `wheel` zooms. Making that the default in Elicit.js would break every existing chart and docs example for desktop mouse-wheel users, who expect scrolling over a chart with `edit.view.zoom()` to zoom without holding Ctrl.

3. **Page-scroll hijacking on embedded charts.**  
   In `packages/elicitjs/src/renderers/d3-renderer/gestures.js` (`_bindWheel`), whenever `hasWheel` is `true`, the renderer attaches a `{ passive: false }` wheel listener that **unconditionally calls `event.preventDefault()`**.
   - On a scrollable article, dashboard, or docs page, a chart that consumes plain vertical wheel for panning traps the user's scroll as soon as the pointer crosses the chart.
   - If the view is already at `limit: 'declared'` (for example, unzoomed at `1×`), wheel pan does nothing visible while still blocking page scroll—feeling broken.
   - Conversely, skipping `preventDefault()` once the pan hits `limit` interacts badly with macOS/iPadOS trackpad momentum: inertial wheel events after the pan reaches the edge suddenly fling the surrounding page.

4. **Shift+wheel normalization mismatch.**  
   `edit.view.zoom()` currently treats horizontal wheel travel as vertical travel (`Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX`) because many browsers map Shift+wheel to `deltaX`. A wheel pan must read `deltaX` and `deltaY` independently and respect `channels: ['x']` vs `['y']` vs `['x', 'y']` (for example, should vertical wheel still pan an `x`-only chart, or only horizontal `deltaX`?).

5. **Undo transaction coalescing.**  
   `packages/elicitjs/src/core/engine/history.js` coalesces consecutive `wheel` events separated by under 350 ms into a single undo entry. Interleaved pinch-zoom and two-finger pan within 350 ms will merge into one undo step; this is usually desirable, but must be verified with `view.zoom` + `view.pan` on the same burst.

### Candidate safe designs for Part 2

- **Opt-in only, never the default:** Keep `edit.view.zoom()` on plain `wheel` and `edit.view.pan()` on drag by default so inline charts and mouse-wheel users behave predictably.
- **Explicit split via `when` (no device-guessing heuristics):**  
  An author building a full-viewport canvas or map app explicitly opts in to the canvas-tool split:
  ```js
  view: {
    edits: [
      edit.view.zoom({ when: when.ctrl }),      // pinch-to-zoom & Ctrl+wheel
      edit.view.pan({ gesture: 'wheel', when: when.noCtrl }), // two-finger scroll
    ],
  }
  ```
  Wait: `when.ctrl` / `when.noCtrl` (checking `rawEvent.ctrlKey`, which browsers set for trackpad pinch as well as Ctrl+wheel) would need to be added to `packages/elicitjs/src/edit/when.js` and `vocabulary.js` so JSON specs can express it too.
- **Dev warning on unguarded wheel overlap:**  
  If a chart declares both `edit.view.zoom()` and `edit.view.pan({ gesture: 'wheel' })` without mutually exclusive `when` guards, emit a clear dev warning explaining that both will fire on the same wheel event.
- **Prevent-default scoping (optional future refinement):**  
  Investigate whether `_bindWheel` should only call `preventDefault()` when at least one active wheel edit's `when` accepts the event—otherwise `edit.view.zoom({ when: when.ctrl })` alone would still trap plain page scrolling! Fixing `_bindWheel` to check whether a wheel edit accepted the event (or checking `when` synchronously) is a prerequisite for safe opt-in Ctrl/pinch-only zoom on scrollable pages.

---

## Trade-offs Summary

| Proposal | Main benefit | Main risk | Prerequisite for safety |
| --- | --- | --- | --- |
| Pan over marks (explicit opt-in + `when`) | Smooth panning on dense boards without editing every mark's `when` | Shadowing Shift/Alt mark edits or breaking click/dblclick/text editing | Opt-in flag, drag-only preemption, cursor/hover parity, warning if unguarded |
| Space+drag (`when.space`) | Familiar canvas convention; zero Shift/Alt collision | Stuck keys, text-input conflict, Space page scroll | Hover/focus-scoped Space tracking, input/editor exemption, `blur` reset |
| Trackpad wheel pan (`gesture: 'wheel'`) | Native-feeling canvas/map navigation on laptops | Trapping page scroll; clashing with mouse-wheel zoom | Strictly opt-in; explicit `when.ctrl` / `when.noCtrl` split; conditional `preventDefault()` in `_bindWheel` |

---

## Open Questions

1. **Does `_bindWheel` conditional `preventDefault()` solve embedded pinch-zoom cleanly?**  
   If a chart has only `edit.view.zoom({ when: when.ctrl })` (no wheel pan), skipping `preventDefault()` when `when` declines lets plain page scrolling pass through untouched while pinch-to-zoom still zooms the chart. That change alone may be valuable even before adding wheel pan.
2. **For panning over marks, is Space+drag or middle-button drag (or both) more valuable to build first?**  
   Middle-button drag has near-zero interaction risk on desktop mice; Space+drag works on laptops but needs careful focus/input/scroll scoping.
3. **For `channels: ['x']` wheel pan, what should vertical `deltaY` do?**  
   Ignore vertical wheel (letting the page scroll vertically while horizontal two-finger swipe pans `x`), or map `deltaY` to `x`? Letting vertical scroll pass through on `channels: ['x']` is much friendlier on embedded pages.
4. **Canvas renderer parity:**  
   Both `d3-renderer/gestures.js` and `canvas-renderer` must share any `preventDefault()`, middle-button, or Space tracking logic (ideally in `src/renderers/shared.js`) so SVG and Canvas behave identically.
