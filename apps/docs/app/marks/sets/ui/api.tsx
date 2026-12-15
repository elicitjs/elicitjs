import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "ui.sets()",
    json: false,
    summary: (
      <>
        Overlay preset attached with <code className="inline">ui.attach(chart, [ui.sets()])</code>.
        Provides membership toggle chips on hovered or selected items, union/intersect/dissolve
        controls on sets, and batch add/remove menus when two or more items are selected.
      </>
    ),
    signatures: ["ui.sets(options?)"],
    options: [
      { name: "table", type: "string", default: "sole sets table", desc: <>The sets table to read.</> },
      { name: "items", type: "boolean", default: "true", desc: <>Show membership toggle chips on hovered or selected items.</> },
      { name: "sets", type: "boolean", default: "true", desc: <>Show union, intersect and dissolve buttons on hovered or selected sets.</> },
      { name: "selection", type: "boolean", default: "true", desc: <>Show batch add/remove set controls when two or more items are selected.</> },
      { name: "reach", type: "number", default: "20", desc: <>Pointer reach in px for hover controls.</> },
      { name: "edits", type: "{ toggle?, union?, intersect?, remove? }", default: "auto", desc: <>Explicit edit names when you do not rely on type discovery.</> },
    ],
  },
];
