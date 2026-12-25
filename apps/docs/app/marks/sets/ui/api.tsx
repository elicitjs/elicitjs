import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ui.sets()",
    json: false,
    summary: (
      <>
        A UI preset that you attach with <code className="inline">ui.attach(chart, [ui.sets()])</code>.
        Shows membership chips on a hovered or selected item, union, intersect, subtract and dissolve
        buttons on a set, and a bar with add and remove menus and a New set button when two or more items are selected.
      </>
    ),
    signatures: ["ui.sets(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "items", type: "boolean", default: "true", desc: <>Shows membership chips on a hovered or selected item.</> },
      { name: "sets", type: "boolean", default: "true", desc: <>Shows union, intersect, subtract and dissolve buttons on a hovered or selected set.</> },
      { name: "selection", type: "boolean", default: "true", desc: <>Shows the batch bar, which adds or removes the selected items or puts them in a new set, when two or more items are selected.</> },
      { name: "reach", type: "number", default: "20", desc: <>The distance in px from the pointer within which a hover control appears for an item or set.</> },
      { name: "edits", type: "{ toggle?, union?, intersect?, difference?, group?, remove? }", default: "auto", desc: <>Names the edit for each control. Without <code className="inline">edits</code>, <code className="inline">ui.sets()</code> finds each edit by type.</> },
    ],
  },
];
