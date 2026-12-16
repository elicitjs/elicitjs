import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "fold",
    summary: (
      <>
        A channel on the mark that draws a hierarchy&rsquo;s nodes. When the channel reads{" "}
        <code className="inline">true</code> for a node that holds others, Elicit.js hides the
        node&rsquo;s contents, draws the node at its empty size, and draws each link to the
        contents to the node instead. Folding writes only the{" "}
        <code className="inline">fold</code> column.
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
            that holds others. The button folds and opens the node.
          </>
        ),
      },
      {
        name: "room",
        type: '"push" | "overlap"',
        default: '"push"',
        desc: (
          <>
            <code className="inline">"push"</code> moves a node&rsquo;s neighbours aside when the
            node opens. <code className="inline">"overlap"</code> draws the open node over its
            neighbours.
          </>
        ),
      },
      {
        name: "drop",
        type: '"open" | "stay"',
        default: '"open"',
        desc: (
          <>
            <code className="inline">"open"</code> opens a folded node when you drag another
            node onto the folded node. <code className="inline">"stay"</code> puts the dragged
            node inside and leaves the folded node folded.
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
        Folds or opens a node that holds others, by writing the column behind the node
        mark&rsquo;s <code className="inline">fold</code> channel. On the{" "}
        <code className="inline">fold</code> channel, the edit draws a button. In the
        mark&rsquo;s <code className="inline">edits</code>, the edit takes a{" "}
        <code className="inline">click</code>, <code className="inline">dblclick</code> or{" "}
        <code className="inline">commit</code> gesture.
      </>
    ),
    signatures: ["edit.hierarchy.fold({ name, gesture, when }) → Edit"],
  },
];
