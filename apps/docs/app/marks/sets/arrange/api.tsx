import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "layout.sets.arrange()",
    json: ["layout.sets.arrange"],
    summary: (
      <>
        Places the items of a sets table. Groups members that belong to the same sets, moves
        each non-member out of a set&rsquo;s rect or circle, and moves apart overlapping items and
        sets that share no member.
      </>
    ),
    signatures: ["layout.sets.arrange(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "where", type: "(d, i, rows) => boolean", default: "all non-sets", desc: <>Returns <code className="inline">true</code> for the item rows that the layout moves.</> },
      { name: "gap", type: "number", default: "8", desc: <>Minimum space in px between neighbouring items.</> },
      { name: "margin", type: "number", default: "12", desc: <>The space in px between a set&rsquo;s edge and each non-member, and between two sets that share no member.</> },
      { name: "place", type: '"all" | "new"', default: '"all"', desc: <><code className="inline">"all"</code> may move every item. <code className="inline">"new"</code> moves only rows that arrive without a position.</> },
    ],
  },
];
