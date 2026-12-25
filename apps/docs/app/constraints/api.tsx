import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Built-in constraints",
    json: ['constraints.clamp', 'constraints.maintainSum', 'constraints.count', 'constraints.unique', 'constraints.snap', 'constraints.ordering', 'constraints.monotonic', 'constraints.spacing', 'constraints.follow', 'constraints.symmetric', 'constraints.contain'],
    summary: (
      <>
        Import <code className="inline">constraints</code> from <code className="inline">elicitjs</code> and list them in <code className="inline">constraints: [...]</code> on the <code className="inline">Elicit</code> spec or on <code className="inline">Elicit.dataset</code>. A constraint there checks every edit from every mark and every <code className="inline">ds.set</code> write. An edit’s <code className="inline">constrain</code> option runs a constraint on that edit alone. Constraints read rows and declared domains, never pixels.
      </>
    ),
    signatures: [
      "clamp({ min, max, field, table }) → Constraint",
      "maintainSum({ total, field, strategy, table }) → Constraint",
      "count({ max, strategy, table }) → Constraint",
      "unique({ field, max, strategy, table }) → Constraint",
      "snap({ field, step, origin, table }) → Constraint",
      "ordering({ field, strategy, table }) → Constraint",
      "monotonic({ field, along, direction, series, table }) → Constraint",
      "spacing({ field, min, series, table }) → Constraint",
      "follow({ field, lead, table }) → Constraint",
      "symmetric({ field, about, table }) → Constraint",
      "contain({ parent, child, maxDepth, maxChildren, table }) → Constraint",
    ],
    options: [
      {
        name: "table",
        type: "string",
        default: "the primary table",
        desc: (
          <>
            The table the rule checks, by name or by role. Every constraint takes <code className="inline">table</code>. <code className="inline">contain</code> defaults to the schema’s one tree links table. A name that matches no table warns, and the rule runs on the primary table.
          </>
        ),
      },
      {
        name: "clamp.min / max",
        type: "number | Date",
        default: "field domain",
        desc: (
          <>
            Bounds every changed cell of <code className="inline">field</code> to <code className="inline">[min, max]</code>. An omitted bound defaults to the field’s declared domain.
          </>
        ),
      },
      {
        name: "clamp.field",
        type: "string | string[]",
        default: "the edited column",
        desc: (
          <>
            The column or columns to bound. <code className="inline">clamp</code> bounds every cell the proposed change wrote in those columns, including a neighbour another constraint pushed.
          </>
        ),
      },
      {
        name: "maintainSum.total",
        type: "number",
        default: "—",
        desc: "The sum the field’s rows are held to.",
      },
      {
        name: "maintainSum.field",
        type: "string",
        default: "the edited column",
        desc: "The column summed. Context rows stay out of the sum and keep their values.",
      },
      {
        name: "maintainSum.strategy",
        type: "'cap' | 'normalize' | 'redistribute'",
        default: "'cap'",
        desc: (
          <>
            <code className="inline">cap</code> stops the touched row where the sum reaches <code className="inline">total</code>, so the sum stays at or below <code className="inline">total</code>. <code className="inline">normalize</code> scales every row so the sum equals <code className="inline">total</code>. <code className="inline">redistribute</code> keeps the edited value and scales the other rows in proportion to fill the rest.
          </>
        ),
      },
      {
        name: "count.max",
        type: "number",
        default: "required",
        desc: (
          <>
            The most rows the table holds, context rows uncounted. <code className="inline">count</code> checks each edit that adds rows. Without <code className="inline">max</code>, <code className="inline">count</code> warns and accepts every edit.
          </>
        ),
      },
      {
        name: "count.strategy",
        type: "'replace' | 'reject'",
        default: "'replace'",
        desc: (
          <>
            What an edit past <code className="inline">max</code> does. <code className="inline">replace</code> removes the oldest rows and keeps the newest <code className="inline">max</code>, every context row and every locked row. <code className="inline">reject</code> rejects the edit.
          </>
        ),
      },
      {
        name: "unique.field",
        type: "string | string[]",
        default: "the edited column",
        desc: "The key column. A list of columns makes a composite key, such as one key per (x, y) cell.",
      },
      {
        name: "unique.max / strategy",
        type: "number / string",
        default: "1 / 'reject'",
        desc: (
          <>
            <code className="inline">max</code> sets how many rows share a key. <code className="inline">reject</code> rejects the edit. <code className="inline">replace</code> keeps the touched row and removes the row already at the key.
          </>
        ),
      },
      {
        name: "snap.step / origin",
        type: "number / number | Date",
        default: "1 / 0",
        desc: (
          <>
            <code className="inline">step</code> sets the grid spacing, and <code className="inline">origin</code> the value the grid starts from. <code className="inline">snap</code> rounds the field to the nearest grid value, for slider steps or waffle cells.
          </>
        ),
      },
      {
        name: "snap.field",
        type: "string | string[]",
        default: "the edited column",
        desc: (
          <>
            The column or columns to round. <code className="inline">snap</code> rounds every cell the proposed change wrote in those columns, so both rows of a stack edge land on the grid. A temporal cell stays a <code className="inline">Date</code>, and <code className="inline">step</code> counts milliseconds.
          </>
        ),
      },
      {
        name: "ordering.field",
        type: "string[]",
        default: "—",
        desc: (
          <>
            The columns of one row, in the order they keep: <code className="inline">["lo", "mean", "hi"]</code> keeps lo ≤ mean ≤ hi. <code className="inline">ordering</code> requires at least two columns.
          </>
        ),
      },
      {
        name: "ordering.strategy",
        type: "'push' | 'reject'",
        default: "'push'",
        desc: (
          <>
            <code className="inline">push</code> keeps the dragged field’s value and pushes each field it passes, so the interval moves. <code className="inline">reject</code> rejects the edit. Use <code className="inline">reject</code> when the bounds are given and only the estimate between them moves.
          </>
        ),
      },
      {
        name: "monotonic.field / along",
        type: "string",
        default: "the edited column / row order",
        desc: (
          <>
            <code className="inline">field</code> sets the column that runs one way, and <code className="inline">along</code> the column that orders the rows. <code className="inline">ordering</code> orders the fields of one row; <code className="inline">monotonic</code> orders one field across rows. A row appended to the table takes its place by its <code className="inline">along</code> value. Without <code className="inline">along</code>, <code className="inline">monotonic</code> reads rows in table order.
          </>
        ),
      },
      {
        name: "monotonic.direction",
        type: "'up' | 'down'",
        default: "'up'",
        desc: (
          <>
            <code className="inline">up</code> keeps the field non-decreasing, as in a CDF. <code className="inline">down</code> keeps the field non-increasing, as in a survival curve.
          </>
        ),
      },
      {
        name: "spacing.field / min",
        type: "string / number",
        default: "the edited column / 1",
        desc: (
          <>
            <code className="inline">spacing</code> keeps adjacent values of <code className="inline">field</code> at least <code className="inline">min</code> apart, in data units. The push keeps the values sorted, so a field with <code className="inline">spacing</code> needs no <code className="inline">ordering</code>.
          </>
        ),
      },
      {
        name: "follow.field / lead",
        type: "string[] / string",
        default: "—",
        desc: (
          <>
            When <code className="inline">lead</code> moves, each column in <code className="inline">field</code> moves by the same amount. <code className="inline">follow</code> skips a column the edit wrote, so a drag on an end moves that end alone. <code className="inline">follow</code> requires both options.
          </>
        ),
      },
      {
        name: "symmetric.field / about",
        type: "[string, string] / string",
        default: "—",
        desc: (
          <>
            When one column of the pair moves, <code className="inline">symmetric</code> sets the other column to the mirror value about the <code className="inline">about</code> column. List <code className="inline">symmetric</code> after <code className="inline">follow</code> and before <code className="inline">ordering</code> and <code className="inline">clamp</code>.
          </>
        ),
      },
      {
        name: "monotonic.series / spacing.series",
        type: "string | null",
        default: "null",
        desc: "Groups rows by this field and checks each group alone, such as each line of a multi-series chart.",
      },
      {
        name: "contain.parent / child",
        type: "(d, i, rows) => boolean",
        default: "—",
        desc: (
          <>
            Predicates over the <code className="inline">nodes</code> table of a{" "}
            <a href="/marks/hierarchy">hierarchy</a>. <code className="inline">parent</code> selects the rows that hold others, and <code className="inline">child</code> the rows that nest inside a container.
          </>
        ),
      },
      {
        name: "contain.maxDepth / maxChildren",
        type: "number",
        default: "∞",
        desc: (
          <>
            <code className="inline">maxDepth</code> caps the nesting depth, with a root at 0. <code className="inline">maxChildren</code> caps the direct children per container. Rows from <code className="inline">data</code> or{" "}
            <code className="inline">setData()</code> that break the rule stay, and one warning names them. <code className="inline">contain</code> rejects an edit only for a break the edit adds.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>Constraint</b>. Elicit.js runs the constraint on the proposed rows of every edit.
      </>
    ),
  },
  {
    name: "constraints.custom(apply, meta?)",
    json: ['constraints.custom'],
    summary: (
      <>
        Defines your own constraint, as <code className="inline">edit.custom</code> and <code className="inline">guides.custom</code> define an edit and a guide. Every constraint is a descriptor, <code className="inline">{'{ type, field?, options, apply }'}</code>. Without <code className="inline">field</code>, the rule reads the column the edit writes. <code className="inline">apply</code> takes a context of rows and domains and returns one of the shapes below. <code className="inline">tables</code> holds the dataset&rsquo;s tables, including the rows that the same change writes to other tables. <code className="inline">tablesBefore</code> holds the tables as they were before the change.
      </>
    ),
    signatures: [
      "constraints.custom(({ data, oldData, activeIndex, active, field, fields, value, domain, table, tables, tablesBefore }) => result, meta?) → Constraint",
    ],
    options: [
      {
        name: "return number",
        type: "—",
        default: "—",
        desc: (
          <>
            Sets the active row’s <code className="inline">field</code> to the number.
          </>
        ),
      },
      {
        name: "return object",
        type: "—",
        default: "—",
        desc: "Merges the object’s fields into the active row.",
      },
      {
        name: "return array",
        type: "—",
        default: "—",
        desc: "Replaces the table’s rows, for a rule across rows such as a sum, a key or a row count.",
      },
      {
        name: "return false",
        type: "—",
        default: "—",
        desc: "Rejects the proposed change.",
      },
      {
        name: "return true / undefined",
        type: "—",
        default: "—",
        desc: "Accepts the proposed change unchanged.",
      },
      {
        name: "meta.field",
        type: "string | string[]",
        default: "the edited column",
        desc: (
          <>
            The column the rule checks, or an ordered list of columns. Without <code className="inline">field</code>, the rule reads the column the edit writes.
          </>
        ),
      },
      {
        name: "meta.table",
        type: "string",
        default: "the primary table",
        desc: "The table the rule checks, by role or name.",
      },
      {
        name: "meta.type",
        type: "string",
        default: "'custom'",
        desc: "The rule’s name, reported as the descriptor’s type.",
      },
      {
        name: "meta.options",
        type: "object",
        default: "{}",
        desc: (
          <>
            The rule&rsquo;s settings, stored on the descriptor for a <code className="inline">guide</code> to read.
          </>
        ),
      },
      {
        name: "meta.guide",
        type: "function",
        default: "—",
        desc: (
          <>
            A function that draws the constraint’s bounds when an edit sets <code className="inline">guide: true</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>Constraint</b>. In the context, <code className="inline">active</code> holds the row the gesture touched and <code className="inline">domain</code> the declared domain of <code className="inline">field</code>.
      </>
    ),
  },
];
