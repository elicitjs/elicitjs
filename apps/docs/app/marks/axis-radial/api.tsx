import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "axisRadial(options)",
    json: ['elements.axisRadial'],
    summary: (
      <>
        Import <code className="inline">elements</code> from <code className="inline">elicitjs</code>. A curved axis for a polar scale: an arc spine with ticks and labels, and optional coloured bands behind it. It takes no edits: <code className="inline">edit</code>, <code className="inline">edits</code>, <code className="inline">field</code> and <code className="inline">table</code> warn.
      </>
    ),
    signatures: [
      "axisRadial({ channel, outerRadius, bands, ticks, tickPadding, fill, … }) → ChartElement",
    ],
    options: [
      {
        name: "channel",
        type: "'theta' | 'radius'",
        default: "'theta'",
        desc: (
          <>
            Which scale to read. <code className="inline">&apos;radius&apos;</code> draws concentric rings at the radius scale&rsquo;s ticks, the key for an arc with a <code className="inline">radius</code> channel.
          </>
        ),
      },
      {
        name: "outerRadius",
        type: "number",
        default: "42% of min(w,h)",
        desc: (
          <>
            Arc radius in px. The arc spans the <code className="inline">theta</code> scale&rsquo;s <code className="inline">range</code>. Ignored with <code className="inline">channel: &apos;radius&apos;</code>, whose rings sit at the scale&rsquo;s own extent.
          </>
        ),
      },
      {
        name: "bands",
        type: "boolean",
        default: "false",
        desc: "Fill annular sectors for discrete domains (categorical gauge chrome).",
      },
      {
        name: "bandWidth",
        type: "number",
        default: "18",
        desc: (
          <>
            Radial thickness of coloured bands when <code className="inline">innerRadius</code> is 0.
          </>
        ),
      },
      {
        name: "innerRadius",
        type: "number",
        default: "0",
        desc: "Inner radius of band rings (donut-style chrome).",
      },
      {
        name: "ticks / tickValues / tickFormat",
        type: "…",
        default: "5",
        desc: (
          <>
            Same tick helpers as Cartesian axes. <code className="inline">ticks: 0</code> draws labels only; <code className="inline">tickFormat</code> takes a d3-format string or a function.
          </>
        ),
      },
      {
        name: "tickSize / tickPadding",
        type: "number",
        default: "theme (6) / 14",
        desc: "Tick length (px, inward) and label distance beyond the rim.",
      },
      {
        name: "fontSize / fill",
        type: "…",
        default: "theme (10 / '#374151')",
        desc: "Tick-label size and colour.",
      },
      {
        name: "stroke / strokeWidth",
        type: "…",
        default: "theme ('#6b7280') / 1.25",
        desc: (
          <>
            Spine and tick colour, and width. Unset options take the theme&rsquo;s <code className="inline">axis</code> tokens, as on <code className="inline">axis</code>.
          </>
        ),
      },
      {
        name: "title",
        type: "string",
        default: "—",
        desc: "A caption for the axis.",
      },
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Placement only — <code className="inline">x</code>/<code className="inline">y</code> for one ring per row, and <code className="inline">fill</code> for band colour. An element views a scale, so this is chrome, not encoding.
          </>
        ),
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "Stable identity, as on every mark.",
      },
    ],
    channels: [
      {
        name: "theta",
        type: "linear | point",
        desc: "Usually shares the needle’s theta field + range.",
      },
      {
        name: "fill",
        type: "ordinal",
        desc: (
          <>
            Colours categorical bands when <code className="inline">bands: true</code>. Set a palette with <code className="inline">scale: {'{'} scheme: "…" {'}'}</code> (add <code className="inline">reverse: true</code> to flip) or <code className="inline">scale: {'{'} range: [...] {'}'}</code>.
          </>
        ),
      },
      {
        name: "x / y",
        type: "linear | point",
        desc: "Optional centre (default: plot centre). When bound to fields, one ring is drawn per row (small-multiple needles).",
      },
    ],
    returns: (
      <>
        A chart <b>element</b> emitting background <code className="inline">path</code>/<code className="inline">line</code>/<code className="inline">text</code> nodes.
      </>
    ),
  },
];
