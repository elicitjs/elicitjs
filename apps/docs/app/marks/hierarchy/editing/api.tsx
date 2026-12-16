import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.hierarchy.nest(options)",
    json: ['edit.hierarchy.nest'],
    summary: (
      <>
        Moves a dragged node, on release, into the container under the pointer or out of
        its container. Put <code className="inline">edit.hierarchy.nest()</code> on the mark
        you drag, beside a <code className="inline">move</code>.
      </>
    ),
    signatures: ["edit.hierarchy.nest({ defaults, when }) → Edit"],
    options: [
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: <>Sets values for the further columns of each nesting row that the edit writes.</>,
      },
    ],
  },
];
