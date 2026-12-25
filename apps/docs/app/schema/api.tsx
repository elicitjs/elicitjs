import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "schema — Record<field, FieldInput>",
    summary: (
      <>
        Declares each field of the elicited dataset: its data type, its domain and its creation default. Scales and minted rows read every field from the schema, and a mark declares no domain. <code className="inline">Elicit</code> requires <code className="inline">schema</code>. Without one, Elicit.js warns and infers each field&rsquo;s type and domain from the seeded rows.
      </>
    ),
    signatures: [
      'schema: { party: "categorical", share: [0, 100], group: ["A", "B"] }',
      "schema: { [field]: { type, domain?, default?, open?, key?, to?, onDelete? } }",
      "schema: { structure, tables: { [name]: { role?, directed?, multi?, selfLoops?, acyclic?, nesting?, sets?, fields } } }",
    ],
    options: [
      {
        name: "type",
        type: "'quantitative'|'categorical'|'ordinal'|'boolean'|'temporal'|'ref'|'source'|'target'|'parent'|'child'",
        default: "—",
        desc: (
          <>
            The field’s data type. Elicit.js infers the scale type from the data type: <code className="inline">linear</code> for <code className="inline">quantitative</code>, <code className="inline">time</code> for <code className="inline">temporal</code>, and <code className="inline">band</code>, <code className="inline">point</code> or <code className="inline">ordinal</code> for a discrete type (see <a href="/scales">Scales</a>). A <code className="inline">boolean</code> field holds <code className="inline">true</code> and <code className="inline">false</code>, scales as a category, and starts a created row at <code className="inline">false</code>. A <code className="inline">ref</code> field names a row of another table by its key, scales as a category, and takes its domain from the key column. <code className="inline">source</code> and <code className="inline">target</code> declare a reference that names one end of a link. <code className="inline">parent</code> and <code className="inline">child</code> name the ends of a link in a tree, and <code className="inline">set</code> and <code className="inline">member</code> the ends in a sets table (see <a href="/marks/sets">Sets</a>). A links table declares exactly one column of each type in its pair.
          </>
        ),
      },
      {
        name: "domain",
        type: "any[]",
        default: "—",
        desc: (
          <>
            The input values the field accepts, which set the scale&rsquo;s domain and the axis. A quantitative or temporal domain takes <code className="inline">[min, max]</code>, or <code className="inline">[max, min]</code> to reverse the axis. A discrete domain lists the categories in order. <code className="inline">null</code> at one end removes the limit on that side, as in <code className="inline">[0, null]</code>, and the axis extends to the furthest row on that side. A temporal end takes a <code className="inline">Date</code> or an ISO string, such as <code className="inline">"2020-01-01"</code>.
          </>
        ),
      },
      {
        name: "open",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Sets whether a discrete <code className="inline">domain</code> lists every allowed category or a starting set. With a closed domain, <code className="inline">edit.stack.cut()</code> assigns the next unused category and refuses the cut once none is left, and Elicit.js warns about a seeded value outside the domain. <code className="inline">open: true</code> lets a cut append a new category and skips the warning. The scale&rsquo;s domain then lists the declared categories, then the other values in the rows in order of first appearance. A value leaves the scale&rsquo;s domain when its last row is deleted. When a field has no <code className="inline">domain</code>, Elicit.js infers the domain from the rows, whatever <code className="inline">open</code> says.
          </>
        ),
      },
      {
        name: "key",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Marks the column whose value identifies each row. A <code className="inline">ref</code> names rows by this column, and <code className="inline">create</code> writes a new identity into it: the first unused value of the <code className="inline">domain</code>, then a placeholder such as <code className="inline">Item 3</code>. A table declares at most one key, and a second throws. Pair <code className="inline">key</code> with <code className="inline">open: true</code> so the scale and the seed check accept identities beyond the <code className="inline">domain</code>. <code className="inline">open: false</code> with a <code className="inline">domain</code> limits <code className="inline">create</code> to the declared values, which caps the number of rows.
          </>
        ),
      },
      {
        name: "to",
        type: "string",
        default: "the nodes table’s key",
        desc: (
          <>
            On a <code className="inline">ref</code> field or a link end, names the target table or column: <code className="inline">"claims"</code> targets the <code className="inline">claims</code> table&rsquo;s key column, <code className="inline">"claims.id"</code> names an explicit column, and <code className="inline">"id"</code> names a column of the nodes table. Without <code className="inline">to</code>, a reference targets the nodes table&rsquo;s key.
          </>
        ),
      },
      {
        name: "onDelete",
        type: "'cascade' | 'restrict' | 'setNull'",
        default: "'cascade'",
        desc: (
          <>
            On a <code className="inline">ref</code> field or a link end, sets what happens when a referenced row is deleted. <code className="inline">"cascade"</code> deletes referencing rows in the same commit. <code className="inline">"restrict"</code> refuses deletion while any row still points to the deleted row. <code className="inline">"setNull"</code> clears the referencing column to <code className="inline">null</code> and keeps the referencing row.
          </>
        ),
      },
      {
        name: "structure",
        type: "'table' | 'network'",
        default: "'table'",
        desc: (
          <>
            Declares which tables the dataset holds. <code className="inline">"table"</code> holds one table, declared by the bare field map. <code className="inline">"network"</code> holds a nodes table and one or more links tables, declared under <code className="inline">tables</code> (see <a href="/marks/network">Network</a>). A links table declared <code className="inline">nesting: true</code> turns the network into a <a href="/marks/hierarchy">hierarchy</a>.
          </>
        ),
      },
      {
        name: "tables",
        type: "Record<name, table>",
        default: "—",
        desc: (
          <>
            Declares the tables of a multi-table <code className="inline">structure</code>, keyed by name. The same name keys the table&rsquo;s rows in <code className="inline">data</code> and <code className="inline">getData()</code>. A table declared as a bare field map takes the role its name matches.
          </>
        ),
      },
      {
        name: "role",
        type: "string",
        default: "the table's name",
        desc: (
          <>
            Sets the role the table fills in the structure: <code className="inline">nodes</code> or <code className="inline">links</code>. With <code className="inline">role</code>, an argument map can name its tables <code className="inline">claims</code> and <code className="inline">supports</code>, and marks still find them. A table that states a fact below, or declares an end column such as <code className="inline">source</code>, takes the <code className="inline">links</code> role without <code className="inline">role</code>. A table with no role and no role&rsquo;s name holds plain rows, which a mark reaches by name.
          </>
        ),
      },
      {
        name: "directed, multi, selfLoops, acyclic",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Facts about a links table, declared beside its <code className="inline">fields</code>. <code className="inline">directed</code> defaults to <code className="inline">false</code> (undirected) and sets whether a link runs from source to target. <code className="inline">multi</code> lets a gesture join two nodes with a second link. <code className="inline">selfLoops</code> lets a gesture join a node to itself. <code className="inline">acyclic</code> declares a directed acyclic graph (implies <code className="inline">directed: true</code> and <code className="inline">selfLoops: false</code>). See <a href="/marks/network/types#kinds">Kinds of network</a>.
          </>
        ),
      },
      {
        name: "nesting, tree",
        type: "boolean",
        default: "false",
        desc: (
          <>
            <code className="inline">tree</code> and <code className="inline">nesting</code> declare the same fact about a links table: the links form a tree, where each node has at most one parent and no cycles. The table names its ends with the column types <code className="inline">parent</code> and <code className="inline">child</code>. A tree table implies <code className="inline">directed: true</code>, <code className="inline">multi: false</code> and <code className="inline">selfLoops: false</code>, and stating the opposite of one throws. A dataset holds at most one tree table. See <a href="/marks/hierarchy">Hierarchy</a>.
          </>
        ),
      },
      {
        name: "default",
        type: "any",
        default: "null",
        desc: (
          <>
            The value the field takes in a created row. <code className="inline">null</code> leaves the field present and unset, for a later edit to fill. A <code className="inline">boolean</code> field defaults to <code className="inline">false</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        Elicit.js builds scales and draws axes from the schema, with no starter data. <code className="inline">create</code> sets every declared field to its <code className="inline">default</code>, then sets the positional fields from the pointer.
      </>
    ),
  },
];
