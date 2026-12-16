import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "The Edit descriptor",
    json: ['edit'],
    summary: (
      <>
        Every edit factory (<code className="inline">edit.*</code>) returns this shape, which <code className="inline">authoring.makeEdit</code> builds. Each named factory fixes a <code className="inline">gesture</code> and an <code className="inline">apply</code>, the function that converts the gesture back into data. <code className="inline">apply(ctx)</code> reads the context without changing it, and returns a datum for a direct edit, a full array for a whole-dataset edit, or <code className="inline">undefined</code> to change nothing.
      </>
    ),
    options: [
      {
        name: "gesture",
        type: "'drag'|'click'|'dblclick'|'commit'|'wheel'",
        default: "'drag'",
        desc: (
          <>
            The gesture that fires the edit. A <code className="inline">commit</code> gesture carries a value from an inline editor or an external control. A <code className="inline">wheel</code> gesture fires on each wheel tick over the plot.
          </>
        ),
      },
      {
        name: "channels",
        type: "string[] | null",
        default: "null",
        desc: (
          <>
            The names of the channels that the edit writes. With <code className="inline">null</code>, the edit writes the channel that it is placed on.
          </>
        ),
      },
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "null",
        desc: (
          <>
            A predicate that decides whether this edit takes the gesture, for example only while Shift is held. Elicit.js calls <code className="inline">when</code> for a drag once, at the press, and keeps the answer until the release. See <code className="inline">edit.when</code>.
          </>
        ),
      },
      {
        name: "pick",
        type: "'direct'|'nearest'|'plane'|'probe'|'sweep'|'draw'|'brush'|'brushRect'|'moveSeries'|'slide'|'pan'|string",
        default: "'direct'",
        desc: (
          <>
            How the gesture finds its target. Every pick except <code className="inline">direct</code> runs through a driver. Register your own driver with <code className="inline">authoring.registerDriver</code> and give the driver&rsquo;s name here. Each edit accepts the picks that fit what the edit writes. For any other pick, Elicit.js logs a warning, and the edit keeps its default pick.
          </>
        ),
      },
      {
        name: "threshold",
        type: "number",
        default: "40",
        desc: (
          <>
            The radius in pixels within which a <code className="inline">nearest</code>-style pick finds a mark. <code className="inline">edit.line.moveSeries</code> defaults to <code className="inline">6</code>, and an axis handle to <code className="inline">14</code>.
          </>
        ),
      },
      {
        name: "scope",
        type: "null | 'line' | 'stack' | 'waffle' | 'trend' | 'network' | 'geo' | 'axis' | 'view' | 'legend' | 'scale'",
        default: "null",
        desc: "The mark capability that this edit requires. When the mark lacks the capability, Elicit.js logs a warning.",
      },
      {
        name: "constrain",
        type: "Constraint[]",
        default: "[]",
        desc: (
          <>
            Constraints that run only when this edit commits. Put a constraint that must hold for every edit in the spec&rsquo;s <code className="inline">constraints</code>.
          </>
        ),
      },
      {
        name: "guide",
        type: "boolean | object",
        default: "null",
        desc: (
          <>
            With <code className="inline">true</code>, the edit draws its own guide: the constraint bounds and the snap ring. With <code className="inline">guide</code> unset, a <code className="inline">nearest</code> pick draws the snap ring alone, and <code className="inline">false</code> draws nothing. An object turns each part on or off and styles the part; see <a href="/guides/edit">Edit guides</a>.
          </>
        ),
      },
      {
        name: "name",
        type: "string",
        default: "null",
        desc: (
          <>
            The name that an external control passes to <code className="inline">chart.control(name)</code> to run this edit. See <a href="/editing/external-controls">External controls</a>. An edit without a name runs only from the pointer and the keyboard.
          </>
        ),
      },
      {
        name: "channel",
        type: "string",
        default: "—",
        desc: (
          <>
            One channel name, in place of <code className="inline">channels</code>. Every factory takes either option. When both are given, <code className="inline">channel</code> wins, and <code className="inline">channel</code> also overrides a factory&rsquo;s default <code className="inline">channels</code>.
          </>
        ),
      },
      {
        name: "cursor",
        type: "string",
        default: "from the edit",
        desc: (
          <>
            The CSS cursor over the edit&rsquo;s marks, or over empty space for a plane edit. The default depends on the edit; see <a href="/editing#cursors">Cursors</a>. Set <code className="inline">cursor</code> to choose another, as in <code className="inline">move({"{"} cursor: &quot;grab&quot; {"}"})</code>.
          </>
        ),
      },
      {
        name: "stage",
        type: "number",
        default: "null",
        desc: (
          <>
            The edit fires only while the chart&rsquo;s current stage equals <code className="inline">stage</code>. With <code className="inline">null</code>, the edit fires on every stage. See <a href="/editing/probe#basics">Stages</a>.
          </>
        ),
      },
      {
        name: "advance",
        type: "boolean",
        default: "true",
        desc: (
          <>
            With <code className="inline">true</code>, a click that settles a <code className="inline">probe</code> edit moves the chart to the next stage. Set <code className="inline">false</code> to commit several times within one stage.
          </>
        ),
      },
      {
        name: "table",
        type: "string",
        default: "the mark's table",
        desc: (
          <>
            The table that this edit writes, by role (<code className="inline">nodes</code>, <code className="inline">links</code>, <code className="inline">nesting</code>) or by name, as in a constraint&rsquo;s <code className="inline">table</code>. A name that matches no table logs a warning, and the edit writes its mark&rsquo;s table. Set <code className="inline">table</code> only on a schema with several tables.
          </>
        ),
      },
      {
        name: "target",
        type: "'domain' | 'selection'",
        default: "—",
        desc: (
          <>
            With <code className="inline">&apos;domain&apos;</code>, the edit writes the schema in place of the dataset. <code className="inline">edit.axis.*</code> and <code className="inline">edit.scale.*</code> set <code className="inline">target</code>; see <a href="/editing/axis">Editing the scale</a>. With <code className="inline">&apos;selection&apos;</code>, the edit changes which row is selected and leaves the dataset unchanged. <code className="inline">edit.select</code> sets <code className="inline">&apos;selection&apos;</code>.
          </>
        ),
      },
      {
        name: "type",
        type: "string",
        default: "—",
        desc: (
          <>
            The edit&rsquo;s kind, written as its dotted path (<code className="inline">move</code>, <code className="inline">line.draw</code>, <code className="inline">geo.brush</code>). Each factory sets <code className="inline">type</code>.
          </>
        ),
      },
      {
        name: "apply",
        type: "(ctx) => datum | data[] | undefined",
        default: "—",
        desc: (
          <>
            The function that converts the gesture into data through the channel&rsquo;s scale. Return a new datum or a new array, and leave <code className="inline">ctx.data</code> unchanged.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. When a gesture matches the edit&rsquo;s <code className="inline">gesture</code> and <code className="inline">pick</code>, Elicit.js builds an <code className="inline">EditContext</code> and calls <code className="inline">apply(ctx)</code>. Three more keys, <code className="inline">cardinality</code>, <code className="inline">inverts</code> and <code className="inline">inline</code>, declare what a new edit does to the dataset; see <a href="/authoring">Authoring</a>.
      </>
    ),
  },
  {
    name: "EditContext (ctx)",
    summary: (
      <>
        The object that Elicit.js passes to <code className="inline">apply(ctx)</code>, to <code className="inline">when(ctx)</code> and to the function given to <code className="inline">custom(fn)</code>. The context holds the gesture in plot pixels, and the mark and scale state that an edit needs to convert the gesture back into data. Elicit.js builds one context each time an edit runs. Read the context, and leave the context unchanged.
      </>
    ),
    options: [
      {
        name: "pointer",
        type: "{ x, y }",
        default: "—",
        desc: (
          <>
            The pointer position in <b>plot pixels</b>, measured from the plot&rsquo;s top-left corner inside the margins. Convert the position into a data value with <code className="inline">ctx.scales.y.invertValue(ctx.pointer.y)</code>.
          </>
        ),
      },
      {
        name: "datum",
        type: "object | undefined",
        default: "—",
        desc: (
          <>
            The row that the edit writes. A <code className="inline">direct</code> or <code className="inline">nearest</code> pick sets <code className="inline">datum</code>. A <code className="inline">plane</code> edit that appends a row receives no <code className="inline">datum</code>.
          </>
        ),
      },
      {
        name: "index",
        type: "number | null",
        default: "—",
        desc: (
          <>
            The position of <code className="inline">datum</code> in <code className="inline">data</code>. When <code className="inline">apply</code> returns a single object, Elicit.js writes the object at <code className="inline">index</code>.
          </>
        ),
      },
      {
        name: "data",
        type: "Datum[]",
        default: "—",
        desc: (
          <>
            Every row of the current dataset. Leave <code className="inline">data</code> unchanged. For a whole-dataset edit, such as <code className="inline">create</code> or <code className="inline">remove</code>, return a new array from <code className="inline">apply</code>.
          </>
        ),
      },
      {
        name: "scales",
        type: "ScaleMap",
        default: "—",
        desc: (
          <>
            The chart&rsquo;s current scales, keyed by channel name (<code className="inline">ctx.scales.x</code>, <code className="inline">ctx.scales.y</code>, …). Each scale provides <code className="inline">invertValue(pixel)</code> and <code className="inline">encode(value)</code>.
          </>
        ),
      },
      {
        name: "channels",
        type: "ResolvedChannel[]",
        default: "—",
        desc: (
          <>
            The channels that this edit writes, each as <code className="inline">{'{'} name, field, scale {'}'}</code>. The list is empty when the edit names no channel, as a bare <code className="inline">custom</code> edit usually does.
          </>
        ),
      },
      {
        name: "markChannels",
        type: "object",
        default: "—",
        desc: (
          <>
            Every channel spec of the mark, keyed by channel name. Read <code className="inline">markChannels</code> to find the field of a channel that the edit does not write.
          </>
        ),
      },
      {
        name: "event",
        type: "Event",
        default: "—",
        desc: (
          <>
            The DOM event, which carries modifier keys such as <code className="inline">shiftKey</code>. To choose between edits by modifier key, use <code className="inline">edit.when</code>.
          </>
        ),
      },
      {
        name: "node",
        type: "FeatureNode | null",
        default: "—",
        desc: (
          <>
            The scene node that the edit acts on: the node under the pointer, or the node that a <code className="inline">nearest</code>, <code className="inline">sweep</code> or <code className="inline">probe</code> pick chose. <code className="inline">node</code> is <code className="inline">null</code> when the gesture names no row, as with a <code className="inline">plane</code> pick.
          </>
        ),
      },
      {
        name: "value",
        type: "any",
        default: "—",
        desc: (
          <>
            The value that a gesture carries in place of a pixel, such as the string that <code className="inline">editText</code> sends on <code className="inline">commit</code>. A pointer gesture leaves <code className="inline">value</code> undefined.
          </>
        ),
      },
      {
        name: "schema, width, height",
        type: "—",
        default: "—",
        desc: (
          <>
            <code className="inline">schema</code> holds the dataset&rsquo;s schema, which an edit reads to mint a row. <code className="inline">width</code> and <code className="inline">height</code> give the plot&rsquo;s inner size in pixels, which <code className="inline">rotate</code> reads to find the plot&rsquo;s centre.
          </>
        ),
      },
    ],
    returns: (
      <>
        A line edit, or an edit that a driver serves, also reads <code className="inline">seriesKey</code>, <code className="inline">connect</code> and the driver&rsquo;s own <code className="inline">session</code>. The TypeScript definitions list every field.
      </>
    ),
  },
  {
    name: "Edit catalogue",
    summary: (
      <>
        A universal edit sits on <code className="inline">edit</code> itself, as <code className="inline">edit.move</code> does. A scoped edit sits under the subject that it edits, and the dotted path also sets the edit&rsquo;s <code className="inline">type</code>: <code className="inline">edit.line.draw()</code> returns <code className="inline">{'{'} type: "line.draw" {'}'}</code>.
      </>
    ),
    options: [
      {
        name: "move · moveSpan · brushSpan · brushRect",
        type: "drag",
        default: "gestures · handles",
        desc: (
          <>
            <code className="inline">move</code> converts the pointer back into a value on each positional channel. <code className="inline">moveSpan</code>, <code className="inline">brushSpan</code> and <code className="inline">brushRect</code> move or resize a span between two endpoints, or a 2-D box.
          </>
        ),
      },
      {
        name: "slide · resize · rotate",
        type: "drag",
        default: "gestures",
        desc: (
          <>
            <code className="inline">slide</code> converts the pointer&rsquo;s travel along an axis into a value. <code className="inline">resize</code> converts the pointer&rsquo;s distance from the mark&rsquo;s centre, and <code className="inline">rotate</code> converts the pointer&rsquo;s angle about a pivot.
          </>
        ),
      },
      {
        name: "cycle · toggle",
        type: "click",
        default: "gestures",
        desc: (
          <>
            <code className="inline">cycle</code> advances a channel to the next value in the channel&rsquo;s domain. <code className="inline">toggle</code> adds a row to an empty slot, or removes the row from an occupied slot.
          </>
        ),
      },
      {
        name: "set",
        type: "commit",
        default: "gestures · external controls",
        desc: (
          <>
            <code className="inline">set</code> writes a value into the channel&rsquo;s field. <code className="inline">set</code> takes the value itself as input, so an external control can drive <code className="inline">set</code>.
          </>
        ),
      },
      {
        name: "rank",
        type: "drag",
        default: "gestures",
        desc: (
          <>
            <code className="inline">rank</code> moves a dragged row to a new place in the order.
          </>
        ),
      },
      {
        name: "create · remove",
        type: "click",
        default: "existence",
        desc: (
          <>
            <code className="inline">create</code> mints a datum at the pointer, and <code className="inline">remove</code> deletes the target row.
          </>
        ),
      },
      {
        name: "editText",
        type: "dblclick",
        default: "sticker",
        desc: (
          <>
            <code className="inline">editText</code> opens an inline editor over the mark on a double-click, and writes the typed string to the row.
          </>
        ),
      },
      {
        name: "select",
        type: "click",
        default: "selection",
        desc: (
          <>
            <code className="inline">select</code> sets which rows the chart selects. The chart keeps the selection in its own state, so <code className="inline">select</code> writes no row and adds no undo step.
          </>
        ),
      },
      {
        name: "custom",
        type: "drag",
        default: "gestures",
        desc: (
          <>
            <code className="inline">custom</code> runs your own <code className="inline">(ctx) ={'>'} …</code> function on the full EditContext, for a change that no named edit makes.
          </>
        ),
      },
      {
        name: "edit.line.*",
        type: "line",
        default: "sweep · existence",
        desc: (
          <>
            <code className="inline">anchor</code>, <code className="inline">newSeries</code>, <code className="inline">draw</code>, <code className="inline">sweep</code>, <code className="inline">removeSeries</code> and <code className="inline">moveSeries</code> add, reshape, move and delete lines. Each one requires a mark that groups points into series.
          </>
        ),
      },
      {
        name: "edit.axis.scale",
        type: "axis",
        default: "axis",
        desc: (
          <>
            <code className="inline">edit.axis.scale</code> writes a positional domain in place of the dataset. Drag an end of the axis to rescale the axis.
          </>
        ),
      },
      {
        name: "edit.view.zoom · pan",
        type: "view",
        default: "view",
        desc: (
          <>
            <code className="inline">zoom</code> and <code className="inline">pan</code> change the view and leave the dataset unchanged. Zoom with the wheel, or drag the plot to pan. Declare both edits in the spec&rsquo;s <code className="inline">view</code>. See <a href="/editing/axis#wheel">Zoom &amp; pan</a>.
          </>
        ),
      },
      {
        name: "edit.scale.categories",
        type: "scale",
        default: "axis · legend",
        desc: (
          <>
            <code className="inline">edit.scale.categories</code> adds, renames and removes categories on an axis or a legend. <code className="inline">categories()</code> returns three edits, so spread the result into <code className="inline">edits</code>.
          </>
        ),
      },
      {
        name: "edit.legend.category · edit.legend.value",
        type: "legend",
        default: "legend",
        desc: (
          <>
            <code className="inline">category</code> and <code className="inline">value</code> turn a legend into an input. Click a swatch to set a category, or drag the ramp handle to set a value.
          </>
        ),
      },
      {
        name: "edit.stack.cut · edge · merge",
        type: "stack",
        default: "sweep · handles",
        desc: (
          <>
            <code className="inline">cut</code> splits a segment in two, <code className="inline">edge</code> moves value across a boundary, and <code className="inline">merge</code> fuses two segments back into one. Each one keeps the stack&rsquo;s total.
          </>
        ),
      },
      {
        name: "edit.trend.*",
        type: "trend",
        default: "trend",
        desc: (
          <>
            <code className="inline">intercept</code>, <code className="inline">slope</code>, <code className="inline">interceptSpread</code> and <code className="inline">slopeSpread</code> edit a parametric line through the line&rsquo;s parameters.
          </>
        ),
      },
      {
        name: "edit.waffle.fill",
        type: "waffle",
        default: "waffle",
        desc: (
          <>
            <code className="inline">fill</code> fills the waffle up to the cell under the pointer.
          </>
        ),
      },
      {
        name: "edit.network.connect · rewire · reverse",
        type: "network",
        default: "network",
        desc: (
          <>
            <code className="inline">connect</code>, <code className="inline">rewire</code> and <code className="inline">reverse</code> add and change the links of a network. Add and delete nodes with <code className="inline">create</code> and <code className="inline">remove</code>.
          </>
        ),
      },
      {
        name: "edit.hierarchy.nest",
        type: "drag",
        default: "hierarchy",
        desc: (
          <>
            <code className="inline">nest</code> moves a dragged node into a container or out of one, and writes the change to the nesting table.
          </>
        ),
      },
      {
        name: "edit.geo.*",
        type: "geo",
        default: "geo",
        desc: (
          <>
            <code className="inline">move</code>, <code className="inline">create</code>, <code className="inline">draw</code>, <code className="inline">moveSeries</code>, <code className="inline">brush</code> and <code className="inline">createRect</code> act like the universal edits on a map&rsquo;s <code className="inline">lon</code> and <code className="inline">lat</code> channels, and place each value through the chart&rsquo;s projection.
          </>
        ),
      },
      {
        name: "edit.when",
        type: "predicate",
        default: "gestures",
        desc: (
          <>
            <code className="inline">edit.when</code> holds the predicates that an edit&rsquo;s <code className="inline">when</code> option takes (<code className="inline">when.shift</code>, <code className="inline">when.alt</code>, …). A predicate picks which edit takes a gesture.
          </>
        ),
      },
    ],
    returns: (
      <>
        <a href="/editing/gestures">Gestures</a>, <a href="/editing/sweep">Sweep</a>, <a href="/editing/existence">Existence</a> and each mark&rsquo;s page list a factory&rsquo;s own options. A face is a composite of ordinary marks, so a face&rsquo;s parameters take the universal edits, and Elicit.js has no <code className="inline">edit.face.*</code> family.
      </>
    ),
  },
];
