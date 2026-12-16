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
        type: "(data) => void",
        default: "—",
        desc: "Receives the committed data once per commit, from any chart.",
      },
    ],
    returns: (
      <>
        A <b>Dataset</b>: <code className="inline">chart</code>, <code className="inline">getData</code>, <code className="inline">getSchema</code>, <code className="inline">setData</code>, <code className="inline">setDomain</code>, <code className="inline">set</code>, <code className="inline">undo</code> / <code className="inline">redo</code> / <code className="inline">canUndo</code> / <code className="inline">canRedo</code>, <code className="inline">transaction</code>, <code className="inline">hover</code> / <code className="inline">getHover</code>, <code className="inline">on(&quot;change&quot; | &quot;select&quot; | &quot;hover&quot;)</code> and the <a href="/editing/selection">selection</a> methods. <a href="/start#api">Getting started</a> describes each method.
      </>
    ),
  },
  {
    name: "ds.chart(spec)",
    json: ['spec'],
    summary: (
      <>
        Creates a chart that draws the dataset. The chart spec takes the keys that <code className="inline">Elicit.dataset</code> does not: <code className="inline">marks</code>, <code className="inline">elements</code>, size, <code className="inline">axes</code>, <code className="inline">theme</code>, <code className="inline">guides</code>, <code className="inline">effects</code>, <code className="inline">layout</code> and stages. Append <code className="inline">chart.dom()</code> to the page.
      </>
    ),
    signatures: [
      "ds.chart({ marks, width?, height?, … }) → Chart",
      "parent.append(chart.dom())",
    ],
    returns: (
      <>
        A <b>Chart</b>: <code className="inline">dom()</code>, <code className="inline">dataset</code>, <code className="inline">control</code>, <code className="inline">emit</code>, <code className="inline">on(&quot;stage&quot; | &quot;render&quot; | &quot;destroy&quot;)</code>, the <a href="/editing/probe#basics">stage</a> methods, the <a href="/editing/external-controls#reading">read methods</a> and <code className="inline">destroy()</code>, plus the dataset&rsquo;s methods.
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
    ],
    returns: (
      <>
        <code className="inline">true</code> when the write commits. <code className="inline">false</code> when a constraint rejects the value or the value is unchanged. <code className="inline">false</code> with a warning when the row is locked, the field is undeclared, the index is out of range or the field&rsquo;s type cannot hold the value.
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
