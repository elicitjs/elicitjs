import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.network.connect(options)",
    json: ['edit.network.connect'],
    summary: (
      <>
        Drag from a port&rsquo;s dot to another node to create a link. Put{" "}
        <code className="inline">connect</code> on the node mark&rsquo;s{" "}
        <code className="inline">ports</code> channel, or in the node mark&rsquo;s{" "}
        <code className="inline">edits</code>. A dashed link follows the pointer. The new row
        gets the columns that the <code className="inline">link</code> mark&rsquo;s channels
        name. A second link between the same two nodes requires{" "}
        <code className="inline">multi: true</code> on the links table, and a link from a node
        to itself requires <code className="inline">selfLoops: true</code>.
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
        desc: <>Sets extra fields on the new link row. The <code className="inline">defaults</code> values override the schema’s defaults.</>,
      },
      {
        name: "threshold",
        type: "number",
        default: "28",
        desc: (
          <>
            Sets how near a node&rsquo;s centre a drop must land to connect, in px, when no mark
            draws a shape for the nodes. When a mark draws a shape, a drop inside the outline
            connects. A drop on a port&rsquo;s dot also connects, and so does a drop within 8px of
            the outline when the link has side and offset columns. Those two drops record where
            the end sits (see{" "}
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
            Separates <code className="inline">connect</code> from{" "}
            <code className="inline">move</code> on a node mark that carries both: pair{" "}
            <code className="inline">when.shift</code> on one edit with{" "}
            <code className="inline">when.noShift</code> on the other. Leave{" "}
            <code className="inline">when</code> unset on a <code className="inline">ports</code>{" "}
            channel.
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
        Drag a link&rsquo;s end to reconnect the end. Put <code className="inline">rewire</code>{" "}
        in a <code className="inline">link</code> mark&rsquo;s <code className="inline">edits</code>.
        Hover a link to show a handle at each end. Drop the end on a port&rsquo;s dot or a
        node&rsquo;s edge to point the end at that node and record where the end sits. Drop the
        end on a node&rsquo;s body to point the end at that node and let{" "}
        <code className="inline">dock</code> place the end. Drop the end on empty space to remove
        the link. Dropped on its own node, the end moves to the new place.{" "}
        <code className="inline">rewire</code> follows the links table&rsquo;s{" "}
        <code className="inline">multi</code> and <code className="inline">selfLoops</code> the
        same way as <code className="inline">connect</code>.
      </>
    ),
    signatures: ["rewire({ channels, threshold, when, stage }) → Edit"],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: '["source", "target"]',
        desc: <>Lists the ends that get a handle.</>,
      },
      {
        name: "threshold",
        type: "number",
        default: "28",
        desc: <>Sets how near a node&rsquo;s centre a release must land, in px, when no mark draws a shape for the nodes.</>,
      },
    ],
  },
  {
    name: "edit.network.reverse(options)",
    json: ['edit.network.reverse'],
    summary: (
      <>
        Swap a link’s two ends. Put <code className="inline">reverse</code> in the{" "}
        <code className="inline">link</code> mark&rsquo;s <code className="inline">edits</code>. A
        click anywhere along the link fires the edit. When the link&rsquo;s channels name side and
        offset columns, those columns swap with the ends, so each node keeps its port. On a links
        table declared <code className="inline">directed: false</code>,{" "}
        <code className="inline">reverse</code> logs a warning and leaves the row unchanged.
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
            Required when the <code className="inline">link</code> mark carries another click
            edit, such as <code className="inline">remove</code>.
          </>
        ),
      },
    ],
  },
];
