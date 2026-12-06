import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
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
];
