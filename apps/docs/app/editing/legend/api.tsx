import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'edit.legend.category()',
    json: ['edit.legend.category'],
    summary: 'Turn legend swatches into click targets that set a categorical field on the legend’s target rows.',
    signature: 'edit.legend.category(options?)',
    returns: (
      <>
        An <b>Edit</b> for a legend. It takes the universal edit options and none of its own. The legend&rsquo;s <a href="/marks/legend#api"><code className="inline">row</code></a> option names the rows a click writes. With no <code className="inline">row</code>, it writes the selection, or the sole row of a one-row table. With neither, a click writes nothing.
      </>
    ),
  },
  {
    name: 'edit.legend.value()',
    json: ['edit.legend.value'],
    summary: 'Add a draggable handle to a continuous gradient colour ramp.',
    signature: 'edit.legend.value(options?)',
    returns: (
      <>
        An <b>Edit</b> for a legend. It takes the universal edit options and none of its own. The handle writes the same target rows as <code className="inline">edit.legend.category()</code>: the legend&rsquo;s <code className="inline">row</code>, else the selection, else the sole row of a one-row table.
      </>
    ),
  },
  {
    name: 'edit.scale.categories()',
    json: ['edit.scale.categories'],
    summary: 'Inline add, rename, and remove affordances for the scale domain.',
    signature: 'edit.scale.categories(options?)',
    options: [
      {
        name: 'mode',
        type: '"rescale" | "grow"',
        default: '"rescale"',
        desc: '"rescale" compresses items to keep chart size fixed; "grow" widens the chart when categories are added.',
      },
    ],
  },
];
