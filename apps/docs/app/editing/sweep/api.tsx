import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.line.sweep(options)",
    json: ['edit.line.sweep'],
    summary: (
      <>
        Repaints the value of every point that the pointer crosses during a drag, as in a you-draw-it chart. <code className="inline">edit.line.sweep()</code> builds a <code className="inline">move</code> with <code className="inline">pick: "sweep"</code>, so the edit converts the pointer through the channel&rsquo;s scale.
      </>
    ),
    signature: "edit.line.sweep({ guide, when, stage }) → Edit",
    options: [
      {
        name: "guide",
        type: "boolean",
        default: "true",
        desc: "Draws tracking indicators along the column that the pointer sweeps.",
      },
      {
        name: "mode",
        type: "'absolute'",
        default: "'absolute'",
        desc: (
          <>
            A sweep paints the pointer&rsquo;s position. <code className="inline">mode: "relative"</code> logs a warning, and the sweep stays <code className="inline">absolute</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with <code className="inline">scope: "line"</code>. The edit requires a mark that groups points into series.
      </>
    ),
  },
  {
    name: "edit.line.draw(options)",
    json: ['edit.line.draw'],
    summary: (
      <>
        Draws a line with a drag. On a mark with <code className="inline">connect: "sequence"</code>, such as <code className="inline">path</code>, the drag records a freehand path. On a mark that connects points in domain order, the drag writes one value for each <code className="inline">samples</code> column that the pointer crosses. A press within <code className="inline">threshold</code> of a line reshapes that line.
      </>
    ),
    signature: "edit.line.draw({ along, value, samples, minDist, series, threshold, into }) → Edit",
    options: [
      {
        name: "along / value",
        type: "'x' | 'y'",
        default: "'x' / 'y'",
        desc: (
          <>
            <code className="inline">along</code> sets the axis that the line runs along, and <code className="inline">value</code> sets the axis that carries each point&rsquo;s value.
          </>
        ),
      },
      {
        name: "samples",
        type: "number | any[]",
        default: "the scale's ticks",
        desc: "The domain positions that the drawn value snaps to: a count, a list of positions, or a time interval. Elicit.js lays a count or an interval on the field's declared domain, so a zoom keeps the grid in place.",
      },
      {
        name: "minDist",
        type: "number",
        default: "8",
        desc: "The distance in pixels that the pointer travels before Elicit.js samples another freehand point.",
      },
      {
        name: "series",
        type: "string",
        default: "the mark's series field",
        desc: (
          <>
            The column that holds the series key. Set <code className="inline">series</code> when the drawn line groups by a column other than the field of the mark&rsquo;s grouping channel.
          </>
        ),
      },
      {
        name: "into",
        type: "'nearest' | 'new'",
        default: "'nearest'",
        desc: (
          <>
            <code className="inline">&apos;nearest&apos;</code> reshapes the line within <code className="inline">threshold</code> of the press, and draws a new line from a press in empty space. <code className="inline">&apos;new&apos;</code> always draws a new line.
          </>
        ),
      },
    ],
  },
  {
    name: "edit.line.anchor(options)",
    json: ['edit.line.anchor'],
    summary: "Adds one anchor point to a line at each click.",
    signature: "edit.line.anchor({ into, series, gesture, when }) → Edit",
    options: [
      {
        name: "into",
        type: "'nearest' | 'new'",
        default: "'nearest'",
        desc: (
          <>
            <code className="inline">&apos;nearest&apos;</code> adds the point to the closest line within <code className="inline">threshold</code>. <code className="inline">&apos;new&apos;</code> starts a new series. Under <code className="inline">&apos;nearest&apos;</code>, a click with no line within <code className="inline">threshold</code> also starts a new series.
          </>
        ),
      },
      {
        name: "series",
        type: "string",
        default: "the mark's series field",
        desc: "The column that receives the new point's series key.",
      },
    ],
  },
  {
    name: "edit.line.newSeries(options)",
    json: ['edit.line.newSeries'],
    summary: (
      <>
        Seeds a whole line at once on a double-click: one anchor at each sampled domain position, all at the pointer&rsquo;s value. Pair <code className="inline">newSeries</code> with <code className="inline">sweep</code> to shape the flat line.
      </>
    ),
    signature: "edit.line.newSeries({ along, value, samples, series }) → Edit",
    options: [
      {
        name: "along / value",
        type: "'x' | 'y'",
        default: "'x' / 'y'",
        desc: (
          <>
            <code className="inline">along</code> sets the axis that the line runs along, and <code className="inline">value</code> sets the axis that carries the line&rsquo;s value.
          </>
        ),
      },
      {
        name: "samples",
        type: "number | any[]",
        default: "the scale's ticks",
        desc: "The domain positions that receive an anchor: a count, a list of positions, or a time interval. Elicit.js lays a count or an interval on the field's declared domain, so a zoom keeps the anchors in place.",
      },
      {
        name: "series",
        type: "string",
        default: "the mark's series field",
        desc: "The column that receives the new series key.",
      },
    ],
  },
  {
    name: "edit.line.removeSeries(options)",
    json: ['edit.line.removeSeries'],
    summary: (
      <>
        Deletes a whole line. A click on any point of the line reads the point&rsquo;s series key and deletes every row with that key. <code className="inline">remove</code>, by contrast, deletes one anchor.
      </>
    ),
    signature: "edit.line.removeSeries({ series, gesture, when }) → Edit",
    options: [
      {
        name: "series",
        type: "string",
        default: "the mark's series field",
        desc: "The column that identifies the line.",
      },
      {
        name: "gesture / when",
        type: "string / (ctx) => boolean",
        default: "'click' / —",
        desc: (
          <>
            When another click edit shares the mark, give each edit a <code className="inline">when</code>, so a modifier key chooses between removing one point and removing the whole line.
          </>
        ),
      },
    ],
  },
  {
    name: "edit.line.moveSeries(options)",
    json: ['edit.line.moveSeries'],
    summary: (
      <>
        Moves a whole line with a drag. A press on a line, or inside a closed line, moves every row of the line&rsquo;s series by the pointer&rsquo;s travel. Each vertex stays inside its field&rsquo;s domain. A press away from every line goes to the mark&rsquo;s other edits, so <code className="inline">moveSeries</code> can share a mark with <code className="inline">move</code> on the handles and with a <code className="inline">draw</code> that sets <code className="inline">when: when.far</code>.
      </>
    ),
    signature: "edit.line.moveSeries({ channels, threshold, when }) → Edit",
    options: [
      {
        name: "channels",
        type: "string[]",
        default: "['x', 'y']",
        desc: "The positional channels that the drag moves.",
      },
      {
        name: "threshold",
        type: "number",
        default: "6",
        desc: "The distance in pixels within which a press counts as on an open line. A press anywhere inside a closed line also grabs the line.",
      },
    ],
  },
  {
    name: "edit.stack.cut(options)",
    json: ['edit.stack.cut'],
    summary: (
      <>
        Splits a stacked segment in two at a click inside the segment. The new segment&rsquo;s category goes in the field of the mark&rsquo;s <code className="inline">stack</code> channel, and comes from the schema domain of that field. On a mark with no <code className="inline">stack</code> channel, <code className="inline">cut</code> logs a warning and writes nothing.
      </>
    ),
    signature: "edit.stack.cut({ label, defaults, when }) → Edit",
    options: [
      {
        name: "label",
        type: "string",
        default: "—",
        desc: (
          <>
            The placeholder name for a new segment on an <code className="inline">open</code> domain, which lists no next category.
          </>
        ),
      },
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: "Values for the other fields of the new row, applied over the schema's defaults.",
      },
    ],
  },
  {
    name: "edit.stack.edge(options)",
    json: ['edit.stack.edge'],
    summary: (
      <>
        Moves value between the two segments on either side of a dragged boundary. One segment grows by the amount that the other segment loses, and the other segments keep their values, so the group&rsquo;s total stays the same.
      </>
    ),
    signature: "edit.stack.edge(options?) → Edit",
    options: [
      {
        name: "—",
        type: "EditOptions",
        default: "—",
        desc: "The options that every edit takes. Elicit.js finds the dragged boundary from the mark's layout.",
      },
    ],
  },
  {
    name: "edit.stack.merge(options)",
    json: ['edit.stack.merge'],
    summary: (
      <>
        Fuses the two segments on either side of a boundary into one segment on a double-click, which reverses a <code className="inline">cut</code>. The lower row takes the pair&rsquo;s whole magnitude and the upper row is removed, so the total stays the same.
      </>
    ),
    signature: "edit.stack.merge(options?) → Edit",
    options: [
      {
        name: "—",
        type: "EditOptions",
        default: "—",
        desc: (
          <>
            <code className="inline">merge</code> takes the options that every edit takes. <code className="inline">merge</code> removes a row and leaves the domain unchanged, so a later <code className="inline">cut</code> can bring the removed row&rsquo;s category back.
          </>
        ),
      },
    ],
  },
];
