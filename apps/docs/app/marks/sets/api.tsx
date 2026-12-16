import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "sets: true",
    summary: (
      <>
        Declares a network that records set membership. The schema holds a{" "}
        <code className="inline">nodes</code> table and a membership table with{" "}
        <code className="inline">sets: true</code>, which holds one row per{" "}
        <code className="inline">(set, member)</code> pair. A member can belong to many sets.
        A plain <code className="inline">links</code> table may sit beside the membership table.
      </>
    ),
    signatures: [
      'schema: { structure: "network", tables: { nodes, memberships: { sets: true, fields }, links? } }',
    ],
    options: [
      {
        name: "nodes",
        type: "table",
        default: "required",
        desc: (
          <>
            Holds one row per node, for sets and members alike. Requires a{" "}
            <code className="inline">key: true</code> column. Under another name, the table takes{" "}
            <code className="inline">role: "nodes"</code>.
          </>
        ),
      },
      {
        name: "memberships",
        type: "table",
        default: "required",
        desc: (
          <>
            Declared as <code className="inline">{"{ sets: true, fields }"}</code> under any name.
            The column of type <code className="inline">set</code> names the set, and the column of
            type <code className="inline">member</code> names the member. Other columns take a{" "}
            <code className="inline">type</code>, <code className="inline">domain</code> and{" "}
            <code className="inline">default</code> like any column.
          </>
        ),
      },
      {
        name: "links",
        type: "table",
        default: "none",
        desc: (
          <>
            Holds links between nodes, as in a <a href="/marks/network">network</a>. Beside a sets
            table, name the links table on each mark and edit:{" "}
            <code className="inline">{'link({ table: "links" })'}</code> draws the links, and{" "}
            <code className="inline">{'edit.network.connect({ table: "links" })'}</code> writes new
            links to the table.
          </>
        ),
      },
    ],
  },
];
