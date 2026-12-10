import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "widgets.kanban · flowchart · dataModel",
    json: ['widgets.kanban', 'widgets.flowchart', 'widgets.dataModel'],
    summary: (
      <>
        Boards and diagrams. Each returns an <code className="inline">ElicitSpec</code>, and each has a UI preset, <code className="inline">ui(chart)</code>, that returns its <a href="/ui">UI layer</a> parts for <code className="inline">ui.attach</code>.
      </>
    ),
    signatures: [
      "kanban({ question, columns, onChange }) → ElicitSpec",
      "flowchart({ question, steps, links, onChange }) → ElicitSpec",
      "dataModel({ question, tables, relationships, onChange }) → ElicitSpec",
      "widgets.kanban.ui(chart) → UiPart[]",
    ],
    options: [
      {
        name: "columns",
        type: "(string | { name, cards })[]",
        default: "To do, Doing, Done",
        desc: (
          <>
            <code className="inline">kanban</code>: the columns, left to right, each with its cards from the top. A string is an empty column.
          </>
        ),
      },
      {
        name: "steps / links",
        type: "{ id, label, kind, x, y }[] / { source, target, label }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">flowchart</code>: <code className="inline">kind</code> is <code className="inline">"terminal"</code>, <code className="inline">"step"</code> (default) or <code className="inline">"decision"</code>. <code className="inline">id</code> defaults to the label in lower case with dashes. A link names its steps by id. A step with no <code className="inline">x</code> and <code className="inline">y</code> (0 to 100) is placed by its links.
          </>
        ),
      },
      {
        name: "tables / relationships",
        type: "{ name, fields }[] / { source, target, label, sourceEnd, targetEnd }[]",
        default: "[]",
        desc: (
          <>
            <code className="inline">dataModel</code>: a field is <code className="inline">{"{ name, type, key }"}</code> with <code className="inline">key</code> <code className="inline">"PK"</code>, <code className="inline">"FK"</code> or <code className="inline">""</code>, or a bare name. A relationship joins two fields named <code className="inline">"table.field"</code>. Its ends are crow&rsquo;s foot names, <code className="inline">"onlyOne"</code> and <code className="inline">"zeroOrMany"</code> by default.
          </>
        ),
      },
    ],
  },
];
