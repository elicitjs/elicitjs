import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "channels.ports",
    summary: (
      <>
        A channel on the mark that draws the nodes — <code className="inline">point</code>,{" "}
        <code className="inline">ellipse</code>, <code className="inline">rect</code>,{" "}
        <code className="inline">text</code>, <code className="inline">sticker</code>,{" "}
        <code className="inline">node</code>, <code className="inline">face</code> or a{" "}
        <code className="inline">composite</code>. It puts a dot on the edges a link may
        use, on the shape the mark draws. Put <code className="inline">edit.network.connect()</code>{" "}
        on it to drag new links from the dots.
      </>
    ),
    signatures: [
      "ports: { value | fn | field, edit }",
    ],
    options: [
      {
        name: "value",
        type: 'true | side | side[] | { out, in }',
        default: "—",
        desc: (
          <>
            Which edges get a dot. <code className="inline">true</code> is all four, either
            way. A side or a list of sides is those edges, either way.{" "}
            <code className="inline">{"{ out, in }"}</code> splits them on a directed network:
            links leave by <code className="inline">out</code> and arrive by{" "}
            <code className="inline">in</code>. <code className="inline">false</code> is none.
            Use <code className="inline">fn</code> or <code className="inline">field</code> to
            vary it per node.
          </>
        ),
      },
      {
        name: "edit",
        type: "Edit",
        default: "none",
        desc: (
          <>
            <code className="inline">edit.network.connect()</code> starts a link from a dot.
            With no edit, the dots appear while you drag a link&rsquo;s end, as places to drop it.
          </>
        ),
      },
    ],
    returns: (
      <>
        Dots show where a link can go. Hover a node to see the edges a link can leave
        by. During a drag, the dots that accept the link light up.
      </>
    ),
  },
];
