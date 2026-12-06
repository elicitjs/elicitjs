import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "fold",
    summary: (
      <>
        A channel on the mark drawing a hierarchy&rsquo;s nodes. A node that holds others
        and reads <code className="inline">true</code> is folded: its contents are hidden,
        it is drawn at its empty size, and links to its contents are drawn to it. Folding
        writes only this column.
      </>
    ),
    signatures: ['fold: { field, edit?, room?, drop? }', "fold: { fn }"],
    options: [
      {
        name: "edit",
        type: "Edit",
        desc: (
          <>
            <code className="inline">edit.hierarchy.fold()</code> draws a button on every node
            that holds others, which folds and opens it.
          </>
        ),
      },
      {
        name: "room",
        type: '"push" | "overlap"',
        default: '"push"',
        desc: (
          <>
            Opening a node moves its neighbours aside (<code className="inline">"push"</code>) or
            draws it over them (<code className="inline">"overlap"</code>).
          </>
        ),
      },
      {
        name: "drop",
        type: '"open" | "stay"',
        default: '"open"',
        desc: (
          <>
            A node dragged onto a folded one opens it (<code className="inline">"open"</code>), or
            goes inside and leaves it folded (<code className="inline">"stay"</code>).
          </>
        ),
      },
    ],
  },
  {
    name: "edit.hierarchy.fold(options)",
    json: ['edit.hierarchy.fold'],
    summary: (
      <>
        Fold a node that holds others, or open it: it writes the column behind the
        node mark&rsquo;s <code className="inline">fold</code> channel. On that channel it
        draws a button; on the mark&rsquo;s <code className="inline">edits</code> it takes a{" "}
        <code className="inline">click</code>, <code className="inline">dblclick</code> or{" "}
        <code className="inline">commit</code> gesture.
      </>
    ),
    signatures: ["edit.hierarchy.fold({ name, gesture, when }) → Edit"],
  },
];
