import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "edit.axis.scale(options)",
    json: ['edit.axis.scale'],
    summary: (
      <>
        Lets you drag a handle at either end of a numeric or temporal axis. The drag writes a new <code className="inline">[min, max]</code> domain for the axis&rsquo;s fields, and the opposite end keeps its value.
      </>
    ),
    signatures: [
      "edit.axis.scale({ field, mode }) → Edit",
    ],
    options: [
      {
        name: "field",
        type: "string",
        default: "all on axis",
        desc: (
          <>
            The schema field whose domain the edit writes. Defaults to every field on the axis&rsquo;s scale, such as the <code className="inline">mean</code>, <code className="inline">lo</code> and <code className="inline">hi</code> of an error bar.
          </>
        ),
      },
      {
        name: "mode",
        type: "'rescale'|'grow'",
        default: "'rescale'",
        desc: (
          <>
            <code className="inline">rescale</code> keeps the chart&rsquo;s size, so the marks move closer together or further apart. <code className="inline">grow</code> keeps the pixels per unit and resizes the chart instead.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with <code className="inline">target: "domain"</code>. The edit&rsquo;s <code className="inline">apply</code> returns <code className="inline">{'{'} domains, resize? {'}'}</code>. Elicit.js writes the new domain to the schema, and in grow mode also resizes the chart.
      </>
    ),
  },
  {
    name: "edit.scale.categories(options)",
    json: ['edit.scale.categories'],
    summary: (
      <>
        Adds, renames and removes the categories of a categorical or ordinal scale, from any element that draws the scale: an axis or a legend. Double-click the ＋ to type a new category, double-click a label or a swatch to type a new name, and click the × beside a label to remove its category. A rename or a removal writes every column on the scale, in every table that the scale draws.
      </>
    ),
    signatures: [
      "edit.scale.categories({ field, mode }) → Edit[]",
    ],
    options: [
      {
        name: "field",
        type: "string",
        default: "every field on the axis",
        desc: "The categorical field whose domain the edit writes, with the field's rows on a rename or a removal. Defaults to every field on the scale.",
      },
      {
        name: "mode",
        type: "'rescale'|'grow'",
        default: "'rescale'",
        desc: (
          <>
            <code className="inline">rescale</code> keeps the chart&rsquo;s size, so each band narrows as you add a category. <code className="inline">grow</code> keeps each band&rsquo;s pixel width and resizes the chart by one band per category, such as when a 5-point Likert scale grows to 7 points.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>array of three Edits</b>, each with <code className="inline">type: "scale.categories"</code> and <code className="inline">target: "domain"</code>. Each edit&rsquo;s <code className="inline">action</code> names its control: <code className="inline">"add"</code>, <code className="inline">"rename"</code> or <code className="inline">"remove"</code>. A rename relabels the rows in the category, and a removal deletes those rows. An add creates no rows. In grow mode, an add or a removal also resizes the chart.
      </>
    ),
  },
  {
    name: "view",
    summary: (
      <>
        A spec option that holds the edits on the view: <code className="inline">edit.view.zoom()</code> and <code className="inline">edit.view.pan()</code>. The view edits move the <code className="inline">x</code> and <code className="inline">y</code> domains as a window, and on a map the <code className="inline">lon</code> and <code className="inline">lat</code> domains. A view edit reads no axis, so the view zooms and pans a chart with <code className="inline">axes: false</code>.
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
        desc: "The view's edits. A view edit placed on a mark or an axis logs an edit-never-fires warning. Place every view edit here.",
      },
    ],
  },
  {
    name: "edit.view.zoom(options)",
    json: ['edit.view.zoom'],
    summary: (
      <>
        Narrows or widens the view on the mouse wheel, about the value under the pointer. The zoom writes the schema&rsquo;s domains, and every row keeps its values. Declare the zoom in the view: <code className="inline">{'view: { edits: [edit.view.zoom()] }'}</code>.
      </>
    ),
    signature: "edit.view.zoom({ channels, factor, limit, minSpan, min, max, mode, when }) → Edit",
    options: [
      {
        name: "channels",
        type: "('x' | 'y')[]",
        default: "['x', 'y']",
        desc: "The axes that the zoom moves. With both axes, one factor scales both domains.",
      },
      {
        name: "factor",
        type: "number",
        default: "1.2",
        desc: (
          <>
            The factor by which one wheel notch, 100 px of wheel travel, scales the span. Scrolling up divides the span by <code className="inline">factor</code>, and scrolling down multiplies the span by <code className="inline">factor</code>.
          </>
        ),
      },
      {
        name: "limit",
        type: "'declared' | [lo, hi] | false",
        default: "'declared'",
        desc: (
          <>
            The widest domain that a zoom-out reaches: the field&rsquo;s domain as declared in the schema, an explicit <code className="inline">[lo, hi]</code>, or <code className="inline">false</code> for no limit.
          </>
        ),
      },
      {
        name: "minSpan",
        type: "number",
        default: "—",
        desc: (
          <>
            The narrowest span that a zoom-in reaches, in data units. Use <code className="inline">minSpan</code> with one channel. With both channels, use <code className="inline">max</code>.
          </>
        ),
      },
      {
        name: "min",
        type: "number",
        default: "—",
        desc: (
          <>
            The lowest zoom level, as a multiple of the declared view. <code className="inline">0.5</code> shows twice the declared span and also requires <code className="inline">limit: false</code>.
          </>
        ),
      },
      {
        name: "max",
        type: "number",
        default: "—",
        desc: (
          <>
            The highest zoom level, as a multiple of the declared view. <code className="inline">8</code> stops at eight times the declared size.
          </>
        ),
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
            Runs the zoom only when <code className="inline">when</code> returns <code className="inline">true</code>, such as <code className="inline">when.alt</code> for a wheel with Alt held. Declare one zoom per channel, with <code className="inline">when.alt</code> on one and <code className="inline">when.noAlt</code> on the other, to zoom the axes separately.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> scoped to <code className="inline">view</code>. The zoom acts on continuous scales, numeric or temporal. Elicit.js records a burst of wheel ticks as one undo step.
      </>
    ),
  },
  {
    name: "edit.view.pan(options)",
    json: ['edit.view.pan'],
    summary: (
      <>
        Moves the view when you drag the plot. The pan writes the schema&rsquo;s domains, and every row keeps its values. Declare the pan beside <code className="inline">edit.view.zoom()</code>: <code className="inline">{'view: { edits: [edit.view.zoom(), edit.view.pan()] }'}</code>.
      </>
    ),
    signature: "edit.view.pan({ channels, limit, when }) → Edit",
    options: [
      {
        name: "channels",
        type: "('x' | 'y')[]",
        default: "['x', 'y']",
        desc: "The axes that the pan moves.",
      },
      {
        name: "limit",
        type: "'declared' | [lo, hi] | false",
        default: "'declared'",
        desc: (
          <>
            The bound on the pan: the field&rsquo;s domain as declared in the schema, an explicit <code className="inline">[lo, hi]</code>, or <code className="inline">false</code> for no limit. At the bound, the view stops and keeps its span.
          </>
        ),
      },
      {
        name: "when",
        type: "(ctx) => boolean",
        default: "—",
        desc: (
          <>
            Runs the pan only when <code className="inline">when</code> returns <code className="inline">true</code>, such as <code className="inline">when.shift</code> to pan only with Shift held.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> scoped to <code className="inline">view</code>. The pan acts on continuous scales, numeric or temporal. A press on a mark with an edit of its own runs that mark&rsquo;s edit. Elicit.js records one drag as one undo step.
      </>
    ),
  },
  {
    name: "clip",
    summary: (
      <>
        A spec option that clips the marks to the plot area, axis to axis. Only the part of a mark inside the clip takes a press or shows a tip. Guides drawn at data positions are clipped with the marks. Axes, legends, tooltips and marks with <code className="inline">clip: false</code> draw in the margins.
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
            Defaults to on when the view declares <code className="inline">edit.view.zoom()</code> or <code className="inline">edit.view.pan()</code>, and to off otherwise. The object form turns clipping on.
          </>
        ),
      },
      {
        name: "padding",
        type: "number | { top, right, bottom, left }",
        default: "0",
        desc: "How far past the plot area the marks still draw, in pixels: one number for every side, or a number per side.",
      },
      {
        name: "clip (on a mark)",
        type: "boolean",
        default: "follows the chart",
        desc: (
          <>
            <code className="inline">false</code> draws the mark past the clip. On a <code className="inline">composite</code>, <code className="inline">clip: false</code> applies to every part.
          </>
        ),
      },
    ],
  },
  {
    name: "chart.view",
    json: false,
    summary: (
      <>
        Zooms, pans, resets and reads the plot&rsquo;s view from outside the chart, using the same clamping and focal-point math as <code className="inline">edit.view.zoom()</code> and <code className="inline">edit.view.pan()</code>. Every write commits all affected axes in one undo step and one <code className="inline">change</code> event.
      </>
    ),
    signatures: [
      "chart.view.zoomBy(factor, aboutOrOptions?) → boolean",
      "chart.view.panBy(dx, dy, options?) → boolean",
      "chart.view.reset(options?) → boolean",
      "chart.view.get() → ViewState",
    ],
    options: [
      {
        name: "zoomBy(factor, aboutOrOptions?)",
        type: "(number, Point | ViewZoomByOptions) → boolean",
        default: "—",
        desc: (
          <>
            Scales the view by <code className="inline">factor</code> (<code className="inline">&gt; 1</code> zooms in, <code className="inline">&lt; 1</code> zooms out). The second argument takes a focal point <code className="inline">{'{ x, y }'}</code> in plot pixels (default: the plot&rsquo;s centre) or <code className="inline">{'{ channels, about, limit, minSpan, min, max }'}</code>. Omitted options inherit from the chart&rsquo;s declared <code className="inline">edit.view.zoom()</code>, falling back to <code className="inline">channels: [&apos;x&apos;, &apos;y&apos;]</code> and <code className="inline">limit: &apos;declared&apos;</code>.
          </>
        ),
      },
      {
        name: "panBy(dx, dy, options?)",
        type: "(number, number, ViewPanByOptions) → boolean",
        default: "—",
        desc: (
          <>
            Slides the view by <code className="inline">dx</code> and <code className="inline">dy</code> plot pixels, matching the direction of <code className="inline">edit.view.pan()</code>. <code className="inline">options</code> accepts <code className="inline">{'{ channels, limit }'}</code> and inherits from the chart&rsquo;s declared <code className="inline">edit.view.pan()</code> when omitted.
          </>
        ),
      },
      {
        name: "reset(options?)",
        type: "({ channels? }) → boolean",
        default: "—",
        desc: (
          <>
            Restores the moved axes (or only <code className="inline">options.channels</code>) to their declared schema domains in one undo step.
          </>
        ),
      },
      {
        name: "get()",
        type: "() → ViewState",
        default: "—",
        desc: (
          <>
            Returns <code className="inline">{'{ level, levels, domains, zoomed }'}</code>. <code className="inline">level</code> reports the zoom multiple relative to the declared view, <code className="inline">levels</code> and <code className="inline">domains</code> hold cloned per-axis values (<code className="inline">x</code> and <code className="inline">y</code>, or <code className="inline">lon</code> and <code className="inline">lat</code> on a map), and <code className="inline">zoomed</code> reports whether any axis differs from its declared domain.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">zoomBy</code>, <code className="inline">panBy</code> and <code className="inline">reset</code> return <code className="inline">true</code> when any domain changed and <code className="inline">false</code> otherwise. Invalid arguments or calls on a destroyed chart return <code className="inline">false</code> and log a warning.
      </>
    ),
  },
  {
    name: "chart.setDomain(field, domain, options)",
    json: false,
    summary: (
      <>
        Writes a field&rsquo;s domain from outside the chart, such as from a zoom button or a reset control. The write commits as a wheel tick or a pan does: as one undo step that fires <code className="inline">change</code>, and every chart on the dataset redraws.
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
        desc: (
          <>
            The schema field whose domain <code className="inline">setDomain</code> writes. <code className="inline">setDomain</code> writes that one field, with the domain as given.
          </>
        ),
      },
      {
        name: "domain",
        type: "any[] | null",
        default: "—",
        desc: (
          <>
            The new domain, or <code className="inline">null</code> for the domain declared in the schema. On a field declared with no domain, <code className="inline">null</code> removes a domain that an earlier call wrote.
          </>
        ),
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
        <code className="inline">true</code> when <code className="inline">setDomain</code> writes the domain. <code className="inline">false</code>, with a warning, when the table declares no such field or the domain does not fit the field&rsquo;s type: <code className="inline">[min, max]</code> for a numeric or temporal field, a list of distinct values for a categorical one. <code className="inline">false</code>, with no warning, when the domain already matches, or when <code className="inline">null</code> finds no domain to restore or remove.
      </>
    ),
  },
];
