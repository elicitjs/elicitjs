import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "layout.sets.arrange()",
    json: ["layout.sets.arrange"],
    summary: (
      <>
        Auto-layout for sets: clusters members sharing the same sets, pushes non-members
        clear of containers they do not belong to (shape-aware for rects and circles), and
        dodges overlapping items.
      </>
    ),
    signatures: ["layout.sets.arrange(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "where", type: "(d, i, rows) => boolean", default: "all non-sets", desc: <>Which item rows take part in the arrangement.</> },
      { name: "gap", type: "number", default: "8", desc: <>Minimum space in px between neighbouring items.</> },
      { name: "margin", type: "number", default: "12", desc: <>Clearance in px pushed between non-members and set edges.</> },
      { name: "place", type: '"all" | "new"', default: '"all"', desc: <>Arrange every eligible item (<code className="inline">"all"</code>) or only rows arriving with missing positions (<code className="inline">"new"</code>).</> },
    ],
  },
];
