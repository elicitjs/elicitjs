---
paths:
  - "packages/elicitjs/src/widgets/**"
  - "packages/elicitjs/src/core/theme.js"
  - "packages/elicitjs/src/core/themes.js"
---

# Widgets and designs

- A widget is a function that returns a whole `ElicitSpec`. It adds no interaction surface: the answer is a mark with an ordinary edit, the invariants are dataset constraints, the chrome is guides.
- A widget whose edits only the UI can fire (`gesture: 'commit'`: add a card, remove a table) has a **UI preset**: `widgets.<name>.ui = (chart) => UiPart[]`, set with `Object.assign(build, { ui })` in the widget's own file. It returns ordinary `ui.*` parts over the mark ids and edit names the widget chose, and is typed `WidgetWithUi<Options>` in `index.d.ts`. It is not grammar: the spec stays plain, the JSON form is `{ widget: { type } }`, and whoever draws it attaches the preset (`ui.attach(chart, widgets.kanban.ui(chart))`; the MCP card does it by the widget's `type`). The JSON recorder copies `.ui` onto its stand-ins.
- A board's options use the names of the rows it writes (`source`, `target`, `sourceEnd`), so an answer read back uses the words the request was written in. Its colours come from `theme.widget` tokens; boards draw no design parts.
- A board's controls are built from the public `ui.*` parts. One that needs more (the whiteboard's toolbar) builds it with `ui.custom` in a private module under `src/widgets/` (`whiteboardToolbar.js`), not as a new `ui.*` part. A colour the author names in the options (the whiteboard's `color`) is data: a categorical field whose fill scale maps the names to fixed hex values, with an ink that reads on all of them.
- One vocabulary for every widget: the seed is `value` (an object for a seed of several numbers, as `interval`'s `{ mean, lo, hi }`; each key defaults on its own), the range is `domain` (`region` takes `{ x, y }`). A count cap names what it counts (`maxChoices`, `maxTokens`).
- New option = `WIDGET_OPTIONS` (or `WIDGET_UNIVERSAL_OPTIONS`) in `src/vocabulary.js`, the options interface in `types.d.ts`, and the body. Every widget is `defineWidget(name, build)` (`widgets/shared.js`), which warns on unknown options and resolves the look once. `check:exports` and `test/allow-lists.test.js` hold them together.
- How a widget looks is a design (`src/widgets/designs.js`): one drawer per part (`option`, `answer`, `grid`, `track`, `thumb`, `card`, `slots`, `bar`) plus two layout facts (`list`, `tiles`). `theme.widget.design` names it. A widget asks `widgetLook(theme)` for the design and composes its parts. Never branch on a design's name in a widget or a guide; add a part or a fact to the design instead.
- A new design is `registerDesign(name, design)` and, for a built-in one, a named theme in `core/themes.js` that sets `widget.design`. State only the parts that differ; `extends` gives the rest, and `ring` is the root. Every part must have a `ring` implementation, so a widget can call it without a guard.
- Drawers return scene nodes in plot pixels and take every colour and size from the tokens (`theme.widget`), never a literal colour. A new token goes in `DEFAULT_THEME.widget`, `WidgetTokens`, and any dark theme that would otherwise draw it light.
- The default look is `ring` with today's values. A change to `ring` or to a `DEFAULT_THEME.widget` value must reproduce the old drawing exactly; `test/widget-designs.test.js` holds it.
- Chrome and answer read one geometry: the band scale. A tiled layout puts the gap in the scale's `padding` (`tileLayout`), so a guide's box and the answer's mark agree and both follow a resize. Don't compute a slot's pixels in a widget.
- The answer's ink is a mark (`answerMark` in `parts.js`); a guide draws the empty control and the chosen option's wash, which are statements derived from the rows. A guide rect paints under the marks and every other guide node over them, so a control drawn over the answer has `fill: 'none'`.
- A card is one `composite` (`card` in `parts.js`): the body `rect` first with the only edit, the other parts inert, the glyph given no channels or edits of its own. Parts are placed by constant `x` from the card's edge.
- A widget resolves its theme once and pins the resolved `widget` tokens on `spec.theme`, so its marks (painted when it was built) and its guides (painted each frame) cannot disagree.
- A guide a widget uses only for itself (`rankSlots`, `barTracks`) stays out of `guides.*`: a namespace member is a permanent JSON keyword.
- An option of a fixed shape (`domain`, a list, a count, one of a set) has an entry in `SHAPES` in `widgets/shared.js`. `defineWidget` checks it: a value the widget cannot use warns `invalid-value` and is dropped, so the widget's default applies. A board's list of items (`items([...keys])`) also names the keys an item reads: any other key warns `unknown-option` with the list, since an item missing its `label` draws blank. Keep the keys equal to the item type in `types.d.ts`.
- The MCP names a board widget by purpose only (`BOARD_DATA` in `packages/mcp/src/recipes.js`); a new board needs a line there, with its data in short.
