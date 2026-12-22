import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ChannelSpec.legend · legendColor · legendSize · legendSymbol",
    json: ['elements.legendColor', 'elements.legendSize', 'elements.legendSymbol', 'legend'],
    summary: (
      <>
        A legend draws a key for one <b>encoding</b>, the pairing of a channel with a field. Request the legend on the channel with <code className="inline">fill: {'{'} field, legend: true {'}'}</code>, for the whole chart with <code className="inline">legends: true</code>, or by composing an element. The key takes the channel&rsquo;s form: swatches for a discrete scale, a colour ramp, graduated circles for <code className="inline">size</code>, a fan for <code className="inline">theta</code>, or a stack of segments for <code className="inline">strokeWidth</code>. The legend reserves space on its side and shrinks the plot, so the legend never overlaps the marks. Import <code className="inline">elements</code> from <code className="inline">elicitjs</code>.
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
        desc: "The channel whose scale the legend draws. legendSize sets 'size' and legendSymbol sets 'symbol'. legendColor takes 'fill' or 'stroke', and on any other channel warns and draws 'fill'. A legend declared on a channel takes that channel. A legend requested on a channel outside this list warns and draws nothing. The axis draws the key for x and y.",
      },
      {
        name: "anchor",
        type: "'right'|'left'|'top'|'bottom'",
        default: "'right'",
        desc: "The side the legend is drawn on. On the left or right, the items stack in a column. On the top or bottom, the items run in a row.",
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "from anchor",
        desc: "The direction of the swatches or the ramp, which defaults to vertical on the left and right and to horizontal on the top and bottom.",
      },
      {
        name: "edit / edits",
        type: "Edit | Edit[]",
        default: "—",
        desc: "The edit that makes the legend a picker. edit.legend.category() sets a category when you click a swatch. edit.legend.value() sets a value when you drag the ramp handle.",
      },
      {
        name: "field",
        type: "string",
        default: "the channel's field",
        desc: "The field of the encoding that the legend keys. A legend declared on a channel takes the channel's field. Set field on a composed legend when the channel carries more than one encoding. When the channel carries two encodings and field is unset, the legend draws the first encoding and warns, naming both fields.",
      },
      {
        name: "table",
        type: "string",
        default: "the primary table",
        desc: "The name of the table that holds the field, in a multi-table schema.",
      },
      {
        name: "row",
        type: "number | (data, { selection }) => number",
        default: "selection ?? (single row ? 0 : none)",
        desc: "The row that the picker writes. Unset, the picker writes each selected row (from edit.select or chart.select), else the only row of a one-row table. A number or an array of numbers sets fixed rows. A function returns the row from the data and the selection.",
      },
      {
        name: "title",
        type: "string | false",
        default: "the encoded field's name",
        desc: "The caption above the legend. title defaults to the name of the encoded field. false removes the caption.",
      },
      {
        name: "swatchSize / gap / labelWidth",
        type: "number",
        default: "14 / 6 / auto",
        desc: "The swatch size, the gap between items and the label column's width, in px. Unset, swatchSize and gap take the theme's legend tokens. labelWidth defaults to the measured width of the longest label.",
      },
      {
        name: "rampLength / rampThickness",
        type: "number",
        default: "140 / 12",
        desc: "The ramp's length and thickness in px.",
      },
      {
        name: "ticks",
        type: "number | interval",
        default: "4",
        desc: "The approximate tick count of a continuous legend. A temporal scale also takes a d3 time interval.",
      },
      {
        name: "tickValues",
        type: "any[]",
        default: "—",
        desc: (
          <>
            The exact tick values of a continuous legend. <code className="inline">tickValues</code> overrides <code className="inline">ticks</code>. On a temporal scale, give Dates or timestamps.
          </>
        ),
      },
      {
        name: "tickFormat",
        type: "string | fn",
        default: "auto",
        desc: "The format of the tick labels: a d3-format string or a function.",
      },
      {
        name: "stroke / fill / fontSize",
        type: "string / number",
        default: "theme",
        desc: "stroke outlines the swatches, fill colours the labels and fontSize sets the label size. Each option defaults to the theme's legend token.",
      },
      {
        name: "handleColor / handleSize",
        type: "string / number",
        default: "theme / 5",
        desc: "The colour and radius of the ramp handle that edit.legend.value() drags. The legend draws the handle only when the legend has an edit.",
      },
      {
        name: "id",
        type: "string",
        default: "—",
        desc: "An identifier that stays the same across renders, as on every mark.",
      },
    ],
  },
  {
    name: "edit.legend.category · edit.legend.value",
    json: ['edit.legend.category', 'edit.legend.value'],
    summary: (
      <>
        The legend pickers. Each picker commits through the dataset like any other edit. <code className="inline">edit.legend.category()</code> writes the category of the swatch you click. <code className="inline">edit.legend.value()</code> writes the value at the ramp handle you drag. Pass a picker to a legend&rsquo;s <code className="inline">edit</code> option, and the legend supplies its own channel to the picker.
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
        desc: "A legend keys one encoding, so each picker writes the field of that encoding and takes no field option. Both pickers take the edit options that every edit takes, such as name, stage, when and constrain.",
      },
    ],
  },
];
