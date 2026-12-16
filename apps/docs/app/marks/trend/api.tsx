import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "trend(options)",
    json: ['plot.trend'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">trend</code> draws a parametric line from one row. The line takes no pointer events. Each handle draws a circle that the edit on the handle&rsquo;s parameter claims.
      </>
    ),
    signatures: [
      "trend({ channels, anchor, grip, probe, handles, handleSize, handleColor, id }) → Mark",
    ],
    options: [
      {
        name: "anchor",
        type: "number",
        default: "0 (if in x domain), else the first domain end",
        desc: "Sets the x position of the intercept handle, which is also the pivot that a slope drag turns the line about. At 0, the handle sits on the y-intercept. When the line lies outside the plot at that x, the handle sits on the line's nearest point inside the plot, and the line turns about that point.",
      },
      {
        name: "grip",
        type: "\"end\" | \"probe\"",
        default: "\"end\"",
        desc: (
          <>
            Sets where the slope grips sit. <code className="inline">"end"</code> puts a grip on each end of the drawn line. <code className="inline">"probe"</code> puts one grip at <code className="inline">x = probe</code>, or on the line&rsquo;s nearest point in the plot when the line leaves the plot before that column. With either value, a drag turns the line through the pointer, so a drag reaches any slope. Elicit.js leaves out an end grip that would sit on the intercept handle.
          </>
        ),
      },
      {
        name: "probe",
        type: "number",
        default: "the other x-domain end",
        desc: (
          <>
            Sets the x column of the slope grip, under <code className="inline">grip: "probe"</code> only. Setting <code className="inline">probe</code> under the default grip triggers a warning.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | \"hit\"",
        default: "true with an edit",
        desc: (
          <>
            When <code className="inline">handles</code> is unset, each grip draws where an edit reaches the row. <code className="inline">true</code> always draws the grips, as ink on a trend with no edit. Set <code className="inline">false</code> when a plane edit drives the line. <code className="inline">"hit"</code> keeps the grips grabbable and draws nothing.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Sets the radius of each handle circle, in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "the mark's fill",
        desc: (
          <>
            Sets the fill of each handle circle. Without <code className="inline">handleColor</code>, the handles take the mark&rsquo;s <code className="inline">fill</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x, y",
        type: "field",
        desc: (
          <>
            Name the plot&rsquo;s axes, not columns of the row. Declare the domains of <code className="inline">x</code> and <code className="inline">y</code> in the schema.
          </>
        ),
      },
      {
        name: "intercept",
        type: "field | datum",
        default: "field \"intercept\"",
        desc: (
          <>
            Sets the line&rsquo;s value at <code className="inline">x = 0</code>. Elicit.js reads <code className="inline">intercept</code> without a scale, in its own units, and draws the value through the y scale.
          </>
        ),
      },
      {
        name: "slope",
        type: "field | datum",
        default: "field \"slope\"",
        desc: (
          <>
            Sets the line&rsquo;s slope, in y units per x unit, read without a scale. Pin either parameter with <code className="inline">{'{'} datum: 0 {'}'}</code>, and no edit writes the parameter.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws the <code className="inline">line</code> from edge to edge of the plot, plus handle <code className="inline">circle</code>s tagged <code className="inline">intercept</code> or <code className="inline">slope</code>: one at the anchor, and one at each end of the line under the default grip. When the chart leaves <code className="inline">axes</code> unset, the axes cross at the origin. Set <code className="inline">axes: {'{'} origin: true | false {'}'}</code> to choose the frame.
      </>
    ),
  },
  {
    name: "trendBand(options)",
    json: ['plot.trendBand'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">trendBand</code> draws the uncertainty around a parametric line: every line that the row&rsquo;s ranges allow. <code className="inline">render</code> draws the family as one envelope, a stack of nested envelopes, or a fan of sampled lines. <code className="inline">trendBand</code> adds no edits by itself: put each edit on a channel of the band or of the line.
      </>
    ),
    signatures: [
      "trendBand({ channels, render, levels, samples, seed, sigma, distribution, anchor, grip, probe, handles, handleSize, handleColor, id }) → Mark",
    ],
    options: [
      {
        name: "render",
        type: "\"region\" | \"gradient\" | \"samples\"",
        default: "\"region\"",
        desc: (
          <>
            <code className="inline">"region"</code> draws one exact envelope polygon. <code className="inline">"gradient"</code> stacks nested envelopes, so the ink darkens toward the line. <code className="inline">"samples"</code> draws individual lines sampled from the family.
          </>
        ),
      },
      {
        name: "levels",
        type: "number",
        default: "5",
        desc: (
          <>
            Sets the number of nested envelopes, under <code className="inline">render: "gradient"</code> only. The opacities of the envelopes compound to <code className="inline">fillOpacity</code> at the centre.
          </>
        ),
      },
      {
        name: "samples",
        type: "number",
        default: "60",
        desc: (
          <>
            Sets the number of lines drawn from the family, under <code className="inline">render: "samples"</code> only.
          </>
        ),
      },
      {
        name: "seed",
        type: "number",
        default: "7",
        desc: (
          <>
            Seeds the random draws under <code className="inline">render: "samples"</code>, so the fan keeps the same lines on every render.
          </>
        ),
      },
      {
        name: "distribution",
        type: "\"normal\" | \"uniform\"",
        default: "\"normal\"",
        desc: (
          <>
            Sets how <code className="inline">render: "samples"</code> draws lines. <code className="inline">"normal"</code> places the bounds <code className="inline">sigma</code> standard deviations from the line. <code className="inline">"uniform"</code> draws every line between the bounds with equal likelihood.
          </>
        ),
      },
      {
        name: "sigma",
        type: "number",
        default: "1.96",
        desc: (
          <>
            Sets the band&rsquo;s half-width in standard deviations, under <code className="inline">distribution: "normal"</code>. At the default 1.96, about 95% of the sampled lines fall inside the band.
          </>
        ),
      },
      {
        name: "grip",
        type: "\"end\" | \"probe\"",
        default: "\"end\"",
        desc: (
          <>
            Takes the same values as on <code className="inline">trend</code>. <code className="inline">"end"</code> puts the <code className="inline">slopeSpread</code> grips on the ends of the band&rsquo;s upper edge. <code className="inline">"probe"</code> puts one grip at <code className="inline">x = probe</code> on that edge.
          </>
        ),
      },
      {
        name: "handles",
        type: "boolean | \"hit\"",
        default: "true with an edit",
        desc: (
          <>
            Draws a grip for each spread on the band&rsquo;s upper edge: the <code className="inline">interceptSpread</code> grip at the anchor, and the <code className="inline">slopeSpread</code> grips where <code className="inline">grip</code> places them. A grip whose point lies outside the plot sits on the edge&rsquo;s nearest point inside the plot. When <code className="inline">handles</code> is unset, the grips draw when the band has an edit. <code className="inline">false</code> hides the grips, and <code className="inline">"hit"</code> keeps the grips grabbable and draws nothing.
          </>
        ),
      },
      {
        name: "handleSize",
        type: "number",
        default: "5",
        desc: "Sets the radius of each handle circle, in px.",
      },
      {
        name: "handleColor",
        type: "string",
        default: "theme",
        desc: (
          <>
            Sets the fill of each handle circle. Without <code className="inline">handleColor</code>, the handles take the band&rsquo;s <code className="inline">fill</code>.
          </>
        ),
      },
      {
        name: "fillOpacity",
        type: "number",
        default: "0.18",
        desc: (
          <>
            Sets the opacity of the filled envelope under <code className="inline">"region"</code> and <code className="inline">"gradient"</code>. <code className="inline">"gradient"</code> divides the opacity across <code className="inline">levels</code>, so the stack compounds back to <code className="inline">fillOpacity</code> at the centre.
          </>
        ),
      },
      {
        name: "strokeOpacity",
        type: "number",
        default: "0.15",
        desc: (
          <>
            Sets the opacity of each line in the fan under <code className="inline">"samples"</code>. Raising <code className="inline">samples</code> darkens the overlap, and lowering <code className="inline">strokeOpacity</code> lightens the fan.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "x, y, intercept, slope",
        desc: (
          <>
            Take the same meaning as on <code className="inline">trend</code>: the axes, and the line that the band surrounds.
          </>
        ),
      },
      {
        name: "interceptSpread, slopeSpread",
        type: "field",
        desc: (
          <>
            Set the half-widths of symmetric ranges, in each field&rsquo;s own units. A spread edit writes a half-width from one pointer position.
          </>
        ),
      },
      {
        name: "intercept1 / intercept2, slope1 / slope2",
        type: "field",
        desc: (
          <>
            Set asymmetric ranges by their ends, with the same <code className="inline">1</code>/<code className="inline">2</code> suffixes that <code className="inline">area</code> and <code className="inline">rect</code> use. When both forms are declared, the ends win.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">path</code> under <code className="inline">"region"</code>, <code className="inline">levels</code> paths under <code className="inline">"gradient"</code>, or <code className="inline">samples</code> <code className="inline">line</code>s under <code className="inline">"samples"</code>. Elicit.js paints the band in the background layer and gives the band no pointer events. The mark also draws the spread handles when <code className="inline">handles</code> calls for them.
      </>
    ),
  },
  {
    name: "edit.trend.*",
    json: ['edit.trend.intercept', 'edit.trend.slope', 'edit.trend.interceptSpread', 'edit.trend.slopeSpread'],
    summary: (
      <>
        The edits for <code className="inline">trend</code> and <code className="inline">trendBand</code>. Each edit converts the pointer back into data values through the <code className="inline">x</code> and <code className="inline">y</code> scales, solves for the edit&rsquo;s parameter, and writes the column that the parameter&rsquo;s channel names. <code className="inline">edit.trend.slope()</code> also rewrites <code className="inline">intercept</code>, so the line keeps its value at the pivot. A pinned parameter keeps its constant.
      </>
    ),
    signatures: [
      "edit.trend.intercept({ anchor, ...EditOptions }) → Edit",
      "edit.trend.slope({ anchor, ...EditOptions }) → Edit",
      "edit.trend.interceptSpread({ anchor, ...EditOptions }) → Edit",
      "edit.trend.slopeSpread({ anchor, ...EditOptions }) → Edit",
    ],
    options: [
      {
        name: "anchor",
        type: "number",
        default: "where the mark draws its intercept handle",
        desc: (
          <>
            Sets the pivot: the x at which a slope drag holds the line&rsquo;s value, and at which an intercept drag puts the line under the pointer. <code className="inline">edit.trend.slope()</code> and <code className="inline">edit.trend.slopeSpread()</code> measure at the pointer&rsquo;s own x, so the line or the band&rsquo;s edge passes through the pointer.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with <code className="inline">scope: "trend"</code> that claims the handle tagged with the edit&rsquo;s own channel. <code className="inline">trend()</code> adds no edits by itself: declare each edit on its channel, with a stage, a renamed column or a plane pick as needed.
      </>
    ),
  },
];
