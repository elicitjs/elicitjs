import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "arc(options) · donut(options)",
    json: ['plot.arc', 'plot.donut'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">donut</code> calls <code className="inline">arc</code> with a default inner radius of 0.55 times the outer radius. <code className="inline">arc()</code> with no options draws a full pie.
      </>
    ),
    signatures: [
      "arc({ channels, outerRadius, innerRadius, padAngle, arc, start, end, handles, handleSize, handleColor, edits, id }) → Mark",
      "donut(options) → Mark",
    ],
    options: [
      {
        name: "outerRadius",
        type: "number",
        default: "fits the slot",
        desc: (
          <>
            Sets the outer radius in px for every donut. Without <code className="inline">outerRadius</code>, a <code className="inline">size</code> channel sets each donut&rsquo;s radius. With neither, the radius fits the slot: 0.42 of a band cell, 0.14 of the smaller plot dimension for several donuts in a scatter, or 0.4 of it for a single donut.
          </>
        ),
      },
      {
        name: "innerRadius",
        type: "number",
        default: "0",
        desc: (
          <>
            Sets the inner radius. A value above 0 draws a donut. A value in <code className="inline">(0, 1]</code> sets a <b>ratio</b> of the outer radius, so a fitted or <code className="inline">size</code>-driven donut keeps its proportions. A value above 1 sets px, capped at 0.95 of the outer radius. <code className="inline">donut()</code> defaults <code className="inline">innerRadius</code> to 0.55 of the outer radius.
          </>
        ),
      },
      {
        name: "padAngle",
        type: "number",
        default: "0",
        desc: "Sets the gap between slices, in degrees.",
      },
      {
        name: "arc",
        type: "'semi' | 'full'",
        default: "'full'",
        desc: (
          <>
            Sets the angular span of the whole pie. <code className="inline">'semi'</code> draws the top half, from left to right.
          </>
        ),
      },
      {
        name: "start / end",
        type: "number",
        default: "-180 / 180",
        desc: (
          <>
            Set the span in degrees, measured counter-clockwise from 3 o&rsquo;clock: 0° points right and 90° points up. The sign of the span sets the direction: <code className="inline">start: 90, end: -270</code> runs clockwise from 12 o&rsquo;clock. When both are given, <code className="inline">start</code> and <code className="inline">end</code> override <code className="inline">arc</code>.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit | Edit[]",
        default: "—",
        desc: (
          <>
            Takes the slice edits <code className="inline">edit.stack.cut()</code>,{" "}
            <code className="inline">edit.stack.edge()</code> and{" "}
            <code className="inline">edit.stack.merge()</code>. A stack edit draws a handle on each
            interior boundary, so <em>n</em> slices take <em>n</em> − 1 handles. The seam at the
            start of the span has no handle and stays fixed.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | 'hit'",
        default: "true with a stack edit",
        desc: (
          <>
            When <code className="inline">handles</code> is unset, the boundary dots draw once the arc has an <code className="inline">edit.stack.*</code> edit. <code className="inline">true</code> always draws the dots, as ink on a pie with no edit. <code className="inline">'hit'</code> keeps each boundary grabbable and draws no dot. <code className="inline">false</code> neither draws the dots nor lets the pointer grab a boundary.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Sets the radius of each boundary handle, in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            Sets the fill of the boundary handles. <code className="inline">handleColor</code> defaults to the theme&rsquo;s <code className="inline">handle</code> colour.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "theta",
        type: "magnitude field",
        desc: (
          <>
            Sets each slice&rsquo;s size in data units. Elicit.js divides each value by the sum over the donut&rsquo;s rows. A negative or non-finite value draws no slice. <code className="inline">theta</code> is the polar position channel, as in Vega-Lite. <code className="inline">angle</code> rotates a mark in place, and <code className="inline">{'{'} value {'}'}</code> sets a visual constant on any channel. <code className="inline">arc</code> reads <code className="inline">theta</code> without a scale, so the arc draws no radial axis and no legend for <code className="inline">theta</code>.
          </>
        ),
      },
      {
        name: "stack",
        type: "categorical | ordinal field",
        desc: (
          <>
            Optional. Names each slice and orders the slices by the field&rsquo;s schema domain, or by first appearance when the schema declares no domain. Without <code className="inline">stack</code>, the slices follow data order. <code className="inline">edit.stack.cut()</code> writes the new slice&rsquo;s category into the <code className="inline">stack</code> field, so a cut requires the channel.
          </>
        ),
      },
      {
        name: "fill",
        type: "ordinal | const",
        desc: "Sets each slice's colour.",
      },
      {
        name: "x / y",
        type: "field | const",
        desc: (
          <>
            Place the donut&rsquo;s centre. Bind a field to draw one donut per distinct value, in a band of the axis or at a scatter position. Unbound, <code className="inline">x</code> and <code className="inline">y</code> place one donut at the plot&rsquo;s centre.
          </>
        ),
      },
      {
        name: "size",
        type: "field | const",
        desc: (
          <>
            Optional. Sets each donut&rsquo;s outer radius through the size scale, for example from turnout. An explicit <code className="inline">outerRadius</code> overrides <code className="inline">size</code>.
          </>
        ),
      },
      {
        name: "radius",
        type: "linear | sqrt",
        desc: (
          <>
            Sets each slice&rsquo;s outer radius, for a rose plot, through a radius scale whose range runs from <code className="inline">innerRadius</code> to <code className="inline">outerRadius</code>. <code className="inline">scale: &apos;sqrt&apos;</code> makes a slice&rsquo;s area grow with the value. <code className="inline">edit: move()</code> lets the reader drag a slice&rsquo;s rim. <code className="inline">radius</code> overrides <code className="inline">size</code>. <code className="inline">axisRadial(&#123; channel: &apos;radius&apos; &#125;)</code> draws a key for the radius scale.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one filled <code className="inline">path</code> per row, and one handle per interior boundary when the arc has a stack edit.
      </>
    ),
  },
];
