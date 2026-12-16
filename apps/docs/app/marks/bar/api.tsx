import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'bar(options) · barY(options) · barX(options)',
    json: ['plot.bar', 'plot.barY', 'plot.barX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>.{' '}
        <code className="inline">barY</code> draws vertical bars and{' '}
        <code className="inline">barX</code> horizontal bars.{' '}
        <code className="inline">bar</code> infers the orientation from the span channels,
        then from the axis that has a band scale. All three take these options.
      </>
    ),
    signatures: [
      'bar({ channels, orientation, cornerRadius, gradient, edits, id }) → Mark',
      'barY(options) → Mark   // orientation: "vertical"',
      'barX(options) → Mark   // orientation: "horizontal"',
    ],
    options: [
      {
        name: 'channels',
        type: 'object',
        default: '{}',
        desc: (
          <>
            The channels: a band axis for the category, and a linear axis for the
            value or the span. See <b>Channels</b>.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            A background image: Elicit.js paints the image at a URL inside each bar in place of the fill. The channel takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: 'orientation',
        type: "'vertical' | 'horizontal'",
        default: 'auto',
        desc: (
          <>
            Sets the direction of the bars on <code className="inline">bar</code>.{' '}
            <code className="inline">barY</code> sets <code className="inline">'vertical'</code>,
            and <code className="inline">barX</code> sets{' '}
            <code className="inline">'horizontal'</code>.
          </>
        ),
      },
      {
        name: 'handles / handleSize / handleColor',
        type: "boolean | 'hit' / number / string",
        default: 'true with a stack edit / 5 / theme',
        desc: (
          <>
            The dots on the boundaries of a stacked bar. When{' '}
            <code className="inline">handles</code> is unset, Elicit.js draws the boundary
            handles if the mark carries an <code className="inline">edit.stack.*</code> edit.{' '}
            <code className="inline">true</code> draws the handles on every stacked bar, as
            plain ink when no edit grabs them. <code className="inline">'hit'</code> keeps the
            handles grabbable and draws nothing. <code className="inline">false</code> removes
            the handles. <code className="inline">handleSize</code> sets the handle radius in
            px, and <code className="inline">handleColor</code> the handle fill.
          </>
        ),
      },
      {
        name: 'gradient',
        type: '{ stops, direction }',
        default: '—',
        desc: (
          <>
            Fills each bar with a linear gradient over the bar&rsquo;s own box, in place of
            a flat <code className="inline">fill</code>. <code className="inline">stops</code>{' '}
            lists <code className="inline">[offset, colour]</code> pairs, with offsets from 0
            to 1. <code className="inline">direction</code> defaults to{' '}
            <code className="inline">'vertical'</code>, from bottom to top.{' '}
            <code className="inline">'horizontal'</code> runs from left to right.
          </>
        ),
      },
      {
        name: 'cornerRadius',
        type: 'number | (d) => number',
        default: 'theme (0)',
        desc: (
          <>
            Sets the corner radius in px for every bar. A function of the row, or a{' '}
            <code className="inline">cornerRadius</code> channel, sets the radius per row.
            Defaults to the theme&rsquo;s <code className="inline">marks.bar.cornerRadius</code>.
          </>
        ),
      },
      {
        name: 'edits',
        type: 'Edit[]',
        default: '—',
        desc: (
          <>
            The edits that act on the whole mark. An edit on one channel goes in{' '}
            <code className="inline">channels[ch].edit</code>. A stacked bar also takes{' '}
            <code className="inline">edit.stack.cut()</code>,{' '}
            <code className="inline">edit.stack.edge()</code> and{' '}
            <code className="inline">edit.stack.merge()</code>.
          </>
        ),
      },
      {
        name: 'fill, stroke, …',
        type: 'style',
        default: "fill: 'steelblue'",
        desc: (
          <>
            Constant styles for every bar, set on the mark. A style that encodes a field
            goes in <code className="inline">channels</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: 'x',
        type: 'band | linear',
        desc: (
          <>
            The category on a band scale for vertical bars, or the value on a linear scale
            for horizontal bars.
          </>
        ),
      },
      {
        name: 'y',
        type: 'band | linear',
        desc: (
          <>
            The value on a linear scale for vertical bars, or the category on a band scale
            for horizontal bars. Put <code className="inline">edit: move()</code> on the value
            channel to drag the bars.
          </>
        ),
      },
      {
        name: 'y1 / y2',
        type: 'linear',
        desc: (
          <>
            The ends of a vertical span on <code className="inline">barY</code>: each bar
            runs from <code className="inline">y1</code> to <code className="inline">y2</code>.
            With one end given, the other end sits at the baseline.
          </>
        ),
      },
      {
        name: 'x1 / x2',
        type: 'linear',
        desc: (
          <>
            The ends of a horizontal span on <code className="inline">barX</code>: each bar
            runs from <code className="inline">x1</code> to <code className="inline">x2</code>,
            as in a Gantt chart. With one end given, the other end sits at the baseline.
          </>
        ),
      },
      {
        name: 'xOffset / yOffset',
        type: 'band',
        desc: (
          <>
            Splits each <code className="inline">x</code> (or{' '}
            <code className="inline">y</code>) category into one sub-band per value of a
            second categorical field, for grouped bars.
          </>
        ),
      },
      {
        name: 'stack',
        type: 'categorical | ordinal field',
        desc: (
          <>
            Stacks the rows that share a band. The field names each segment and orders the
            segments by the field&rsquo;s schema domain, then by first appearance.{' '}
            <code className="inline">edit.stack.cut()</code> writes the new segment&rsquo;s
            category to the field. Declare a schema domain on the value field that covers
            the stacked total.
          </>
        ),
      },
      {
        name: 'cornerRadius',
        type: 'px',
        desc: (
          <>
            Sets each bar&rsquo;s corner radius in px. A field on{' '}
            <code className="inline">cornerRadius</code> gives the radius in px directly. To
            convert the field through a scale, give the channel{' '}
            <code className="inline">scale: {'{'} range {'}'}</code> in px.
          </>
        ),
      },
      {
        name: 'fill, stroke, strokeWidth, opacity',
        type: 'const | field',
        desc: (
          <>
            A constant, or a field converted through the channel&rsquo;s scale. On{' '}
            <code className="inline">fill</code> and <code className="inline">stroke</code>, a
            categorical field takes an <code className="inline">ordinal</code> scale and a
            quantitative field a <code className="inline">sequential</code> scale.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">rect</code> per row, and one
        handle circle per stack boundary when boundary handles are drawn.
      </>
    ),
  },
];
