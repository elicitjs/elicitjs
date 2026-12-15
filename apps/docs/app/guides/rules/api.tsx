import type { ApiEntry } from '../../../lib/types';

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
];
