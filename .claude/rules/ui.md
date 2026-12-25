---
paths:
  - "packages/elicitjs/src/ui/**"
  - "packages/elicitjs/src/core/engine/view.ts"
  - "packages/elicitjs/src/core/engine/api.ts"
  - "packages/elicitjs/test/ui-*.test.js"
  - "packages/elicitjs/test/view.test.js"
---

# The UI layer and the chart's read surface

## What it is

- `ui.attach(chart, parts)` lays HTML over a chart after it is made. It is not grammar: nothing in `ui.*` is a spec keyword or has a JSON form. Keep it out of `src/json`, the grammar loop of `check:exports` and `ElicitSpec`.
- A part is `{ type, mount(ctx) → dispose }`. `ui.custom(mount)` is the author's own. The built-in parts use only `UiContext` and the chart's public methods, so a third party can write the same. Don't reach into the engine from `src/ui`.
- No DOM access at import: `src/ui` must load where there is no `document` (`test/ui-ssr.test.js`).
- A widget's UI preset (`widgets.kanban.ui`, `.claude/rules/widgets.md`) is a list of these parts. `src/widgets` may import `src/ui`; `src/ui` never imports a widget.

## Reading and writing

- A part reads through `chart.scene` / `hit` / `scale` / `edits` / `metrics` / `toInner` / `toClient` and `on('render')` (`core/engine/view.ts`). Everything the view hands out is a copy; a `SceneView` never holds a live node. Add a read there, not a back door.
- A part writes through `chart.control`, `chart.emit` and `chart.set` only. No new write path.
- Two rules decide which: adding or removing a row, connecting, re-pointing and dragging need a NAMED edit of the spec (`findEdit` in `ui/bind.ts` warns for an unnamed one). A value in an existing cell needs none: `valueOf` uses a declared value edit on the channel when there is one, else `chart.set`.
- Several writes that are one action (a new row then its category, a width and a centre) go inside one `chart.transaction()`.
- Find an edit by what it declares (`cardinality`, `table`, `pick`, `gesture`) before its `type`. `type` is for the edits no capability tells apart (`network.connect`, `rewire`, `reverse`); edits that share a type differ by `action` (`scale.categories`' add / rename / remove), which `chart.edits()` reports.
- A part never names a data column in its options. It names a mark and a channel, and reads the field off `chart.scale`.
- Where a part takes `on`, it is a `SceneQuery` and every key of it counts (`ui.actions`, `ui.handles`, a `contextMenu` item, which also takes `'plane'`).
- A part asks `chart.destroyed` whether the chart is gone; nothing reads a DOM attribute for it.

## The layer

- One element, `pointer-events: none`, inserted after the renderer's root once the chart has drawn (the D3 renderer finds its svg by tag). Controls opt in to the pointer.
- The pointer is read from DOM events on `chart.dom()` (`ui/pointer.ts`) and converted with `toInner`, so no renderer reports anything for the layer. Both renderers ignore non-primary buttons, which leaves a right-click to the menu.
- Everything a part registers through `ctx` is released on detach. `chart.destroy()` detaches the layer (`on('destroy')`).
- A menu opens in the browser's top layer (`popover="manual"`), fixed to the window, so a scrolling or clipping box around the chart neither cuts it off nor scrolls to fit it. It stays a child of the layer, so the `--elicit-ui-*` variables still reach it. It closes on scroll and resize. Where there is no popover (jsdom), it is placed in the layer as before.
- Position with `ctx.place`; call `ctx.refresh()` after changing what an element is anchored to. Never write a transform by hand beside it.
- `ui.attach(chart, parts, { motion })` fades the layer: it marks the layer `data-motion` and the stylesheet transitions every child's opacity (with `@starting-style` and `display` allow-discrete). A hidden hover group keeps its old buttons, inert, until the next target, so they fade out. No part writes a transition of its own.
- Colours and sizes come from `theme.ui`, handed to the layer as `--elicit-ui-*` variables. No literal colour in `ui/styles.ts`. A new token goes in `DEFAULT_THEME.ui`, `UiTheme`, `applyTokens` and the dark themes.
- Icons are stroked paths on a 16 x 16 grid in `ui/icons.ts`, drawn for this library. `authoring.registerIcon` adds a name.
- Icons that follow the pointer go through `hoverGroup` (`ui/hover.ts`): one target at a time, a moment's linger after the pointer leaves, no switching while the pointer is on its way to the buttons, and the target lit in the chart (`control(name, ref).emit({ type: 'pointerover' })`). Don't hide or move a group on a bare pointer move.
- A row's controls (grips, icons) show for the hovered row, else the selected row (the lowest selected index, read from `SceneView.selected`, refreshed on `select` and `render`), and stay put while keyboard focus (`:focus-visible`, `keyboardFocus` in `ui/dom.ts`) is inside them. A focus a mouse press gave does not hold them, so pointer users see no change. Never light the selected row as hovered: only a hovered target is lit.
- A pointer move with a button down hides only the hovered controls, and only when the press is on the chart itself: a press on the layer's own buttons (a finger, or a slow mouse drag under the click distance) keeps them.
- A line's icons sit beside the point the pointer met it at, and stay there. A box's sit on its side or corner.
- One set of icons at a time within a preset: `ui.network` gives a port's icons priority over a link's.
- An overlay control never sits on a scene handle: port icons go outward from the port (centre → port), and where another handle holds the middle of a side the resize grips move to the corners, pushed out along the diagonal until `CLEAR` (20px) from every handle. A corner grip moves both axes the mark sizes by.

## Adding a part or an option

- New option = `UI_OPTIONS` in `src/vocabulary.ts`, the options interface in `types.ts`, the part body, and `warnUnknownUiOptions(name, …)`. `check:exports` and `test/allow-lists.test.js` hold them together.
- New part = a member of `ui` in `src/ui/index.ts` and `src/api.ts`, a section on `/ui` in the docs, and a check in `browser/ui.spec.mjs`: jsdom does no layout, so only a real browser proves a placement.
- The keys of an object inside a part's options (a `SceneQuery`, `motion`, an item, a menu entry, a `ctx` helper's argument) are listed in `UI_NESTED` in `ui/guard.ts` and checked with `warnUnknownNested`. A new key goes in that list. The author's own data (an entry's `values`) is never checked.
- A part never offers a write to a locked row: `handles` skips it, and `contextMenu` lists its values disabled. `ds.set` on a locked row warns `write-refused`.
- A part never offers an edit that would do nothing: it reads `EditInfo.available` for the row (`chart.edits({ index })`). For a step fired with no value (a click, or a commit that writes no channel) that is a trial commit in the engine (`stepFires` in `engine/compute.ts`), so a reverse onto a link whose opposite is there is unavailable. `actions` and `ui.network`'s icons leave it out; `contextMenu` lists it disabled. Never re-derive the reason in a part. For an edit that takes a payload (a set to join), `control(name, i).accepts().values` lists what passes the same trial (`takes`), and the part disables the rest.
- `ui.network`'s `links: { items }` takes `ui.actions` items (`ActionItem`), shown after the built-in link icons, and checked with `UI_NESTED.networkLinks` and `actionItem`.
