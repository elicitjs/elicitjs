import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.rule · guides.region · guides.remaining · guides.proximity",
    json: ['guides.rule', 'guides.region', 'guides.remaining', 'guides.proximity'],
    summary: (
      <>
        Import <code className="inline">guides</code> from <code className="inline">elicitjs</code> and pass in the chart’s <code className="inline">guides: [...]</code>. All position in <b>data space</b> through the same <code className="inline">scale.encode()</code> a mark uses, so they compose across scale types. Non-interactive.
      </>
    ),
    signatures: [
      "guides.rule({ x?, y?, label, stroke, strokeDash, strokeWidth, opacity }) → Guide",
      "guides.region({ x?, y?, fill, opacity }) → Guide",
      "guides.remaining({ field?, total?, unit?, format?, anchor?, label?, fill?, fontSize? }) → Guide",
      "guides.proximity({ mark, stroke, strokeDash, strokeWidth, opacity }) → Guide",
      "guides.custom((ctx) => FeatureNode[]) → Guide",
      "",
      "// an option may be a function of the guide context, read every frame:",
      "guides.rule({ y: ({ data }) => d3.mean(data, (d) => d.y), label: \"mean\" })",
    ],
    options: [
      {
        name: "rule.x / y",
        type: "any | (ctx) => any",
        default: "—",
        desc: "The value to draw the reference line at — a number, a category, or a function of the data. Give both for a crosshair.",
      },
      {
        name: "rule.label",
        type: "string | (ctx) => string",
        default: "—",
        desc: "Text drawn beside the line, at the theme's font size + 1.",
      },
      {
        name: "rule.stroke / strokeDash / strokeWidth / opacity",
        type: "style",
        default: "theme.guide.rule",
        desc: "Line paint. Restyle every reference line at once through the theme instead.",
      },
      {
        name: "region.x / y",
        type: "[a, b] | (ctx) => [a, b]",
        default: "—",
        desc: "The two values to shade between on that axis. Give both for a rectangle.",
      },
      {
        name: "region.fill / opacity",
        type: "style",
        default: "#64748b / 0.1",
        desc: "Band fill and opacity. A `label` draws at the theme's font size + 1.",
      },
      {
        name: "remaining.field / total",
        type: "string | (ctx) => string  ·  number | (ctx) => number",
        default: "the maintainSum's column · from constraints",
        desc: "The column being allocated, and the target sum. Omit `field` and it reads the `maintainSum`'s column, else the one column the chart's edits write. Omit `total` and it reads the target from the `maintainSum`, so the total you enforce and the total you show stay one number. With neither, it draws nothing and warns.",
      },
      {
        name: "remaining.unit / anchor / label",
        type: "string · string · (remaining, used, total) => string",
        default: "— · 'top-right' · —",
        desc: "`unit` gives the countable phrasing (\"3 tokens left\"); `anchor` picks the corner; `label` replaces the wording entirely.",
      },
      {
        name: "remaining.format",
        type: "string | fn",
        default: "auto",
        desc: "How the number reads: a d3-format string, or a formatter function.",
      },
      {
        name: "remaining.fill / fontSize",
        type: "string / number",
        default: "theme / theme font size + 1",
        desc: "Readout colour and size.",
      },
      {
        name: "proximity.mark",
        type: "string",
        default: "—",
        desc: "The `id` of the mark whose proximity catchment to draw — a dashed ring at the pointer, the radius within which it reaches for a mark. Prefer `guide: { catchment: true }` on the edit itself, which needs no id.",
      },
      {
        name: "proximity.stroke / strokeDash / strokeWidth / opacity",
        type: "style",
        default: "theme catchment",
        desc: "Ring paint.",
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "Stable identity, on every guide.",
      },
    ],
    returns: (
      <>
        Each returns a <b>Guide</b> (<code className="inline">{'{'} isGuide: true, build(ctx) {'}'}</code>), rebuilt every render so it tracks live data.
      </>
    ),
  },
  {
    name: "guides.image(options)",
    json: ['guides.image'],
    summary: (
      <>
        A picture behind the gridlines and marks, as a CSS background image on the plot. With no <code className="inline">x</code> or <code className="inline">y</code> it fills the plot; with them it is placed in data space and moves with the scales.
      </>
    ),
    signatures: [
      "guides.image({ src, x?, y?, fit?, position?, repeat?, opacity? }) → Guide",
    ],
    options: [
      {
        name: "src",
        type: "string | (ctx) => string",
        default: "—",
        desc: "The picture's URL. Required.",
      },
      {
        name: "x / y",
        type: "[a, b] | (ctx) => [a, b]",
        default: "the plot",
        desc: "The picture's extent on that axis, in data units. Unset, it spans the plot on that axis.",
      },
      {
        name: "fit",
        type: "'fill' | 'cover' | 'contain' | 'none' | 'scale-down' | (ctx) => …",
        default: "'fill'",
        desc: "How the picture is sized in its box, as CSS object-fit. 'fill' stretches it, so data positions line up with it.",
      },
      {
        name: "position",
        type: "string | (ctx) => string",
        default: "'center'",
        desc: "Where the picture sits in its box, as CSS background-position: keywords and percentages.",
      },
      {
        name: "repeat",
        type: "'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y' | (ctx) => …",
        default: "'no-repeat'",
        desc: "Whether the picture repeats, as CSS background-repeat.",
      },
      {
        name: "opacity",
        type: "number | (ctx) => number",
        default: "1",
        desc: "Fades the picture.",
      },
    ],
  },
  {
    name: "guides.custom(build)",
    json: ['guides.custom'],
    summary: (
      <>
        Draw your own non-interactive nodes from the live render context. One word for &ldquo;author your own&rdquo; in every namespace — cf. <code className="inline">edit.custom</code> and <code className="inline">constraints.custom</code>.
      </>
    ),
    signatures: [
      "guides.custom((ctx) => FeatureNode[]) → Guide",
    ],
    options: [
      {
        name: "ctx",
        type: "object",
        default: "—",
        desc: "The guide context: { scales, state, features, featureNodes, ui, effects, width, height, stage }.",
      },
      {
        name: "return",
        type: "FeatureNode[]",
        default: "—",
        desc: "Nodes to draw. Every one is tagged pointerEvents: 'none', so a custom guide can never capture a gesture.",
      },
      {
        name: "node.background",
        type: "boolean",
        default: "false",
        desc: "Draw this node behind the marks — a track, a cell grid — rather than in front.",
      },
    ],
  },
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
  {
    name: "Instrument affordances",
    json: ['guides.prompt', 'guides.options', 'guides.cellGrid', 'guides.sliderTrack', 'guides.quadrants'],
    summary: (
      <>
        The chrome a survey instrument draws itself with. Guides like any other — pass them in <code className="inline">guides: [...]</code>. The built-in <a href="/widgets">widgets</a> are assembled from these, so a hand-built instrument gets the same look.
      </>
    ),
    signatures: [
      "guides.prompt(text, { y }) → Guide            // the question, in the top margin",
      "guides.options({ labelOffset, size, control }) → Guide   // a choice's options",
      "guides.cellGrid({ padding }) → Guide          // a matrix's cells + headers",
      "guides.sliderTrack({ format }) → Guide        // a track with end labels",
      "guides.quadrants({ xTitle, yTitle }) → Guide            // centred axes + four end labels",
    ],
    options: [
      {
        name: "prompt.y",
        type: "number",
        default: "—",
        desc: "Lift the prompt clear of whatever sits below it — column headers, an axis title.",
      },
      {
        name: "options.size / labelOffset",
        type: "number",
        default: "design / 30",
        desc: "Ring radius in px, and the label's distance below it.",
      },
      {
        name: "options.control",
        type: '"radio" | "check"',
        default: '"radio"',
        desc: "One answer or several: which control a box design draws in each option.",
      },
      {
        name: "cellGrid.padding",
        type: "number",
        default: "3",
        desc: "Each cell's inset from its band, in px.",
      },
      {
        name: "sliderTrack.format",
        type: "fn",
        default: "String",
        desc: "How the two end labels read.",
      },
      {
        name: "quadrants.xTitle / yTitle",
        type: "string",
        default: "—",
        desc: "The variable name to label each axis's high and low ends with.",
      },
    ],
  },
  {
    name: "guide (on an edit)",
    summary: (
      <>
        What an edit draws about its own <b>rules</b>. <code className="inline">guide: true</code> turns on <code className="inline">bounds</code> and <code className="inline">catchment</code> at their defaults; an object turns parts on individually and restyles them.
      </>
    ),
    signatures: [
      "guide: true | false | { bounds, catchment, track, color }",
    ],
    options: [
      {
        name: "bounds",
        type: "boolean | object",
        default: "on with guide: true",
        desc: "Constraint boundaries on the edit's own value channel — a clamp's band and limit lines, a snap's stops, a maintainSum cap.",
      },
      {
        name: "catchment",
        type: "boolean | object",
        default: "on with guide: true",
        desc: "The reach of a proximity pick: the radius within which a free pointer resolves to a mark. Only drawn by picks that select one.",
      },
      {
        name: "track",
        type: "boolean | object",
        default: "off",
        desc: "Where a handle can travel, or a track's whole route, faint beneath its bar. Opt-in: extra ink on a chart that already shows the handle, and worth it when the range isn't obvious.",
      },
      {
        name: "color",
        type: "string",
        default: "theme.constraint.color",
        desc: "One colour for every part; a part's own colour still wins.",
      },
      {
        name: "<part>.dash · width · opacity",
        type: "any",
        default: "—",
        desc: "Per-part stroke appearance.",
      },
    ],
  },
];
