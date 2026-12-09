import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.network.connect(options)",
    json: ['edit.network.connect'],
    summary: (
      <>
        Drag from a dot to another node to create a link. Put it on the node mark&rsquo;s{" "}
        <code className="inline">ports</code> channel, or on the node mark itself. A dashed
        band follows the pointer. The row gets the columns the{" "}
        <code className="inline">link</code> mark&rsquo;s channels name. A second link
        between one pair needs <code className="inline">multi: true</code> on the links
        table, and a link from a node to itself needs{" "}
        <code className="inline">selfLoops: true</code>.
      </>
    ),
    signatures: [
      "connect({ defaults, threshold, when, stage }) → Edit",
    ],
    options: [
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: <>Extra fields to seed the new link row with, over the schema’s defaults.</>,
      },
      {
        name: "threshold",
        type: "number",
        default: "28",
        desc: (
          <>
            How near a node&rsquo;s centre a drop connects, in px, when the nodes draw no
            shape. With a shape, a drop on the node or within 8px of its outline connects; a
            dot or the edge records where the end sits (see{" "}
            <a href="/marks/network/ports#placing">Placing ends on an edge</a>).
          </>
        ),
      },
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "null",
        desc: (
          <>
            Splits drags on a node mark that also carries{" "}
            <code className="inline">move</code>: pair{" "}
            <code className="inline">when.shift</code> with{" "}
            <code className="inline">when.noShift</code>. Leave it out on a{" "}
            <code className="inline">ports</code> channel.
          </>
        ),
      },
    ],
  },
  {
    name: "edit.network.rewire(options)",
    json: ['edit.network.rewire'],
    summary: (
      <>
        Drag a link&rsquo;s end to reconnect it. Put it in a{" "}
        <code className="inline">link</code> mark&rsquo;s <code className="inline">edits</code>.
        Hover a connector to see a handle at each end. Drop the end on a dot or a
        node&rsquo;s edge to re-point it and record where it sits, on a node&rsquo;s body to
        re-point it and let it dock itself, or on empty space to remove the link. Dropped
        on its own node, the end moves to the new place. It follows the links table&rsquo;s{" "}
        <code className="inline">multi</code> and <code className="inline">selfLoops</code>{" "}
        like <code className="inline">connect</code>.
      </>
    ),
    signatures: ["rewire({ channels, threshold, when, stage }) → Edit"],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: '["source", "target"]',
        desc: <>Which ends get a handle.</>,
      },
      {
        name: "threshold",
        type: "number",
        default: "28",
        desc: <>How near a node&rsquo;s centre the release must land, in px, when the nodes draw no shape.</>,
      },
    ],
  },
  {
    name: "edit.network.reverse(options)",
    json: ['edit.network.reverse'],
    summary: (
      <>
        Swap a link’s two ends. Put it on the <code className="inline">link</code> mark;
        it fires on a click anywhere along the line. Where the link records its sides and places in columns, they swap with the ends, so each node keeps its port.
      </>
    ),
    signatures: ["reverse({ when, stage }) → Edit"],
    options: [
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "null",
        desc: (
          <>
            Needed when the link mark carries another click edit, such as{" "}
            <code className="inline">remove</code>. On a links table declared{" "}
            <code className="inline">directed: false</code> it logs a warning and leaves the row as it is.
          </>
        ),
      },
    ],
  },
];
