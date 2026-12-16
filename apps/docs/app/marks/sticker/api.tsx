import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "sticker(options)",
    json: ['plot.sticker'],
    summary: (
      <>
        Draws a rounded box with text inside and sizes the box to the text. Import{" "}
        <code className="inline">plot</code> from <code className="inline">elicitjs</code>.{" "}
        <code className="inline">sticker()</code> returns a{" "}
        <code className="inline">composite</code> of an ordinary{" "}
        <code className="inline">rect</code> and <code className="inline">text</code>.
      </>
    ),
    signatures: [
      "sticker({ channels, padding, cornerRadius, maxWidth, minWidth, minHeight, lineHeight, fontFamily, format, table, edits, id }) → Mark[]",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            <code className="inline">x</code>, <code className="inline">y</code> and{" "}
            <code className="inline">angle</code> go to both parts, so the label stays centred
            on the box and turns with the box. <code className="inline">text</code> sets the
            string that the note shows. The label channels (<code className="inline">text</code>,{" "}
            <code className="inline">fontSize</code>, <code className="inline">fontWeight</code>,{" "}
            <code className="inline">fontStyle</code>, <code className="inline">fontFamily</code>,{" "}
            <code className="inline">textAnchor</code>, <code className="inline">lineAnchor</code>,{" "}
            <code className="inline">dx</code>, <code className="inline">dy</code>) go to the
            label. Every other channel, such as <code className="inline">fill</code>,{" "}
            <code className="inline">stroke</code> or <code className="inline">opacity</code>,
            goes to the box. <code className="inline">width</code> and{" "}
            <code className="inline">height</code> pin a dimension and turn auto-sizing off on
            that axis. A pinned <code className="inline">width</code> also sets the wrap width,
            so a note resized narrower re-wraps and grows taller. A pinned{" "}
            <code className="inline">height</code> sets the box&rsquo;s minimum height, so the
            text fits. With <code className="inline">editText({"{"} overflow: "scroll" {"}"})</code>,
            the box keeps the pinned height and clips the text.
          </>
        ),
      },
      {
        name: "padding",
        type: "number",
        default: "10",
        desc: <>Space between the text and the box’s edge, in px.</>,
      },
      {
        name: "cornerRadius",
        type: "number",
        default: "6",
        desc: <>Corner radius in px. Set <code className="inline">0</code> for square corners.</>,
      },
      {
        name: "maxWidth",
        type: "number",
        default: "160",
        desc: (
          <>
            The widest the box grows, in px, and the width at which the text wraps, so a long
            note grows taller in place of wider. A <code className="inline">width</code>{" "}
            channel replaces <code className="inline">maxWidth</code> for both.
          </>
        ),
      },
      {
        name: "minWidth",
        type: "number",
        default: "60",
        desc: <>The narrowest the box gets, in px, so an empty or one-word note keeps a usable width.</>,
      },
      {
        name: "minHeight",
        type: "number",
        default: "0",
        desc: <>A floor for the box’s height, in px.</>,
      },
      {
        name: "lineHeight",
        type: "number",
        default: "1.35 × fontSize",
        desc: <>Baseline step between wrapped lines, in px.</>,
      },
      {
        name: "fontSize",
        type: "number",
        default: "13",
        desc: (
          <>
            Elicit.js draws the label and measures the box at this size, so the box matches
            the painted text. A <code className="inline">fontSize</code> channel with a{" "}
            <code className="inline">field</code> still sizes each label, but Elicit.js
            measures every box at <code className="inline">13</code>.
          </>
        ),
      },
      {
        name: "fontFamily",
        type: "string",
        default: "the theme’s font",
        desc: <>Elicit.js draws the label and measures the box in this font. Set <code className="inline">fontFamily</code> when your page font differs from the theme’s font.</>,
      },
      {
        name: "format",
        type: "string | fn",
        default: "String",
        desc: (
          <>
            Formats the <code className="inline">text</code> channel&rsquo;s value for display:
            a d3-format string, or <code className="inline">(v) ={'>'} string</code>. Elicit.js
            measures the box from the formatted string. The column keeps the raw value, so{" "}
            <code className="inline">editText</code> still writes the real value.
          </>
        ),
      },
    ],
    returns: (
      <>
        An array of two marks: the box, a <code className="inline">rect</code>, then the
        label, a <code className="inline">text</code>. A sticker carries no edits until you
        add them. Put{" "}
        <code className="inline">move({'{ channels: ["x", "y"], mode: "relative" }'})</code> on{" "}
        <code className="inline">x</code> and{" "}
        <code className="inline">editText({"{ multiline: true }"})</code> in{" "}
        <code className="inline">edits</code>. Both edits go on the box, so a drag or a
        double-click anywhere on the note reaches the edits. Prefer{" "}
        <code className="inline">mode: &quot;relative&quot;</code>: an absolute move puts the
        box&rsquo;s centre at the pointer, so a note grabbed by its corner jumps.
      </>
    ),
  },
  {
    name: "editText(options)",
    json: ['edit.editText'],
    summary: (
      <>
        Writes a typed string into the field of the <code className="inline">text</code>{" "}
        channel. A double-click opens an editor over the mark. Enter or a click away commits,
        and Escape cancels. The chart ignores the click that commits.
      </>
    ),
    signatures: ["editText({ multiline, overflow, channels, when, stage }) → Edit"],
    options: [
      {
        name: "multiline",
        type: "boolean",
        default: "false",
        desc: (
          <>
            With <code className="inline">multiline: true</code>, Enter inserts a newline and
            Cmd/Ctrl+Enter commits. Without <code className="inline">multiline</code>, Enter
            commits. Text in a box wraps in both cases.
          </>
        ),
      },
      {
        name: "overflow",
        type: '"grow" | "scroll"',
        default: '"grow"',
        desc: (
          <>
            What typing does when the text outgrows its box. <code className="inline">"grow"</code>{" "}
            makes the box taller, and a pinned <code className="inline">height</code> sets the
            minimum height. <code className="inline">"scroll"</code> keeps the box&rsquo;s size:
            the text scrolls while you type, and at rest the box clips the text and ends the
            last line with an ellipsis.
          </>
        ),
      },
      {
        name: "channels",
        type: "string[]",
        default: '["text"]',
        desc: <>The channel whose field receives the typed string.</>,
      },
    ],
  },
];
