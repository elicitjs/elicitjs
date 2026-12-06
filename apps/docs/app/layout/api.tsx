import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Built-in layouts",
    json: ['layout.hierarchy.contain', 'layout.dodge', 'layout.row', 'layout.column', 'layout.grid', 'layout.pack', 'layout.tidy'],
    summary: (
      <>
        Import <code className="inline">layout</code> from <code className="inline">elicitjs</code> and pass in the{" "}
        <code className="inline">Elicit</code> spec&rsquo;s{" "}
        <code className="inline">layout: [...]</code>. Each rule settles mark boxes in
        pixel space and writes the resulting positions and sizes back to the dataset.
      </>
    ),
    signatures: [
      "layout.hierarchy.contain({ padding?, fit?, where?, table? }) → Layout",
      "layout.dodge({ gap?, in?, where?, table? }) → Layout",
      "layout.row({ gap?, in?, where?, table? }) → Layout",
      "layout.column({ gap?, in?, where?, table? }) → Layout",
      "layout.grid({ columns?, gap?, in?, where?, table? }) → Layout",
      "layout.pack({ gap?, keep?, in?, where?, table? }) → Layout",
      "layout.tidy({ snap?, gap?, in?, where?, table? }) → Layout",
    ],
    options: [
      {
        name: "contain.table",
        type: "string",
        default: "the tree table",
        desc: (
          <>
            The table declared <code className="inline">nesting: true</code> (or{" "}
            <code className="inline">tree: true</code>) whose rows say which node is inside which.
          </>
        ),
      },
      {
        name: "contain.where",
        type: "(d, i, rows) => boolean",
        default: "all containers",
        desc: (
          <>
            Picks the containers this padding and fit apply to; the others keep the default padding. Which rows may take a drop is{" "}
            <code className="inline">constraints.contain</code> or a mark&rsquo;s{" "}
            <code className="inline">contains</code>.
          </>
        ),
      },
      {
        name: "contain.padding",
        type: "number | { top, right, bottom, left }",
        default: "10",
        desc: <>Room in px between a container&rsquo;s edge and its contents.</>,
      },
      {
        name: "contain.fit",
        type: "boolean | 'x' | 'y'",
        default: "false",
        desc: (
          <>
            Resize containers to enclose their contents on both axes (
            <code className="inline">true</code>), width only (
            <code className="inline">"x"</code>), height only (
            <code className="inline">"y"</code>), or keep their given size (
            <code className="inline">false</code>).
          </>
        ),
      },
      {
        name: "dodge.gap",
        type: "number",
        default: "8",
        desc: <>Minimum space in px kept between overlapping siblings.</>,
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "all rows",
        desc: (
          <>
            Picks the rows the layout acts on: the rows that dodge, take a slot, line up, or
            (on <code className="inline">hierarchy.contain</code>) the containers its padding and
            fit apply to. The others stay where they are.
          </>
        ),
      },
      {
        name: "in",
        type: "'all' | 'roots' | 'containers' | ((parent, i, rows) => boolean)",
        default: "'all' (dodge, tidy) / 'containers' (row, column, grid, pack)",
        desc: (
          <>
            Scopes a rule to a level of a hierarchy: top-level roots, every container,
            both, or containers matching a predicate. On a flat table,{" "}
            <code className="inline">"containers"</code> and a predicate match nothing and log a warning.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "8",
        desc: <>Space in px between slots in <code className="inline">row</code>, <code className="inline">column</code>, <code className="inline">grid</code> or <code className="inline">pack</code>. A negative or non-number <code className="inline">gap</code> on any layout logs a warning and takes the default.</>,
      },
      {
        name: "grid.columns",
        type: "number",
        default: "as many as fit",
        desc: <>Cells per row in <code className="inline">layout.grid</code>.</>,
      },
      {
        name: "pack.keep",
        type: "'distance' | 'angle'",
        default: "'distance'",
        desc: (
          <>
            How a dropped mark moves in to touch the cluster:{" "}
            <code className="inline">"distance"</code> picks the nearest free spot;{" "}
            <code className="inline">"angle"</code> preserves its direction from the
            cluster&rsquo;s centre.
          </>
        ),
      },
      {
        name: "tidy.snap",
        type: "number",
        default: "16",
        desc: <>Centres this close, in px, share a row or a column.</>,
      },
      {
        name: "tidy.gap",
        type: "number",
        default: "8",
        desc: <>Space in px a mark needs clear of its neighbours to keep its cell.</>,
      },
      {
        name: "table",
        type: "string",
        default: "nodes (hierarchy) or primary table",
        desc: <>Table name or role the layout settles in a multi-table schema. Scoped layouts (<code className="inline">layout.network.*</code>, <code className="inline">layout.hierarchy.*</code>) always settle their structure&rsquo;s nodes table.</>,
      },
    ],
  },
  {
    name: "Network layouts",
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
        desc: <>Space in px between ranks or depths.</>,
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
        default: "every node",
        desc: <>Picks the nodes the layout places. The others stay where they are.</>,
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
  {
    name: "layout.custom(fn, options?)",
    json: ['layout.custom'],
    summary: (
      <>
        Author your own pixel-space layout pass. It runs after the built-in layouts,
        and the rows it moves are written back to the dataset.
      </>
    ),
    signatures: [
      "layout.custom(({ rows, tables, tree, nodeBox, extentOf, scales, width, height, locked, anchors, yields, preview, shift, shiftTree, write }) => rows | void, { table?, where? }) → Layout",
    ],
    options: [
      {
        name: "fn",
        type: "(ctx) => rows | void",
        default: "required",
        desc: (
          <>
            Reads a row&rsquo;s drawn box with <code className="inline">ctx.nodeBox(i)</code> and
            moves it with <code className="inline">ctx.shift(i, dx, dy)</code>, in plot pixels, or
            sets its fields with <code className="inline">ctx.write(i, patch)</code>. It can also
            return a new array of rows.
          </>
        ),
      },
      {
        name: "ctx.nodeBox(i) / ctx.extentOf(i)",
        type: "→ { cx, cy, hw, hh } | null",
        default: "—",
        desc: "The row’s drawn box, and the space its whole glyph takes, in plot pixels.",
      },
      {
        name: "ctx.shift(i, dx, dy) / ctx.shiftTree(i, dx, dy)",
        type: "→ void",
        default: "—",
        desc: "Move a row by a pixel delta, alone or with every row nested inside it. A locked row stays where it is.",
      },
      {
        name: "ctx.write(i, patch)",
        type: "→ void",
        default: "—",
        desc: "Merge fields into a row.",
      },
      {
        name: "ctx.rows / ctx.tables / ctx.tree",
        type: "Datum[] / Record<name, Datum[]> / tree",
        default: "—",
        desc: "The rows as the earlier layouts left them, every table, and the hierarchy’s containment.",
      },
      {
        name: "ctx.locked / ctx.anchors / ctx.yields / ctx.preview",
        type: "fn | null / Set / Set | null / boolean",
        default: "—",
        desc: "Which rows are locked, which hold their place, which the gesture moved, and whether a drag is still going.",
      },
      {
        name: "table",
        type: "string",
        default: "primary table",
        desc: <>Table name or role to settle.</>,
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "all rows",
        desc: <>The rows <code className="inline">fn</code> may change. Changes to any other row are dropped.</>,
      },
    ],
  },
];
