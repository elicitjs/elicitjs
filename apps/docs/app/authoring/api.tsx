import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Mark SDK",
    json: false,
    summary: (
      <>
        The functions that every mark factory builds on. Import each function as <code className="inline">authoring.encodeChannel</code>, or by its bare name from <code className="inline">elicitjs/authoring</code>. The dataset holds the rows and the schema declares each domain, so a mark holds neither <code className="inline">data</code> nor a domain.
      </>
    ),
    signatures: [
      "authoring.normalizeMarkOptions(options, { mark, allow }?) → options",
      "authoring.encodeChannel(scales, channels, name, datum, fallback?, index?, data?) → any",
      "authoring.encodeAngle(scales, channels, name, datum, fallback?, index?, data?) → number",
      "authoring.resolveStyle(scales, channels, datum, defaults?, index?, data?) → style",
    ],
    options: [
      {
        name: "build(data, scales, width, height, ctx?)",
        type: "required",
        default: "—",
        desc: (
          <>
            Returns <code className="inline">FeatureNode[]</code>: <code className="inline">circle</code>, <code className="inline">rect</code>, <code className="inline">line</code>, <code className="inline">path</code> and <code className="inline">text</code> nodes. Resolve every position and style through <code className="inline">encodeChannel</code> and <code className="inline">resolveStyle</code>, in place of calling <code className="inline">scale(d[key])</code> yourself. A mark that joins another table reads <code className="inline">tables</code>, <code className="inline">schema</code> and the mark&rsquo;s own <code className="inline">table</code> from <code className="inline">ctx</code>.
          </>
        ),
      },
      {
        name: "authoring.normalizeMarkOptions",
        type: "fn",
        default: "—",
        desc: (
          <>
            Call <code className="inline">normalizeMarkOptions</code> at the top of the factory. The function rewrites top-level shorthands such as <code className="inline">fill</code> and <code className="inline">size</code> into <code className="inline">channels.*.value</code>, and warns on an unknown option.
          </>
        ),
      },
      {
        name: "discreteScale",
        type: "'band' | 'point'",
        default: "—",
        desc: "The scale that the mark needs for a discrete field: 'band' for a mark that fills an interval, such as a bar, and 'point' for a mark at one position, such as a point or a line. Leave discreteScale unset on a mark that only draws spans, such as a rule.",
      },
      {
        name: "channels / edits / id",
        type: "passthrough",
        default: "—",
        desc: "Accept these options on the factory and pass them through. A mark that drops edits takes no gestures. Constraints go on the dataset spec, and a mark given constraints warns.",
      },
      {
        name: "xKey / yKey",
        type: "string",
        default: "from channels",
        desc: "The field names that edits and constraints read back, usually the fields of the x and y channels.",
      },
      {
        name: "pointerEvents",
        type: "per-node",
        default: "engine",
        desc: (
          <>
            Leave <code className="inline">pointerEvents</code> unset on the mark&rsquo;s nodes, so Elicit.js can turn pointer events off on a mark that no edit can grab. Set <code className="inline">pointerEvents</code> per node on a glyph&rsquo;s decoration, such as a path drawn over the handles, so the decoration lets drags through to the handles.
          </>
        ),
      },
    ],
    returns: (
      <>
        A feature object that Elicit.js builds and draws. A mark in the line family also sets <code className="inline">seriesKey</code>, <code className="inline">order</code> and <code className="inline">supportsSeries: true</code>.
      </>
    ),
  },
  {
    name: "Edit SDK",
    json: false,
    summary: (
      <>
        The functions that build edit descriptors, and the helpers that the stock edits use to convert the pointer and pick a target. Use the first of these that does what you need: a stock edit, then <code className="inline">custom</code>, then <code className="inline">makeEdit</code>, then <code className="inline">registerDriver</code>.
      </>
    ),
    signatures: [
      "makeEdit(spec) → Edit",
      "custom(fn, options) → Edit",
      "invertChannel(ch, pointer, center?) → value",
      "recenterSpan(node, chA, chB, pointer) → { a, b }",
      "markCenter(node) → { x, y }",
      "schemaDefaults(schema) → Datum",
      "nearestMark(marks, x, y, threshold) → index | null",
      "registerDriver({ name, onEvent, sessionKeys?, options?, wants?, selects? })",
    ],
    options: [
      {
        name: "makeEdit(spec)",
        type: "→ Edit",
        default: "—",
        desc: (
          <>
            Fills a partial spec into a full descriptor. <code className="inline">gesture</code> defaults to <code className="inline">"drag"</code>, <code className="inline">pick</code> to <code className="inline">"direct"</code>, and <code className="inline">channels</code> to <code className="inline">null</code>, which takes the channel that the edit is placed on. A key that the descriptor does not know passes through onto the edit. A custom driver reads its per-edit options from those keys, as the built-in <code className="inline">edgeInset</code> does.
          </>
        ),
      },
      {
        name: "apply(ctx)",
        type: "fn",
        default: "—",
        desc: (
          <>
            Reads <code className="inline">ctx</code> and returns one of three results. A <b>datum</b> replaces the row at <code className="inline">index</code>. A <b>full array</b> replaces the whole table. <code className="inline">undefined</code> changes nothing. Never mutate <code className="inline">ctx.data</code>.
          </>
        ),
      },
      {
        name: "EditContext",
        type: "ctx",
        default: "—",
        desc: (
          <>
            The context that <code className="inline">apply</code> receives. The context holds <code className="inline">data</code>, <code className="inline">datum</code>, <code className="inline">index</code>, <code className="inline">pointer</code>, <code className="inline">node</code>, <code className="inline">event</code>, the resolved <code className="inline">channels</code>, <code className="inline">markChannels</code>, <code className="inline">scales</code>, <code className="inline">schema</code>, <code className="inline">marks</code> and more.
          </>
        ),
      },
      {
        name: "cardinality",
        type: "'append' | 'appendMany' | 'toggle' | 'delete'",
        default: "—",
        desc: "Tells constraints which row is active when the edit changes the dataset's shape, as a create or a remove does.",
      },
      {
        name: "inverts",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Declares that the edit converts the <b>pointer</b> back through a channel&rsquo;s scale, so that the scale must convert pixels back into values. Set <code className="inline">inverts</code> on any edit that reads <code className="inline">ctx.pointer</code>. The dead-drag guard reads <code className="inline">inverts</code> in place of a list of edit types.
          </>
        ),
      },
      {
        name: "inline",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Declares that the edit opens an inline text editor over the mark on a double-click. You type, then Enter or a blur commits and Escape cancels. <code className="inline">editText</code> sets <code className="inline">inline</code>.
          </>
        ),
      },
      {
        name: "name",
        type: "string",
        default: "null",
        desc: (
          <>
            The name that <code className="inline">chart.control(name)</code> calls the edit by. See <a href="/editing/external-controls">External controls</a>.
          </>
        ),
      },
      {
        name: "scope",
        type: "'line' | 'stack' | 'waffle' | 'trend' | 'network' | 'geo' | 'axis' | 'legend' | 'scale'",
        default: "null",
        desc: (
          <>
            The mark family that the edit needs. Put the family in the edit&rsquo;s name, as in <code className="inline">edit.line.*</code>. Elicit.js warns when the edit sits on a mark of another family.
          </>
        ),
      },
      {
        name: "invertChannel",
        type: "fn",
        default: "—",
        desc: "Converts the pointer into a data value through one resolved channel, as the stock move does. Use invertChannel in place of calling scale.invert yourself.",
      },
    ],
    returns: (
      <>
        Descriptors that Elicit.js routes to the pointer events. Put a lifecycle that spans several events in a <b>driver</b>, in place of an <code className="inline">if (pick === …)</code> branch.
      </>
    ),
  },
  {
    name: "Drivers — authoring.registerDriver",
    json: false,
    summary: (
      <>
        A driver runs a lifecycle across several pointer events, such as <code className="inline">hover</code>, <code className="inline">drag</code> and <code className="inline">click</code>. The built-in drivers include <code className="inline">nearest</code>, <code className="inline">sweep</code>, <code className="inline">draw</code>, <code className="inline">brush</code>, <code className="inline">probe</code> and <code className="inline">plane</code>. Register a new driver when the stock <code className="inline">pick</code> values leave out the lifecycle you need.
      </>
    ),
    signatures: [
      "registerDriver({ name, onEvent(ctx), sessionKeys?, options?, wants?(edit), selects? })",
    ],
    options: [
      {
        name: "wants(edit)",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Claims an edit by capability, such as a relative slide. An edit whose <code className="inline">pick</code> equals the driver&rsquo;s <code className="inline">name</code> reaches the driver without <code className="inline">wants</code>, so <code className="inline">wants</code> never tests <code className="inline">pick</code>.
          </>
        ),
      },
      {
        name: "onEvent(ctx)",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Returns <code className="inline">true</code> when the event changed something that needs a commit or a redraw. <code className="inline">ctx</code> holds <code className="inline">event</code>, <code className="inline">edits</code>, <code className="inline">marks</code>, <code className="inline">session</code>, <code className="inline">preview</code>, <code className="inline">runEdit</code> and <code className="inline">previewEdit</code>.
          </>
        ),
      },
      {
        name: "runEdit / previewEdit",
        type: "(edit, index) → boolean",
        default: "—",
        desc: "runEdit applies the edit through the constraints and commits the result as an undo step. previewEdit applies the edit the same way and parks the result as an uncommitted preview.",
      },
      {
        name: "selects",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Set <code className="inline">selects: true</code> when the driver writes a selection into <code className="inline">session</code>. The driver&rsquo;s edits then draw a catchment ring.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">registerDriver</code> replaces the built-in driver of the same <code className="inline">name</code>, or adds a new <code className="inline">pick</code> value.
      </>
    ),
  },
];
