import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.tip(options) · tip (on a mark)",
    json: ['guides.tip'],
    summary: (
      <>
        A tooltip of the row under the pointer. It reads state and writes nothing, so it never blocks a gesture, and it shows on read-only rows too. Every mark takes <code className="inline">tip</code> as a shorthand for a tip bound to that mark.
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
        desc: "The id of the mark whose rows the tip reads. Left out, it reads whichever mark is under the pointer.",
      },
      {
        name: "text",
        type: "string[] | (row, ctx) => string | string[]",
        default: "every column",
        desc: "The columns to show as column: value lines, or a function of the row returning a string or an array of lines.",
      },
      {
        name: "anchor",
        type: "'pointer' | 'mark' | (ctx) => …",
        default: "'pointer'",
        desc: "Where the box sits: beside the pointer, or beside the mark's centre. It flips to stay inside the plot.",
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
        desc: "The box's paint.",
      },
      {
        name: "fontSize",
        type: "number | (ctx) => number",
        default: "theme font size + 1",
        desc: "The text size, in px.",
      },
      {
        name: "format",
        type: "string | (v) => string",
        default: "—",
        desc: "How a number prints: a d3 format specifier or a function of the value. Without it, numbers round to three decimals.",
      },
      {
        name: "touch",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: "Show for a finger, while it is on the chart. false shows the tip only for a mouse.",
      },
    ],
  },
  {
    name: "guides.crosshair(options)",
    json: ['guides.crosshair'],
    summary: (
      <>
        Rules through the pointer across the plot, each labelled with the value under the pointer on its axis. Hidden while the pointer is outside the plot.
      </>
    ),
    signature: "guides.crosshair({ x, y, readout, stroke, strokeDash, fontSize, format, touch }) → Guide",
    options: [
      {
        name: "x / y",
        type: "boolean",
        default: "true / true",
        desc: "Which rules to draw: the vertical one that reads x, the horizontal one that reads y. Set when the guide is made.",
      },
      {
        name: "readout",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: "Label each rule with its axis value, at the plot's bottom and left edges.",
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
        default: "theme font size + 1",
        desc: "The readout size, in px.",
      },
      {
        name: "format",
        type: "string | (v) => string",
        default: "—",
        desc: "How a readout prints: a d3 format specifier or a function of the value. Without it, numbers round to two decimals.",
      },
      {
        name: "touch",
        type: "boolean | (ctx) => boolean",
        default: "true",
        desc: "Follow a finger while it is on the chart. false shows the rules only for a mouse.",
      },
    ],
  },
];
