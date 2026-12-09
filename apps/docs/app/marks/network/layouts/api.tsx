import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "layout.network.*",
    json: ['layout.network.layered', 'layout.network.tree', 'layout.network.force'],
    summary: (
      <>
        Place nodes from their links. Each places the nodes a links table joins.{" "}
        <code className="inline">layered</code> and <code className="inline">force</code> take
        the only links table, and <code className="inline">tree</code> the table declared a
        tree. Name the table with <code className="inline">table</code> when several fit.
      </>
    ),
    signatures: [
      "layout.network.layered({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.tree({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.force({ length?, gap?, place?, where?, table? }) → Layout",
    ],
    options: [
      {
        name: "direction",
        type: "'down' | 'right' | 'up' | 'left' (tree also 'radial')",
        default: "'down'",
        desc: <>Which way links run (<code className="inline">layered</code>) or the tree grows from its root (<code className="inline">tree</code>).</>,
      },
      {
        name: "gap",
        type: "number",
        default: "24 (layered), 12 (tree), 8 (force)",
        desc: <>Space in px between neighbouring boxes.</>,
      },
      {
        name: "rankGap",
        type: "number",
        default: "48 (layered), 40 (tree)",
        desc: (
          <>
            Space in px between ranks or depths. On <code className="inline">layered</code>, a gap that a link label crosses
            grows to fit the largest such label, plus room each side.
          </>
        ),
      },
      {
        name: "force.length",
        type: "number",
        default: "100",
        desc: <>Distance in px between the centres of two linked nodes.</>,
      },
      {
        name: "place",
        type: "'new' | 'all'",
        default: "'new'",
        desc: (
          <>
            <code className="inline">"new"</code> positions only rows with no position;{" "}
            <code className="inline">"all"</code> redraws every row when the nodes or links change.
            Locked rows stay put.
          </>
        ),
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "every node (the top-level rows in a chart that draws containers)",
        desc: (
          <>
            Picks the nodes the layout places. The others stay where they are. In a chart that draws containers, a link
            from a row inside a placed container counts as a link from that container.
          </>
        ),
      },
      {
        name: "table",
        type: "string",
        default: "the only table that fits",
        desc: (
          <>
            The links table the layout follows. <code className="inline">tree</code> draws the
            tree in any links table you name, and leaves out the links that break one.
          </>
        ),
      },
    ],
  },
];
