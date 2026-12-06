import type { ApiEntry } from '../../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.hierarchy.nest(options)",
    json: ['edit.hierarchy.nest'],
    summary: (
      <>
        Drop a node into the container under the pointer, or out of one. Put it on the
        mark you drag, beside a <code className="inline">move</code>.
      </>
    ),
    signatures: ["edit.hierarchy.nest({ defaults, when }) → Edit"],
    options: [
      {
        name: "defaults",
        type: "object",
        default: "{}",
        desc: <>Values for any further columns of the nesting row it writes.</>,
      },
    ],
  },
];
