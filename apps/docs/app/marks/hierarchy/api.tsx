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
];
