import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'edit.legend.category()',
    json: ['edit.legend.category'],
    summary: 'Makes each legend swatch a click target that sets a categorical field on the legend’s target rows.',
    signature: 'edit.legend.category(options?)',
    returns: (
      <>
        An <b>Edit</b> for a legend. <code className="inline">edit.legend.category()</code> takes the universal edit options and no options of its own. The legend&rsquo;s <a href="/marks/legend#api"><code className="inline">row</code></a> option names the rows that a click writes. With no <code className="inline">row</code>, a click writes the selection, or the only row of a one-row table. With neither, a click writes nothing.
      </>
    ),
  },
  {
    name: 'edit.legend.value()',
    json: ['edit.legend.value'],
    summary: 'Adds a draggable handle to a continuous colour ramp.',
    signature: 'edit.legend.value(options?)',
    returns: (
      <>
        An <b>Edit</b> for a legend. <code className="inline">edit.legend.value()</code> takes the universal edit options and no options of its own. The handle writes the same target rows as <code className="inline">edit.legend.category()</code>: the legend&rsquo;s <code className="inline">row</code>, else the selection, else the only row of a one-row table.
      </>
    ),
  },
  {
    name: 'edit.scale.categories()',
    json: ['edit.scale.categories'],
    summary: 'Adds controls to a legend that add, rename and remove the categories of the scale’s domain.',
    signature: 'edit.scale.categories(options?)',
    options: [
      {
        name: 'mode',
        type: '"rescale" | "grow"',
        default: '"rescale"',
        desc: '"rescale" keeps the chart size and narrows each category. "grow" keeps each category’s size and resizes the chart by one step for each added category. "grow" resizes the chart only for a positional scale.',
      },
    ],
  },
];
