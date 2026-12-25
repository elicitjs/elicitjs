import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "constraints.sets()",
    json: ["constraints.sets"],
    summary: (
      <>
        Checks membership rules on a <code className="inline">sets: true</code> table, on every
        edit and every <code className="inline">ds.set</code> call. The rules read rows only.
        Elicit.js keeps a seed row that breaks a rule and names the row once. Elicit.js refuses
        an edit only when the edit adds a new violation.
      </>
    ),
    signatures: ["constraints.sets(options?)"],
    options: [
      { name: "table", type: "string", default: '"sets"', desc: <>Names the sets table. <code className="inline">"sets"</code> stands for the schema&rsquo;s only sets table.</> },
      { name: "set", type: "(d, i, rows) => boolean", default: "any node", desc: <>Returns <code className="inline">true</code> for a node row that may hold members.</> },
      { name: "member", type: "(d, i, rows) => boolean", default: "any node", desc: <>Returns <code className="inline">true</code> for a node row that may belong to a set.</> },
      { name: "maxSets", type: "number", default: "∞", desc: <>The most sets one member may belong to directly. <code className="inline">1</code> keeps the sets disjoint.</> },
      { name: "minSets", type: "number", default: "0", desc: <>The fewest sets an eligible member must belong to directly. <code className="inline">1</code> puts every eligible member in at least one set.</> },
      { name: "maxMembers", type: "number", default: "∞", desc: <>The most direct members one set may hold.</> },
      { name: "minMembers", type: "number", default: "0", desc: <>The fewest direct members one set must hold.</> },
      { name: "maxDepth", type: "number", default: "∞", desc: <>The most levels of containment. <code className="inline">1</code> keeps sets one level deep.</> },
      { name: "disjoint", type: "(setA, setB) => boolean", default: "none", desc: <>Returns <code className="inline">true</code> for any pair of set rows that may not share a member, including a member inside a nested set.</> },
      { name: "subset", type: "(sub, sup) => boolean", default: "none", desc: <>Returns <code className="inline">true</code> when every member of <code className="inline">sub</code> must also belong to <code className="inline">sup</code>, directly or through a nested set.</> },
    ],
  },
  {
    name: "layout.sets.contain()",
    json: ["layout.sets.contain"],
    summary: (
      <>
        Draws a <code className="inline">sets: true</code> table as overlapping containers.
        Fits each rect, circle or ellipse around the set&rsquo;s members, draws subsets and sets
        with the same members as concentric rings, and moves the members of a set that moves.
      </>
    ),
    signatures: ["layout.sets.contain(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "where", type: "(d, i, rows) => boolean", default: "all sets", desc: <>Returns <code className="inline">true</code> for the set rows that take this <code className="inline">padding</code> and <code className="inline">fit</code>.</> },
      { name: "padding", type: "number | Sides", default: "10", desc: <>The space in px between a container&rsquo;s edge and the container&rsquo;s members.</> },
      { name: "fit", type: 'boolean | "x" | "y"', default: "true", desc: <><code className="inline">true</code> fits each container&rsquo;s width and height to the members, <code className="inline">"x"</code> fits the width, and <code className="inline">"y"</code> fits the height. <code className="inline">false</code> keeps the container&rsquo;s size and holds the members inside its walls.</> },
    ],
  },
];
