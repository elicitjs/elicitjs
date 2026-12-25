import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "set(field, value, options?)",
    json: false,
    summary: (
      <>
        Writes one cell of the dataset from outside any chart. A dataset and every chart on the dataset carry <code className="inline">set</code>. <code className="inline">set</code> runs the dataset&rsquo;s constraints, then the lock, as an edit does. An edit&rsquo;s own <code className="inline">constrain</code> does not run. Elicit.js records the write as one undo step, fires <code className="inline">change</code> and redraws every chart on the dataset. See <a href="/dataset#set">Datasets &amp; linked charts</a>.
      </>
    ),
    signatures: [
      "chart.set(\"n\", 62)                   // row 0 of the primary table",
      "chart.set(\"n\", \"62\", { index: 2 })   // stored as the number 62",
      "ds.set(\"weight\", 3, { index: 0, table: \"links\" })",
    ],
    returns: (
      <>
        <code className="inline">true</code> when the write commits. <code className="inline">false</code>, with no warning, when a constraint rejects the write or the value is unchanged. <code className="inline">false</code>, with a warning, for an undeclared field, an index out of range, a value the field&rsquo;s type can&rsquo;t hold, a value outside a closed categorical domain or a locked row. <code className="inline">set</code> clamps a value outside a numeric or temporal domain to the domain. <code className="inline">set</code> writes rows that exist. To add a row, replay a <code className="inline">create</code> gesture with <code className="inline">chart.emit</code>, or call <code className="inline">setData</code>.
      </>
    ),
  },
  {
    name: "edit({ name }) · chart.control(name, target?)",
    json: false,
    summary: (
      <>
        Give any edit a <code className="inline">name</code>, then replay the edit&rsquo;s gesture from outside the chart with{' '}
        <code className="inline">chart.control(name)</code>. The control sends the chart the same events that a pointer
        sends, so the constraints, the edit&rsquo;s own <code className="inline">constrain</code>, undo, guides and{' '}
        <code className="inline">on("change")</code> all run as they do for a pointer.
      </>
    ),
    signatures: [
      "move({ name: \"move\", channels: [\"x\", \"y\"] })   // name an edit",
      "const h = chart.control(\"move\", 0);   // handle bound to the edit + datum 0",
      "h.set(value)          // one-shot write (value edit) …",
      "h.set({ x, y })       // … or a data value per channel (positional edit)",
      "h.begin(); h.set(v); h.end();   // live drag → ONE undo entry",
      "h.fire()              // TRIGGER edit (cycle/remove/toggle) — fires its click gesture",
      "h.emit(event)         // raw event to this edit alone, on this row's node",
      "h.cancel()            // abandon an open stroke",
      "chart.control(\"link\", { index: 0, channel: \"port\", side: \"right\" })   // one handle of a row",
      "h.accepts()           // what the channel's scale allows",
    ],
    options: [
      {
        name: "edit.name",
        type: "string",
        default: "null",
        desc: (
          <>
            The name that <code className="inline">chart.control</code> uses to find the edit. For an unnamed edit, pass the descriptor from <code className="inline">chart.edits()</code> to <code className="inline">chart.control</code>.
          </>
        ),
      },
      {
        name: "control(name, target?)",
        type: "→ EditControl",
        default: "target: 0",
        desc: (
          <>
            Returns a handle for an edit and a row. Pass a name or a descriptor from <code className="inline">chart.edits()</code>. <code className="inline">target</code> is a row index, or <code className="inline">{'{ index, channel, side }'}</code> to name one of the row&rsquo;s handles: a port&rsquo;s side, or a link&rsquo;s <code className="inline">"source"</code> or <code className="inline">"target"</code> end. The control skips the edit&rsquo;s <code className="inline">when</code>. The handle finds the edit again on each call. The index counts the rows in <code className="inline">getData()</code>, leaving out context rows.
          </>
        ),
      },
      {
        name: "h.set(value)",
        type: "void",
        default: "—",
        desc: (
          <>
            Writes a <b>data</b> value: a scalar for a single-channel edit, or a map keyed by channel or field for a multi-channel edit. An axis that the value leaves out keeps its current position. <code className="inline">set</code> drives a direct edit, or a <code className="inline">nearest</code> or <code className="inline">sweep</code> pick on the control&rsquo;s row. Other plane edits log a warning. Drive those edits with <code className="inline">chart.emit</code>.
          </>
        ),
      },
      {
        name: "h.begin() / h.end()",
        type: "void",
        default: "—",
        desc: (
          <>
            Bracket a live drag, so every <code className="inline">set</code> between the two calls makes one <a href="/editing/history">undo</a> step, as a pointer drag does. <code className="inline">end()</code> releases at the last position of the stroke&rsquo;s pointer, so a connect or a rewire drops there. <code className="inline">begin({'{ x, y }'})</code> presses at that plot pixel in place of the row&rsquo;s own position.
          </>
        ),
      },
      {
        name: "h.cancel()",
        type: "void",
        default: "—",
        desc: (
          <>
            Abandons the stroke that <code className="inline">begin()</code> opened, with no release. An edit that commits on release writes nothing. The values that earlier ticks wrote stay, as one undo step.
          </>
        ),
      },
      {
        name: "h.fire()",
        type: "void",
        default: "—",
        desc: (
          <>
            Runs an edit that takes no value, such as <code className="inline">cycle</code>, <code className="inline">remove</code> or <code className="inline">toggle</code>, by sending the edit&rsquo;s own gesture on the row. <code className="inline">fire(gesture)</code> sends that gesture instead.
          </>
        ),
      },
      {
        name: "h.accepts()",
        type: "→ object | null",
        default: "—",
        desc: (
          <>
            Returns what the channel&rsquo;s scale accepts: <code className="inline">{'{ field, type, kind, temporal, invertible, domain, values, range }'}</code>. On a discrete channel, <code className="inline">values</code> lists the accepted values. On a continuous channel, <code className="inline">values</code> is <code className="inline">null</code> and <code className="inline">domain</code> holds the accepted range. A picker or a slider reads <code className="inline">accepts()</code> to offer only accepted values. For an edit that takes a set, such as <code className="inline">edit.sets.toggle()</code>, <code className="inline">domain</code> lists every set key and <code className="inline">values</code> lists the keys that the constraints accept at the time of the call.
          </>
        ),
      },
      {
        name: "h.emit(event)",
        type: "void",
        default: "—",
        desc: (
          <>
            Sends a raw event to this edit alone, on the edit&rsquo;s node for the row. A plane edit takes the event at the event&rsquo;s <code className="inline">x</code> and <code className="inline">y</code>. Use <code className="inline">emit</code> when you already hold pixel positions.
          </>
        ),
      },
    ],
    returns: (
      <>
        Every method sends events through the chart&rsquo;s usual handling, so a constraint checks an external write as it checks a drag.
      </>
    ),
  },
  {
    name: "chart.transaction(run) · chart.transaction()",
    json: false,
    summary: (
      <>
        Groups writes into one undo step. With a synchronous callback, the group closes when the callback returns or throws. Writes completed before a throw stay in the dataset. <code className="inline">change</code> still fires for each write.
      </>
    ),
    signatures: [
      "chart.transaction(() => { /* writes */ });",
      "const end = chart.transaction();",
      "chart.set(\"w\", 140, { index: 0 }); chart.set(\"x\", 30, { index: 0 });",
      "end();",
    ],
    returns: (
      <>
        With a callback, <code className="inline">transaction</code> returns nothing. With no arguments, <code className="inline">transaction</code> returns a function that closes the group. Undo, redo and <code className="inline">setData</code> close an open transaction. A second call to the closing function has no effect.
      </>
    ),
  },
  {
    name: "chart.scene · hit · scale · edits · metrics",
    json: false,
    summary: (
      <>
        Reads the drawn chart, for UI that you place over the chart. Each method returns a copy of the current frame, so read again in <code className="inline">on("render")</code>. Positions are in plot pixels.
      </>
    ),
    signatures: [
      "chart.scene({ mark: \"note\", index: 2 })   // the row's drawn pieces",
      "chart.hit({ x, y }, { reach: 12 })       // the piece at, or nearest, a point",
      "chart.scale(\"x\", { mark: \"note\" }).invert(px)",
      "chart.edits({ mark: \"note\", index: 2 })   // the edits that row answers to",
      "chart.metrics()                          // { width, height, margins, innerWidth, innerHeight, scale }",
      "chart.toInner({ x: e.clientX, y: e.clientY })   // page -> plot pixels; toClient is the inverse",
      "chart.on(\"render\", () => { … })           // after every frame",
    ],
    options: [
      { name: "scene(query?)", type: "→ SceneView[]", default: "every piece", desc: (<>One view for each drawn piece, in paint order: <code className="inline">{'{ mark, table, index, type, channel, side, box, center, angle, route, labelPoint, datum, hovered, selected, grabbed, visible, editable, locked }'}</code>. A link&rsquo;s <code className="inline">route</code> holds the link&rsquo;s drawn line as <code className="inline">[x, y]</code> points, and <code className="inline">labelPoint</code> holds the centre of the link&rsquo;s label. Both are <code className="inline">null</code> on other pieces. <code className="inline">query</code> takes <code className="inline">{'{ mark, table, index, channel, side }'}</code>. <code className="inline">index</code> counts the rows that <code className="inline">getData()</code> reports. <code className="inline">visible</code> is <code className="inline">false</code> for a port or a link end that the chart hides.</>) },
      { name: "hit(point, { reach }?)", type: "→ SceneView | null", default: "reach: 0", desc: (<>The topmost visible piece at a point, or the nearest piece within <code className="inline">reach</code> pixels.</>) },
      { name: "scale(channel, { mark, index }?)", type: "→ object | null", default: "the chart's shared scale", desc: (<><code className="inline">{'{ channel, field, table, encode, invert, paired, domain, range, kind, temporal, invertible }'}</code>. <code className="inline">invert</code> is <code className="inline">null</code> on a scale that cannot convert a pixel back into a value. <code className="inline">paired</code> names the partner axis of a map&rsquo;s <code className="inline">lon</code> or <code className="inline">lat</code>, and is <code className="inline">null</code> on any other scale. <code className="inline">scale()</code> returns <code className="inline">null</code> when no field is bound on the channel.</>) },
      { name: "edits(query?)", type: "→ EditInfo[]", default: "every edit", desc: (<><code className="inline">{'{ name, type, gesture, pick, channels, fields, mark, table, cardinality, action?, available }'}</code>. <code className="inline">available</code> is <code className="inline">true</code> when the edit can run now: the edit&rsquo;s stage is current, the row is unlocked, a link from a port has somewhere to land, and, for a click or a commit that takes no value, firing the edit on the row would change a value. A reverse on a link whose opposite link already exists is unavailable. <code className="inline">action</code> appears only on edits that share a type, such as the <code className="inline">&apos;add&apos;</code>, <code className="inline">&apos;rename&apos;</code> and <code className="inline">&apos;remove&apos;</code> of <code className="inline">scale.categories</code>.</>) },
      { name: "metrics()", type: "→ object", default: "—", desc: (<>Returns the chart&rsquo;s size and margins in chart pixels. <code className="inline">scale</code> holds the CSS pixels per chart pixel, and stays <code className="inline">1</code> unless <code className="inline">responsive: "scale"</code> stretches the drawing.</>) },
      { name: "toInner(point) · toClient(point)", type: "→ { x, y }", default: "—", desc: "Convert between the page's viewport pixels and plot pixels." },
      { name: "on(\"render\", cb) · on(\"destroy\", cb)", type: "→ unsubscribe", default: "—", desc: (<><code className="inline">render</code> fires after each frame the chart draws. <code className="inline">destroy</code> fires once, when the chart is destroyed.</>) },
      { name: "chart.theme", type: "Theme", default: "—", desc: "A copy of the resolved theme." },
      { name: "chart.destroyed", type: "boolean", default: "false", desc: (<><code className="inline">true</code> once <code className="inline">destroy()</code> has run. Elicit.js defines <code className="inline">destroyed</code> as a getter with no setter. Check <code className="inline">destroyed</code> before you attach UI to a chart. <code className="inline">ui.attach</code> checks <code className="inline">destroyed</code> and attaches nothing to a destroyed chart.</>) },
    ],
  },
  {
    name: "set(options?)",
    json: false,
    summary: (
      <>
        A value edit that writes a value into a channel&rsquo;s field: a quantitative, colour, categorical or temporal value.{' '}
        <code className="inline">set</code> takes the <code className="inline">commit</code> gesture, the counterpart of the
        positional edits, so a picker or a slider outside the chart drives <code className="inline">set</code> through{' '}
        <code className="inline">control(name).set(value)</code>. <code className="inline">editText</code>{' '}
        is the text form of <code className="inline">set</code>.
      </>
    ),
    signatures: [
      "fill: { field: \"group\", edit: set({ name: \"category\" }) }",
      "chart.control(\"category\", i).set(\"B\")",
    ],
  },
  {
    name: "select() · chart.select · chart.selectWhere",
    json: false,
    summary: (
      <>
        Elicit.js keeps the selection beside the data, in no column of the rows. Put{' '}
        <code className="inline">edit.select()</code> on a mark to select a row by a click. Set the same selection
        from outside with <code className="inline">chart.select(index)</code>, for one row, or{' '}
        <code className="inline">chart.selectWhere(field, value)</code>, for the first matching row. Pass a predicate to <code className="inline">selectWhere</code> to select by a condition. Both forms of <code className="inline">selectWhere</code> take <code className="inline">{"{ all: true }"}</code> to select every match.
        The chart outlines the selected row, and a legend picker&rsquo;s{' '}
        <code className="inline">row</code> defaults to the selected row. A <code className="inline">select</code> event
        fires. <code className="inline">on("change")</code> does not fire, and <code className="inline">getData()</code> returns the same rows.
      </>
    ),
    signatures: [
      "edits: [ select() ]            // click a mark to select it",
      "chart.select(2)                   // select a SPECIFIC item by index",
      "chart.selectWhere(row => row.value > 10, { all: true })",
      "chart.selectWhere(\"group\", \"North\")  // select by CATEGORY (first match)",
      "chart.getSelection()             // → the lowest index | null",
      "chart.clearSelection()           // deselect all",
      "chart.on(\"select\", (i, all) => …)  // selection changed (no data moved)",
    ],
  },
  {
    name: "chart.setDomain(field, domain, options)",
    json: false,
    summary: (
      <>
        Writes a field&rsquo;s <b>domain</b> from outside the chart, such as from a zoom button or a reset control. The write commits as a wheel zoom, a pan or an axis drag does: as one undo step that fires <code className="inline">change</code>, and every chart on the dataset redraws. Pass <code className="inline">null</code> to restore the declared domain. A temporal end may be an ISO string. A <code className="inline">null</code> at one end of a numeric or temporal domain removes the limit on that side. See <a href="/editing/axis#set-domain">Setting a domain from outside the chart</a>.
      </>
    ),
    signatures: [
      "chart.setDomain(\"x\", [20, 40])            // → true",
      "chart.setDomain(\"x\", null)                // restore the declared domain",
      "chart.setDomain(\"weight\", [0, 5], { table: \"links\" })",
    ],
  },
  {
    name: "chart.emit(event)",
    json: false,
    summary: (
      <>
        Sends a gesture event to the chart, in the shape that a renderer sends. <code className="inline">x</code> and{' '}
        <code className="inline">y</code> are plot pixels, measured inside the margins. Prefer{' '}
        <code className="inline">control</code>, which converts a data value into pixels for you. An event with no <code className="inline">node</code> names no row, so the chart takes the event as a plane gesture: a click that a <code className="inline">create()</code> answers, or a drag that a sweep answers. To aim at one row, use <code className="inline">control(name, index)</code>.
      </>
    ),
    signatures: [
      "chart.emit({ type: \"click\", x: 120, y: 80 })                    // a plane gesture",
      "chart.control(name, index).set(value)                           // a value, on one row",
      "chart.control(name, index).emit({ type: \"drag\", x, y })         // a pointer event, on one row",
    ],
  },
];
