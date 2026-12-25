import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.sets.assign() · join() · leave()",
    json: ["edit.sets.assign", "edit.sets.join", "edit.sets.leave"],
    summary: (
      <>
        Drag edits that change an item&rsquo;s memberships on release. Put the three edits on the
        node mark beside <code className="inline">edit.move({'{'} mode: "relative" {'}'})</code>, and
        give each one a <code className="inline">when</code> predicate: a plain drag replaces,{" "}
        <code className="inline">Shift</code> joins and <code className="inline">Alt</code> leaves.
      </>
    ),
    signatures: [
      "edit.sets.assign({ when?, defaults?, table? })",
      "edit.sets.join({ when?, defaults?, table? })",
      "edit.sets.leave({ when?, table? })",
    ],
    options: [
      { name: "when", type: "predicate", default: "always", desc: <>The predicate that picks this edit for a drag, such as <code className="inline">edit.when.plain</code>, <code className="inline">edit.when.shift</code> or <code className="inline">edit.when.alt</code>.</> },
      { name: "defaults", type: "object", default: "{}", desc: <>Values for extra columns on each membership row that <code className="inline">assign</code> or <code className="inline">join</code> mints.</> },
      { name: "table", type: "string", default: '"sets"', desc: <>The sets table to write. <code className="inline">"sets"</code> stands for the schema&rsquo;s only sets table.</> },
    ],
  },
  {
    name: "edit.sets.toggle() · union() · intersect() · difference() · group()",
    json: ["edit.sets.toggle", "edit.sets.union", "edit.sets.intersect", "edit.sets.difference", "edit.sets.group"],
    summary: (
      <>
        Commit edits that run from <code className="inline">chart.control()</code> or{" "}
        <code className="inline">ui.sets()</code>. <code className="inline">union</code>,{" "}
        <code className="inline">intersect</code>, <code className="inline">difference</code> and <code className="inline">group</code> write the <code className="inline">nodes</code>{" "}
        table and the memberships table in one undo step.
      </>
    ),
    signatures: [
      "edit.sets.toggle({ name?, gesture?, defaults?, table? })",
      "edit.sets.union({ name?, gesture?, table? })",
      "edit.sets.intersect({ name?, gesture?, defaults?, table? })",
      "edit.sets.difference({ name?, gesture?, defaults?, table? })",
      "edit.sets.group({ name?, gesture?, defaults?, table? })",
    ],
    options: [
      { name: "name", type: "string", default: "—", desc: <>The name that <code className="inline">chart.control(name, index)</code> and <code className="inline">ui.sets()</code> call the edit by.</> },
      { name: "gesture", type: "string", default: '"commit"', desc: <>Defaults to <code className="inline">"commit"</code>, so the edit runs only from <code className="inline">chart.control()</code> or <code className="inline">ui.sets()</code>.</> },
      { name: "defaults", type: "object", default: "{}", desc: <>Values for the membership rows that <code className="inline">toggle</code> mints, or for the set node that <code className="inline">intersect</code>, <code className="inline">difference</code> or <code className="inline">group</code> mints.</> },
      { name: "table", type: "string", default: '"sets"', desc: <>The sets table to write. <code className="inline">"sets"</code> stands for the schema&rsquo;s only sets table. If <code className="inline">table</code> names no table, Elicit.js logs an <code className="inline">unknown-table</code> warning and the edit changes nothing.</> },
    ],
  },
];
