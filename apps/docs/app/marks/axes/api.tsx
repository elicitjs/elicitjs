import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "axes (on Elicit)",
    json: ['axis'],
    summary: (
      <>
        The spec&rsquo;s <code className="inline">axes</code> key builds the <code className="inline">axis</code> and <code className="inline">grid</code> elements below for each positional channel. An axis or grid that you compose yourself replaces the one that <code className="inline">axes</code> would build on that channel.
      </>
    ),
    signatures: [
      "axes: false                                  // no axes at all",
      "axes: { x, y, count, origin }                // per-channel config",
      "axes: { y: { grid: true, ticks: 8 } }        // any axis option",
    ],
    options: [
      {
        name: "x / y",
        type: "object | false",
        default: "{}",
        desc: (
          <>
            Options for the channel&rsquo;s axis: any option in the axis table below, plus <code className="inline">grid</code>. <code className="inline">false</code> removes the channel&rsquo;s axis and grid.
          </>
        ),
      },
      {
        name: "count",
        type: "boolean | object",
        default: "false",
        desc: (
          <>
            Draws the <code className="inline">count</code> axis of a counting mark, such as <a href="/marks/waffle">waffle</a> or <a href="/marks/dotstack">dotStack</a>. The count axis sits on the side along which the mark stacks. Pass an object to set the usual axis options.
          </>
        ),
      },
      {
        name: "origin",
        type: "boolean",
        default: "auto",
        desc: (
          <>
            Crosses both axes at zero, in place of the frame on the left and bottom. When the spec has no <code className="inline">axes</code> key and the chart has a <a href="/marks/trend">trend</a> mark, <code className="inline">origin</code> defaults to <code className="inline">true</code>. Set <code className="inline">origin</code> to <code className="inline">true</code> or <code className="inline">false</code> to override the default.
          </>
        ),
      },
    ],
    returns: (
      <>
        The <code className="inline">axis</code> and <code className="inline">grid</code> elements that <code className="inline">axes</code> adds, drawn in the background layer behind the data marks.
      </>
    ),
  },
  {
    name: "axis · axisX · axisY",
    json: ['elements.axis', 'elements.axisX', 'elements.axisY'],
    summary: (
      <>
        Draws a spine, ticks, labels and an optional title for one channel’s scale. Import <code className="inline">elements</code> from <code className="inline">elicitjs</code>, or configure the axis through the <code className="inline">axes</code> key above.
      </>
    ),
    signatures: [
      "axisX({ ticks, tickFormat, title, anchor, transform, grid, … }) → ChartElement",
    ],
    options: [
      {
        name: "channel",
        type: "'x' | 'y'",
        default: "'x'",
        desc: (
          <>
            The channel whose scale the axis draws. <code className="inline">axisX</code> and <code className="inline">axisY</code> set <code className="inline">channel</code>.
          </>
        ),
      },
      {
        name: "anchor",
        type: "'bottom'|'top'|'left'|'right'",
        default: "per axis",
        desc: (
          <>
            The side the axis sits on. <code className="inline">anchor</code> defaults to <code className="inline">'bottom'</code> on x and <code className="inline">'left'</code> on y.
          </>
        ),
      },
      {
        name: "transform",
        type: "(ctx) => {x?,y?}",
        default: "—",
        desc: (
          <>
            Returns <code className="inline">{'{'} x?, y? {'}'}</code> to replace the axis&rsquo;s position, for an axis that crosses at the origin or a centred one-dimensional axis. An axis with a <code className="inline">transform</code> reserves no margin.
          </>
        ),
      },
      {
        name: "ticks",
        type: "number | interval",
        default: "5",
        desc: (
          <>
            The approximate number of ticks on a continuous scale. A temporal scale also takes a d3 time interval, such as <code className="inline">d3.timeMonth</code>, and draws a tick at the start of each interval.
          </>
        ),
      },
      {
        name: "tickValues",
        type: "any[]",
        default: "—",
        desc: (
          <>
            The exact tick values. <code className="inline">tickValues</code> overrides <code className="inline">ticks</code>.
          </>
        ),
      },
      {
        name: "tickFormat",
        type: "string | fn",
        default: "auto",
        desc: (
          <>
            A d3-format string or a formatter function. On a temporal scale, a string is a d3-time-format specifier, such as <code className="inline">"%b %Y"</code>. A <code className="inline">\n</code> in a label starts a second line.
          </>
        ),
      },
      {
        name: "tickSize",
        type: "number | (v, i) => number",
        default: "theme (6)",
        desc: (
          <>
            The tick length in px. <code className="inline">0</code> draws no ticks. A function <code className="inline">(v, i) =&gt; number</code> sets each tick&rsquo;s length.
          </>
        ),
      },
      {
        name: "tickPadding",
        type: "number",
        default: "theme (3)",
        desc: "Gap between a tick's end and its label, in pixels.",
      },
      {
        name: "labelAngle",
        type: "number",
        default: "theme (0)",
        desc: (
          <>
            The rotation of the tick labels in degrees, counter-clockwise like a mark&rsquo;s <code className="inline">angle</code>. The axis reserves the room that the turned labels need.
          </>
        ),
      },
      {
        name: "title",
        type: "string",
        default: "—",
        desc: "The axis title, centred along the axis past the tick labels. A y title turns to run along the axis.",
      },
      {
        name: "titleAngle",
        type: "number",
        default: "90 left · -90 right",
        desc: (
          <>
            The title&rsquo;s rotation in degrees. <code className="inline">0</code> lays a y title flat. An x title stays flat unless <code className="inline">titleAngle</code> is set.
          </>
        ),
      },
      {
        name: "stroke / strokeWidth / line",
        type: "style",
        default: "theme (#6b7280 / 1 / true)",
        desc: (
          <>
            The colour and width of the spine and ticks. <code className="inline">line: false</code> removes the spine. <code className="inline">stroke</code> also takes <code className="inline">(v, i) =&gt; colour</code> for each tick.
          </>
        ),
      },
      {
        name: "fill / fontSize / fontFamily / fontWeight",
        type: "style",
        default: "theme (#374151 / 10)",
        desc: (
          <>
            The paint of the tick labels. A label is text, so <code className="inline">fill</code> sets the label&rsquo;s colour. <code className="inline">fill</code> and <code className="inline">fontWeight</code> also take a function for each tick.
          </>
        ),
      },
      {
        name: "titleFill / titleFontSize / titleFontWeight / titlePadding",
        type: "style",
        default: "theme (label fill / fontSize + 1 / — / 0)",
        desc: (
          <>
            The title&rsquo;s paint, and <code className="inline">titlePadding</code>, the extra gap in px between the labels and the title.
          </>
        ),
      },
      {
        name: "labelAlign / labelOffset",
        type: "'start' | 'middle' | 'end' / number",
        default: "theme (side's own / 0)",
        desc: (
          <>
            <code className="inline">labelAlign</code> sets each tick label&rsquo;s text-anchor, and <code className="inline">labelOffset</code> moves every label along the axis, in px. With a negative <code className="inline">tickPadding</code>, <code className="inline">labelAlign: 'start'</code> on a left axis puts the labels inside the plot.
          </>
        ),
      },
      {
        name: "titleAnchor",
        type: "'start' | 'middle' | 'end'",
        default: "theme ('middle')",
        desc: (
          <>
            Where the title sits along the axis. <code className="inline">'end'</code> places the title at the right of an x axis or the top of a y axis. A flat y title at either end sits beyond that end of the axis, above or below the plot, so leave room in that margin.
          </>
        ),
      },
      {
        name: "offset",
        type: "number",
        default: "0",
        desc: "Moves the axis away from the plot by this many px.",
      },
      {
        name: "grid",
        type: "boolean | grid options",
        default: "false",
        desc: (
          <>
            In the <code className="inline">axes</code> key, <code className="inline">grid: true</code> adds a grid at the axis&rsquo;s ticks, and an object also styles the grid, as with <code className="inline">strokeDash</code> or <code className="inline">zero</code>. On an axis that you compose yourself, <code className="inline">grid</code> draws nothing and logs a warning: add <code className="inline">elements.gridX()</code> or <code className="inline">elements.gridY()</code> beside the axis.
          </>
        ),
      },
      {
        name: "edit / edits",
        type: "Edit / Edit[]",
        default: "—",
        desc: (
          <>
            An axis takes no gesture until you give the axis an edit. <code className="inline">edit.axis.scale()</code> changes the domain when you drag an end of the axis. See <a href="/editing/axis">editing the scale</a>.
          </>
        ),
      },
      {
        name: "field",
        type: "string",
        default: "every field on the scale",
        desc: (
          <>
            Names the one field whose domain an edit on this axis writes. Without <code className="inline">field</code>, an edit on the axis writes the domain of every field on the axis&rsquo;s scale.
          </>
        ),
      },
      {
        name: "table",
        type: "string",
        default: "the primary table",
        desc: "The name of the table that an edit on this axis writes.",
      },
      {
        name: "handleColor / handleSize",
        type: "string / number",
        default: "theme / 5",
        desc: "The colour and size of the grips that an axis edit draws. An axis without an edit draws no grips.",
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "Gives the axis one identity across renders, as on every mark.",
      },
    ],
    returns: (
      <>
        A chart <b>element</b> that draws <code className="inline">line</code> and <code className="inline">text</code> nodes in the background layer, and redraws when the domain changes.
      </>
    ),
  },
  {
    name: "grid · gridX · gridY",
    json: ['elements.grid', 'elements.gridX', 'elements.gridY'],
    summary: "Draws a line across the whole plot at each tick of one channel's scale.",
    signatures: [
      "gridY({ ticks, tickValues, stroke, strokeWidth }) → ChartElement",
    ],
    options: [
      {
        name: "channel",
        type: "'x' | 'y'",
        default: "'x'",
        desc: (
          <>
            The channel whose scale sets the lines. <code className="inline">gridX</code> and <code className="inline">gridY</code> set <code className="inline">channel</code>.
          </>
        ),
      },
      {
        name: "ticks",
        type: "number",
        default: "5",
        desc: "The approximate number of lines on a continuous scale.",
      },
      {
        name: "tickValues",
        type: "any[]",
        default: "—",
        desc: (
          <>
            The exact values at which lines draw. <code className="inline">tickValues</code> overrides <code className="inline">ticks</code>.
          </>
        ),
      },
      {
        name: "stroke / strokeWidth / strokeDash / opacity",
        type: "style",
        default: "theme (#e5e7eb / 1)",
        desc: (
          <>
            The paint of the lines. <code className="inline">stroke</code>, <code className="inline">strokeWidth</code> and <code className="inline">strokeDash</code> also take <code className="inline">(v, i) =&gt; value</code> for each line.
          </>
        ),
      },
      {
        name: "zero",
        type: "boolean | { stroke, strokeWidth, strokeDash }",
        default: "theme (none)",
        desc: (
          <>
            Draws an emphasised line at 0 on a continuous scale whose domain contains 0. <code className="inline">true</code> takes the theme&rsquo;s <code className="inline">grid.zero</code> style, and an object sets a style of its own.
          </>
        ),
      },
      {
        name: "bandPosition",
        type: "number",
        default: "theme (0.5)",
        desc: (
          <>
            On a band scale, the position of each line within its band, from <code className="inline">0</code> at the band&rsquo;s start edge to <code className="inline">1</code> at its end. <code className="inline">0</code> draws the lines between the categories.
          </>
        ),
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "Gives the grid one identity across renders, as on every mark.",
      },
    ],
    returns: (
      <>
        A chart <b>element</b> that draws one <code className="inline">line</code> across the plot at each tick.
      </>
    ),
  },
  {
    name: "rule · ruleX · ruleY",
    json: ['plot.rule', 'plot.ruleX', 'plot.ruleY'],
    summary: (
      <>
        Draws a straight reference line across the plot at a value on one axis. With a pair of endpoint channels, a rule draws a <b>span</b>: a segment at a category, such as a lollipop stem or an error-bar whisker. Put an <code className="inline">edit</code> on an endpoint channel to make that end draggable. Elicit.js sets <code className="inline">pointerEvents: "none"</code> on a rule with no edit, so a whisker passes drags through to the handles beside it.
      </>
    ),
    signatures: [
      "ruleY({ channels: { y: { datum: 50 } } }) → Mark   // reference line at y = 50",
      "ruleX({ channels: { x, y1, y2 } }) → Mark          // span per datum",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            The value channel takes <code className="inline">{'{'} datum {'}'}</code> for one constant rule, or <code className="inline">{'{'} field {'}'}</code> for one rule per row. A <code className="inline">y1</code>/<code className="inline">y2</code> or <code className="inline">x1</code>/<code className="inline">x2</code> channel switches the rule to span mode.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            The axis that carries the reference value: <code className="inline">'vertical'</code> places the value on y. Elicit.js infers <code className="inline">orientation</code> from the channels, and <code className="inline">ruleY</code> and <code className="inline">ruleX</code> set it.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Mark-level edits, as on any mark. An <code className="inline">edit</code> on an endpoint channel makes that endpoint draggable.
          </>
        ),
      },
      {
        name: "discreteScale",
        type: "'band' | 'point'",
        default: "—",
        desc: (
          <>
            The scale type, <code className="inline">'band'</code> or <code className="inline">'point'</code>, of a categorical axis that the rule sits on. <code className="inline">discreteScale</code> stays unset by default, so a composite can set its own.
          </>
        ),
      },
      {
        name: "strokeDash",
        type: "string",
        default: "—",
        desc: (
          <>
            The dash pattern of the line, such as <code className="inline">"4 3"</code>.
          </>
        ),
      },
      {
        name: "stroke, strokeWidth, opacity",
        type: "style",
        default: "stroke: the theme's ink",
        desc: "The line's colour, width and opacity.",
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "datum | field",
        desc: (
          <>
            The reference value. <code className="inline">{'{'} datum: 50 {'}'}</code> takes data units and converts them through the scale. <code className="inline">{'{'} value: 50 {'}'}</code> draws at 50 px.
          </>
        ),
      },
      {
        name: "y1 / y2",
        type: "linear",
        desc: "The ends of a vertical span. With one endpoint, the span starts at the baseline of the value axis.",
      },
      {
        name: "x1 / x2",
        type: "linear",
        desc: "The ends of a horizontal span.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">line</code> per row, across the plot or as a span. A rule whose channels read no field draws one line.
      </>
    ),
  },
];
