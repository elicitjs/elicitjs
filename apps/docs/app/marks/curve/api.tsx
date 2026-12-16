import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "curve(options) · curveX · curveY",
    json: ['plot.curve', 'plot.curveX', 'plot.curveY'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. A curve draws a segment that <b>bends</b>. A <code className="inline">tick</code> draws a straight line between two points. A curve draws the same span bowed off its chord by the <code className="inline">curvature</code> channel, so the size and direction of the bend become an elicited number. <code className="inline">curveY</code> draws the chord along x and places it on y. <code className="inline">curveX</code> draws the chord along y and places it on x. <code className="inline">curve</code> takes its orientation from the declared channels.
      </>
    ),
    signatures: [
      "curve({ channels, orientation, length, edits, id }) → Mark",
      "curveY(options) → Mark   // value on y (chord along x)",
      "curveX(options) → Mark   // value on x (chord along y)",
    ],
    options: [
      {
        name: "channels",
        type: "Channels",
        default: "{}",
        desc: (
          <>
            The ends of the chord (<code className="inline">x1</code>/<code className="inline">x2</code> or <code className="inline">y1</code>/<code className="inline">y2</code>), the position on the other axis, <code className="inline">curvature</code>, <code className="inline">angle</code> and the standard style channels. With one end given, the other end sits at the baseline.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "auto",
        desc: (
          <>
            Sets the axis that places the chord. <code className="inline">'vertical'</code> places the chord on y and draws it along x. When <code className="inline">orientation</code> is unset, Elicit.js infers it from the declared endpoint pair, then from a band scale, then from a lone <code className="inline">x</code> or <code className="inline">y</code> channel, and otherwise uses <code className="inline">'vertical'</code>. <code className="inline">curveY</code> and <code className="inline">curveX</code> fix it.
          </>
        ),
      },
      {
        name: "length",
        type: "number",
        default: "min(w,h)·0.25",
        desc: (
          <>
            Sets the chord&rsquo;s length in px, centred on the channel of the axis that the chord runs along. Elicit.js reads <code className="inline">length</code> only when no endpoint pair is declared.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "curvature",
        type: "linear",
        desc: (
          <>
            Sets how far the apex sits off the chord, as a fraction of the half-chord. At <code className="inline">0</code> the curve draws a straight segment, and at ±1 the apex sits half the chord&rsquo;s length off the chord. The range defaults to <code className="inline">[-1, 1]</code>. Positive values bow the curve to the <b>left of travel</b>, so a rightward chord bows up. The offset scales with the chord, so a glyph&rsquo;s curve keeps its shape when the glyph resizes. Edit <code className="inline">curvature</code> with <code className="inline">slide({'{'} axis: 'y' {'}'})</code>.
          </>
        ),
      },
      {
        name: "x1, x2 (curveY)",
        type: "linear | band | point",
        desc: (
          <>
            Set the two ends of the chord. Without <code className="inline">x1</code> and <code className="inline">x2</code>, the chord runs <code className="inline">length</code> px, centred on the <code className="inline">x</code> channel.
          </>
        ),
      },
      {
        name: "y (curveY)",
        type: "linear",
        desc: (
          <>
            Places the chord. <code className="inline">curveX</code> swaps the axes: <code className="inline">y1</code>/<code className="inline">y2</code> set the ends, and <code className="inline">x</code> places the chord.
          </>
        ),
      },
      {
        name: "angle",
        type: "linear",
        desc: (
          <>
            Tilts the curve about its chord midpoint, in math degrees. Elicit.js applies the tilt to the path&rsquo;s points, so the tilt draws the same on SVG and canvas. Edit <code className="inline">angle</code> with <code className="inline">slide({'{'} axis: 'x' {'}'})</code>. <code className="inline">rotate({'{'} pivot: 'mark', pick: 'direct' {'}'})</code> also writes <code className="inline">angle</code>, but a grab near the chord midpoint swings <code className="inline">rotate</code> through most of a half-turn in a few pixels.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws two <code className="inline">path</code> nodes per row: the visible curve, and a wide transparent <b>hit path</b> over the curve, so the pointer can grab a thin stroke. The hit path leaves <code className="inline">pointerEvents</code> unset. On a curve with no edit, Elicit.js turns the hit path&rsquo;s pointer events off, so the curve passes drags to the marks beneath it.
      </>
    ),
  },
];
