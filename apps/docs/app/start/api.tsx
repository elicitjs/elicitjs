import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "Elicit(spec)",
    json: ['spec'],
    summary: (
      <>
        Import with <code className="inline">{'import { Elicit } from "elicitjs"'}</code>. <code className="inline">Elicit</code> builds a dataset and one chart over the dataset from one spec, and returns the <b>chart</b>. Append <code className="inline">chart.dom()</code> to the page. The spec takes the dataset keys and the chart keys below. For several charts over one dataset, call <code className="inline">Elicit.charts</code> for one spec or <code className="inline">Elicit.dataset</code> and <code className="inline">ds.chart</code> programmatically. See <a href="/dataset">Datasets &amp; linked charts</a>.
      </>
    ),
    signatures: [
      "Elicit({ schema, data?, marks, width?, height?, … }) → Chart",
      "parent.append(chart.dom())",
      "Elicit.dataset({ schema, data?, … }).chart({ marks, … })   // the same thing, in two calls",
    ],
    returns: (
      <>
        A <b>Chart</b>, which also carries the dataset&rsquo;s methods. The dataset keeps a deep copy of <code className="inline">data</code>. Marks re-derive from the committed rows on every render.
      </>
    ),
  },
  {
    name: "Dataset keys",
    json: ['spec'],
    summary: (
      <>
        The keys <code className="inline">Elicit.dataset(spec)</code> reads: the part of an <code className="inline">Elicit(spec)</code> spec that describes the data. Every chart over the dataset shares these keys.
      </>
    ),
    signatures: [
      "Elicit.dataset({ schema, data?, constraints?, lock?, context?, onChange? }) → Dataset",
    ],
    options: [
      {
        name: "schema",
        type: "SchemaInput",
        default: "required",
        desc: (
          <>
            Declares each field&rsquo;s data type, <b>domain</b> and default value. Every scale takes its domain from the schema, so marks declare no domain. See <a href="/schema">Data schema</a>.
          </>
        ),
      },
      {
        name: "data",
        type: "Datum[] | Record<string, Datum[]>",
        default: "[]",
        desc: (
          <>
            The seed rows: an array for the primary table, or arrays keyed by table name. Every mark in every chart draws from these rows. Leave <code className="inline">data</code> empty when <code className="inline">create</code> mints rows from the schema.
          </>
        ),
      },
      {
        name: "constraints",
        type: "Constraint[]",
        default: "[]",
        desc: (
          <>
            Rules that check every edit, from every chart, and reject the edit or repair the rows. Declare constraints here and nowhere else. See <a href="/constraints">Constraints</a>.
          </>
        ),
      },
      {
        name: "lock",
        type: "LockSpec",
        default: "—",
        desc: (
          <>
            Rows that no gesture and no <code className="inline">set()</code> can change or delete. See <a href="/editing/existence#seed">Locked rows</a>.
          </>
        ),
      },
      {
        name: "context",
        type: "ContextSpec",
        default: "—",
        desc: (
          <>
            Reference rows. Every mark over the table draws context rows, the lock holds them fixed, and <code className="inline">getData()</code> leaves them out. See <a href="/editing/existence#context">Context rows</a>.
          </>
        ),
      },
      {
        name: "onChange",
        type: "(data) => void",
        default: "—",
        desc: (
          <>
            Called with the committed data once per commit, from whichever chart made the commit. A hover preview commits nothing, so a hover never calls <code className="inline">onChange</code>.
          </>
        ),
      },
    ],
  },
  {
    name: "Chart keys",
    json: ['spec'],
    summary: (
      <>
        The keys <code className="inline">ds.chart(spec)</code> reads: how one chart draws and edits the dataset. Each chart over a dataset takes its own chart keys.
      </>
    ),
    signatures: [
      "ds.chart({ marks, width?, height?, … }) → Chart",
    ],
    options: [
      {
        name: "marks",
        type: "Mark[]",
        default: "[]",
        desc: (
          <>
            The marks, such as <code className="inline">bar(...)</code>, <code className="inline">point(...)</code> and <code className="inline">composite(...)</code>, drawn in array order, so later marks draw on top. Automatic axes draw in a layer behind the marks, and edit guides in a layer in front of them.
          </>
        ),
      },
      {
        name: "elements",
        type: "ChartElement[]",
        default: "[]",
        desc: (
          <>
            Scale elements: <a href="/marks/axes">axis</a>, grid, <a href="/marks/legend">legend</a> and <a href="/marks/axis-radial">axisRadial</a>. Elicit.js draws <code className="inline">elements</code> and <code className="inline">marks</code> as one list. The separate key keeps scale elements apart from data marks in your source.
          </>
        ),
      },
      {
        name: "scales",
        type: "Record<channel, ScaleSpec>",
        default: "derived",
        desc: (
          <>
            Scale specs for the whole chart, keyed by channel (<code className="inline">x</code>, <code className="inline">y</code>, <code className="inline">fill</code>, …). An entry overrides the channel&rsquo;s own <code className="inline">scale</code>. Domains stay on the schema. See <a href="/scales">Scales & channels</a>.
          </>
        ),
      },
      {
        name: "width / height",
        type: "number",
        default: "600 / 400",
        desc: "The chart’s outer size in pixels.",
      },
      {
        name: "margins",
        type: "{top,right,bottom,left}",
        default: "{20,20,30,40}",
        desc: "The space in pixels between the chart’s edge and the plot. The axes draw in the margins.",
      },
      {
        name: "responsive",
        type: "'fixed' | 'scale' | 'reflow' | true",
        default: "'fixed'",
        desc: (
          <>
            The sizing mode. <code className="inline">true</code> selects <code className="inline">&apos;reflow&apos;</code>. See <a href="/sizing">Responsive sizing</a>.
          </>
        ),
      },
      {
        name: "motion",
        type: "false | { duration }",
        default: "{ duration: 220 }",
        desc: (
          <>
            Eases drawing. A hierarchy&apos;s layout, and every mark with <code className="inline">motion: true</code>, moves to its new place over <code className="inline">duration</code> ms. Effects fade over the same duration (see <a href="/effects#motion">Effects</a>). <code className="inline">false</code> draws every change at once. Motion turns off when the reader&apos;s system asks for reduced motion. See <a href="/marks/hierarchy/editing#gestures">Hierarchy</a> and <a href="/widgets#ranking">Ranking</a>.
          </>
        ),
      },
      {
        name: "looks",
        type: "Look[]",
        default: "none",
        desc: (
          <>
            Experimental. Redraws the finished chart in a hand-drawn style or through a shader. See <a href="/looks">Looks</a>.
          </>
        ),
      },
      {
        name: "layout",
        type: "LayoutSpec[]",
        default: "none",
        desc: (
          <>
            Spatial layouts. After an edit, each layout places the marks in pixels and writes the new positions back to the rows. See <a href="/layout">Layout</a>.
          </>
        ),
      },
      {
        name: "clip",
        type: "boolean | { padding }",
        default: "on with edit.view.zoom or edit.view.pan",
        desc: (
          <>
            Clips the marks to the plot rect, so a zoomed mark stops at the axes. <code className="inline">padding</code> grows the rect by that many pixels. See <a href="/editing/axis#clip">Clipping to the plot</a>.
          </>
        ),
      },
      {
        name: "focusOutline",
        type: "boolean",
        default: "true",
        desc: (
          <>
            Highlights the focused SVG mark with the hover outline. Set <code className="inline">false</code> if you supply a focus indicator. Tab and the arrow keys still work. See <a href="/editing/gestures#keyboard">Keyboard nudging</a>.
          </>
        ),
      },
      {
        name: "axes",
        type: "object | false",
        default: "auto",
        desc: (
          <>
            Configures the automatic axis and grid marks. <code className="inline">false</code> removes them.
          </>
        ),
      },
      {
        name: "view",
        type: "{ edits }",
        default: "—",
        desc: (
          <>
            Edits on the view: <code className="inline">edit.view.zoom()</code> and <code className="inline">edit.view.pan()</code>. See <a href="/editing/axis#wheel">Zoom &amp; pan</a>.
          </>
        ),
      },
      {
        name: "guides",
        type: "Guide[]",
        default: "[]",
        desc: "Annotations, redrawn on every render. A guide takes no edit.",
      },
      {
        name: "effects",
        type: "object",
        default: "defaults",
        desc: (
          <>
            Styles for interaction states: <code className="inline">hovered</code>, <code className="inline">selected</code>, <code className="inline">target</code> and <code className="inline">grabbed</code>. See <a href="/effects">Hover &amp; selection effects</a>.
          </>
        ),
      },
      {
        name: "legends",
        type: "boolean | object",
        default: "none",
        desc: (
          <>
            <code className="inline">true</code> draws one legend per non-positional channel bound to a field. An object configures each legend, and <code className="inline">false</code> on a channel removes its legend. Legends default to none, unlike <code className="inline">axes</code>, because a legend reserves layout space. See <a href="/marks/legend">Legend</a>.
          </>
        ),
      },
      {
        name: "title / subtitle / caption",
        type: "string",
        default: "—",
        desc: (
          <>
            Text above the plot (<code className="inline">title</code>, then <code className="inline">subtitle</code>) and below the plot (<code className="inline">caption</code>). Each text reserves layout space, like a legend: the chart keeps its declared size and the plot shrinks. The theme&rsquo;s <code className="inline">title</code>, <code className="inline">subtitle</code> and <code className="inline">caption</code> tokens set the styles. See <a href="/theming#titles">Theming</a>.
          </>
        ),
      },
      {
        name: "theme",
        type: "object | string",
        default: "the app default",
        desc: (
          <>
            This chart&rsquo;s theme, applied over the theme <code className="inline">setTheme()</code> set. A string names a built-in theme. See <a href="/theming">Theming</a>.
          </>
        ),
      },
      {
        name: "projection",
        type: "string | object",
        default: "—",
        desc: (
          <>
            Turns the plane into a map. When <code className="inline">projection</code> is set, the automatic axes default to off. See <a href="/marks/geo">Geo</a>.
          </>
        ),
      },
      {
        name: "stage / stageLabels",
        type: "number / string[]",
        default: "0 / []",
        desc: (
          <>
            The stage a multi-step elicitation starts on, and a caption for each stage. See <a href="/editing/probe#basics">Stages</a>.
          </>
        ),
      },
      {
        name: "overflow",
        type: "'hidden' | 'visible'",
        default: "'hidden'",
        desc: (
          <>
            <code className="inline">&apos;hidden&apos;</code> clips marks to the plot viewport. <code className="inline">&apos;visible&apos;</code> lets a radial or gauge label draw in the margin.
          </>
        ),
      },
      {
        name: "renderer",
        type: "'svg' | 'canvas' | Renderer",
        default: "'svg'",
        desc: (
          <>
            Draws the scene and reports gestures. <code className="inline">&apos;svg&apos;</code> draws SVG, and <code className="inline">&apos;canvas&apos;</code> draws to a canvas. A JSON spec takes the same names. In JavaScript, you can also pass a renderer instance of your own. See <a href="/renderers">Renderers</a>.
          </>
        ),
      },
    ],
  },
  {
    name: "The dataset",
    json: false,
    summary: (
      <>
        What <code className="inline">Elicit.dataset</code> returns. The dataset&rsquo;s methods read and write the data from outside any chart, and every chart over the dataset redraws after a change. A chart carries the same methods: <code className="inline">chart.getData()</code> calls <code className="inline">chart.dataset.getData()</code>.
      </>
    ),
    signatures: [
      "ds.chart(spec) → Chart",
      "ds.getData() → DatasetData",
      "ds.getSchema() → SchemaOutput",
      "ds.setData(data) → void",
      "ds.setDomain(field, domain, { table? }) → boolean",
      "ds.set(field, value, { index?, table? }) → boolean",
      "ds.on(\"change\" | \"select\" | \"hover\", cb) → () => void",
      "ds.undo() · ds.redo() · ds.canUndo() · ds.canRedo()",
      "ds.transaction(run) → void",
      "ds.transaction() → () => void",
      "ds.hover(row) · ds.getHover()",
      "ds.select(i) · selectWhere · toggleSelection · selectAll · clearSelection",
      "ds.getSelection() · ds.getSelectionAll()",
    ],
    options: [
      {
        name: "chart(spec)",
        type: "→ Chart",
        default: "—",
        desc: (
          <>
            Creates a chart over this dataset. Create as many charts as you need. See <a href="/dataset">Datasets &amp; linked charts</a>.
          </>
        ),
      },
      {
        name: "getData()",
        type: "→ DatasetData",
        default: "—",
        desc: (
          <>
            Returns a deep copy of the answer, without context rows. A bare schema, or a single table named <code className="inline">data</code>, returns an array. A network or renamed tables return arrays keyed by table name.
          </>
        ),
      },
      {
        name: "getSchema()",
        type: "→ SchemaOutput",
        default: "—",
        desc: (
          <>
            Returns a deep copy of the schema, with each shorthand field definition expanded into an object. The copy includes any domain an <a href="/editing/axis">editable axis</a> changed. Elicit.js never mutates your <code className="inline">spec.schema</code>.
          </>
        ),
      },
      {
        name: "setData(data)",
        type: "void",
        default: "—",
        desc: (
          <>
            Replaces the rows and redraws every chart. A non-empty selection clears and fires <code className="inline">select</code>. <code className="inline">setData</code> sets trusted seed rows, so the new rows skip the constraints and the <a href="/editing/history">undo history</a> clears.
          </>
        ),
      },
      {
        name: "view",
        type: "ChartView",
        default: "—",
        desc: (
          <>
            Programmatic view controls: <code className="inline">zoomBy(factor, aboutOrOptions?)</code>, <code className="inline">panBy(dx, dy, options?)</code>, <code className="inline">reset(options?)</code> and <code className="inline">get()</code>. Each write commits all affected axes in one undo step and reuses the chart&rsquo;s declared view limits. See <a href="/editing/axis#programmatic-view">Zooming and panning from your own controls</a>.
          </>
        ),
      },
      {
        name: "setDomain(field, domain)",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Sets a field&rsquo;s domain as one undo step, for a zoom button or a reset. <code className="inline">null</code> restores the declared domain. A temporal end may be an ISO string, and <code className="inline">null</code> at one end leaves that side unbounded. An unchanged domain returns <code className="inline">false</code> and adds no undo step. Every chart over the dataset draws the new domain. See <a href="/editing/axis#set-domain">Zoom &amp; pan</a>.
          </>
        ),
      },
      {
        name: "set(field, value, options?)",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Writes one cell from outside any chart, as one undo step. The write runs the dataset&rsquo;s constraints and then the lock. See <a href="/dataset#set">Writing from outside a chart</a>.
          </>
        ),
      },
      {
        name: "on(type, cb)",
        type: "→ unsubscribe",
        default: "—",
        desc: (
          <>
            <code className="inline">change</code> fires once per commit with the new data. <code className="inline">select</code> fires when the <a href="/editing/selection">selection</a> changes, and <code className="inline">hover</code> fires when the <a href="/dataset#hover">linked hover</a> changes. Returns a function that removes the listener.
          </>
        ),
      },
      {
        name: "undo() / redo()",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Reverts or reapplies one <b>gesture</b>, from whichever chart made the gesture. Each returns whether the history moved. See <a href="/editing/history">History &amp; undo</a>.
          </>
        ),
      },
      {
        name: "transaction(run) / transaction()",
        type: "→ void / () => void",
        default: "—",
        desc: (
          <>
            Groups writes into one undo step. Pass a synchronous callback, or call <code className="inline">transaction()</code> and later call the closer it returns. See <a href="/editing/external-controls#transaction">Grouping several writes into one undo step</a>.
          </>
        ),
      },
      {
        name: "hover(row) / getHover()",
        type: "→ boolean / RowRef | null",
        default: "—",
        desc: (
          <>
            Sets and reads the hovered row, which every chart with a linked hover draws. A row of the primary table is its index. A row of another table is <code className="inline">{"{ table, index }"}</code>. <code className="inline">hover(null)</code> clears the hover. See <a href="/dataset#hover">Linked hover</a>.
          </>
        ),
      },
      {
        name: "select(i) / selectWhere / toggleSelection / selectAll / clearSelection",
        type: "→ boolean",
        default: "—",
        desc: (
          <>
            Selects rows by row reference, field value or predicate. <code className="inline">selectWhere</code> selects the first match, and <code className="inline">{"{ all: true }"}</code> selects every match. Every chart draws the selection. See <a href="/editing/selection">Selection</a>.
          </>
        ),
      },
      {
        name: "getSelection() / getSelectionAll()",
        type: "→ RowRef | null / RowRef[]",
        default: "—",
        desc: (
          <>
            <code className="inline">getSelection()</code> returns the first selected row or <code className="inline">null</code>. <code className="inline">getSelectionAll()</code> returns every selected row. A row of the primary table is its index. A row of another table is <code className="inline">{"{ table, index }"}</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        A survey posts <code className="inline">getData()</code> on submit. A live app listens for <code className="inline">change</code> and saves the data after every commit.
      </>
    ),
  },
  {
    name: "The chart",
    json: false,
    summary: (
      <>
        What <code className="inline">Elicit</code> and <code className="inline">ds.chart</code> return: a plain object. <code className="inline">dom()</code> returns the node to append. The chart carries every dataset method above, plus the methods below.
      </>
    ),
    signatures: [
      "chart.dom() → HTMLDivElement",
      "chart.dataset → Dataset",
      "chart.on(\"change\" | \"select\" | \"hover\" | \"stage\" | \"render\" | \"destroy\", cb) → () => void",
      "chart.getStage() · chart.setStage(i) · chart.nextStage() · chart.getStageLabel()",
      "chart.control(name, target?) → EditControl",
      "chart.scene(query?) · chart.hit(point) · chart.scale(channel) · chart.edits(query?)",
      "chart.metrics() · chart.toInner(point) · chart.toClient(point)",
      "chart.theme → Theme",
      "chart.emit(event) → void",
      "chart.destroy() → void",
      "chart.destroyed → boolean",
    ],
    options: [
      {
        name: "dom()",
        type: "→ HTMLDivElement",
        default: "—",
        desc: "Returns the chart’s container element, the same node on every call. Append the node anywhere on the page.",
      },
      {
        name: "dataset",
        type: "Dataset",
        default: "—",
        desc: (
          <>
            The dataset the chart reads and writes. For <code className="inline">Elicit(spec)</code>, the dataset built from the same spec.
          </>
        ),
      },
      {
        name: "on(\"stage\" | \"render\" | \"destroy\", cb)",
        type: "→ unsubscribe",
        default: "—",
        desc: (
          <>
            <code className="inline">stage</code> fires when this chart&rsquo;s <a href="/editing/probe#basics">stage</a> changes. <code className="inline">render</code> fires after every frame the chart draws. <code className="inline">destroy</code> fires once, when <code className="inline">destroy()</code> is called. <code className="inline">change</code>, <code className="inline">select</code> and <code className="inline">hover</code> subscribe to the dataset&rsquo;s events.
          </>
        ),
      },
      {
        name: "getStage() / setStage(i) / nextStage() / getStageLabel()",
        type: "→ number | string | void",
        default: "—",
        desc: (
          <>
            Read and set the stage of a multi-step elicitation from outside the chart. Each chart keeps its own stage. See <a href="/editing/probe#basics">Stages</a>.
          </>
        ),
      },
      {
        name: "control(name, target?)",
        type: "→ EditControl",
        default: "—",
        desc: (
          <>
            Runs the edit named <code className="inline">name</code> on this chart from outside, such as from a slider or a picker. The control takes the same path as a pointer gesture, so constraints, undo and <code className="inline">change</code> all run. <code className="inline">target</code> is a row index (default <code className="inline">0</code>), or <code className="inline">{'{ index, channel, side }'}</code> to name <a href="/editing/external-controls#targets">one handle of a row</a>. See <a href="/editing/external-controls">External controls</a>.
          </>
        ),
      },
      {
        name: "scene() / hit() / scale() / edits()",
        type: "→ views",
        default: "—",
        desc: (
          <>
            Read what the chart draws. <code className="inline">scene()</code> returns the drawn pieces, <code className="inline">hit()</code> the piece at a point, <code className="inline">scale()</code> a channel&rsquo;s scale, and <code className="inline">edits()</code> the edits the marks declare, with whether each can run now. Every returned value is a copy. See <a href="/editing/external-controls#reading">Reading the chart</a>.
          </>
        ),
      },
      {
        name: "metrics() / toInner(point) / toClient(point)",
        type: "→ ChartMetrics / Point",
        default: "—",
        desc: (
          <>
            <code className="inline">metrics()</code> returns the chart&rsquo;s size and margins. <code className="inline">toInner</code> converts viewport pixels (<code className="inline">clientX</code>, <code className="inline">clientY</code>) into plot pixels, and <code className="inline">toClient</code> converts plot pixels back.
          </>
        ),
      },
      {
        name: "theme",
        type: "Theme",
        default: "—",
        desc: (
          <>
            A copy of the chart&rsquo;s resolved theme: the defaults, then <code className="inline">setTheme()</code>, then <code className="inline">spec.theme</code>, each layer over the one before.
          </>
        ),
      },
      {
        name: "emit(event)",
        type: "void",
        default: "—",
        desc: (
          <>
            Low-level: sends a renderer-shaped gesture event, in inner pixels, to the chart. Use <code className="inline">control</code> unless you already hold pixels.
          </>
        ),
      },
      {
        name: "destroy()",
        type: "void",
        default: "—",
        desc: (
          <>
            Detaches the chart from its dataset, stops its observers and releases its renderer. Call <code className="inline">destroy()</code> when you unmount the chart: a chart with <code className="inline">responsive: &apos;reflow&apos;</code> otherwise keeps observing the removed node. Listeners added through <code className="inline">chart.on</code> stop firing. Dataset methods on the destroyed chart still run and still change the other charts.
          </>
        ),
      },
      {
        name: "destroyed",
        type: "boolean",
        default: "false",
        desc: (
          <>
            <code className="inline">true</code> after <code className="inline">destroy()</code> runs. The property has no setter.
          </>
        ),
      },
    ],
  },
];
