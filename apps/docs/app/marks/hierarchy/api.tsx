import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "nesting: true",
    summary: (
      <>
        Declares a network whose nesting rows form a tree: a{" "}
        <code className="inline">nodes</code> table and a table declared{" "}
        <code className="inline">nesting: true</code> (or{" "}
        <code className="inline">tree: true</code>). Each nesting row places one node inside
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
            Holds one row for each node, and requires a{" "}
            <code className="inline">key: true</code> column. Under another name, the table
            takes <code className="inline">role: "nodes"</code>.
          </>
        ),
      },
      {
        name: "nesting",
        type: "table",
        default: "required",
        desc: (
          <>
            Declared as <code className="inline">{"{ nesting: true, fields }"}</code>, under any
            name. A column of type <code className="inline">child</code> names the contained
            node, and a column of type <code className="inline">parent</code> names the
            container. Each node has at most one container. A dataset holds one nesting table.
            Further columns take a <code className="inline">type</code>,{" "}
            <code className="inline">domain</code> and <code className="inline">default</code>,
            as in any table.
          </>
        ),
      },
      {
        name: "links",
        type: "table",
        default: "none",
        desc: (
          <>
            Holds links between nodes, as in a <a href="/marks/network">network</a>. Beside a
            nesting table, a <code className="inline">link()</code> mark draws nothing until the
            mark names the links table:{" "}
            <code className="inline">{'link({ table: "links" })'}</code>.{" "}
            <code className="inline">edit.network.connect()</code> writes the table named{" "}
            <code className="inline">links</code>. Under any other name, pass the name:{" "}
            <code className="inline">{'edit.network.connect({ table: "edges" })'}</code>.
          </>
        ),
      },
    ],
  },
];
