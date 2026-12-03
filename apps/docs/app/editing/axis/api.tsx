import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.axis.scale(options)",
    json: ['edit.axis.scale'],
    summary: "Numeric / temporal axis — drag an end-handle to rescale the range. Runs through the axisDrag driver (the plane owns the gesture); apply writes the new [min,max].",
    signatures: [
      "edit.axis.scale({ field, mode }) → Edit",
    ],
    options: [
      {
        name: "field",
        type: "string",
        default: "all on axis",
        desc: "The schema field whose domain to write. Defaults to every field unioned onto the axis (e.g. an error bar's mean/lo/hi).",
      },
      {
        name: "mode",
        type: "'rescale'|'grow'",
        default: "'rescale'",
        desc: (
          <>
            <code className="inline">rescale</code> keeps the chart size (marks compress); <code className="inline">grow</code> holds the data's pixels-per-unit and resizes the chart instead.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with <code className="inline">target: "domain"</code>. apply returns <code className="inline">{'{'} domains, resize? {'}'}</code>; the engine writes the schema (and resizes in grow mode).
      </>
    ),
  },
  {
    name: "edit.scale.categories(options)",
    json: ['edit.scale.categories'],
    summary: "Categorical / ordinal SCALE — add, rename and remove categories, from any element that draws it (an axis or a legend). Reuses the inline-typing lifecycle: double-click the \"＋\" to add, double-click a label or swatch to rename, click its \"×\" to remove. Renaming and removing write every column on the scale, in every table it spans.",
    signatures: [
      "edit.scale.categories({ field, mode }) → Edit[]",
    ],
    options: [
      {
        name: "field",
        type: "string",
        default: "every field on the axis",
        desc: "The categorical field whose domain (and rows, on rename/remove) to edit. Unset, every field on the scale is written.",
      },
      {
        name: "mode",
        type: "'rescale'|'grow'",
        default: "'rescale'",
        desc: (
          <>
            <code className="inline">rescale</code> keeps the chart size (bands re-divide it — thinner as you add); <code className="inline">grow</code> keeps each band the same pixel size and grows/shrinks the chart by a step per category (e.g. a 5-point Likert extended to 7).
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>array of three Edits</b>, all <code className="inline">type: "scale.categories"</code> and <code className="inline">target: "domain"</code>. Each one&rsquo;s <code className="inline">action</code> says which it is: <code className="inline">"add"</code>, <code className="inline">"rename"</code> or <code className="inline">"remove"</code>. Rename relabels matching rows; remove deletes them. In grow mode, add/remove also carry a chart <code className="inline">resize</code>.
      </>
    ),
  },
  {
    name: "view",
    summary: (
      <>
        A spec option. Holds the edits on the view itself, the <code className="inline">x</code> and <code className="inline">y</code> domains as a window: <code className="inline">edit.view.zoom()</code> and <code className="inline">edit.view.pan()</code>. It needs no axis, so it works with <code className="inline">axes: false</code>. On a map it moves the <code className="inline">lon</code> and <code className="inline">lat</code> domains.
      </>
    ),
    signatures: [
      "Elicit({ view: { edits: [edit.view.zoom(), edit.view.pan()] }, … })",
    ],
    options: [
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: "The view's edits. A view edit placed on a mark or an axis warns and does nothing.",
      },
    ],
  },
  {
    name: "edit.view.zoom(options)",
    json: ['edit.view.zoom'],
    summary: (
      <>
        The wheel narrows or widens the view about the value under the pointer. It writes the schema&rsquo;s domains, never the dataset. Place it in the view: <code className="inline">{'view: { edits: [edit.view.zoom()] }'}</code>.
      </>
    ),
    signature: "edit.view.zoom({ channels, factor, limit, minSpan, min, max, mode, when }) → Edit",
    options: [
      {
        name: "channels",
        type: "('x' | 'y')[]",
        default: "['x', 'y']",
        desc: "The axes it zooms. With both, one factor scales them together.",
      },
      {
        name: "factor",
        type: "number",
        default: "1.2",
        desc: "How much one wheel notch (100 px of wheel travel) scales the span. Scrolling up divides the span by it; scrolling down multiplies.",
      },
      {
        name: "limit",
        type: "'declared' | [lo, hi] | false",
        default: "'declared'",
        desc: "The widest a domain may zoom out to: the field's domain as declared in the schema, an explicit range, or false for no limit.",
      },
      {
        name: "minSpan",
        type: "number",
        default: "—",
        desc: "The narrowest span a domain may zoom in to, in data units. Use it with one channel; with both, use max.",
      },
      {
        name: "min",
        type: "number",
        default: "—",
        desc: "The lowest zoom level, as a multiple of the declared view. 0.5 shows twice the declared span, which also needs limit: false.",
      },
      {
        name: "max",
        type: "number",
        default: "—",
        desc: "The highest zoom level, as a multiple of the declared view. 8 stops at eight times the declared size.",
      },
      {
        name: "mode",
        type: "'domain' | 'magnify'",
        default: "'domain'",
        desc: (
          <>
            <code className="inline">domain</code> moves positions and keeps every pixel size. <code className="inline">magnify</code> also scales sizes, text, strokes and layout gaps with the view.
          </>
        ),
      },
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "—",
        desc: (
          <>
            Gate the zoom on a modifier key. Two zooms, one per channel, with <code className="inline">when.alt</code> on one and <code className="inline">when.noAlt</code> on the other zoom the axes separately.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> scoped to <code className="inline">view</code>. It acts on continuous scales (numeric or temporal). A burst of wheel ticks is one undo step.
      </>
    ),
  },
  {
    name: "edit.view.pan(options)",
    json: ['edit.view.pan'],
    summary: (
      <>
        Dragging the plot slides the view along. It writes the schema&rsquo;s domains, never the dataset, and composes with <code className="inline">edit.view.zoom()</code>: <code className="inline">{'view: { edits: [edit.view.zoom(), edit.view.pan()] }'}</code>.
      </>
    ),
    signature: "edit.view.pan({ channels, limit, when }) → Edit",
    options: [
      {
        name: "channels",
        type: "('x' | 'y')[]",
        default: "['x', 'y']",
        desc: "The axes it pans.",
      },
      {
        name: "limit",
        type: "'declared' | [lo, hi] | false",
        default: "'declared'",
        desc: "How far it may pan: the field's domain as declared in the schema, an explicit range, or false for no limit. At the limit the view stops and keeps its span.",
      },
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "—",
        desc: (
          <>
            Gate the pan on a modifier key, e.g. <code className="inline">when.shift</code> to pan only with Shift held.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> scoped to <code className="inline">view</code>. It acts on continuous scales (numeric or temporal). A press on a mark with its own edit edits the mark. One drag is one undo step.
      </>
    ),
  },
  {
    name: "clip",
    summary: (
      <>
        A spec option. Clips the marks to the plot area, axis to axis. Only the part of a mark inside the clip takes a press or shows a tip. Axes, legends, guides and marks with <code className="inline">clip: false</code> keep drawing in the margins.
      </>
    ),
    signatures: [
      "Elicit({ clip: true | false, … })",
      "Elicit({ clip: { padding: 6 }, … })",
      "Elicit({ clip: { padding: { top: 4, bottom: 4 } }, … })",
      "text({ clip: false, … })   // on a mark",
    ],
    options: [
      {
        name: "clip",
        type: "boolean | { padding }",
        default: "on with zoom or pan",
        desc: (
          <>
            On by default when the view carries <code className="inline">edit.view.zoom()</code> or <code className="inline">edit.view.pan()</code>, off otherwise. The object form turns it on.
          </>
        ),
      },
      {
        name: "padding",
        type: "number | { top, right, bottom, left }",
        default: "0",
        desc: "Pixels past the plot area the marks still draw: one number for every side, or a number per side.",
      },
      {
        name: "clip (on a mark)",
        type: "boolean",
        default: "follows the chart",
        desc: (
          <>
            <code className="inline">false</code> draws the mark past the clip. On a <code className="inline">composite</code>, it applies to every part.
          </>
        ),
      },
    ],
  },
  {
    name: "chart.setDomain(field, domain, options)",
    json: false,
    summary: (
      <>
        Write a field&rsquo;s domain from outside the chart — a zoom button, a reset control. The same commit a wheel tick or a pan makes: undoable, notified through <code className="inline">change</code>, and every scale reflows.
      </>
    ),
    signatures: [
      "chart.setDomain(\"x\", [20, 40])   // → true",
      "chart.setDomain(\"x\", null)       // restore the declared domain",
      "chart.setDomain(\"weight\", [0, 5], { table: \"links\" })",
    ],
    options: [
      {
        name: "field",
        type: "string",
        default: "—",
        desc: "The schema field to write. It writes that one field, as given.",
      },
      {
        name: "domain",
        type: "any[] | null",
        default: "—",
        desc: "The new domain, or null for the domain declared in the schema. On a field declared with no domain, null takes a written domain away.",
      },
      {
        name: "options.table",
        type: "string",
        default: "the primary table",
        desc: "The table that declares the field.",
      },
    ],
    returns: (
      <>
        <code className="inline">true</code> when it wrote the domain. <code className="inline">false</code>, with a warning, when the table declares no such field, there is no domain to restore or take away, or the domain does not fit the field&rsquo;s type: <code className="inline">[min, max]</code> for a numeric or temporal field, a list of distinct values for a categorical one.
      </>
    ),
  },
];
