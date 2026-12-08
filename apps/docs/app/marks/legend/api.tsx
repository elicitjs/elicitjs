import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ChannelSpec.legend · legendColor · legendSize · legendSymbol",
    json: ['elements.legendColor', 'elements.legendSize', 'elements.legendSymbol', 'legend'],
    summary: (
      <>
        A key for one <b>encoding</b> — a (channel, field) pair. Ask for it on the channel (<code className="inline">fill: {'{'} field, legend: true {'}'}</code>), chart-wide with <code className="inline">legends: true</code>, or by composing an element. The shape follows the channel: swatches, a colour ramp, graduated circles for <code className="inline">size</code>, a fan for <code className="inline">theta</code>, a weight stack for <code className="inline">strokeWidth</code>. It <b>reserves space</b> on its side, shrinking the plot so it never overlaps the marks. Import <code className="inline">elements</code> from <code className="inline">elicitjs</code>.
      </>
    ),
    signatures: [
      "fill: { field, legend: true | { anchor, title, edit, … } | false }",
      "legends: true   ·   legends: { fill: { anchor: 'top' }, size: false }",
      "legendColor({ field, anchor, … }) → ChartElement   ·   legendSize · legendSymbol",
    ],
    options: [
      {
        name: "channel",
        type: "'fill'|'stroke'|'size'|'symbol'|'opacity'|'theta'|'strokeWidth'|'strokeDash'",
        default: "'fill'",
        desc: "Which channel’s scale to draw. legendSize and legendSymbol pin it; legendColor takes 'fill' (default) or 'stroke' and warns on any other. Implied when you declare the legend on the channel. Any other channel warns — an axis is the key for x/y.",
      },
      {
        name: "anchor",
        type: "'right'|'left'|'top'|'bottom'",
        default: "'right'",
        desc: "Which side to sit on. Left/right stack vertically; top/bottom lay out in a row.",
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "from anchor",
        desc: "Override the swatch/ramp direction independently of the side.",
      },
      {
        name: "edit / edits",
        type: "Edit | Edit[]",
        default: "—",
        desc: "Opt-in interactivity: edit.legend.category() (click a swatch to set a category) or edit.legend.value() (drag the ramp handle to set a value).",
      },
      {
        name: "field",
        type: "string",
        default: "the channel's field",
        desc: "WHICH ENCODING this legend is for. Implied when declared on a channel. On a hand-composed element it is only needed when the channel carries more than one encoding — with two and no field, the first is used and a warning names both.",
      },
      {
        name: "table",
        type: "string",
        default: "the primary table",
        desc: "Which table that column is in, by name. Only meaningful on a multi-table schema.",
      },
      {
        name: "row",
        type: "number | (data, { selection }) => number",
        default: "selection ?? (single row ? 0 : none)",
        desc: "Which dataset row the picker writes into. Left unset it tracks the chart's selection (edit.select / chart.select), falling back to the sole row of a one-row belief. A number pins a fixed row; a function computes one.",
      },
      {
        name: "title",
        type: "string | false",
        default: "the encoded field's name",
        desc: "A caption above the legend. Defaults to the field it is a key for; false removes it.",
      },
      {
        name: "swatchSize / gap / labelWidth",
        type: "number",
        default: "14 / 6 / auto",
        desc: "Discrete swatch geometry. labelWidth defaults to a per-label estimate.",
      },
      {
        name: "rampLength / rampThickness",
        type: "number",
        default: "140 / 12",
        desc: "Continuous ramp geometry.",
      },
      {
        name: "ticks",
        type: "number",
        default: "4",
        desc: "A continuous legend's approximate tick count.",
      },
      {
        name: "tickValues",
        type: "any[]",
        default: "—",
        desc: (
          <>
            A continuous legend&rsquo;s exact tick values (overrides <code className="inline">ticks</code>). On a temporal scale, Dates or timestamps.
          </>
        ),
      },
      {
        name: "tickFormat",
        type: "string | fn",
        default: "auto",
        desc: "Ramp tick labels: a d3-format string, or a formatter function.",
      },
      {
        name: "stroke / fill / fontSize",
        type: "string / number",
        default: "theme",
        desc: "Chrome, defaulting to the theme’s legend/axis tokens (resolved at build time).",
      },
      {
        name: "handleColor / handleSize",
        type: "string / number",
        default: "theme / 5",
        desc: "The ramp handle edit.legend.value() drags. A legend with no edit draws none.",
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "Stable identity, as on every mark.",
      },
    ],
  },
  {
    name: "edit.legend.category · edit.legend.value",
    json: ['edit.legend.category', 'edit.legend.value'],
    summary: (
      <>
        The legend pickers, written back through the normal edit pipeline. <code className="inline">edit.legend.category()</code> is a category picker (a direct-pick click on a swatch, whose value it sets). <code className="inline">edit.legend.value()</code> is a continuous value picker (a direct-pick drag on the ramp handle). Pass one to a legend’s <code className="inline">edit</code> option — the legend injects its channel.
      </>
    ),
    signatures: [
      "edit.legend.category() → Edit   (click a swatch; writes node.category)",
      "edit.legend.value() → Edit      (drag the handle; maps to [lo,hi])",
    ],
    options: [
      {
        name: "—",
        type: "EditOptions",
        default: "—",
        desc: "Neither picker names a column: a legend is a key for one encoding, so the column is the one that encoding uses. They take the universal edit options (name, stage, when, constrain).",
      },
    ],
  },
];
