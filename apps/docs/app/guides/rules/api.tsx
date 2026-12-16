import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.rule · guides.region · guides.remaining · guides.proximity",
    json: ['guides.rule', 'guides.region', 'guides.remaining', 'guides.proximity'],
    summary: (
      <>
        Import <code className="inline">guides</code> from <code className="inline">elicitjs</code> and pass each guide in the chart’s <code className="inline">guides: [...]</code>. <code className="inline">guides.rule</code> and <code className="inline">guides.region</code> convert their values through the same scales that the marks use, so a value can be a number, a date or a category, as the scale&rsquo;s domain holds. Gestures pass through every guide to the marks beneath.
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
        desc: (
          <>
            The value at which to draw the line: a number, a category, or a function of the guide context. Give both <code className="inline">x</code> and <code className="inline">y</code> to draw a vertical and a horizontal line.
          </>
        ),
      },
      {
        name: "rule.label",
        type: "string | (ctx) => string",
        default: "—",
        desc: (
          <>
            Text drawn beside the line, in the theme&rsquo;s <code className="inline">font.labelSize</code>, which defaults to the font size + 1.
          </>
        ),
      },
      {
        name: "rule.stroke / strokeDash / strokeWidth / opacity",
        type: "style",
        default: "theme.guide.rule",
        desc: (
          <>
            The line&rsquo;s paint. To restyle every rule at once, set <code className="inline">theme.guide.rule</code>.
          </>
        ),
      },
      {
        name: "region.x / y",
        type: "[a, b] | (ctx) => [a, b]",
        default: "—",
        desc: (
          <>
            The two values to shade between on that axis. Give both <code className="inline">x</code> and <code className="inline">y</code> to shade a vertical band and a horizontal band, which cross.
          </>
        ),
      },
      {
        name: "region.fill / opacity",
        type: "style",
        default: "#64748b / 0.1",
        desc: (
          <>
            The band&rsquo;s fill and opacity. A <code className="inline">label</code> names the band at its top-left corner, in the theme&rsquo;s <code className="inline">font.labelSize</code>. A <code className="inline">stroke</code> outlines the band.
          </>
        ),
      },
      {
        name: "remaining.field / total",
        type: "string | (ctx) => string  ·  number | (ctx) => number",
        default: "the maintainSum's column · from constraints",
        desc: (
          <>
            <code className="inline">field</code> names the column being allocated, and <code className="inline">total</code> sets the target sum. When <code className="inline">field</code> is unset, the guide reads the <code className="inline">maintainSum</code>&rsquo;s field, else the one column that the chart&rsquo;s edits write, else <code className="inline">y</code>. When <code className="inline">total</code> is unset, the guide reads the target from the <code className="inline">maintainSum</code>, so the guide shows the total that the constraint enforces. With neither a <code className="inline">total</code> nor a <code className="inline">maintainSum</code>, the guide draws nothing and Elicit.js logs a warning.
          </>
        ),
      },
      {
        name: "remaining.unit / anchor / label",
        type: "string · string · (remaining, used, total) => string",
        default: "— · 'top-right' · —",
        desc: (
          <>
            <code className="inline">unit</code> names the counted thing, as in &ldquo;3 tokens left&rdquo;. <code className="inline">anchor</code> sets the corner. <code className="inline">label</code> returns your own wording in place of the default text.
          </>
        ),
      },
      {
        name: "remaining.format",
        type: "string | fn",
        default: "auto",
        desc: (
          <>
            Formats the number: a d3 format specifier or a function. Without <code className="inline">format</code>, the number rounds to two decimals.
          </>
        ),
      },
      {
        name: "remaining.fill / fontSize",
        type: "string / number",
        default: "theme / theme font size + 1",
        desc: "The text's colour and size.",
      },
      {
        name: "proximity.mark",
        type: "string",
        default: "—",
        desc: (
          <>
            The <code className="inline">id</code> of the mark whose catchment the guide draws: a dashed ring at the pointer, with the radius within which the mark&rsquo;s proximity pick resolves the pointer to a row. Without <code className="inline">mark</code>, the guide draws nothing and Elicit.js logs a warning. Prefer <code className="inline">guide: {'{'} catchment: true {'}'}</code> on the edit, which needs no <code className="inline">id</code>.
          </>
        ),
      },
      {
        name: "proximity.stroke / strokeDash / strokeWidth / opacity",
        type: "style",
        default: "theme catchment",
        desc: "The ring's paint.",
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "A stable id, which every guide takes.",
      },
    ],
    returns: (
      <>
        Each factory returns a <b>Guide</b>, an object with <code className="inline">views: 'state'</code> and a <code className="inline">build</code> function. Elicit.js calls <code className="inline">build</code> on every render, so the guide follows the current rows.
      </>
    ),
  },
  {
    name: "guides.image(options)",
    json: ['guides.image'],
    summary: (
      <>
        Draws a picture behind the gridlines and marks, as a CSS background image on the plot. With no <code className="inline">x</code> or <code className="inline">y</code>, the picture fills the plot. With <code className="inline">x</code> and <code className="inline">y</code>, Elicit.js places the picture in data space, and the picture moves with the scales.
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
        desc: (
          <>
            The picture&rsquo;s URL. <code className="inline">guides.image</code> requires <code className="inline">src</code>. Without <code className="inline">src</code>, the guide draws nothing and Elicit.js logs a warning.
          </>
        ),
      },
      {
        name: "x / y",
        type: "[a, b] | (ctx) => [a, b]",
        default: "the plot",
        desc: "The picture's extent on that axis, in data units. When unset, the picture spans the plot on that axis.",
      },
      {
        name: "fit",
        type: "'fill' | 'cover' | 'contain' | 'none' | 'scale-down' | (ctx) => …",
        default: "'fill'",
        desc: (
          <>
            How the picture is sized in its box, as CSS <code className="inline">object-fit</code>. <code className="inline">'fill'</code> stretches the picture to the box, so data positions line up with the picture.
          </>
        ),
      },
      {
        name: "position",
        type: "string | (ctx) => string",
        default: "'center'",
        desc: (
          <>
            Where the picture sits in its box, as CSS <code className="inline">background-position</code>: keywords and percentages.
          </>
        ),
      },
      {
        name: "repeat",
        type: "'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y' | (ctx) => …",
        default: "'no-repeat'",
        desc: (
          <>
            Whether the picture repeats, as CSS <code className="inline">background-repeat</code>.
          </>
        ),
      },
      {
        name: "opacity",
        type: "number | (ctx) => number",
        default: "1",
        desc: "The picture's opacity.",
      },
    ],
  },
];
