import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.sets.assign() · join() · leave()",
    json: ["edit.sets.assign", "edit.sets.join", "edit.sets.leave"],
    summary: (
      <>
        Drag edits placed on the node mark beside <code className="inline">edit.move({'{'} mode: "relative" {'}'})</code>.
        Arbitrate them with <code className="inline">when</code> so plain drag replaces,{" "}
        <code className="inline">Shift</code> joins and <code className="inline">Alt</code> leaves.
      </>
    ),
    signatures: [
      "edit.sets.assign({ when?, defaults?, table? })",
      "edit.sets.join({ when?, defaults?, table? })",
      "edit.sets.leave({ when?, table? })",
    ],
    options: [
      { name: "when", type: "predicate", default: "always", desc: <>Arbitration predicate such as <code className="inline">edit.when.plain</code>, <code className="inline">edit.when.shift</code> or <code className="inline">edit.when.alt</code>.</> },
      { name: "defaults", type: "object", default: "{}", desc: <>Values for further columns on newly minted membership rows (<code className="inline">assign</code> and <code className="inline">join</code>).</> },
      { name: "table", type: "string", default: '"sets"', desc: <>The sets table to write.</> },
    ],
  },
  {
    name: "edit.sets.toggle() · union() · intersect()",
    json: ["edit.sets.toggle", "edit.sets.union", "edit.sets.intersect"],
    summary: (
      <>
        Commit edits driven through <code className="inline">chart.control()</code> or{" "}
        <code className="inline">ui.sets()</code>. <code className="inline">union</code> and{" "}
        <code className="inline">intersect</code> update both <code className="inline">nodes</code>{" "}
        and the memberships table in one undo step.
      </>
    ),
    signatures: [
      "edit.sets.toggle({ name?, gesture?, defaults?, table? })",
      "edit.sets.union({ name?, gesture?, table? })",
      "edit.sets.intersect({ name?, gesture?, defaults?, table? })",
    ],
    options: [
      { name: "name", type: "string", default: "—", desc: <>Name for <code className="inline">chart.control(name, index)</code> and <code className="inline">ui.sets()</code>.</> },
      { name: "gesture", type: "string", default: '"commit"', desc: <>Defaults to <code className="inline">"commit"</code> so pointer gestures do not fire it directly.</> },
      { name: "defaults", type: "object", default: "{}", desc: <>Default values for minted membership rows (<code className="inline">toggle</code>) or the newly extracted set node (<code className="inline">intersect</code>).</> },
      { name: "table", type: "string", default: '"sets"', desc: <>The sets table to write.</> },
    ],
  },
];
