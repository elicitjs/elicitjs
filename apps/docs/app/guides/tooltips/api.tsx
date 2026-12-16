import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.tip(options) · tip (on a mark)",
    json: ['guides.tip'],
    summary: (
      <>
        Draws a tooltip of the row under the pointer. A tip writes no data, so gestures pass through the tip, and a tip also shows on read-only rows. Every mark takes <code className="inline">tip</code> as a shorthand for a tip bound to that mark.
      </>
    ),
    signatures: [
      "barY({ tip: true, … })                 // every column of the row",
      "barY({ tip: [\"city\", \"rain\"], … })    // these columns",
      "barY({ tip: (d) => `${d.city}: ${d.rain}`, … })",
      "guides.tip({ mark, text, anchor, dx, dy, fill, stroke, fontSize, format, touch }) → Guide",
    ],
    options: [
      {
        name: "mark",
        type: "string",
        default: "any mark",
        desc: (
          <>
            The <code className="inline">id</code> of the mark whose rows the tip reads. When unset, the tip reads the topmost mark under the pointer.
          </>
        ),
      },
      {
        name: "text",
        type: "string[] | (row, ctx) => string | string[]",
        default: "every column",
        desc: (
          <>
            The columns to show as <code className="inline">column: value</code> lines, or a function of the row that returns a string or an array of lines. When unset, the tip shows every column that holds a number, a string, a boolean or a date.
          </>
        ),
      },
      {
        name: "anchor",
        type: "'pointer' | 'mark' | (ctx) => …",
        default: "'pointer'",
        desc: "Where the box sits: beside the pointer, or beside the mark's centre. The box flips to the other side of its anchor to stay inside the plot.",
      },
      {
        name: "dx / dy",
        type: "number | (ctx) => number",
        default: "12 / 12",
        desc: "The box's offset from its anchor, in px.",
      },
      {
        name: "fill / stroke",
        type: "string | (ctx) => string",
        default: "theme background / axis stroke",
        desc: "The box's fill and border colour.",
      },
      {
        name: "fontSize",
        type: "number | (ctx) => number",
        default: "theme.font.labelSize ?? theme.font.size + 1",
        desc: (
          <>
            The text size, in px. <code className="inline">fontSize</code> defaults to the theme&rsquo;s <code className="inline">font.labelSize</code>. When the theme sets no <code className="inline">labelSize</code>, <code className="inline">fontSize</code> defaults to <code className="inline">font.size + 1</code>, which gives 11 px in the default theme.
          </>
        ),
      },
      {
        name: "format",
        type: "string | (v) => string",
        default: "—",
        desc: (
          <>
            How a number prints: a d3 format specifier or a function of the value. Without <code className="inline">format</code>, numbers round to three decimals.
          </>
        ),
      },
      {
        name: "touch",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: (
          <>
            With <code className="inline">true</code>, the tip shows for a finger while the finger is on the chart. <code className="inline">false</code> shows the tip only for a mouse.
          </>
        ),
      },
    ],
  },
  {
    name: "guides.crosshair(options)",
    json: ['guides.crosshair'],
    summary: (
      <>
        Draws rules through the pointer across the plot, and labels each rule with its axis value at the pointer. The rules are drawn only while the pointer is inside the plot.
      </>
    ),
    signature: "guides.crosshair({ x, y, readout, stroke, strokeDash, fontSize, format, touch }) → Guide",
    options: [
      {
        name: "x / y",
        type: "boolean",
        default: "true / true",
        desc: (
          <>
            Which rules to draw: the vertical rule reads <code className="inline">x</code>, and the horizontal rule reads <code className="inline">y</code>. Elicit.js reads <code className="inline">x</code> and <code className="inline">y</code> once, when the guide is made.
          </>
        ),
      },
      {
        name: "readout",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: "Labels each rule with its axis value, at the plot's bottom and left edges.",
      },
      {
        name: "stroke / strokeDash",
        type: "string | (ctx) => string",
        default: "theme.guide.rule / '3 3'",
        desc: "The rules' colour and dash pattern.",
      },
      {
        name: "fontSize",
        type: "number | (ctx) => number",
        default: "theme.font.labelSize ?? theme.font.size + 1",
        desc: (
          <>
            The readout size, in px. <code className="inline">fontSize</code> defaults to the theme&rsquo;s <code className="inline">font.labelSize</code>. When the theme sets no <code className="inline">labelSize</code>, <code className="inline">fontSize</code> defaults to <code className="inline">font.size + 1</code>, which gives 11 px in the default theme.
          </>
        ),
      },
      {
        name: "format",
        type: "string | (v) => string",
        default: "—",
        desc: (
          <>
            How a label prints: a d3 format specifier or a function of the value. Without <code className="inline">format</code>, numbers round to two decimals.
          </>
        ),
      },
      {
        name: "touch",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: (
          <>
            With <code className="inline">true</code>, the rules follow a finger while the finger is on the chart. <code className="inline">false</code> draws the rules only for a mouse.
          </>
        ),
      },
    ],
  },
];
