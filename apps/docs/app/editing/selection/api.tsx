import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.select",
    json: ['edit.select'],
    summary: (
      <>
        Makes a mark selectable. The chart keeps the selection as <b>interface state</b>, beside the data, so selecting a row writes no <code className="inline">selected</code> column. A selection fires no <code className="inline">change</code>, adds no undo step and leaves the elicited rows unchanged.
      </>
    ),
    signatures: [
      "edit.select({ multi, exclusive, toggle }) → Edit",
    ],
    options: [
      {
        name: "multi",
        type: "boolean",
        default: "true",
        desc: (
          <>
            Shift+click or Meta+click adds a row to the selection or removes a selected row, and a plain click replaces the selection. Set <code className="inline">multi: false</code> to ignore modifier keys and keep single selection.
          </>
        ),
      },
      {
        name: "exclusive",
        type: "boolean",
        default: "true",
        desc: "Selecting a row clears the other rows. false makes every click add or remove a row, with no modifier, for a chart that always selects several rows.",
      },
      {
        name: "toggle",
        type: "boolean",
        default: "true",
        desc: "A click on the only selected row deselects the row. With exclusive: false, a click on any selected row deselects that row. false keeps a clicked row selected.",
      },
    ],
  },
  {
    name: "edit.brushSelect",
    json: ['edit.brushSelect'],
    summary: (
      <>
        Drag a rectangle, a band or a freehand lasso over the plot to select every mark inside the region. <code className="inline">brushSelect</code> tests marks in pixels, so the brush selects on any positional scale: continuous, temporal, log, band, point or geographic. With <code className="inline">edit.move()</code> on the mark, a drag on any selected mark moves every selected row together.
      </>
    ),
    signatures: [
      "edit.brushSelect({ shape, multi, exclusive, clear, live }) → Edit",
    ],
    options: [
      {
        name: "shape",
        type: "'rect' | 'lasso' | 'x' | 'y'",
        default: "'rect'",
        desc: "The brush region: a rectangle ('rect'), a freehand polygon ('lasso'), a full-height band across x ('x') or a full-width band across y ('y').",
      },
      {
        name: "multi",
        type: "boolean",
        default: "true",
        desc: "Shift+drag or Meta+drag adds the brushed marks to the selection, and a plain brush replaces the selection.",
      },
      {
        name: "exclusive",
        type: "boolean",
        default: "true",
        desc: "A plain brush replaces the selection. false makes every brush add to the selection, with no modifier.",
      },
      {
        name: "clear",
        type: "boolean",
        default: "true",
        desc: "A click on empty space clears the selection. false keeps the selection.",
      },
      {
        name: "live",
        type: "boolean",
        default: "true",
        desc: "The selection updates during the drag. false updates the selection only on release.",
      },
    ],
  },
  {
    name: "Selection API",
    json: false,
    summary: (
      <>
        The selection has its own methods beside <code className="inline">getData</code> and <code className="inline">setData</code>, and its own <code className="inline">select</code> event. A click on a mark with <code className="inline">edit.select()</code>, <kbd>Enter</kbd> or <kbd>Space</kbd> on a focused mark, and the methods below all change the same set of selected rows, and each change fires <code className="inline">select</code>. A row of the primary table is named by its index, and a row of another table by <code className="inline">{"{ table, index }"}</code>. Indices count the rows that <code className="inline">getData()</code> reports.
      </>
    ),
    signatures: [
      "chart.getSelection() → row | null         ·   chart.getSelectionAll() → row[]",
      "chart.select(row | row[] | null) → boolean      // row: index | { table, index }",
      "chart.toggleSelection(row) → boolean      ·   chart.selectAll(options?) → boolean",
      "chart.selectWhere(field, value, options?) → boolean",
      "chart.selectWhere(predicate, options?) → boolean",
      "chart.clearSelection() → boolean          ·   chart.on('select', (first, all) => …)",
    ],
    options: [
      {
        name: "getSelection / getSelectionAll",
        type: "() => row | null / row[]",
        default: "—",
        desc: "getSelectionAll returns every selected row: the primary table's indices in ascending order, then each other table's rows as { table, index }. getSelection returns the first of these, the lowest selected index, as a single value even when several rows are selected. A removed row drops out of the selection.",
      },
      {
        name: "select",
        type: "(row | row[] | null)",
        default: "—",
        desc: "Replaces the selection. An array selects exactly those rows in one commit. null, an empty array or an out-of-range index clears the selection. A table that the dataset lacks raises a warning.",
      },
      {
        name: "toggleSelection / selectAll",
        type: "(row) / (options?)",
        default: "—",
        desc: "toggleSelection adds or removes one row and leaves the other rows selected, as a Shift+click does. selectAll selects every reported row of the primary table, or of options.table when given.",
      },
      {
        name: "selectWhere",
        type: "(field, value, options?) or (predicate, options?)",
        default: "all: false",
        desc: "Searches the primary table, or options.table when given. The predicate receives a copy of each row and the row's reported index. { all: true } selects every match, and the default selects the first match. No match clears the selection.",
      },
      {
        name: "clearSelection",
        type: "()",
        default: "—",
        desc: "Clears the selection. The select event fires only when a row was selected.",
      },
      {
        name: "on('select')",
        type: "(first, all) => void",
        default: "—",
        desc: "Fires each time the selection changes, with getSelection() and getSelectionAll(). Selecting changes no data, so the change event stays silent.",
      },
    ],
  },
];
