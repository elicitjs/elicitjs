import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "guides.annotate(text, options) · guide: { annotate } (on an edit)",
    json: ['guides.annotate'],
    summary: (
      <>
        Writes a short annotation about the chart, outside the plot on one side or inside the plot, with a line to the piece that the annotation points at. An annotation beside the plot reserves a band of the margin. An edit&rsquo;s <code className="inline">guide: {'{'} annotate {'}'}</code> draws an annotation that points at the edit&rsquo;s mark.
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
        desc: (
          <>
            What the annotation points at. <code className="inline">{'{'} mark, index {'}'}</code> points at the piece that draws that row. <code className="inline">{'{'} mark {'}'}</code> alone points at the mark&rsquo;s piece nearest the annotation&rsquo;s side, or at the whole mark with <code className="inline">side: 'inside'</code>. <code className="inline">{'{'} x, y {'}'}</code> points at a point in data values, and an omitted <code className="inline">x</code> or <code className="inline">y</code> takes the middle of the plot.
          </>
        ),
      },
      {
        name: "side",
        type: "'top' | 'right' | 'bottom' | 'left' | 'inside'",
        default: "'right'",
        desc: (
          <>
            Where the annotation sits. On a side outside the plot, the annotation reserves a band of the margin on that side, outside the axes and legends. <code className="inline">'inside'</code> puts the annotation inside the plot beside its point, on a backing.
          </>
        ),
      },
      {
        name: "line",
        type: "'elbow' | 'straight' | false",
        default: "'elbow'",
        desc: "The shape of the line from the annotation to the piece it points at. The line ends in a dot.",
      },
      {
        name: "show",
        type: "'always' | 'until-used' | 'hover'",
        default: "'always'",
        desc: (
          <>
            <code className="inline">'until-used'</code> removes the annotation once an edit of its mark has changed the data. An annotation at no mark waits for any edit, and an edit&rsquo;s annotation waits for that edit. <code className="inline">'hover'</code> draws the annotation only while the pointer is on the chart.
          </>
        ),
      },
      {
        name: "yield",
        type: "boolean",
        default: "true",
        desc: (
          <>
            With <code className="inline">true</code>, the annotation fades out while the pointer is on an editable piece or a press is held.
          </>
        ),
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
        desc: (
          <>
            <code className="inline">fill</code> sets the text&rsquo;s colour and <code className="inline">stroke</code> the line&rsquo;s colour.
          </>
        ),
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
        desc: (
          <>
            The text of an edit&rsquo;s annotation. With <code className="inline">annotate: true</code>, the text is the edit&rsquo;s gesture: Drag, Click, Double-click or Scroll.
          </>
        ),
      },
    ],
  },
];
