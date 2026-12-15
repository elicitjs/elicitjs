import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "sets: true",
    summary: (
      <>
        A network whose links table declares <code className="inline">sets: true</code>: a{" "}
        <code className="inline">nodes</code> table and a membership table with one row per{" "}
        <code className="inline">(set, member)</code> pair. A member can belong to many sets.
        A plain <code className="inline">links</code> table beside it is optional.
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
            One row per node (sets and members). Needs a <code className="inline">key: true</code>{" "}
            column. Named anything with <code className="inline">role: "nodes"</code>.
          </>
        ),
      },
      {
        name: "memberships",
        type: "table",
        default: "required",
        desc: (
          <>
            <code className="inline">{"{ sets: true, fields }"}</code>, under any name. One column
            of type <code className="inline">set</code> names the container and one of type{" "}
            <code className="inline">member</code> names the item. Further columns take a{" "}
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
            As in a <a href="/marks/network">network</a>. Beside a sets table, name it:{" "}
            <code className="inline">{'link({ table: "links" })'}</code> draws it and{" "}
            <code className="inline">{'edit.network.connect({ table: "links" })'}</code> edits it.
          </>
        ),
      },
    ],
  },
];
