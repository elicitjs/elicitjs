import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.select",
    json: ['edit.select'],
    summary: (
      <>
        Makes a mark selectable. Selection is transient <b>pipeline state</b> — the chart remembers which rows are picked, and nothing is written to the data. That is the point: it replaces a <code className="inline">selected</code> column, so no <code className="inline">change</code> fires, nothing lands in undo, and the elicited dataset stays clean.
      </>
    ),
    signatures: [
      "edit.select({ multi, exclusive, toggle }) → Edit",
    ],
    options: [
      {
        name: "multi",
        type: "boolean",
        default: "false",
        desc: (
          <>
            Shift- or meta-click adds to the selection; a plain click still replaces it. Shift-clicking a selected row removes it. Turning this on changes nothing about the gesture you already had.
          </>
        ),
      },
      {
        name: "exclusive",
        type: "boolean",
        default: "true",
        desc: "Selecting a row clears the rest. false makes every click additive, with no modifier — the flat override for a chart that is always multi.",
      },
      {
        name: "toggle",
        type: "boolean",
        default: "true",
        desc: "Clicking an already-selected row deselects it. false never deselects.",
      },
    ],
  },
  {
    name: "edit.brushSelect",
    json: ['edit.brushSelect'],
    summary: (
      <>
        Drag a marquee box, 1D band, or freehand lasso over the plot to select every mark inside. Works across any positional scale (continuous, temporal, log, band, point, or geographic). Dragging any selected mark with <code className="inline">edit.move()</code> moves every selected row together.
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
        desc: "Brush geometry: a 2D rectangle ('rect'), a freehand polygon ('lasso'), a full-height x-band ('x'), or a full-width y-band ('y').",
      },
      {
        name: "multi",
        type: "boolean",
        default: "true",
        desc: "Shift- or meta-drag adds the brushed marks to the existing selection; a plain brush replaces it.",
      },
      {
        name: "exclusive",
        type: "boolean",
        default: "true",
        desc: "A plain brush replaces the selection. false makes every brush additive with no modifier.",
      },
      {
        name: "clear",
        type: "boolean",
        default: "true",
        desc: "Clicking empty space clears the selection. false leaves the selection intact.",
      },
      {
        name: "live",
        type: "boolean",
        default: "true",
        desc: "Updates the selection during the drag. false commits only on release.",
      },
    ],
  },
  {
    name: "Selection API",
    json: false,
    summary: (
      <>
        Selection has its own small API beside <code className="inline">getData</code>/<code className="inline">setData</code>, and its own <code className="inline">select</code> event. Every route — a mark click, an external control, the keyboard — goes through the same commit, so the selection is always in one shape. A row of the primary table is its index; a row of another table is <code className="inline">{"{ table, index }"}</code>. Indices count the rows <code className="inline">getData()</code> reports.
      </>
    ),
    signatures: [
      "chart.getSelection() → row | null         ·   chart.getSelectionAll() → row[]",
      "chart.select(row | row[] | null) → boolean      // row: index | { table, index }",
      "chart.toggleSelection(row) → boolean      ·   chart.selectAll() → boolean",
      "chart.selectWhere(field, value, options?) → boolean",
      "chart.selectWhere(predicate, options?) → boolean",
      "chart.clearSelection() → boolean          ·   chart.on('select', (first, all) => …)",
    ],
    options: [
      {
        name: "getSelection / getSelectionAll",
        type: "() => row | null / row[]",
        default: "—",
        desc: "The primary selection, and every selected row. getSelectionAll lists the primary table's indices in ascending order, then each other table's rows as { table, index }. getSelection is the first of them: the lowest selected index. It stays scalar when several are selected. A row that was removed drops out.",
      },
      {
        name: "select",
        type: "(row | row[] | null)",
        default: "—",
        desc: "Replace the selection. An array selects exactly those rows in one commit; null, an empty array, or an out-of-range index clears. A table the dataset lacks warns.",
      },
      {
        name: "toggleSelection / selectAll",
        type: "(row) / ()",
        default: "—",
        desc: "Add or remove one row, leaving the rest alone (the external counterpart of a shift-click); or select every reported row in the primary table.",
      },
      {
        name: "selectWhere",
        type: "(field, value, options?) or (predicate, options?)",
        default: "all: false",
        desc: "Search the primary table. The predicate receives a copy of each row and its reported index. Pass { all: true } for every match. The default takes the first. No match clears the selection.",
      },
      {
        name: "clearSelection",
        type: "()",
        default: "—",
        desc: "Clear the selection. The select event fires only if a row was selected.",
      },
      {
        name: "on('select')",
        type: "(first, all) => void",
        default: "—",
        desc: "Fires whenever the selection moves, with getSelection() and getSelectionAll(). No data changed, so this is not a change event.",
      },
    ],
  },
];
