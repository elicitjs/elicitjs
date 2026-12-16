import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ui.attach(chart, parts, options?)",
    json: false,
    summary: (
      <>
        Places parts over a chart. Once the chart has drawn, Elicit.js adds one HTML element, the layer, over the chart&rsquo;s drawing. Parts write through <a href="/editing/external-controls">external control</a>, so the spec still declares what can change.
      </>
    ),
    signatures: [
      "const layer = ui.attach(chart, [ui.contextMenu(), ui.handles()]);",
      "layer.detach();",
    ],
    options: [
      { name: "chart", type: "Chart", default: "—", desc: <>The chart that <code className="inline">Elicit(spec)</code> or <code className="inline">dataset.chart(spec)</code> returns.</> },
      { name: "parts", type: "UiPart | UiPart[]", default: "—", desc: "The parts to mount. Nested arrays are flattened." },
      { name: "options.motion", type: "boolean | { duration }", default: "false", desc: <>Fades icons, handles and menus in as they appear, and icons and handles out as they go. <code className="inline">true</code> fades over 150 ms. The parts appear at once when the reader&rsquo;s system asks for reduced motion.</> },
    ],
    returns: (
      <>
        <code className="inline">{'{ detach() }'}</code>. <code className="inline">chart.destroy()</code> also detaches the layer.
      </>
    ),
  },
  {
    name: "ui.contextMenu(options?)",
    json: false,
    summary: (
      <>
        Opens a menu when you right-click a mark or empty space. With no <code className="inline">items</code>, the menu offers what the spec&rsquo;s named edits allow: Add on empty space, and a declared value edit&rsquo;s choices and Remove on a row.
      </>
    ),
    signatures: [
      "ui.contextMenu({ items: [{ edit: \"add\" }, { channel: \"fill\" }, { separator: true }, { edit: \"delete\" }] })",
      "ui.contextMenu({ items: ({ view, point }) => [ … ] })",
    ],
    options: [
      { name: "items", type: "MenuEntry[] | (target) => MenuEntry[]", default: "from the named edits", desc: <>The entries, or a function of what was right-clicked: <code className="inline">{'{ view, point }'}</code>, where <code className="inline">view</code> is <code className="inline">null</code> over empty space.</> },
      { name: "entry.edit", type: "string", default: "—", desc: "The name of a declared edit. The edit fires on the row under the pointer, or at the pointer for an edit that adds a row." },
      { name: "entry.channel", type: "string", default: "—", desc: <>A channel of the mark. The menu lists one row per value and checks the current value. On a locked row, the menu lists the values and disables them. With <code className="inline">edit</code> naming an edit that adds a row, each value adds a row with that value.</> },
      { name: "entry.mark", type: "string", default: "the mark under the pointer", desc: <>The <code className="inline">id</code> of the mark that the channel is on.</> },
      { name: "entry.values", type: "any[]", default: "the scale's domain", desc: "The choices, for a channel whose scale lists none." },
      { name: "entry.label", type: "string | false", default: "by kind", desc: <>The row&rsquo;s text, or the heading over a channel&rsquo;s values. <code className="inline">false</code> drops the heading.</> },
      { name: "entry.icon · entry.tone", type: "icon · \"danger\"", default: "by kind", desc: <><code className="inline">icon</code> draws an icon before the label. <code className="inline">tone: "danger"</code> draws the row in the colour for removing.</> },
      { name: "entry.on", type: "\"plane\" | SceneQuery", default: "where it applies", desc: <>Shows the entry only over empty space, or only on the pieces that a <a href="/editing/external-controls#reading">scene query</a> matches: <code className="inline">{'{ mark: "note" }'}</code>.</> },
      { name: "entry.onSelect", type: "(target) => void", default: "—", desc: <>Makes a row of your own, with <code className="inline">label</code>. <code className="inline">onSelect</code> receives <code className="inline">{'{ view, point }'}</code>.</> },
      { name: "entry.separator · entry.heading", type: "true · string", default: "—", desc: <><code className="inline">separator</code> draws a rule between groups. <code className="inline">heading</code> draws a caption over the rows that follow.</> },
    ],
  },
  {
    name: "ui.actions(options?)",
    json: false,
    summary: (
      <>
        Shows icon buttons beside the drawn piece that the pointer is near, or on the selected row. An item drives a named edit or runs your own function.
      </>
    ),
    signatures: [
      "ui.actions({ on: { mark: \"note\" }, items: [{ edit: \"delete\", icon: \"trash\", label: \"Remove\", tone: \"danger\" }] })",
    ],
    options: [
      { name: "on", type: "{ mark?, table?, index?, channel?, side? }", default: "every row's pieces", desc: "The drawn pieces that get the icons." },
      { name: "items", type: "ActionItem[]", default: "[]", desc: <>Each item has <code className="inline">icon</code> and <code className="inline">label</code>, then <code className="inline">edit</code>, the name of an edit, or <code className="inline">onClick(view)</code>. <code className="inline">show(view)</code> returns <code className="inline">false</code> to leave the icon out on a piece. <code className="inline">tone: "danger"</code> marks an icon that removes.</> },
      { name: "reach", type: "number", default: "24", desc: "How near the pointer must come, in pixels." },
      { name: "placement", type: "\"top-right\" | \"top\" | \"right\" | …", default: "\"top-right\"", desc: "The side or corner of the piece that the icons sit on." },
    ],
    returns: (
      <>
        Elicit.js leaves out an item whose edit cannot run on the row, such as an edit for another stage or an edit on a locked row.
      </>
    ),
  },
  {
    name: "ui.handles(options?)",
    json: false,
    summary: (
      <>
        Puts grips on a mark&rsquo;s box that resize the box along the sides it sizes from a field, turn the box or move the box. Elicit.js records each drag as one undo step.
      </>
    ),
    signatures: [
      "width: { field: \"w\", scale: { range: [70, 260] } }   // on the mark",
      "ui.handles({ on: { mark: \"note\" } })",
      "ui.handles({ on: { mark: \"note\" }, rotate: true, move: true })",
    ],
    options: [
      { name: "on", type: "{ mark?, table?, index?, channel?, side? }", default: "every row of the first mark that binds a field a grip writes", desc: <>The mark and the rows that get grips, as a scene query. A row gets grips when any of its pieces matches, and the grips sit on the row&rsquo;s body. With no <code className="inline">mark</code>, the grips go on the first mark that binds a field for one of the requested grips: <code className="inline">width</code> or <code className="inline">height</code> for <code className="inline">resize</code>, <code className="inline">angle</code> for <code className="inline">rotate</code>, and <code className="inline">x</code> or <code className="inline">y</code> for <code className="inline">move</code>.</> },
      { name: "resize", type: "boolean", default: "true", desc: <>Adds grips on the left and right where the mark binds <code className="inline">width</code>, and on the top and bottom where the mark binds <code className="inline">height</code>. A grip moves its own side and holds the opposite side still.</> },
      { name: "rotate", type: "boolean", default: "false", desc: <>Adds a grip above the box that turns the box about its centre and writes the field on the mark&rsquo;s <code className="inline">angle</code> channel. Shift snaps the turn to steps of 15&deg;.</> },
      { name: "move", type: "boolean", default: "false", desc: <>Adds a grip below the box that moves the box and writes the fields on the mark&rsquo;s <code className="inline">x</code> and <code className="inline">y</code> channels.</> },
    ],
    returns: (
      <>
        Where a row already has a handle in the middle of a side, such as a port, the grips sit at the corners and keep at least 20 px from every port.
      </>
    ),
  },
  {
    name: "ui.custom(mount)",
    json: false,
    summary: (
      <>
        Builds a part from your own code. <code className="inline">mount(ctx)</code> builds the part in the layer and may return a function that removes the part.
      </>
    ),
    signatures: [
      "ui.custom((ctx) => { … return () => { … }; })",
    ],
    options: [
      { name: "ctx.chart", type: "Chart", default: "—", desc: "The chart that the layer covers." },
      { name: "ctx.layer", type: "HTMLElement", default: "—", desc: <>The layer element. The layer passes the pointer through to the chart, and a control you add takes the pointer by setting its own <code className="inline">pointer-events</code>.</> },
      { name: "ctx.place(el, anchor, placement?)", type: "→ () => void", default: "—", desc: <>Keeps <code className="inline">el</code> on an anchor: a point in plot pixels, a scene view, or a function read on each render. <code className="inline">placement</code> takes <code className="inline">{'{ at, offset, dx, dy }'}</code>, or a function that returns one. An anchor of <code className="inline">null</code> hides the element. Returns a function that stops placing the element and removes it.</> },
      { name: "ctx.refresh()", type: "void", default: "—", desc: "Places every element again now, after you change what an element is anchored to." },
      { name: "ctx.button(options)", type: "→ HTMLButtonElement", default: "—", desc: <>Builds an icon button from <code className="inline">{'{ icon, label, tone, onClick }'}</code>. <code className="inline">label</code> sets the button&rsquo;s accessible name.</> },
      { name: "ctx.menu(items, at)", type: "→ { element, close() }", default: "—", desc: <>Opens a menu at a point in plot pixels. Each row takes the form <code className="inline">{'{ label, icon, swatch, checked, disabled, tone, onSelect }'}</code>, <code className="inline">{'{ separator: true }'}</code> or <code className="inline">{'{ heading }'}</code>.</> },
      { name: "ctx.icon(icon)", type: "→ Element", default: "—", desc: "Builds an icon element from a name, SVG markup or an element." },
      { name: "ctx.onRender(cb)", type: "→ () => void", default: "—", desc: <>Runs <code className="inline">cb</code> after each frame the chart draws.</> },
      { name: "ctx.onPointer(cb)", type: "→ () => void", default: "—", desc: <>Reports the pointer over the chart as <code className="inline">{'{ type, point, event }'}</code>. <code className="inline">type</code> takes <code className="inline">"move"</code>, once per frame, <code className="inline">"leave"</code>, or <code className="inline">"menu"</code> for a right-click. Call <code className="inline">event.preventDefault()</code> on a <code className="inline">"menu"</code> event to take the right-click from the browser. <code className="inline">point</code> is in plot pixels.</> },
      { name: "ctx.drag(el, handlers)", type: "→ () => void", default: "—", desc: <>Makes a layer element a drag source, with the handlers <code className="inline">start</code>, <code className="inline">move</code>, <code className="inline">end</code>, <code className="inline">cancel</code> for Escape, and <code className="inline">click</code> for a press that never moved. Each handler receives <code className="inline">{'{ point, dx, dy, event }'}</code>.</> },
      { name: "ctx.capture(handlers)", type: "→ () => void", default: "—", desc: <>Takes the chart&rsquo;s next press for the layer, with the handlers <code className="inline">move</code>, <code className="inline">press</code> and <code className="inline">cancel</code>. The chart&rsquo;s own gestures stay off until you call the returned function.</> },
    ],
  },
  {
    name: "theme.ui · authoring.registerIcon(name, path)",
    json: false,
    summary: (
      <>
        <code className="inline">theme.ui</code> holds the layer&rsquo;s tokens, and <code className="inline">authoring.registerIcon</code> adds an icon name. Elicit.js sets the tokens on the layer as CSS variables named <code className="inline">--elicit-ui-*</code>.
      </>
    ),
    signatures: [
      "theme: { ui: { accent: \"#7c3aed\", size: 26 } }",
      "authoring.registerIcon(\"star\", \"M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4l-3.7 2.1.8-4.2L2 6.4l4.2-.5z\")",
    ],
    options: [
      { name: "surface · ink · muted · border", type: "colour", default: "#ffffff · #1f2937 · #6b7280 · #d5dbe5", desc: <><code className="inline">surface</code> colours the background of menus and buttons. <code className="inline">ink</code> colours labels and icons. <code className="inline">muted</code> colours a heading or an unavailable row. <code className="inline">border</code> colours edges.</> },
      { name: "accent · danger", type: "colour", default: "#2563eb · #dc2626", desc: <><code className="inline">accent</code> colours hover, focus and the active icon. <code className="inline">danger</code> colours an action that removes.</> },
      { name: "shadow", type: "colour", default: "rgba(15, 23, 42, 0.18)", desc: "The shadow under a menu and a button." },
      { name: "radius · size · gap · fontSize", type: "px", default: "8 · 22 · 6 · 12", desc: <><code className="inline">radius</code> rounds a menu&rsquo;s corner. <code className="inline">size</code> sets an icon button&rsquo;s side. <code className="inline">gap</code> sets the space between a mark and its icons. <code className="inline">fontSize</code> sets a menu&rsquo;s text size.</> },
    ],
  },
];
