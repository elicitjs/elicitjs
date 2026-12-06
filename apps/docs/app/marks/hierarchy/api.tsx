import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "nesting: true",
    summary: (
      <>
        A network whose links form a tree: a <code className="inline">nodes</code> table and
        a table declared <code className="inline">nesting: true</code> (or{" "}
        <code className="inline">tree: true</code>). One nesting row says one node is inside
        another. A plain <code className="inline">links</code> table is optional.
      </>
    ),
    signatures: [
      'schema: { structure: "network", tables: { nodes, nesting: { nesting: true, fields }, links? } }',
    ],
    options: [
      {
        name: "nodes",
        type: "table",
        default: "required",
        desc: (
          <>
            One row per node. Needs a <code className="inline">key: true</code> column.
            Named anything with <code className="inline">role: "nodes"</code>.
          </>
        ),
      },
      {
        name: "nesting",
        type: "table",
        default: "required",
        desc: (
          <>
            <code className="inline">{"{ nesting: true, fields }"}</code>, under any name. One
            column of type <code className="inline">child</code> is the contained node and one
            of type <code className="inline">parent</code> its container. A node has at most one
            container. A dataset holds one such table. Further columns take a{" "}
            <code className="inline">type</code>, <code className="inline">domain</code> and{" "}
            <code className="inline">default</code> as usual.
          </>
        ),
      },
      {
        name: "links",
        type: "table",
        default: "none",
        desc: (
          <>
            As in a <a href="/marks/network">network</a>. Beside a nesting table, name it:{" "}
            <code className="inline">{'link({ table: "links" })'}</code> draws it and{" "}
            <code className="inline">{'edit.network.connect({ table: "links" })'}</code> edits it.
          </>
        ),
      },
    ],
  },
  {
    name: "constraints.contain(options)",
    json: ['constraints.contain'],
    summary: (
      <>
        Pure-data membership rule over the{" "}
        <code className="inline">nesting</code> table. It guards every edit and{" "}
        <code className="inline">ds.set</code>. Rows in the seed or{" "}
        <code className="inline">setData</code> that break it are kept, and one warning names them. An edit is refused only for a break it adds.
      </>
    ),
    signatures: [
      "constraints.contain({ parent?, child?, maxDepth?, maxChildren?, table? }) → Constraint",
    ],
    options: [
      {
        name: "table",
        type: "string",
        default: "'tree'",
        desc: <>The nesting table: its name, or <code className="inline">"tree"</code> for the only one.</>,
      },
      {
        name: "parent",
        type: "(d, i, rows) => boolean",
        default: "any node",
        desc: <>Which rows of the nodes table may hold other nodes.</>,
      },
      {
        name: "child",
        type: "(d, i, rows) => boolean",
        default: "any node",
        desc: <>Which rows of the nodes table may sit inside a container.</>,
      },
      {
        name: "maxDepth",
        type: "number",
        default: "∞",
        desc: <>Maximum nesting depth (top-level nodes are depth 0).</>,
      },
      {
        name: "maxChildren",
        type: "number",
        default: "∞",
        desc: <>Maximum direct children per container.</>,
      },
    ],
  },
  {
    name: "mark.contains",
    json: ['contains'],
    summary: (
      <>
        Shorthand option on any shape mark over the nodes of a nesting table. It draws
        the tree as containers, scopes container eligibility to rows boxed by that mark and
        configures their{" "}
        <code className="inline">padding</code> and <code className="inline">fit</code>.
        Equivalent to <code className="inline">constraints.contain</code> plus{" "}
        <code className="inline">layout.hierarchy.contain</code> for that mark.
      </>
    ),
    signatures: [
      "contains: true | ((d, i, rows) => boolean) | { where?, padding?, fit? }",
    ],
    options: [
      {
        name: "where",
        type: "(d, i, rows) => boolean",
        default: "every row the mark boxes",
        desc: <>Predicate picking which of the mark&rsquo;s rows can hold other nodes.</>,
      },
      {
        name: "padding",
        type: "number | { top, right, bottom, left }",
        default: "10",
        desc: (
          <>
            Room in px between a container&rsquo;s edge and its contents.
          </>
        ),
      },
      {
        name: "fit",
        type: "boolean | 'x' | 'y'",
        default: "false",
        desc: (
          <>
            Size the container to enclose its contents on both axes (
            <code className="inline">true</code>), width only (
            <code className="inline">"x"</code>), height only (
            <code className="inline">"y"</code>), or keep its given size (
            <code className="inline">false</code>).
          </>
        ),
      },
    ],
  },
  {
    name: "fold",
    summary: (
      <>
        A channel on the mark drawing a hierarchy&rsquo;s nodes. A node that holds others
        and reads <code className="inline">true</code> is folded: its contents are hidden,
        it is drawn at its empty size, and links to its contents are drawn to it. Folding
        writes only this column.
      </>
    ),
    signatures: ['fold: { field, edit?, room?, drop? }', "fold: { fn }"],
    options: [
      {
        name: "edit",
        type: "Edit",
        desc: (
          <>
            <code className="inline">edit.hierarchy.fold()</code> draws a button on every node
            that holds others, which folds and opens it.
          </>
        ),
      },
      {
        name: "room",
        type: '"push" | "overlap"',
        default: '"push"',
        desc: (
          <>
            Opening a node moves its neighbours aside (<code className="inline">"push"</code>) or
            draws it over them (<code className="inline">"overlap"</code>).
          </>
        ),
      },
      {
        name: "drop",
        type: '"open" | "stay"',
        default: '"open"',
        desc: (
          <>
            A node dragged onto a folded one opens it (<code className="inline">"open"</code>), or
            goes inside and leaves it folded (<code className="inline">"stay"</code>).
          </>
        ),
      },
    ],
  },
  {
    name: "edit.hierarchy.fold(options)",
    json: ['edit.hierarchy.fold'],
    summary: (
      <>
        Fold a node that holds others, or open it: it writes the column behind the
        node mark&rsquo;s <code className="inline">fold</code> channel. On that channel it
        draws a button; on the mark&rsquo;s <code className="inline">edits</code> it takes a{" "}
        <code className="inline">click</code>, <code className="inline">dblclick</code> or{" "}
        <code className="inline">commit</code> gesture.
      </>
    ),
    signatures: ["edit.hierarchy.fold({ name, gesture, when }) → Edit"],
  },
  {
    name: "edit.hierarchy.nest(options)",
    json: ['edit.hierarchy.nest'],
    summary: (
      <>
        Drop a node into the container under the pointer, or out of one. Put it on the
        mark you drag, beside a <code className="inline">move</code>.
      </>
    ),
    signatures: ["edit.hierarchy.nest({ defaults, when }) → Edit"],
    options: [
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: <>Values for any further columns of the nesting row it writes.</>,
      },
    ],
  },
];
