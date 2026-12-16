import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Built-in layouts",
    json: ['layout.hierarchy.contain', 'layout.dodge', 'layout.row', 'layout.column', 'layout.grid', 'layout.pack', 'layout.tidy'],
    summary: (
      <>
        Import <code className="inline">layout</code> from <code className="inline">elicitjs</code> and pass layouts in the{" "}
        <code className="inline">Elicit</code> spec&rsquo;s{" "}
        <code className="inline">layout: [...]</code>. Each layout moves and resizes marks in
        pixel space and writes the new positions and sizes back to the rows.
      </>
    ),
    signatures: [
      "layout.hierarchy.contain({ padding?, fit?, where?, table? }) → Layout",
      "layout.dodge({ gap?, in?, where?, table? }) → Layout",
      "layout.row({ gap?, stretch?, in?, where?, table? }) → Layout",
      "layout.column({ gap?, stretch?, in?, where?, table? }) → Layout",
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
            The links table declared <code className="inline">nesting: true</code> (or{" "}
            <code className="inline">tree: true</code>) that records which node sits inside which.
            Set <code className="inline">table</code> only when the schema declares several.
          </>
        ),
      },
      {
        name: "contain.where",
        type: "(d, i, rows) => boolean",
        default: "all containers",
        desc: (
          <>
            Selects the containers that take this <code className="inline">padding</code> and{" "}
            <code className="inline">fit</code>. Other containers keep the default padding.{" "}
            <code className="inline">constraints.contain</code> or a mark&rsquo;s{" "}
            <code className="inline">contains</code> sets which rows accept a drop.
          </>
        ),
      },
      {
        name: "contain.padding",
        type: "number | { top, right, bottom, left }",
        default: "10",
        desc: <>The space in px between a container&rsquo;s edge and its contents.</>,
      },
      {
        name: "contain.fit",
        type: "boolean | 'x' | 'y'",
        default: "false",
        desc: (
          <>
            The axes on which each container resizes to enclose its contents:{" "}
            <code className="inline">true</code> both, <code className="inline">"x"</code> the width
            only, <code className="inline">"y"</code> the height only, and{" "}
            <code className="inline">false</code> neither. Any other value logs a warning and
            falls back to <code className="inline">false</code>.
          </>
        ),
      },
      {
        name: "dodge.gap",
        type: "number",
        default: "8",
        desc: <>The minimum space in px <code className="inline">layout.dodge</code> keeps between neighbouring boxes.</>,
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "all rows",
        desc: (
          <>
            Selects the rows the layout acts on: the rows that dodge, take a slot or line up. On{" "}
            <code className="inline">hierarchy.contain</code>, <code className="inline">where</code>{" "}
            selects the containers that take its <code className="inline">padding</code> and{" "}
            <code className="inline">fit</code>. The other rows stay where they are. A value other
            than a function logs a warning, and every row takes part.
          </>
        ),
      },
      {
        name: "in",
        type: "'all' | 'roots' | 'containers' | ((parent, i, rows) => boolean)",
        default: "'all' (dodge, tidy) / 'containers' (row, column, grid, pack)",
        desc: (
          <>
            Sets the sibling groups of a hierarchy the layout works in: the top-level rows, every
            container&rsquo;s contents, both, or the contents of each container the predicate
            selects. On a flat table, <code className="inline">"containers"</code> and a predicate
            select nothing and log a warning.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "8",
        desc: <>The space in px between slots in <code className="inline">row</code>, <code className="inline">column</code>, <code className="inline">grid</code> or <code className="inline">pack</code>. A negative or non-number <code className="inline">gap</code> on any layout logs a warning, and the layout uses the default.</>,
      },
      {
        name: "row.stretch / column.stretch",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Sizes each mark to fill the line crosswise: the container&rsquo;s inner width in a{" "}
            <code className="inline">column</code>, its inner height in a{" "}
            <code className="inline">row</code>, or the plot&rsquo;s at the top level. In a container
            that fits on that axis, the container first fits its widest mark, then the other marks
            stretch to it. A stretched line keeps every mark on one line. Writes the field of the{" "}
            <code className="inline">width</code> or <code className="inline">height</code> channel,
            or the far end of an <code className="inline">x1</code>/<code className="inline">x2</code>{" "}
            or <code className="inline">y1</code>/<code className="inline">y2</code> pair. On a mark
            with neither, Elicit.js logs a warning.
          </>
        ),
      },
      {
        name: "grid.columns",
        type: "number",
        default: "as many as fit",
        desc: (
          <>
            The number of cells per row in <code className="inline">layout.grid</code>. Unset, the
            grid fits as many cells as the width takes. In a container that fits its width, the
            grid forms the smallest square. A value other than a whole number of 1 or more logs a
            warning.
          </>
        ),
      },
      {
        name: "pack.keep",
        type: "'distance' | 'angle'",
        default: "'distance'",
        desc: (
          <>
            How a dropped mark moves in to touch the cluster.{" "}
            <code className="inline">"distance"</code> moves the mark to the nearest free spot.{" "}
            <code className="inline">"angle"</code> moves the mark along its direction from the
            cluster&rsquo;s centre.
          </>
        ),
      },
      {
        name: "tidy.snap",
        type: "number",
        default: "16",
        desc: <>Mark centres within this distance in px share a row or a column.</>,
      },
      {
        name: "tidy.gap",
        type: "number",
        default: "8",
        desc: <>The space in px a mark keeps clear of its neighbours when <code className="inline">tidy</code> moves the mark to a free cell.</>,
      },
      {
        name: "table",
        type: "string",
        default: "nodes (hierarchy) or primary table",
        desc: <>The table the layout settles in a multi-table schema, by name or role. An unknown name logs a warning, and the layout uses the default table. Scoped layouts (<code className="inline">layout.network.*</code>, <code className="inline">layout.hierarchy.*</code>) settle their structure&rsquo;s nodes table, and their <code className="inline">table</code> names the links table they follow.</>,
      },
    ],
  },
  {
    name: "layout.custom(fn, options?)",
    json: ['layout.custom'],
    summary: (
      <>
        Your own pixel-space layout. <code className="inline">layout.custom</code> runs after the
        built-in layouts, and Elicit.js writes the rows <code className="inline">fn</code> moves back
        to the dataset.
      </>
    ),
    signatures: [
      "layout.custom(({ rows, tables, tree, nodeBox, extentOf, scales, width, height, locked, anchors, yields, preview, shift, shiftTree, write }) => rows | void, { table?, where? }) → Layout",
    ],
    options: [
      {
        name: "fn",
        type: "(ctx) => void",
        default: "required",
        desc: (
          <>
            Reads a row&rsquo;s drawn box with <code className="inline">ctx.nodeBox(i)</code>, moves
            the row in plot pixels with <code className="inline">ctx.shift(i, dx, dy)</code>, or sets
            its fields with <code className="inline">ctx.write(i, patch)</code>. Elicit.js ignores the
            value <code className="inline">fn</code> returns.
          </>
        ),
      },
      {
        name: "ctx.nodeBox(i) / ctx.extentOf(i)",
        type: "→ { cx, cy, hw, hh } | null",
        default: "—",
        desc: <>Return the row&rsquo;s drawn box and the box of its whole glyph, label included, in plot pixels, or <code className="inline">null</code> when no mark draws the row.</>,
      },
      {
        name: "ctx.shift(i, dx, dy) / ctx.shiftTree(i, dx, dy)",
        type: "→ void",
        default: "—",
        desc: "Move a row by a pixel offset, alone or with every row nested inside it. A locked row stays where it is.",
      },
      {
        name: "ctx.write(i, patch)",
        type: "→ void",
        default: "—",
        desc: <>Merges the fields of <code className="inline">patch</code> into row <code className="inline">i</code>.</>,
      },
      {
        name: "ctx.rows / ctx.tables / ctx.tree",
        type: "Datum[] / Record<name, Datum[]> / tree",
        default: "—",
        desc: "The rows as the earlier layouts left them, every table by name, and the hierarchy’s containment.",
      },
      {
        name: "ctx.locked / ctx.anchors / ctx.yields / ctx.preview",
        type: "fn | null / Set / Set | null / boolean",
        default: "—",
        desc: <><code className="inline">locked(row, i)</code> returns <code className="inline">true</code> for a locked row, and <code className="inline">locked</code> is <code className="inline">null</code> when the table locks no rows. <code className="inline">anchors</code> holds the rows that hold their place, and <code className="inline">yields</code> the rows the gesture moved. <code className="inline">preview</code> is <code className="inline">true</code> while a drag is in progress.</>,
      },
      {
        name: "table",
        type: "string",
        default: "primary table",
        desc: <>The table to settle, by name or role. In a hierarchy, the table defaults to the hierarchy&rsquo;s nodes table.</>,
      },
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "all rows",
        desc: <>Selects the rows <code className="inline">fn</code> may change. Elicit.js drops changes to every other row.</>,
      },
    ],
  },
];
