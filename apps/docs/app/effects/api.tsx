import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "effects (on Elicit)",
    summary: (
      <>
        Restyles marks by interaction state. Pass <code className="inline">effects</code> on <code className="inline">Elicit</code>, keyed by state. A state&rsquo;s object merges over the defaults, so you set only the options you change. The theme&rsquo;s <code className="inline">effects</code> sets the defaults that the spec&rsquo;s <code className="inline">effects</code> overrides. An edit&rsquo;s rules, such as constraint bounds, a pick&rsquo;s reach and a handle&rsquo;s track, are drawn by the edit&rsquo;s <code className="inline">guide</code>.
      </>
    ),
    signatures: [
      "effects: { hovered, selected, target, grabbed, motion }",
    ],
    options: [
      {
        name: "hovered",
        type: "false | object",
        default: "outline",
        desc: (
          <>
            Applies while the pointer is over the mark, or while a proximity pick resolves to the mark. Both draw the same effect. <code className="inline">false</code> turns the state off.
          </>
        ),
      },
      {
        name: "selected",
        type: "false | object",
        default: "outline",
        desc: (
          <>
            Applies while the mark&rsquo;s row is in the selection, which <code className="inline">edit.select</code> and <code className="inline">chart.select</code> set. <code className="inline">selected</code> takes precedence over <code className="inline">hovered</code>. The default outline is 3.5 px wide, with <code className="inline">darken: 1.5</code>.
          </>
        ),
      },
      {
        name: "target",
        type: "false | object",
        default: "outline #2563eb, padding 3",
        desc: (
          <>
            Applies to the container that a dragged node would join if released now. See <a href="/marks/hierarchy">Hierarchy</a>.
          </>
        ),
      },
      {
        name: "grabbed",
        type: "false | string | object",
        default: "brightness(0.82)",
        desc: (
          <>
            Applies while a drag holds the mark. A string sets the state&rsquo;s <code className="inline">filter</code>.
          </>
        ),
      },
      {
        name: "motion",
        type: "boolean",
        default: "on with a mute, neighbours or a linked hover",
        desc: (
          <>
            Fades each change of state in and out over the spec&rsquo;s <code className="inline">motion.duration</code>. <code className="inline">true</code> fades every state, and <code className="inline">false</code> switches every state at once. The fade is off when the spec sets <code className="inline">motion: false</code> or the reader&rsquo;s system asks for reduced motion.
          </>
        ),
      },
      {
        name: "<state>.filter",
        type: "string",
        default: "—",
        desc: (
          <>
            A CSS filter, such as <code className="inline">brightness(0.82)</code>, on the mark&rsquo;s own element while the state holds. <code className="inline">grabbed</code> defaults to <code className="inline">brightness(0.82)</code>.
          </>
        ),
      },
      {
        name: "<state>.opacity · fill · stroke · strokeWidth · cursor",
        type: "any",
        default: "—",
        desc: "Element props, applied as CSS properties. The props override the mark's paint while the state holds, and Elicit.js removes the props when the state ends.",
      },
      {
        name: "<state>.others",
        type: "false | { opacity, filter, fill, stroke, strokeWidth }",
        default: "— (a linked hover: { opacity: 0.3 })",
        desc: (
          <>
            The mute: a restyle for every mark in no state, while this state holds at least one row. <code className="inline">false</code> turns the mute off.
          </>
        ),
      },
      {
        name: "<state>.neighbours",
        type: "boolean",
        default: "false",
        desc: "Extends the highlight to the rows linked to the row in this state: a node's links and the nodes at their other ends, a link's two nodes, and every row nested inside a hierarchy node in the highlight. Applies to a dataset whose schema links rows, such as a network or a hierarchy.",
      },
      {
        name: "hovered.link",
        type: "true | 'receive' | false",
        default: "true with two or more charts on the dataset",
        desc: (
          <>
            Whether this chart shares hover with the dataset. <code className="inline">true</code> sends this chart&rsquo;s hover and shows the other charts&rsquo; hover. <code className="inline">&apos;receive&apos;</code> shows the other charts&rsquo; hover and sends none. <code className="inline">false</code> keeps hover in this chart.
          </>
        ),
      },
      {
        name: "<state>.outline",
        type: "false | { color, darken, fallback, width, padding, dash, opacity }",
        default: "{ color: 'auto', padding: 0, width: 3 }",
        desc: (
          <>
            An overlay traced on the mark&rsquo;s edge, above every other layer. The outline traces a circle, an ellipse, a rect, a line or a path. A text label takes an outline only when the spec sets <code className="inline">outline</code>, as a box around the label. <code className="inline">color: &apos;auto&apos;</code> reads the mark&rsquo;s fill, or the mark&rsquo;s stroke when the fill is missing or near-white, and darkens the colour by <code className="inline">darken</code>. <code className="inline">darken</code> defaults to 0.6 for <code className="inline">hovered</code> and 1.5 for <code className="inline">selected</code>, and a negative value lightens. <code className="inline">&apos;fill&apos;</code> or <code className="inline">&apos;stroke&apos;</code> reads only that paint. A CSS colour sets the outline&rsquo;s colour. A function <code className="inline">(color, node) =&gt; string</code> receives the darkened colour and returns the colour to paint. <code className="inline">fallback</code> sets the colour when the mark&rsquo;s paint can&rsquo;t be read. <code className="inline">padding</code> moves the trace out from the edge. <code className="inline">width</code> defaults to 3 px, and to 3.5 px on <code className="inline">selected</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        Elicit.js draws an effect as CSS properties on the mark&rsquo;s element or as overlay nodes. An effect leaves the <code className="inline">fill</code> and <code className="inline">stroke</code> attributes that the mark&rsquo;s channels write unchanged, so a data-driven style returns when the state ends.
      </>
    ),
  },
];
