import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "constraints.contain(options)",
    json: ['constraints.contain'],
    summary: (
      <>
        A constraint on the <code className="inline">nesting</code> table that sets which
        nodes may hold which, checked on the rows alone. The constraint checks every edit and
        every <code className="inline">ds.set</code>. Rows from the seed or{" "}
        <code className="inline">setData</code> that break the rule are kept, and one warning
        names them. Elicit.js refuses an edit only when the edit adds a new break.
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
        desc: <>Names the nesting table: the table&rsquo;s name, or <code className="inline">"tree"</code> for the dataset&rsquo;s only nesting table.</>,
      },
      {
        name: "parent",
        type: "(d, i, rows) => boolean",
        default: "any node",
        desc: <>Returns <code className="inline">true</code> for the rows of the nodes table that may hold other nodes.</>,
      },
      {
        name: "child",
        type: "(d, i, rows) => boolean",
        default: "any node",
        desc: <>Returns <code className="inline">true</code> for the rows of the nodes table that may sit inside a container.</>,
      },
      {
        name: "maxDepth",
        type: "number",
        default: "∞",
        desc: <>The deepest level a node may sit at. Top-level nodes sit at depth 0.</>,
      },
      {
        name: "maxChildren",
        type: "number",
        default: "∞",
        desc: <>The most direct children that one container may hold.</>,
      },
    ],
  },
  {
    name: "mark.contains",
    json: ['contains'],
    summary: (
      <>
        An option on a mark that draws the nodes of a hierarchy:{" "}
        <code className="inline">point</code>, <code className="inline">rect</code>,{" "}
        <code className="inline">ellipse</code>, <code className="inline">shape</code> or a{" "}
        <code className="inline">composite</code>. <code className="inline">contains</code>{" "}
        draws the tree as containers, lets only the mark&rsquo;s rows hold others, and sets
        their <code className="inline">padding</code> and <code className="inline">fit</code>.
        The option acts as <code className="inline">constraints.contain</code> plus{" "}
        <code className="inline">layout.hierarchy.contain</code>, limited to the mark&rsquo;s
        rows.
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
        desc: <>Returns <code className="inline">true</code> for the mark&rsquo;s rows that may hold other nodes.</>,
      },
      {
        name: "padding",
        type: "number | { top, right, bottom, left }",
        default: "10",
        desc: (
          <>
            Sets the room, in px, between a container&rsquo;s edge and its contents.
          </>
        ),
      },
      {
        name: "fit",
        type: "boolean | 'x' | 'y'",
        default: "false",
        desc: (
          <>
            <code className="inline">true</code> sizes the container to enclose its contents
            on both axes. <code className="inline">"x"</code> sizes only the width, and{" "}
            <code className="inline">"y"</code> only the height.{" "}
            <code className="inline">false</code> keeps the container&rsquo;s given size.
          </>
        ),
      },
    ],
  },
];
