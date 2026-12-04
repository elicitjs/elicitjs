import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "effects (on Elicit)",
    summary: (
      <>
        The interaction-<b>state</b> feedback layer, passed as <code className="inline">effects</code> on <code className="inline">Elicit</code>. Keyed by state; partial sub-objects merge over the defaults, so you override just the part you care about. Rules (constraint bounds, a pick&rsquo;s reach, a handle&rsquo;s track) are not effects &mdash; they live on the edit&rsquo;s <code className="inline">guide</code>.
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
            The pointer is over this mark, <em>or</em> a proximity pick resolved it. Both routes draw the same thing. <code className="inline">false</code> disables it.
          </>
        ),
      },
      {
        name: "selected",
        type: "false | object",
        default: "outline",
        desc: "The mark is in the chart's selection (edit.select / chart.select). Outranks hovered.",
      },
      {
        name: "target",
        type: "false | object",
        default: "outline #2563eb, padding 3",
        desc: "The container a dragged node would join if released now (see Hierarchy).",
      },
      {
        name: "grabbed",
        type: "false | string | object",
        default: "brightness(0.82)",
        desc: (
          <>
            A drag on this mark is in flight. A string is shorthand for <code className="inline">{'{'} filter {'}'}</code>.
          </>
        ),
      },
      {
        name: "motion",
        type: "boolean",
        default: "on with a mute, neighbours or a linked hover",
        desc: (
          <>
            Fade each change of state in and out over the spec&rsquo;s <code className="inline">motion.duration</code>. <code className="inline">true</code> fades every state, <code className="inline">false</code> none. Off when the spec sets <code className="inline">motion: false</code> or the reader asks for reduced motion.
          </>
        ),
      },
      {
        name: "<state>.filter",
        type: "string",
        default: "—",
        desc: "A CSS filter on the mark's own element — the one effect that survives a mid-drag re-render untouched.",
      },
      {
        name: "<state>.opacity · fill · stroke · strokeWidth · cursor",
        type: "any",
        default: "—",
        desc: "Element effects, applied as CSS properties so they override the mark's paint while set and are removed cleanly on exit.",
      },
      {
        name: "<state>.others",
        type: "false | { opacity, filter, fill, stroke, strokeWidth }",
        default: "— (a linked hover: { opacity: 0.3 })",
        desc: (
          <>
            The mute: a restyle for every mark in no state, while this state holds on at least one row. <code className="inline">false</code> turns it off.
          </>
        ),
      },
      {
        name: "<state>.neighbours",
        type: "boolean",
        default: "false",
        desc: "Network and hierarchy datasets only. The highlight also covers the rows linked to the row in this state: a node's links and the nodes at their other ends, a link's two nodes, and everything nested inside any hierarchy node it lights.",
      },
      {
        name: "hovered.link",
        type: "true | 'receive' | false",
        default: "true with two or more charts on the dataset",
        desc: (
          <>
            Whether this chart&rsquo;s hover is the dataset&rsquo;s. <code className="inline">true</code> sends it and shows the other charts&rsquo; hover. <code className="inline">&apos;receive&apos;</code> shows theirs and sends none. <code className="inline">false</code> keeps hover in this chart.
          </>
        ),
      },
      {
        name: "<state>.outline",
        type: "false | { color, darken, fallback, width, padding, dash, opacity }",
        default: "{ color: 'auto', padding: 0, width: 3 }",
        desc: (
          <>
            An outline overlay traced on the mark&rsquo;s edge, above every other layer. Handles every node type &mdash; circle, rect, line and path. Text is outlined only when the spec sets <code className="inline">outline</code>, as a box around the label. <code className="inline">color: &apos;auto&apos;</code> reads the mark&rsquo;s fill (or its stroke, when the fill is missing or near-white) and darkens it by <code className="inline">darken</code> (0.6 hovered, 1.5 selected; negative lightens). <code className="inline">&apos;fill&apos;</code> / <code className="inline">&apos;stroke&apos;</code> pick that paint; a CSS colour fixes it; a function <code className="inline">(color, node) =&gt; string</code> rewrites it. <code className="inline">fallback</code> paints when nothing can be read. <code className="inline">padding</code> moves the trace out from the edge.
          </>
        ),
      },
    ],
    returns: (
      <>
        Effects draw either as CSS <em>properties</em> on the element or as overlay nodes &mdash; never as the <code className="inline">fill</code>/<code className="inline">stroke</code> attributes a mark&rsquo;s channels write &mdash; so they can&rsquo;t clobber data-driven style.
      </>
    ),
  },
];
