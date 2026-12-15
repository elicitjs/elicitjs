import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "constraints.sets()",
    json: ["constraints.sets"],
    summary: (
      <>
        Pure-data membership rules over a <code className="inline">sets: true</code> table.
        Judges every edit and <code className="inline">ds.set</code> call. Seed rows that break
        a rule are kept and named once; edits are refused only for breaks they add.
      </>
    ),
    signatures: ["constraints.sets(options?)"],
    options: [
      { name: "table", type: "string", default: '"sets"', desc: <>The sets table name, or <code className="inline">"sets"</code> for the sole one.</> },
      { name: "set", type: "(d, i, rows) => boolean", default: "any node", desc: <>Which node rows may hold members.</> },
      { name: "member", type: "(d, i, rows) => boolean", default: "any node", desc: <>Which node rows may belong to a set.</> },
      { name: "maxSets", type: "number", default: "∞", desc: <>Maximum sets a single member may belong to (<code className="inline">1</code> enforces a partition).</> },
      { name: "minSets", type: "number", default: "0", desc: <>Minimum sets an eligible member must belong to (<code className="inline">1</code> enforces a cover).</> },
      { name: "maxMembers", type: "number", default: "∞", desc: <>Maximum direct members per set.</> },
      { name: "minMembers", type: "number", default: "0", desc: <>Minimum direct members per set.</> },
      { name: "maxDepth", type: "number", default: "∞", desc: <>Maximum containment depth (<code className="inline">1</code> keeps sets flat).</> },
      { name: "disjoint", type: "(setA, setB) => boolean", default: "none", desc: <>Returns <code className="inline">true</code> for any pair of set rows that may not share a member.</> },
      { name: "subset", type: "(sub, sup) => boolean", default: "none", desc: <>Returns <code className="inline">true</code> when every member of <code className="inline">sub</code> must also belong to <code className="inline">sup</code>.</> },
    ],
  },
  {
    name: "layout.sets.contain()",
    json: ["layout.sets.contain"],
    summary: (
      <>
        Draws a <code className="inline">sets: true</code> table as overlapping containers.
        Sizes fitted containers around their members (rects, circles or ellipses), separates
        subsets and equal sets into concentric rings, and carries members when a set moves.
      </>
    ),
    signatures: ["layout.sets.contain(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "where", type: "(d, i, rows) => boolean", default: "all sets", desc: <>Which set rows receive this padding and fit rule.</> },
      { name: "padding", type: "number | Sides", default: "10", desc: <>Inner room in px between a container edge and its members.</> },
      { name: "fit", type: 'boolean | "x" | "y"', default: "true", desc: <>Size containers to enclose their members on both axes (<code className="inline">true</code>), width (<code className="inline">"x"</code>), height (<code className="inline">"y"</code>), or keep fixed walls (<code className="inline">false</code>).</> },
    ],
  },
];
