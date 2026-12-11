import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "schema — Record<field, FieldInput>",
    summary: (
      <>
        Required on <code className="inline">Elicit</code> — marks never own domains. Each field maps to a spec that fixes its measurement type, range and creation default — the source of truth a scale and a minted datum both read.
      </>
    ),
    signatures: [
      'schema: { party: "categorical", share: [0, 100], group: ["A", "B"] }',
      "schema: { [field]: { type, domain?, default?, open?, key? } }",
      "schema: { structure, tables: { [name]: { role?, directed?, multi?, selfLoops?, nesting?, fields } } }",
    ],
    options: [
      {
        name: "type",
        type: "'quantitative'|'categorical'|'ordinal'|'boolean'|'temporal'|'ref'|'source'|'target'|'parent'|'child'",
        default: "—",
        desc: (
          <>
            The field’s measurement type — picks the scale family (quantitative→linear, categorical→band/ordinal, temporal→time). <code className="inline">boolean</code> holds <code className="inline">true</code> and <code className="inline">false</code>: its domain is always <code className="inline">[false, true]</code>, it scales as a category, and a created row gets <code className="inline">false</code>. <code className="inline">ref</code> means the value names a row of another table by its key; it scales as a category, and its domain comes from the column it points at. <code className="inline">source</code> and <code className="inline">target</code> are references that name the two ends of a link, and <code className="inline">parent</code> and <code className="inline">child</code> the two ends of a link in a tree. A links table has one column of each of its pair.
          </>
        ),
      },
      {
        name: "domain",
        type: "any[]",
        default: "—",
        desc: (
          <>
            The field’s data range or category list; feeds the resolved scale and the axis. A quantitative or temporal domain is <code className="inline">[min, max]</code>. Write <code className="inline">null</code> at an end for no limit on that side: <code className="inline">[0, null]</code>. The axis then reaches the furthest row on that side. A temporal end is a Date or an ISO string, such as <code className="inline">"2020-01-01"</code>.
          </>
        ),
      },
      {
        name: "open",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Is the domain a ceiling or a starting set? Closed (the default) means the declared categories are the whole vocabulary: <code className="inline">edit.stack.cut()</code> hands out the unused ones and refuses once they run out, and a seed value outside the domain is reported. <code className="inline">open: true</code> lets a cut append a new category and skips that check. The scale then shows every value in the rows: the declared categories first, then the others in the order they first appear. A value that is only in the rows leaves the scale with its last row. A field with no <code className="inline">domain</code> is open either way — its domain is inferred from the data.
          </>
        ),
      },
      {
        name: "key",
        type: "boolean",
        default: "false",
        desc: (
          <>
            This field is the table’s identity — the column a <code className="inline">ref</code> points at, and the one <code className="inline">create</code> writes a fresh value into when it mints a row. One per table. Pair it with <code className="inline">open: true</code> so a gesture can mint an identity without asking you to type; a closed <code className="inline">domain</code> caps how many rows may exist.
          </>
        ),
      },
      {
        name: "to",
        type: "string",
        default: "the nodes table’s key",
        desc: (
          <>
            On a <code className="inline">ref</code> field or a link&rsquo;s end, which column it points at: <code className="inline">"id"</code> for a column of the nodes table, <code className="inline">"links.id"</code> for another table’s. You rarely need it.
          </>
        ),
      },
      {
        name: "structure",
        type: "'table' | 'network'",
        default: "'table'",
        desc: (
          <>
            Which tables the dataset has. <code className="inline">"table"</code> is one, and its schema is the bare field map above. <code className="inline">"network"</code> is a nodes table and its links tables, under <code className="inline">tables</code> — see <a href="/marks/network">Network</a>. A links table declared <code className="inline">nesting: true</code> makes it a <a href="/marks/hierarchy">hierarchy</a>.
          </>
        ),
      },
      {
        name: "tables",
        type: "Record<name, table>",
        default: "—",
        desc: (
          <>
            Under a multi-table <code className="inline">structure</code>, the tables by <b>name</b> — and the name is the key you seed <code className="inline">data</code> with and read <code className="inline">getData()</code> back by. A table whose value is a bare field map takes its role from its own name.
          </>
        ),
      },
      {
        name: "role",
        type: "string",
        default: "the table's name",
        desc: (
          <>
            Which role in the structure this table fills (<code className="inline">nodes</code>, <code className="inline">links</code>). Separate from the name, so an argument map can call its tables <code className="inline">claims</code> and <code className="inline">supports</code> and marks still find them. A table that states a fact below, or has a <code className="inline">source</code> and a <code className="inline">target</code> column, is a links table without it. A table with neither a role nor a role&rsquo;s name is a plain table.
          </>
        ),
      },
      {
        name: "directed, multi, selfLoops",
        type: "boolean",
        default: "—",
        desc: (
          <>
            Facts about a links table, beside its <code className="inline">fields</code>: whether a link has a direction, whether two nodes can hold several links, and whether a link can join a node to itself. See <a href="/marks/network/types#kinds">Kinds of network</a>.
          </>
        ),
      },
      {
        name: "nesting, tree",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Two names for one fact about a links table: its links form a tree, where every node has at most one parent and none sits inside itself. Its ends are the column types <code className="inline">parent</code> and <code className="inline">child</code>. It is directed, with one link between two nodes and no loops, and stating the opposite throws. A dataset holds one such table. See <a href="/marks/hierarchy">Hierarchy</a>.
          </>
        ),
      },
      {
        name: "default",
        type: "any",
        default: "null",
        desc: (
          <>
            The value a newly-created datum gets for this field (<code className="inline">null</code> = present but unset, editable later).
          </>
        ),
      },
    ],
    returns: (
      <>
        With a schema, a mark resolves scales and draws axes from <b>no starter data</b>; <code className="inline">create</code> seeds every declared field before the pointer places the positional ones.
      </>
    ),
  },
];
