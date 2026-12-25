import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Elicit.dataset(spec)",
    json: ['spec'],
    summary: (
      <>
        Creates a dataset that any number of charts read and write. The dataset holds the rows, the schema, the constraints, the undo history and the selection. <code className="inline">ds.chart(spec)</code> creates a chart that draws the dataset.
      </>
    ),
    signatures: [
      "Elicit.dataset({ schema, data?, constraints?, lock?, context?, onChange? }) → Dataset",
    ],
    options: [
      {
        name: "schema",
        type: "SchemaInput",
        default: "required",
        desc: (
          <>
            Each field&rsquo;s data type and domain. See <a href="/schema">Data schema</a>.
          </>
        ),
      },
      {
        name: "data",
        type: "Datum[] | Record<string, Datum[]>",
        default: "[]",
        desc: "The rows the dataset starts with.",
      },
      {
        name: "constraints",
        type: "Constraint[]",
        default: "[]",
        desc: (
          <>
            Rules that check every edit from every chart, and every <code className="inline">set</code>. A rule rejects the change or returns corrected rows. See <a href="/constraints">Constraints</a>.
          </>
        ),
      },
      {
        name: "lock / context",
        type: "LockSpec / ContextSpec",
        default: "—",
        desc: (
          <>
            <code className="inline">lock</code> declares rows that no gesture can change. <code className="inline">context</code> declares reference rows that every chart draws and <code className="inline">getData()</code> leaves out. See <a href="/editing/existence#seed">Locked rows</a> and <a href="/editing/existence#context">Context rows</a>.
          </>
        ),
      },
      {
        name: "onChange",
        type: "(data, info) => void",
        default: "—",
        desc: (
          <>
            Receives the committed data and a <code className="inline">ChangeInfo</code> object (<code className="inline">{'{ actor, step, source, ops? }'}</code>) once per commit, from any chart.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>Dataset</b>: <code className="inline">chart</code>, <code className="inline">getData</code>, <code className="inline">getTouched</code>, <code className="inline">getSchema</code>, <code className="inline">getStructure</code>, <code className="inline">setData</code>, <code className="inline">setDomain</code>, <code className="inline">set</code>, <code className="inline">apply</code>, <code className="inline">undo</code> / <code className="inline">redo</code> / <code className="inline">canUndo</code> / <code className="inline">canRedo</code>, <code className="inline">transaction</code>, <code className="inline">hover</code> / <code className="inline">getHover</code>, <code className="inline">on(&quot;change&quot; | &quot;select&quot; | &quot;hover&quot;)</code> and the <a href="/editing/selection">selection</a> methods. <a href="/start#api">Getting started</a> describes each method.
      </>
    ),
  },
  {
    name: "Elicit.charts(spec)",
    json: ['spec'],
    summary: (
      <>
        Builds one or more charts over a shared dataset from one spec, in JavaScript or JSON. Accepts a multi-chart spec (<code className="inline">charts: ChartSpec[]</code> beside the dataset keys) or any single-chart or widget spec, and always returns <code className="inline">{'{ dataset, charts, destroy }'}</code>.
      </>
    ),
    signatures: [
      "Elicit.charts({ schema, data?, constraints?, charts: [...] }) → ChartGroup",
      "Elicit.charts(compile(jsonSpec)) → { dataset, charts, destroy }",
    ],
    options: [
      {
        name: "charts",
        type: "ChartSpec[]",
        default: "—",
        desc: (
          <>
            Chart specs wired onto the root dataset. Each entry accepts any <code className="inline">ds.chart</code> key plus an optional <code className="inline">id</code> (defaults to <code className="inline">&quot;chart-0&quot;</code>, <code className="inline">&quot;chart-1&quot;</code>, and so on). Omit <code className="inline">charts</code> to wrap a single-chart or widget spec in the same return shape.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>ChartGroup</b>: <code className="inline">dataset</code> (the shared <b>Dataset</b>), <code className="inline">charts</code> (a record of <b>Chart</b> instances keyed by <code className="inline">id</code> in declaration order) and <code className="inline">destroy()</code> (destroys every chart in the group).
      </>
    ),
  },
  {
    name: "ds.chart(spec)",
    json: ['spec'],
    summary: (
      <>
        Creates a chart that draws the dataset. The chart spec takes the keys that <code className="inline">Elicit.dataset</code> does not: <code className="inline">id</code>, <code className="inline">marks</code>, <code className="inline">elements</code>, size, <code className="inline">axes</code>, <code className="inline">theme</code>, <code className="inline">guides</code>, <code className="inline">effects</code>, <code className="inline">layout</code> and stages. Setting <code className="inline">id</code> exposes <code className="inline">chart.id</code> and stamps <code className="inline">data-elicit-chart</code> on <code className="inline">chart.dom()</code>. Append <code className="inline">chart.dom()</code> to the page.
      </>
    ),
    signatures: [
      "ds.chart({ id?, marks, width?, height?, … }) → Chart",
      "parent.append(chart.dom())",
    ],
    returns: (
      <>
        A <b>Chart</b>: <code className="inline">id</code>, <code className="inline">dom()</code>, <code className="inline">dataset</code>, <code className="inline">control</code>, <code className="inline">emit</code>, <code className="inline">on(&quot;stage&quot; | &quot;render&quot; | &quot;destroy&quot;)</code>, the <a href="/editing/probe#basics">stage</a> methods, the <a href="/editing/external-controls#reading">read methods</a> and <code className="inline">destroy()</code>, plus the dataset&rsquo;s methods.
      </>
    ),
  },
  {
    name: "ds.set(field, value, options?)",
    json: false,
    summary: (
      <>
        Writes one cell from outside any chart. The write runs the dataset&rsquo;s constraints, then the lock. Each call is one undo step, fires <code className="inline">change</code> and redraws every chart. A closed categorical domain rejects a value outside the domain and logs a warning. A numeric or temporal domain clamps the value to the domain&rsquo;s ends.
      </>
    ),
    signatures: [
      "ds.set(\"share\", 40)                      // row 0 of the primary table",
      "ds.set(\"share\", \"40\", { index: 2 })      // stores the number 40",
      "ds.set(\"weight\", 3, { index: 0, table: \"links\" })",
    ],
    options: [
      {
        name: "index",
        type: "number",
        default: "0",
        desc: (
          <>
            The row&rsquo;s position in the rows <code className="inline">getData()</code> reports, which leave out context rows.
          </>
        ),
      },
      {
        name: "table",
        type: "string",
        default: "the primary table",
        desc: "The table that holds the row.",
      },
      {
        name: "actor",
        type: "'person' | 'agent' | 'seed'",
        default: "'person'",
        desc: (
          <>
            Attributes the write on <code className="inline">ChangeInfo</code>, <code className="inline">getTouched()</code> and actor-aware <code className="inline">lock</code> predicates.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">true</code> when the write commits. <code className="inline">false</code> when a constraint rejects the value or the value is unchanged. <code className="inline">false</code> with a warning when the row is locked, the field is undeclared, the index is out of range or the field&rsquo;s type cannot hold the value.
      </>
    ),
  },
  {
    name: "ds.apply(ops, options?)",
    json: false,
    summary: (
      <>
        Applies one or more row operations (<code className="inline">add</code>, <code className="inline">set</code> or <code className="inline">remove</code>) in a single atomic, undoable transaction. Key uniqueness, reference targets, <code className="inline">onDelete</code> policies, constraints and actor-aware locks are checked across the finished batch, so adding a link and its target node together succeeds in either order.
      </>
    ),
    signatures: [
      "ds.apply({ op: \"add\", row: { cat: \"E\", n: 20 } }) → boolean",
      "ds.apply({ op: \"set\", key: \"A\", values: { n: 40 } }, { actor: \"agent\" }) → boolean",
      "ds.apply([{ op: \"remove\", index: 2 }], { actor: \"agent\" }) → boolean",
    ],
    options: [
      {
        name: "ops",
        type: "RowOp | RowOp[]",
        default: "required",
        desc: (
          <>
            Each operation sets <code className="inline">op</code> to <code className="inline">&quot;add&quot;</code>, <code className="inline">&quot;set&quot;</code> or <code className="inline">&quot;remove&quot;</code>, with an optional <code className="inline">table</code> (defaults to the primary table). <code className="inline">add</code> takes <code className="inline">row</code>. <code className="inline">set</code> targets a row by <code className="inline">index</code> or <code className="inline">key</code> and writes <code className="inline">values</code> or <code className="inline">field</code> and <code className="inline">value</code>. <code className="inline">remove</code> targets a row by <code className="inline">index</code> or <code className="inline">key</code>.
          </>
        ),
      },
      {
        name: "actor",
        type: "'person' | 'agent' | 'seed'",
        default: "'person'",
        desc: (
          <>
            Attributes the transaction on <code className="inline">ChangeInfo</code>, <code className="inline">getTouched()</code> and actor-aware <code className="inline">lock</code> predicates.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">true</code> when the operations commit. <code className="inline">false</code> when a constraint rejects the change, the rows stay unchanged or an operation logs a warning.
      </>
    ),
  },
  {
    name: "ds.getStructure()",
    json: false,
    summary: (
      <>
        Returns a read-only summary of the dataset&rsquo;s tables, key columns, references and links tables. Each chart exposes the same method as <code className="inline">chart.getStructure()</code>.
      </>
    ),
    signatures: [
      "ds.getStructure() → { structure, primary, nodes, tables, keys, refs, links }",
    ],
    returns: (
      <>
        A <code className="inline">DatasetStructure</code> object with the table names, each table&rsquo;s key column, every resolved <code className="inline">ref</code> edge (including <code className="inline">onDelete</code>) and every links table&rsquo;s ends and facts (<code className="inline">directed</code>, <code className="inline">multi</code>, <code className="inline">selfLoops</code>, <code className="inline">acyclic</code>, <code className="inline">tree</code>, <code className="inline">sets</code>).
      </>
    ),
  },
  {
    name: "ds.getTouched()",
    json: false,
    summary: (
      <>
        Returns every row and field edited since the dataset was seeded or reset with <code className="inline">setData()</code>. A row stays touched even when a later drag returns the cell to its starting value. <code className="inline">undo()</code> and <code className="inline">redo()</code> restore the touched state with each snapshot.
      </>
    ),
    signatures: [
      "ds.getTouched() → Array<{ table, index, key?, fields, actor }>",
    ],
    returns: (
      <>
        An array of <code className="inline">TouchedEntry</code> objects naming the <code className="inline">table</code>, the reported row <code className="inline">index</code>, the row&rsquo;s <code className="inline">key</code> when the schema declares one, the sorted <code className="inline">fields</code> edited and the last <code className="inline">actor</code>.
      </>
    ),
  },
  {
    name: "ds.hover(row) / ds.getHover()",
    json: false,
    summary: (
      <>
        Sets and reads the dataset&rsquo;s hovered row, which every chart with a <a href="#hover">linked hover</a> outlines. A hover fires no <code className="inline">change</code> event and adds no undo step. A row of the primary table is named by its index, and a row of another table by <code className="inline">{"{ table, index }"}</code>, as in the <a href="/editing/selection">selection</a>.
      </>
    ),
    signatures: [
      "ds.hover(2)                           // hover row 2 of the primary table",
      "ds.hover({ table: \"links\", index: 0 }) // a row of another table",
      "ds.hover(null)                        // clear the hover",
      "ds.getHover()                         // 2, { table, index }, or null",
      "ds.on(\"hover\", (row) => { … })",
    ],
    returns: (
      <>
        <code className="inline">hover</code> returns <code className="inline">true</code> when the hovered row changes.
      </>
    ),
  },
];
