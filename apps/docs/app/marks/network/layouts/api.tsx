import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "layout.network.*",
    json: ['layout.network.layered', 'layout.network.flow', 'layout.network.untangled', 'layout.network.compact', 'layout.network.hub', 'layout.network.readable', 'layout.network.tree', 'layout.network.force'],
    summary: (
      <>
        Place nodes from the links between them. Each layout places the nodes that one links
        table joins. Every layout but <code className="inline">tree</code> takes the dataset&rsquo;s only links table.{" "}
        <code className="inline">tree</code> takes the links table declared{" "}
        <code className="inline">tree: true</code> or <code className="inline">nesting: true</code>.
        Name the table with <code className="inline">table</code> when several tables fit.
      </>
    ),
    signatures: [
      "layout.network.layered({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.flow({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.untangled({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.compact({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.hub({ gap?, place?, where?, table? }) → Layout",
      "layout.network.readable({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.tree({ direction?, gap?, rankGap?, place?, where?, table? }) → Layout",
      "layout.network.force({ length?, gap?, place?, where?, table? }) → Layout",
    ],
    options: [
      {
        name: "direction",
        type: "'down' | 'right' | 'up' | 'left' (tree also 'radial')",
        default: "'down'",
        desc: (
          <>
            Sets the way links run, or the way the tree grows from its root in <code className="inline">tree</code>.{" "}
            <code className="inline">untangled</code> and <code className="inline">compact</code> run a link another way
            to save a crossing or room.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "24 (layered), 12 (tree), 8 (force), 40 (the others)",
        desc: <>Sets the space in px between neighbouring boxes.</>,
      },
      {
        name: "rankGap",
        type: "number",
        default: "48 (layered), 40 (tree), 56 (the others)",
        desc: (
          <>
            Sets the space in px between ranks or depths. In <code className="inline">layered</code>, a gap that link labels
            cross grows to fit the largest of those labels, plus room on each side. In the layouts found by search, a gap also grows with the number of links that turn in the gap.
          </>
        ),
      },
      {
        name: "force.length",
        type: "number",
        default: "100",
        desc: <>Sets the distance in px between the centres of two linked nodes.</>,
      },
      {
        name: "place",
        type: "'new' | 'all'",
        default: "'new'",
        desc: (
          <>
            <code className="inline">"new"</code> positions only rows with no position.{" "}
            <code className="inline">"all"</code> redraws every row when the nodes or links change. The layouts
            found by search redraw only when the new drawing is clearly better.
            Locked rows keep their places under both settings.
          </>
        ),
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "every node (the top-level rows in a chart that draws containers)",
        desc: (
          <>
            Picks the nodes that the layout places. The other nodes stay where they are. In a chart that draws
            containers, a link from a row inside a placed container counts as a link from the container.
          </>
        ),
      },
      {
        name: "table",
        type: "string",
        default: "the only table that fits",
        desc: (
          <>
            Names the links table that the layout follows. <code className="inline">tree</code> draws
            a tree from any links table you name, and leaves out the links that break the tree.
          </>
        ),
      },
    ],
  },
];
