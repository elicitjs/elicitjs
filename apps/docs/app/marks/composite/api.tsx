import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "composite(options)",
    json: ['plot.composite'],
    summary: (
      <>
        Groups marks into a glyph that draws the rows of one dataset. Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">composite()</code> returns an <b>array of marks</b>, which <code className="inline">Elicit</code> flattens into its <code className="inline">marks</code> list. A <code className="inline">frame:</code> channel on a part switches the composite to <b>box mode</b>: the composite&rsquo;s <code className="inline">x</code> and <code className="inline">y</code> place a box for each row, <code className="inline">size</code> sets the box&rsquo;s half-size, and the parts sit inside the box.
      </>
    ),
    signatures: [
      "composite({ parts, channels, edits, discreteScale, id }) → Mark[]",
    ],
    options: [
      {
        name: "parts",
        type: "Mark[]",
        default: "[]",
        desc: (
          <>
            The marks that make up the glyph, in paint order. A later part paints over an earlier one, so list the drawn parts first and the handles last. Each part is an ordinary mark with its own <code className="inline">channels</code> and style shorthands, such as an arm&rsquo;s length, a stroke, or a tip&rsquo;s <code className="inline">size</code>. A part with an <code className="inline">edit</code> becomes a handle. Elicit.js sets <code className="inline">pointerEvents: "none"</code> on a part without an edit, so a drag passes through the part to the handle beneath.
          </>
        ),
      },
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            Channels that every part takes, such as <code className="inline">x</code>, <code className="inline">y</code>, <code className="inline">angle</code> or <code className="inline">fill</code>. When a part sets a channel of the same name, the part&rsquo;s channel replaces the composite&rsquo;s. An <code className="inline">edit</code> on a composite channel goes to the last part only. In box mode, the composite keeps <code className="inline">x</code>, <code className="inline">y</code> and <code className="inline">size</code> to place the box, and passes its other channels to the parts.
          </>
        ),
      },
      {
        name: "fill, angle, …",
        type: "shorthand",
        default: "—",
        desc: (
          <>
            Constant shorthands that Elicit.js turns into composite channels. Every part takes a shorthand unless the part sets its own. Parts keep their own shorthands too, so a composite can set <code className="inline">angle</code> while each part sets its own <code className="inline">stroke</code>.
          </>
        ),
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Mark-level edits. Elicit.js puts mark-level edits on the <b>last</b> part only, because an edit such as <code className="inline">create</code> on every part would fire once per part. In box mode, Elicit.js puts the edits on the <b>box</b>, whose channels hold the fields of the glyph&rsquo;s <code className="inline">x</code>, <code className="inline">y</code> and <code className="inline">size</code>.
          </>
        ),
      },
      {
        name: "discreteScale",
        type: "'band' | 'point'",
        default: "'band'",
        desc: "The scale type of a categorical axis, for every part that sets none. A glyph usually sits in a band slot.",
      },
      {
        name: "id",
        type: "string",
        default: "'composite'",
        desc: (
          <>
            The prefix of the parts&rsquo; ids (<code className="inline">id/0</code>, <code className="inline">id/1</code>, …), so each part keeps one identity across renders. In box mode, the box&rsquo;s id is <code className="inline">id/frame</code>.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "frame: -0.4  (on x / y)",
        type: "local position",
        desc: (
          <>
            Places the part in box units from <code className="inline">-1</code> to <code className="inline">1</code>, with <code className="inline">0</code> at the box&rsquo;s centre and y increasing upward. <code className="inline">{'{'} frame: -0.4 {'}'}</code> on <code className="inline">x</code> sits 40% of the way from the centre to the left edge. A part with a <code className="inline">frame:</code> channel and no <code className="inline">x</code> or <code className="inline">y</code> sits at the centre, so the parts need not repeat the composite&rsquo;s position. Long form: <code className="inline">{'{'} datum: -0.4, scale: &quot;frame&quot; {'}'}</code>.
          </>
        ),
      },
      {
        name: "frame: 1  (on size / rx / ry / strokeWidth)",
        type: "local magnitude",
        desc: (
          <>
            Sets the magnitude as a fraction of the box&rsquo;s half-size, from <code className="inline">0</code> to <code className="inline">1</code>, so the part scales with the glyph.
          </>
        ),
      },
      {
        name: "frame: [lo, hi]  (with a field)",
        type: "field → box",
        desc: (
          <>
            Converts the field&rsquo;s <b>schema domain</b> into the slice of the box from <code className="inline">lo</code> to <code className="inline">hi</code>. The channel sets the range and the schema declares the domain, as on every other channel. Long form: <code className="inline">scale: {'{'} type: &quot;frame&quot;, range: […] {'}'}</code>.
          </>
        ),
      },
      {
        name: "frame: [lo, hi]  (with a categorical field)",
        type: "categories → stops",
        desc: (
          <>
            A <code className="inline">categorical</code> or <code className="inline">ordinal</code> field spreads its categories evenly from <code className="inline">lo</code> to <code className="inline">hi</code>, the first category at <code className="inline">lo</code>. An edit on the channel snaps to the nearest category.
          </>
        ),
      },
      {
        name: "{ fn, frame: true }",
        type: "derived local",
        desc: (
          <>
            <code className="inline">fn(d)</code> returns box units, the units of <code className="inline">{'{'} frame: -0.4 {'}'}</code>. Use a function to place a part at the point that another part&rsquo;s value sets, such as a forearm at the end of an upper arm. A function channel writes no field, so the channel takes no <code className="inline">edit</code>.
          </>
        ),
      },
      {
        name: "frame on angle / curvature",
        type: "private scale",
        desc: (
          <>
            Keeps the channel&rsquo;s own units: degrees for <code className="inline">angle</code>, half-chords for <code className="inline">curvature</code>. Elicit.js still builds a separate scale for each part, so two mirrored parts can take opposite ranges for one field.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>array of marks</b>: the parts, each with an id and with the composite&rsquo;s channels merged in. In box mode, the <b>box</b> comes first. The box carries the composite&rsquo;s <code className="inline">x</code>, <code className="inline">y</code> and <code className="inline">size</code> and draws an invisible circle that covers the glyph, so a <code className="inline">move()</code> or <code className="inline">resize()</code> on those channels picks the glyph up from anywhere on the glyph. Each part draws as an ordinary mark over the one dataset.
      </>
    ),
  },
];
