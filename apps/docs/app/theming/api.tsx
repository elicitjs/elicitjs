import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "theme (on Elicit)",
    summary: (
      <>
        The style tokens of a chart, passed as <code className="inline">theme</code> on <code className="inline">Elicit</code> or on any widget. Elicit.js deep-merges the partial over the built-in <code className="inline">DEFAULT_THEME</code>, so you name only the tokens you change. The most specific setting applies: a per-datum channel or a mark option overrides <code className="inline">theme.marks[name]</code>, <code className="inline">theme.marks[name]</code> overrides the theme token, and the theme token overrides the renderer default.
      </>
    ),
    signatures: [
      "theme: { extends, ink, accent, muted, handle, handleStroke, background, palette, ramp, diverging,\n         font, title, subtitle, caption, axis, grid, panel, bandPadding, guide, constraint,\n         effects, ghost, widget, ui, marks }",
      'theme: "nyt"   // a named theme — see /theming/themes',
    ],
    options: [
      {
        name: "ink",
        type: "string",
        default: "steelblue",
        desc: <>The primary mark colour. Every mark without a paint channel of its own draws in <code className="inline">ink</code>: bar, point, line, area, rect and the others.</>,
      },
      {
        name: "accent",
        type: "string",
        default: "#2563eb",
        desc: <>The colour of interactive emphasis: draggable handles, a committed survey answer and the handle of an editable axis.</>,
      },
      {
        name: "muted",
        type: "string",
        default: "#9ca3af",
        desc: <>The secondary colour, for a de-emphasised mark or a supporting label. <code className="inline">muted</code> also paints a value outside a closed colour domain.</>,
      },
      {
        name: "handle / handleStroke",
        type: "string",
        default: "#2563eb / #fff",
        desc: <><code className="inline">handle</code> fills a drag grip, and <code className="inline">handleStroke</code> draws the grip&rsquo;s rim. A <code className="inline">line</code> or <code className="inline">area</code> fills its grips with the series&rsquo; own colour and keeps <code className="inline">handleStroke</code> as the rim. A mark&rsquo;s own <code className="inline">handleColor</code> overrides the grip&rsquo;s fill.</>,
      },
      {
        name: "background",
        type: "string | null",
        default: "null",
        desc: <>The chart&rsquo;s backdrop, set as the CSS background of the svg or the canvas, margins included. <code className="inline">null</code> leaves the chart transparent, so the host page shows through. Set <code className="inline">background</code> for a dark chart that paints its own surface, as <code className="inline">themes.dark</code> does.</>,
      },
      {
        name: "palette / ramp / diverging",
        type: "string[]",
        default: "Tableau10 · blues · RdBu",
        desc: <>The default colours for a <code className="inline">fill</code> or <code className="inline">stroke</code> channel that names no range or scheme: <code className="inline">palette</code> for categories, <code className="inline">ramp</code> for a sequential scale and <code className="inline">diverging</code> for a diverging scale.</>,
      },
      {
        name: "font",
        type: "{ family, size, labelSize, titleSize }",
        default: "family: null, size: 10",
        desc: <><code className="inline">family</code> sets the typeface. Elicit.js sets a non-null <code className="inline">family</code> on the root svg, and the canvas renderer draws with it, so every label takes the family. <code className="inline">null</code> draws text in the host page&rsquo;s font. <code className="inline">size</code> sets the base text size. <code className="inline">labelSize</code> sets the size of a guide&rsquo;s label (a rule&rsquo;s label, a tip, a crosshair&rsquo;s readout) when the guide sets no <code className="inline">fontSize</code>. <code className="inline">titleSize</code> sets the size of an axis title when neither the axis nor <code className="inline">axis.titleFontSize</code> sets one. Both default to <code className="inline">null</code>: <code className="inline">labelSize</code> then draws one px above <code className="inline">size</code>, and <code className="inline">titleSize</code> one px above the axis&rsquo;s <code className="inline">fontSize</code>.</>,
      },
      {
        name: "extends",
        type: "theme name",
        default: "—",
        desc: <>Starts the theme from a <a className="underline" href="/theming/themes">named theme</a>, and deep-merges the rest of the object over the named theme. A bare string (<code className="inline">theme: "nyt"</code>) equals <code className="inline">{'{ extends: "nyt" }'}</code>.</>,
      },
      {
        name: "axis",
        type: "{ stroke, strokeWidth, line, tickSize, tickPadding, labelFill, fontSize, fontFamily, fontWeight, labelAngle, labelAlign, labelOffset, titleFill, titleFontSize, titleFontWeight, titlePadding, titleAnchor, handle, discrete, continuous }",
        default: "grey spine, 6px ticks",
        desc: <>The axis chrome. Each token is also an <a className="underline" href="/marks/axes#styling"><code className="inline">axis()</code> option</a> of the same name, and the option overrides the token. <code className="inline">line: false</code> removes the spine, and <code className="inline">tickSize: 0</code> removes the ticks. <code className="inline">discrete</code> and <code className="inline">continuous</code> override any token on axes of that kind: <code className="inline">{'{ continuous: { line: false } }'}</code> removes the spine of the value axis and keeps the spine of the category axis.</>,
      },
      {
        name: "grid",
        type: "{ stroke, strokeWidth, strokeDash, opacity, show, zero, bandPosition }",
        default: "show: \"none\"",
        desc: <>The gridline paint. <code className="inline">show</code> picks which axes get a grid when the chart asks for none: <code className="inline">"none"</code>, <code className="inline">"value"</code> (the axis the value runs along), <code className="inline">"continuous"</code> or <code className="inline">"all"</code>. <code className="inline">zero</code> draws an emphasised line at 0, styled by <code className="inline">{'{ stroke, strokeWidth, strokeDash }'}</code>. <code className="inline">bandPosition</code> places the gridlines of a band axis at that fraction of each band, and <code className="inline">bandPosition: null</code> places the gridlines at the centre of each band.</>,
      },
      {
        name: "panel",
        type: "{ fill, stroke, strokeWidth }",
        default: "none",
        desc: <><code className="inline">fill</code> paints the plot area under the grid, and <code className="inline">stroke</code> draws a frame around the plot area. <code className="inline">background</code> paints the margins as well.</>,
      },
      {
        name: "bandPadding",
        type: "number",
        default: "0.1",
        desc: <>The gap between bars on a band axis, as a fraction of the step. A channel&rsquo;s <code className="inline">scale: {'{ padding }'}</code> overrides <code className="inline">bandPadding</code>.</>,
      },
      {
        name: "guide",
        type: "{ rule, region, legend, bounds, catchment, track, annotate }",
        default: "neutral greys",
        desc: <>The paint of guides. Write a dash pattern as <code className="inline">strokeDash</code>, as in <code className="inline">guide: {'{ rule: { strokeDash: "5 4" } }'}</code>. <code className="inline">legend</code> also takes <code className="inline">swatchSize</code>, <code className="inline">gap</code>, <code className="inline">swatchRadius</code> (half of <code className="inline">swatchSize</code> draws round chips) and <code className="inline">titleFontWeight</code>.</>,
      },
      {
        name: "title / subtitle / caption",
        type: "{ fill, fontSize, fontWeight, fontFamily, fontStyle }",
        default: "fontSize 16 (weight 600) / 12 / 11",
        desc: <>The text style of the spec&rsquo;s <a className="underline" href="#titles"><code className="inline">title</code>, <code className="inline">subtitle</code> and <code className="inline">caption</code></a>. A <code className="inline">null</code> <code className="inline">fill</code>, the default, takes <code className="inline">axis.labelFill</code>.</>,
      },
      {
        name: "constraint",
        type: "{ color }",
        default: "#e4572e",
        desc: <>The colour in which an edit&rsquo;s <a className="underline" href="/guides/edit">guide</a> draws its bounds, catchment and track. A per-edit <code className="inline">guide: {'{ color }'}</code> overrides <code className="inline">constraint.color</code>.</>,
      },
      {
        name: "effects",
        type: "object",
        default: "outlines on hovered, selected and target; grabbed: brightness(0.82)",
        desc: <>The theme&rsquo;s defaults for the <a className="underline" href="/effects">effects</a> layer. The built-in defaults outline a mark in the <code className="inline">hovered</code>, <code className="inline">selected</code> or <code className="inline">target</code> state, and darken a grabbed mark with the filter <code className="inline">brightness(0.82)</code>. A chart&rsquo;s own <code className="inline">effects</code> option overrides these defaults.</>,
      },
      {
        name: "ghost",
        type: "{ opacity, fill, stroke, strokeDash }",
        default: "opacity: 0.45",
        desc: <>The style of a <a className="underline" href="/editing/probe">probe</a> preview. A ghost multiplies its opacity by <code className="inline">opacity</code>, and a non-null <code className="inline">fill</code>, <code className="inline">stroke</code> or <code className="inline">strokeDash</code> replaces the committed paint.</>,
      },
      {
        name: "widget",
        type: "object",
        default: "survey tokens",
        desc: <>The widget tokens. <code className="inline">design</code> names how the <a className="underline" href="/widgets#designs">widgets</a> are drawn, and the other tokens set the colours and sizes that the design reads. <a className="underline" href="/widgets">Widgets</a> lists every token.</>,
      },
      {
        name: "ui",
        type: "{ surface, ink, muted, border, accent, danger, shadow, radius, size, gap, fontSize }",
        default: "white surface, #2563eb accent, 22px buttons",
        desc: <>The colours and sizes of the <a className="underline" href="/ui">UI layer</a>: its menus, icon buttons and grips. <code className="inline">surface</code> fills a menu or a button, <code className="inline">ink</code> draws labels and icons, and <code className="inline">muted</code> draws a heading or an unavailable item. <code className="inline">accent</code> marks hover, focus and the active icon, and <code className="inline">danger</code> marks an action that removes. <code className="inline">radius</code> sets a menu&rsquo;s corner radius, <code className="inline">size</code> sets the side of an icon button, and <code className="inline">gap</code> sets the space between a mark and the controls beside the mark, all in px. Elicit.js hands the tokens to the layer as CSS variables.</>,
      },
      {
        name: "marks",
        type: "Record<mark, style>",
        default: "{}",
        desc: <>Default style overrides for single marks, keyed by mark name, such as <code className="inline">{'{ bar: { fill: "crimson" } }'}</code>. Besides paint, <code className="inline">bar.cornerRadius</code> and <code className="inline">rect.cornerRadius</code> set a corner radius, and <code className="inline">point.size</code> sets a radius.</>,
      },
    ],
  },
  {
    name: "themes",
    summary: (
      <>
        The twenty <a className="underline" href="/theming/themes">named themes</a>: <code className="inline">default</code>, <code className="inline">survey</code>, <code className="inline">surveyBlocks</code>, <code className="inline">surveyLines</code>, <code className="inline">dark</code> and <code className="inline">dd</code>, and fourteen house styles from <a className="underline" href="https://github.com/microsoft/flint-chart">Flint</a>. Each named theme is a partial theme. Pass the object or its name as <code className="inline">theme</code>, or start a theme from one with <code className="inline">extends</code>.
      </>
    ),
    signatures: [
      "themes.default · survey · dark",
      "themes.nyt · economist · bbc · datawrapper",
      "themes.swiss · nature · deStijl",
      "themes.mckinsey · powerbi · powerbiLight",
      "themes.apple · material · pop · cartoon",
    ],
  },
  {
    name: "setTheme(partial)",
    json: false,
    summary: (
      <>
        Sets the application-wide default theme, as a partial or a theme&rsquo;s name. Every chart created after the call starts from that theme, and a chart&rsquo;s own <code className="inline">theme</code> deep-merges over it. Pass <code className="inline">null</code> to restore the built-in theme.
      </>
    ),
    signatures: ["setTheme(themes.survey)", "setTheme('economist')", "setTheme({ ink: '#4f46e5' })", "setTheme(null)"],
  },
];
