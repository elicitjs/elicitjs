import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Built-in constraints",
    json: ['constraints.clamp', 'constraints.maintainSum', 'constraints.count', 'constraints.unique', 'constraints.snap', 'constraints.ordering', 'constraints.monotonic', 'constraints.spacing', 'constraints.follow', 'constraints.symmetric', 'constraints.contain'],
    summary: (
      <>
        Import <code className="inline">constraints</code> from <code className="inline">elicitjs</code> and pass on the <code className="inline">Elicit</code> spec’s <code className="inline">constraints: [...]</code>. That is the only place they go: a constraint gates every edit from every mark, so writing one inside a mark would say something the engine does not mean. All are pure data invariants — they run on every commit and never see pixels.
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
            Every constraint takes it: the table the rule is about, by name or by role. <code className="inline">contain</code> defaults to the <code className="inline">nesting</code> role. A name that matches no table warns, and the rule runs on the primary table.
          </>
        ),
      },
      {
        name: "clamp.min / max",
        type: "number",
        default: "field domain",
        desc: "Bounds every cell the edit changed to [min, max]. An omitted bound falls back to the field’s declared domain.",
      },
      {
        name: "clamp.field",
        type: "string | string[]",
        default: "the edited column",
        desc: "The column(s) to bound. Every cell the proposal changed in them is clamped, including a neighbour another constraint pushed.",
      },
      {
        name: "maintainSum.total",
        type: "number",
        default: "—",
        desc: "Target total for the field.",
      },
      {
        name: "maintainSum.field",
        type: "string",
        default: "the edited column",
        desc: "The column whose rows must sum to the total. Context rows are left out of the sum and never changed.",
      },
      {
        name: "maintainSum.strategy",
        type: "'cap' | 'normalize' | 'redistribute'",
        default: "'cap'",
        desc: (
          <>
            <code className="inline">cap</code> bounds the touched datum (≤ sum); <code className="inline">normalize</code> scales all values to exact sum; <code className="inline">redistribute</code> holds the edited value and proportionally adjusts siblings.
          </>
        ),
      },
      {
        name: "count.max",
        type: "number",
        default: "required",
        desc: "Maximum number of data rows. Context rows are not counted. The rule judges an edit that adds rows. Without `max` it does nothing and warns.",
      },
      {
        name: "count.strategy",
        type: "'replace' | 'reject'",
        default: "'replace'",
        desc: "Over the limit: drop the oldest rows (keep the newest max, and every context row) or refuse the interaction.",
      },
      {
        name: "unique.field",
        type: "string | string[]",
        default: "the edited column",
        desc: "Category key(s); an array makes a composite (per-cell) key.",
      },
      {
        name: "unique.max / strategy",
        type: "number / string",
        default: "1 / 'reject'",
        desc: "How many may share a key, and whether to reject or replace the resident.",
      },
      {
        name: "snap.step / origin",
        type: "number",
        default: "1 / 0",
        desc: "Quantize the field to a grid (slider steps, waffle cells): the spacing, and the value the grid is anchored at.",
      },
      {
        name: "snap.field",
        type: "string | string[]",
        default: "the edited column",
        desc: "The column(s) to quantize. Every cell the proposal changed in them is snapped, so both rows of a stack edge stay on the grid. A temporal cell stays a Date, snapped in milliseconds.",
      },
      {
        name: "ordering.field",
        type: "string[]",
        default: "—",
        desc: (
          <>
            Columns of one row that must stay in this order, as one ordered list — <code className="inline">["lo", "mean", "hi"]</code> means lo ≤ mean ≤ hi. At least two are needed.
          </>
        ),
      },
      {
        name: "ordering.strategy",
        type: "'push' | 'reject'",
        default: "'push'",
        desc: (
          <>
            <code className="inline">push</code> repairs — the field you dragged wins and its neighbours give way, so the interval <i>moves</i>. <code className="inline">reject</code> refuses the edit instead, for an elicitation where the bounds are given and only the estimate inside them moves.
          </>
        ),
      },
      {
        name: "monotonic.field / along",
        type: "string",
        default: "the edited column / row order",
        desc: (
          <>
            The value that may never reverse, and the axis it runs along. Where <code className="inline">ordering</code> keeps <b>fields</b> of one row in order, this keeps <b>rows</b> in order along an axis. Rows are sorted by <code className="inline">along</code>, so an appended anchor lands in the right place. Without <code className="inline">along</code>, rows keep their order in the table.
          </>
        ),
      },
      {
        name: "monotonic.direction",
        type: "'up' | 'down'",
        default: "'up'",
        desc: (
          <>
            <code className="inline">up</code> = non-decreasing (a CDF, a budget burning up); <code className="inline">down</code> = non-increasing (a survival curve).
          </>
        ),
      },
      {
        name: "spacing.field / min",
        type: "string / number",
        default: "the edited column / 1",
        desc: (
          <>
            Adjacent values of <code className="inline">field</code> stay at least <code className="inline">min</code> apart, in <b>data</b> units — never pixels. Implies an order too (pushing apart preserves the sort), so a field with <code className="inline">spacing</code> needs no <code className="inline">ordering</code>.
          </>
        ),
      },
      {
        name: "follow.field / lead",
        type: "string[] / string",
        default: "—",
        desc: (
          <>
            When <code className="inline">lead</code> moves, each column in <code className="inline">field</code> moves by the same amount. A column the edit set itself is left alone, so dragging an end moves only that end. Both are required.
          </>
        ),
      },
      {
        name: "symmetric.field / about",
        type: "[string, string] / string",
        default: "—",
        desc: (
          <>
            When one column of the pair moves, the other is set to its mirror image about <code className="inline">about</code>. Declare after <code className="inline">follow</code> and before <code className="inline">ordering</code> and <code className="inline">clamp</code>.
          </>
        ),
      },
      {
        name: "monotonic.series / spacing.series",
        type: "string | null",
        default: "null",
        desc: "Group rows by this field first, so each line of a multi-series chart is judged on its own.",
      },
      {
        name: "contain.parent / child",
        type: "(d, i, rows) => boolean",
        default: "—",
        desc: (
          <>
            Predicates over the <code className="inline">nodes</code> table of a{" "}
            <a href="/marks/hierarchy">hierarchy</a>: which rows may hold others, and which may sit inside a container.
          </>
        ),
      },
      {
        name: "contain.maxDepth / maxChildren",
        type: "number",
        default: "∞",
        desc: (
          <>
            Limits on nesting depth (root = 0) and on direct children per container. Targets the{" "}
            <code className="inline">nesting</code> table automatically. Rows in <code className="inline">data</code> or{" "}
            <code className="inline">setData()</code> that break the rule are kept, and one warning names them. An edit is refused only for a break it adds.
          </>
        ),
      },
    ],
    returns: (
      <>
        Each returns a <b>Constraint</b> — a reducer the engine runs on the proposed dataset after every edit.
      </>
    ),
  },
  {
    name: "constraints.custom(apply, meta?)",
    json: ['constraints.custom'],
    summary: (
      <>
        Author your own. One word for “author your own X” in every grammar namespace — cf. <code className="inline">edit.custom</code> and <code className="inline">guides.custom</code>. Every constraint is a descriptor — <code className="inline">{'{ type, field?, options, apply }'}</code> — and <code className="inline">field</code> left out means the column the dispatching edit writes, so a one-column instrument names nothing twice. The rule gets a pure-data context and returns the shape that’s natural.
      </>
    ),
    signatures: [
      "constraints.custom(({ data, oldData, activeIndex, active, field, fields, value, domain, table, tables }) => result, meta?) → Constraint",
    ],
    options: [
      {
        name: "return number",
        type: "—",
        default: "—",
        desc: (
          <>
            The constrained value for the active datum’s <code className="inline">field</code>.
          </>
        ),
      },
      {
        name: "return object",
        type: "—",
        default: "—",
        desc: "Fields merged into the active datum.",
      },
      {
        name: "return array",
        type: "—",
        default: "—",
        desc: "A full replacement dataset (cross-datum rules: sum, unique, count).",
      },
      {
        name: "return false",
        type: "—",
        default: "—",
        desc: "Reject the whole interaction.",
      },
      {
        name: "return true / undefined",
        type: "—",
        default: "—",
        desc: "Accept unchanged.",
      },
      {
        name: "meta.field",
        type: "string | string[]",
        default: "the edited column",
        desc: "The column the rule is about, or an ordered list of them. Left out, the rule reads the column the edit writes.",
      },
      {
        name: "meta.table",
        type: "string",
        default: "the primary table",
        desc: "The table the rule is about, by role or name.",
      },
      {
        name: "meta.type",
        type: "string",
        default: "'custom'",
        desc: "The rule’s name, as its descriptor reports it.",
      },
      {
        name: "meta.options",
        type: "object",
        default: "{}",
        desc: (
          <>
            The rule&rsquo;s own settings, kept on the descriptor so a <code className="inline">guide</code> can read them.
          </>
        ),
      },
      {
        name: "meta.guide",
        type: "function",
        default: "—",
        desc: (
          <>
            Optional drawer so an edit with <code className="inline">guide:true</code> can show this constraint’s bounds.
          </>
        ),
      },
    ],
    returns: (
      <>
        A <b>Constraint</b>. The <code className="inline">ctx.active</code> is the datum the gesture touched; <code className="inline">domain</code> is that field’s declared data range.
      </>
    ),
  },
];
