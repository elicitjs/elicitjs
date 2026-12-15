import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.annotate(text, options) · guide: { annotate } (on an edit)",
    json: ['guides.annotate'],
    summary: (
      <>
        A short annotation about the chart, outside the plot on one side or inside it, with a line to what it is about. An annotation beside the plot keeps a band of the margin for itself. An edit's <code className="inline">guide: {'{'} annotate {'}'}</code> makes one pointed at the edit's mark.
      </>
    ),
    signatures: [
      "guides.annotate(text, { at, side, line, show, yield, width, fill, stroke, fontSize }) → Guide",
      "move({ guide: { annotate: true } })                // says the gesture: \"Drag\"",
      "move({ guide: { annotate: \"Drag a bar\" } })",
      "move({ guide: { annotate: { text, at, side, … } } })",
    ],
    options: [
      {
        name: "at",
        type: "{ mark, index } | { x, y } | (ctx) => …",
        default: "the plot (an edit's annotation: its mark)",
        desc: "What the annotation points at. { mark, index } is that row's piece; { mark } alone the piece nearest the annotation's side. { x, y } is a point in data values, and an omitted one is the middle of the plot.",
      },
      {
        name: "side",
        type: "'top' | 'right' | 'bottom' | 'left' | 'inside'",
        default: "'right'",
        desc: "Where the annotation sits. Outside the plot it keeps a band of the margin on that side, past the axes and legends. 'inside' puts it beside its point, on a backing.",
      },
      {
        name: "line",
        type: "'elbow' | 'straight' | false",
        default: "'elbow'",
        desc: "The line from the annotation to what it points at, with a dot at its end.",
      },
      {
        name: "show",
        type: "'always' | 'until-used' | 'hover'",
        default: "'always'",
        desc: "'until-used' removes it once an edit of what it points at has changed the data (an edit's annotation: that edit). 'hover' draws it only while the pointer is on the chart.",
      },
      {
        name: "yield",
        type: "boolean",
        default: "true",
        desc: "Fade out of the way while the pointer is on something it can act on, or pressing.",
      },
      {
        name: "width",
        type: "number",
        default: "140 beside, 240 above or below",
        desc: "Where the text wraps, in px.",
      },
      {
        name: "fill / stroke",
        type: "string | (ctx) => string",
        default: "theme.guide.annotate, else the axis colours",
        desc: "The text's colour and the line's.",
      },
      {
        name: "fontSize",
        type: "number",
        default: "theme.guide.annotate.fontSize (12)",
        desc: "The text size, in px.",
      },
      {
        name: "text",
        type: "string",
        default: "the gesture",
        desc: "On an edit's annotation, the text. annotate: true writes the edit's gesture: Drag, Click, Double-click or Scroll.",
      },
    ],
  },
];
