import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Channel spec",
    json: ['channel'],
    summary: (
      <>
        One entry in a mark’s <code className="inline">channels</code>: a field, a constant or a function, with an optional <code className="inline">edit</code>. A field’s domain is declared on the schema.
      </>
    ),
    options: [
      {
        name: "field",
        type: "string",
        default: "—",
        desc: "The data field to draw through the channel’s scale.",
      },
      {
        name: "value",
        type: "any",
        default: "—",
        desc: (
          <>
            A constant in visual space, drawn without the scale. <code className="inline">fill: "red"</code> is shorthand for <code className="inline">fill: {'{'} value: "red" {'}'}</code>.
          </>
        ),
      },
      {
        name: "datum",
        type: "any",
        default: "—",
        desc: (
          <>
            A constant in data space, drawn through the scale. <code className="inline">y: {'{'} datum: 25 {'}'}</code> draws at the data value 25.
          </>
        ),
      },
      {
        name: "fn",
        type: "(d, i, data) => any",
        default: "—",
        desc: (
          <>
            A function of <code className="inline">(d, i, data)</code> that returns a visual value for each row, drawn without the scale. <code className="inline">fill: d ={'>'} …</code> is shorthand. A function channel takes no <code className="inline">edit</code>: put the edit on the channel of the field the function reads. The function reruns on every render, so its value follows each edit.
          </>
        ),
      },
      {
        name: "type",
        type: "MeasureType",
        default: "from schema",
        desc: (
          <>
            The field’s data type, for a field the schema leaves out. Declare data types on the schema.
          </>
        ),
      },
      {
        name: "scale",
        type: "string | ScaleSpec | d3 scale | null",
        default: "derived",
        desc: (
          <>
            A scale type, a scale spec or a d3 scale. <code className="inline">null</code> draws the field value as-is, as a pixel or a colour. See <b>Scale forms</b>.
          </>
        ),
      },
      {
        name: "frame",
        type: "number | [lo, hi] | boolean",
        default: "—",
        desc: (
          <>
            Places this channel inside the enclosing <a href="/marks/composite">composite</a>&rsquo;s box and switches the composite to box mode. Shorthand for a <code className="inline">frame</code> scale.
          </>
        ),
      },
      {
        name: "legend",
        type: "boolean | object | null",
        default: "—",
        desc: (
          <>
            Draws a key for this encoding, on a colour, size or other non-positional channel. The axis is the key for x and y. See <a href="/marks/legend">Legend</a>.
          </>
        ),
      },
      {
        name: "edit",
        type: "Edit",
        default: "—",
        desc: "An edit that writes this channel back through the same scale.",
      },
    ],
    returns: (
      <>
        Each axis has one scale across all marks. <code className="inline">x</code>, <code className="inline">x1</code> and <code className="inline">x2</code> share the x scale, and the x domain spans the schema domains of every field on x. An error bar’s <code className="inline">mean</code>, <code className="inline">lo</code> and <code className="inline">hi</code> share one y axis. A mark’s <code className="inline">build</code> reads the scales as <code className="inline">scales.x</code>, <code className="inline">scales.y</code>, ….
      </>
    ),
  },
  {
    name: "Scale forms",
    summary: "The scale option takes four kinds of value, and each kind replaces the derived scale. Elicit.js uses a d3 scale as you built it. On a positional channel, the d3 scale takes the plot’s pixel range. A colour or size d3 scale keeps its own range.",
    signatures: [
      "scale: \"log\"                                  // by name",
      "scale: { type: \"sqrt\", range: [4, 20] }       // by spec",
      "scale: d3.scaleBand().padding(0.3)            // a live d3 scale",
      "scale: null                                   // unscaled passthrough",
    ],
    options: [
      {
        name: "ScaleSpec.type",
        type: "ScaleType",
        default: "derived",
        desc: (
          <>
            <code className="inline">linear</code>, <code className="inline">log</code>, <code className="inline">symlog</code>, <code className="inline">pow</code>, <code className="inline">sqrt</code>, <code className="inline">time</code>, <code className="inline">band</code>, <code className="inline">point</code>, <code className="inline">ordinal</code>, <code className="inline">sequential</code>, <code className="inline">diverging</code>.
          </>
        ),
      },
      {
        name: "ScaleSpec.constant",
        type: "number",
        default: "1",
        desc: (
          <>
            For <code className="inline">symlog</code>: the width of the region around zero where values stay evenly spaced. <code className="inline">symlog</code> compresses large values like <code className="inline">log</code> and accepts zero and negative values. Edits invert <code className="inline">symlog</code> like any continuous scale.
          </>
        ),
      },
      {
        name: "ScaleSpec.pivot",
        type: "number",
        default: "0, or the domain midpoint",
        desc: (
          <>
            For <code className="inline">diverging</code>: the data value that takes the middle colour. Each side of the pivot has its own scale, so the pivot keeps the middle colour on a lopsided domain such as <code className="inline">[-2, 10]</code>. Defaults to 0 when the domain contains 0, else to the domain midpoint. <code className="inline">diverging</code> and <code className="inline">sequential</code> are colour scales and take no <code className="inline">edit</code>.
          </>
        ),
      },
      {
        name: "ScaleSpec.range",
        type: "any[]",
        default: "from geometry",
        desc: "The output values: pixels, radii or colours. A positional range defaults to the plot’s extent.",
      },
      {
        name: "ScaleSpec.scheme",
        type: "string",
        default: "—",
        desc: (
          <>
            A named colour scheme, such as <code className="inline">"RdBu"</code> or <code className="inline">"Tableau10"</code>. A <code className="inline">range</code> overrides the scheme.
          </>
        ),
      },
      {
        name: "ScaleSpec.reverse",
        type: "boolean",
        default: "false",
        desc: "Reverses the range: a scheme from dark to light, or an axis that counts down.",
      },
      {
        name: "ScaleSpec.padding",
        type: "number",
        default: "0.1 / 0.5",
        desc: "The padding of a band scale (0.1) or a point scale (0.5).",
      },
      {
        name: "ScaleSpec.nice / clamp",
        type: "boolean",
        default: "false",
        desc: "For continuous scales. nice extends the domain to round values. clamp keeps the output inside the range.",
      },
      {
        name: "ScaleSpec.base / exponent",
        type: "number",
        default: "10 / 1",
        desc: (
          <>
            The base of a <code className="inline">log</code> scale and the exponent of a <code className="inline">pow</code> scale.
          </>
        ),
      },
      {
        name: "spec.scales",
        type: "Record<channel, ScaleSpec>",
        default: "—",
        desc: (
          <>
            Scale specs for the whole chart, keyed by channel. An entry overrides the channel’s own <code className="inline">scale</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        Elicit.js tags each scale with two flags, read from the scale object itself: <code className="inline">kind</code> (<code className="inline">band</code>, <code className="inline">point</code>, <code className="inline">continuous</code> or <code className="inline">discrete</code>) and <code className="inline">invertible</code>. Marks and edits read the flags, so edits invert a d3 scale the same way as a built-in scale. On a map, <code className="inline">lon</code> and <code className="inline">lat</code> are <code className="inline">paired</code>: the projection places them together. <code className="inline">chart.scale('lon')</code> encodes a longitude with its latitude and inverts a whole point.
      </>
    ),
  },
];
