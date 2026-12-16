import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "channels.ports",
    summary: (
      <>
        A channel on the mark that draws the nodes: <code className="inline">point</code>,{" "}
        <code className="inline">ellipse</code>, <code className="inline">rect</code>,{" "}
        <code className="inline">shape</code>, <code className="inline">image</code>,{" "}
        <code className="inline">text</code>, <code className="inline">sticker</code>,{" "}
        <code className="inline">node</code>, <code className="inline">face</code> or a{" "}
        <code className="inline">composite</code>. The channel puts a dot on each side that a
        link may use, on the outline that the mark draws. Put{" "}
        <code className="inline">edit.network.connect()</code> on the channel to drag new links
        from the dots.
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
            Sets the sides that get a dot. <code className="inline">true</code> puts a dot on all
            four sides, for links in either direction. A side or a list of sides puts dots on
            those sides, for links in either direction.{" "}
            <code className="inline">{"{ out, in }"}</code> splits the sides on a directed network:
            links leave by <code className="inline">out</code> and arrive by{" "}
            <code className="inline">in</code>. <code className="inline">false</code> draws no dots.
            Use <code className="inline">fn</code> or <code className="inline">field</code> to set
            the sides per node.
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
            With no edit, the dots appear only while you drag a link&rsquo;s end with{" "}
            <code className="inline">edit.network.rewire()</code>, as places to drop the end.
          </>
        ),
      },
    ],
    returns: (
      <>
        The dots show where a link can start and end. Hover a node to show the dots that a link
        can leave by. During a drag, only the dots that accept the link show.
      </>
    ),
  },
];
