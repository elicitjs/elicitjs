// @ts-check
// vocabulary.js: every factory's option list. Factories validate against these.
// This module imports nothing, so any module can read it without a cycle.
// `allow-lists.test.js` and `check:exports` keep the lists, types and factories
// in agreement. Each kind's universal options are listed once, not per entry.

/** Options every mark accepts. (`constraints` belongs on the spec, not a mark.)
 *  @type {string[]} */
export const MARK_UNIVERSAL_OPTIONS = ['channels', 'id', 'edits', 'table', 'tip', 'clip', 'motion', 'contains'];

/** Top-level constant shorthands every mark desugars into channels
 *  (`fill: 'red'` -> `channels.fill = { value: 'red' }`). `size` and the text
 *  names are read by the marks themselves; `angle` is a rotation in place.
 *  @type {string[]} */
export const MARK_SHORTHANDS = [
    'fill', 'stroke', 'strokeWidth', 'strokeDash', 'opacity', 'fillOpacity', 'strokeOpacity',
    'size', 'symbol', 'text', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily',
    'textAnchor', 'lineAnchor', 'dx', 'dy',
    'angle', 'image', 'src',
];

/** Options every chart element accepts. `field` and `table` name what its edits write.
 *  @type {string[]} */
export const ELEMENT_UNIVERSAL_OPTIONS = ['id', 'edit', 'edits', 'field', 'table'];

/** Options every guide accepts. @type {string[]} */
export const GUIDE_UNIVERSAL_OPTIONS = ['id'];

/** Each mark's options beyond the universal ones and the shorthands. `…X`/`…Y`
 *  variants share their bare mark's entry.
 *  @type {Record<string, string[]>} */
export const MARK_OPTIONS = {
    arc: ['outerRadius', 'innerRadius', 'padAngle', 'arc', 'start', 'end', 'handles', 'handleSize', 'handleColor'],
    area: ['orientation', 'curve', 'handles', 'handleSize', 'handleColor', 'connect', 'gradient'],
    bar: ['orientation', 'handles', 'handleSize', 'handleColor', 'gradient', 'rx'],
    composite: ['parts', 'discreteScale'],
    curve: ['orientation', 'length'],
    dotStack: ['orientation', 'gap', 'ghost', 'label'],
    ellipse: [],
    face: ['ink'],
    geoBasemap: ['geojson', 'stroke', 'strokeWidth', 'fill'],
    geoTile: ['url', 'subdomains', 'tileSize', 'minZoom', 'maxZoom', 'zoomOffset', 'attribution', 'attributionSize', 'opacity'],
    geoPoint: [],
    geoPolygon: ['handles', 'handleSize', 'handleColor', 'showVertices'],
    geoLine: ['curve', 'handles', 'handleSize', 'handleColor', 'connect', 'showVertices', 'closed'],
    geoText: ['format'],
    geoRect: [],
    image: [],
    line: ['orientation', 'curve', 'handles', 'handleSize', 'handleColor', 'connect', 'closed'],
    link: [
        'curve', 'curvature', 'spread', 'arrow', 'arrowSize',
        'inset', 'sourceInset', 'targetInset', 'loopRadius', 'format',
        'labelBackground', 'labelPadding', 'labelRadius', 'labelOpacity',
        'cornerRadius', 'sourceSide', 'targetSide',
        'sourceOffset', 'targetOffset',
        'handles', 'handleSize', 'handleColor',
    ],
    needle: ['length', 'handles', 'handleSize', 'handleColor', 'baseWidth', 'tipWidth'],
    node: ['dy', 'shape', 'format'],
    point: ['shape'],
    shape: ['path'],
    track: ['path', 'join'],
    rect: ['orientation', 'width', 'height', 'rx', 'gradient'],
    rule: ['orientation', 'discreteScale'],
    sticker: ['padding', 'radius', 'maxWidth', 'minWidth', 'minHeight', 'lineHeight', 'format'],
    text: ['orientation', 'format', 'wrap', 'lineHeight'],
    tick: ['orientation', 'inset', 'length'],
    trend: ['anchor', 'probe', 'grip', 'handles', 'handleSize', 'handleColor'],
    trendBand: ['render', 'levels', 'samples', 'seed', 'sigma', 'distribution', 'anchor', 'probe', 'grip', 'handles', 'handleSize', 'handleColor'],
    waffle: ['orientation', 'unit', 'multiple', 'gap', 'shape', 'showEmpty', 'emptyFill'],
};

/** Each chart element's options beyond the universal ones.
 *  @type {Record<string, string[]>} */
export const ELEMENT_OPTIONS = {
    axis: [
        'channel', 'anchor', 'transform', 'ticks', 'tickValues', 'tickFormat', 'tickSize',
        'tickPadding', 'title', 'titleAngle', 'stroke', 'strokeWidth', 'line', 'fill', 'fontSize',
        'fontFamily', 'fontWeight', 'labelAngle', 'titleFill', 'titleFontSize', 'titleFontWeight',
        'titlePadding', 'titleAnchor', 'labelAlign', 'labelOffset', 'offset', 'grid',
        'handleColor', 'handleSize',
    ],
    grid: ['channel', 'ticks', 'tickValues', 'stroke', 'strokeWidth', 'strokeDash', 'opacity', 'zero', 'bandPosition'],
    legend: [
        'channel', 'anchor', 'orient', 'swatchSize', 'gap', 'labelWidth', 'rampLength',
        'rampThickness', 'ticks', 'tickFormat', 'title', 'row', 'stroke', 'fill',
        'fontSize', 'handleColor', 'handleSize',
    ],
    axisRadial: [
        'channel', 'channels', 'radius', 'innerRadius', 'bandWidth', 'ticks', 'tickValues',
        'tickFormat', 'tickSize', 'labelOffset', 'bands', 'title', 'arc', 'orient',
        'start', 'end', 'labelFill', 'stroke', 'strokeWidth', 'fontSize',
    ],
};

/** Each guide's options beyond the universal ones.
 *  @type {Record<string, string[]>} */
export const GUIDE_OPTIONS = {
    rule: ['x', 'y', 'stroke', 'strokeDash', 'strokeWidth', 'opacity', 'label'],
    region: ['x', 'y', 'fill', 'opacity', 'stroke', 'label'],
    image: ['src', 'x', 'y', 'fit', 'position', 'repeat', 'opacity'],
    remaining: ['field', 'total', 'unit', 'format', 'anchor', 'label', 'fill', 'fontSize'],
    proximity: ['target', 'stroke', 'strokeDash', 'strokeWidth', 'opacity'],
    // Survey-instrument guides (widgets/theme.js).
    prompt: ['y'],
    options: ['labelOffset', 'radius', 'control'],
    cellGrid: ['pad'],
    sliderTrack: ['format'],
    quadrants: ['x', 'y'],
    // Pointer-following guides (guides/tip.js, guides/crosshair.js).
    tip: ['mark', 'text', 'anchor', 'dx', 'dy', 'fill', 'stroke', 'fontSize', 'format', 'touch'],
    crosshair: ['x', 'y', 'readout', 'stroke', 'strokeDash', 'fontSize', 'format', 'touch'],
    custom: ['tracksPointer'],
};

/** The options each `ui.*` part reads (ui/). Not spec keywords: the `ui` layer
 *  is attached to a chart and has no JSON form.
 *  @type {Record<string, string[]>} */
export const UI_OPTIONS = {
    contextMenu: ['items'],
    actions: ['on', 'items', 'reach', 'placement'],
    handles: ['on', 'resize', 'rotate', 'move'],
    network: ['ports', 'links', 'menu', 'resize', 'edits'],
};

/** The options `makeEdit` reads on every edit. Others come from `EDIT_OPTIONS` or
 *  a driver's `Driver.options`.
 *  @type {string[]} */
export const EDIT_UNIVERSAL_OPTIONS = [
    'type', 'name', 'gesture', 'channel', 'channels', 'when', 'pick', 'threshold',
    'scope', 'into', 'constrain', 'guide', 'stage', 'advance', 'target',
    'cardinality', 'inverts', 'viewport', 'spans', 'table', 'inline', 'multiline', 'defaults', 'apply',
    'targets', 'cursor', 'grabs',
];

/** Each edit's options beyond `EDIT_UNIVERSAL_OPTIONS`, keyed by its dotted `type`.
 *  A type with no entry is not validated.
 *  @type {Record<string, string[]>} */
export const EDIT_OPTIONS = {
    move: ['mode'],
    moveSpan: [],
    brushSpan: ['edgeInset'],
    brushRect: ['edgeInset', 'resize', 'move'],
    slide: ['axis', 'increase', 'extent', 'mode'],
    resize: [],
    rotate: ['relativeTo', 'pivot', 'fold'],
    cycle: [],
    create: [],
    toggle: [],
    remove: [],
    set: [],
    editText: [],
    rank: [],
    select: ['exclusive', 'toggle', 'multi'],
    custom: [],
    'line.anchor': ['series'],
    'line.newSeries': ['along', 'value', 'samples', 'series'],
    'line.draw': ['along', 'value', 'samples', 'minDist', 'series'],
    'line.sweep': ['mode'],
    'line.removeSeries': ['series'],
    'line.moveSeries': [],
    'axis.scale': ['field', 'mode'],
    'axis.zoom': ['field', 'factor', 'limit', 'minSpan'],
    'axis.pan': ['field', 'limit'],
    'scale.addCategory': ['field', 'mode'],
    'scale.renameCategory': ['field', 'mode'],
    'scale.removeCategory': ['field', 'mode'],
    'legend.category': [],
    'legend.value': [],
    'stack.cut': ['label'],
    'stack.edge': [],
    'stack.merge': [],
    'trend.intercept': ['anchor', 'probe'],
    'trend.slope': ['anchor', 'probe'],
    'trend.interceptSpread': ['anchor', 'probe'],
    'trend.slopeSpread': ['anchor', 'probe'],
    'waffle.fill': [],
    'network.connect': [],
    'network.rewire': [],
    'network.reverse': [],
    'hierarchy.nest': [],
    'geo.move': ['mode'],
    'geo.create': [],
    'geo.draw': ['minDist'],
    'geo.moveSeries': [],
    'geo.brush': ['move', 'edgeInset'],
    'geo.createRect': ['width', 'height', 'edgeInset'],
};

/** Constraints: the options each reads. `field` is one name or an ordered list,
 *  and omitting it means "the column the dispatching edit writes".
 *  @type {Record<string, string[]>} */
export const CONSTRAINT_OPTIONS = {
    clamp: ['min', 'max', 'field'],
    snap: ['step', 'origin', 'field'],
    count: ['max', 'strategy'],
    unique: ['field', 'max', 'strategy'],
    maintainSum: ['total', 'field', 'strategy'],
    ordering: ['field', 'strategy'],
    monotonic: ['field', 'along', 'dir', 'series'],
    spacing: ['field', 'min', 'series'],
    follow: ['field', 'lead'],
    symmetric: ['field', 'about'],
    contain: ['parent', 'child', 'maxDepth', 'maxChildren'],
    custom: [],
};

/** Spatial layout processes (`spec.layout`): what every layout reads, then each one's own.
 *  `where` picks the rows a layout acts on; `table` is ignored by a scoped layout.
 *  @type {string[]} */
export const LAYOUT_UNIVERSAL_OPTIONS = ['table', 'where'];

/** Keyed by type: a scoped layout's type is its dotted path (`network.layered`).
 *  @type {Record<string, string[]>} */
export const LAYOUT_OPTIONS = {
    dodge: ['gap', 'in'],
    row: ['gap', 'in'],
    column: ['gap', 'in'],
    grid: ['columns', 'gap', 'in'],
    pack: ['gap', 'keep', 'in'],
    tidy: ['snap', 'gap', 'in'],
    custom: [],
    'hierarchy.contain': ['padding', 'fit'],
    'network.layered': ['direction', 'gap', 'rankGap', 'place'],
    'network.tree': ['direction', 'gap', 'rankGap', 'place'],
    'network.force': ['length', 'gap', 'place'],
};

/** Looks (`spec.looks`, experimental): what every look reads, then each one's own.
 *  @type {string[]} */
export const LOOK_UNIVERSAL_OPTIONS = ['scope'];

/** @type {Record<string, string[]>} */
export const LOOK_OPTIONS = {
    // Geometry (looks/rough.js).
    rough: ['roughness', 'fill', 'seed'],
    // Shaders (looks/shaders.js).
    sketch: ['amount', 'grain', 'seed'],
    cartoon: ['levels', 'outline', 'ink'],
    halftone: ['size', 'angle'],
    custom: ['uniforms', 'seed'],
};

// ── The JSON spec grammar ────────────────────────────────────────────────────
// What `compile()` (src/json) needs to know about an option beyond its name. A
// factory call `ns.keyword(options)` is written `{ "type": "keyword", ...options }`,
// and the namespace comes from where the descriptor sits.

/** The bare mark behind a keyword (`barX` -> `bar`, `donut` -> `arc`, `polygon` -> `line`), or null.
 *  @param {string} keyword @returns {string | null} */
export function baseMark(keyword) {
    if (MARK_OPTIONS[keyword]) return keyword;
    const alias = /** @type {Record<string, string>} */ ({ path: 'line', polygon: 'line', donut: 'arc' })[keyword];
    if (alias) return alias;
    const bare = keyword.slice(0, -1);
    return /[XY]$/.test(keyword) && MARK_OPTIONS[bare] ? bare : null;
}

/** The bare element behind a keyword (`axisX` -> `axis`, `legendColor` -> `legend`), or null.
 *  @param {string} keyword @returns {string | null} */
export function baseElement(keyword) {
    if (ELEMENT_OPTIONS[keyword]) return keyword;
    if (/^axis[XY]$/.test(keyword)) return 'axis';
    if (/^grid[XY]$/.test(keyword)) return 'grid';
    if (/^legend/.test(keyword)) return 'legend';
    return null;
}

// A function option's parameters, which are the variables an `expr` may read:
//   a list   the parameter names, in order
//   'ctx'    one context object; an `expr` reads its keys as variables
//   'fn'     a registered function only, no `expr`
const ROW = ['datum', 'index', 'data'];
const ROW_IN_TABLE = ['datum', 'index', 'table'];
const TICK = ['value', 'index'];
const VALUE = ['value'];
const TIP = ['datum', 'ctx'];

/** An option key that holds factory results: the namespaces its descriptors are
 *  looked up in, and the signature of a function given in their place.
 *  `marks` and `parts` also take elements, as the engine does.
 *  @type {Record<string, { ns: string[], fn?: string[] | string }>} */
export const SPEC_SLOTS = {
    marks: { ns: ['plot', 'elements'] },
    parts: { ns: ['plot', 'elements'] },
    elements: { ns: ['elements'] },
    guides: { ns: ['guides'] },
    looks: { ns: ['looks'] },
    layout: { ns: ['layout'] },
    constraints: { ns: ['constraints'], fn: 'fn' },
    constrain: { ns: ['constraints'], fn: 'fn' },
    edit: { ns: ['edit'] },
    edits: { ns: ['edit'] },
    when: { ns: ['when'], fn: 'ctx' },
    format: { ns: ['format'], fn: VALUE },
    tickFormat: { ns: ['format'], fn: VALUE },
};

/** Every option that takes a function, by owner. An owner is a keyword's dotted
 *  path (`plot.rect`, `guides.rule`, `edit.stack.cut`), a kind (`mark`, `channel`,
 *  `axis`, `grid`, `legend`, `tip`, `outline`, `widget`) or `spec` for the top level.
 *  A function reference anywhere else is an error.
 *  @type {Record<string, Record<string, string[] | string>>} */
export const SPEC_FUNCTIONS = {
    spec: { lock: ROW_IN_TABLE, context: ROW_IN_TABLE, onChange: 'fn', projection: 'fn' },
    scales: { '*': 'fn' },
    channel: { fn: ROW, scale: 'fn' },
    mark: { ...Object.fromEntries(MARK_SHORTHANDS.map((k) => [k, ROW])), tip: TIP, contains: ROW },
    'plot.rect': { width: ROW, height: ROW },
    'plot.shape': { path: ROW },
    'plot.track': { path: ROW },
    'plot.text': { wrap: ROW },
    'plot.geoTile': { url: ['tile'] },
    tip: { text: TIP },
    contains: { where: ROW },
    axis: { transform: 'ctx', tickSize: TICK, stroke: TICK, fill: TICK, fontWeight: TICK },
    grid: { stroke: TICK, strokeWidth: TICK, strokeDash: TICK },
    legend: { row: ['data', 'state'] },
    outline: { color: ['color', 'node'] },
    'guides.rule': { x: 'ctx', y: 'ctx', stroke: 'ctx', strokeDash: 'ctx', strokeWidth: 'ctx', opacity: 'ctx', label: 'ctx' },
    'guides.region': { x: 'ctx', y: 'ctx', fill: 'ctx', opacity: 'ctx', stroke: 'ctx', label: 'ctx' },
    'guides.image': { src: 'ctx', x: 'ctx', y: 'ctx', opacity: 'ctx' },
    'guides.remaining': {
        field: 'ctx', total: 'ctx', unit: 'ctx', anchor: 'ctx', fill: 'ctx', fontSize: 'ctx',
        label: ['remaining', 'used', 'total'],
    },
    'guides.tip': { text: TIP },
    'guides.custom': { fn: 'ctx' },
    'edit.custom': { fn: 'ctx' },
    'edit.stack.cut': { label: ['n'] },
    'constraints.contain': { parent: ROW, child: ROW },
    'constraints.custom': { fn: 'ctx', guide: 'fn' },
    'layout.hierarchy.contain': { where: ROW },
    'layout.dodge': { where: ROW, in: ROW },
    'layout.tidy': { where: ROW, in: ROW },
    'layout.network.layered': { where: ROW },
    'layout.network.tree': { where: ROW },
    'layout.network.force': { where: ROW },
    'layout.row': { in: ROW, where: ROW },
    'layout.column': { in: ROW, where: ROW },
    'layout.grid': { in: ROW, where: ROW },
    'layout.pack': { in: ROW, where: ROW },
    'layout.custom': { fn: 'ctx', where: ROW },
    widget: { onChange: 'fn' },
};

/** A factory's leading positional parameters, by dotted path. In JSON each is a
 *  key of the descriptor: `edit.custom(fn, options)` <-> `{ "type": "custom", "fn": … }`.
 *  A `when` or `format` member listed here is called; one that is not is the value itself.
 *  @type {Record<string, string[]>} */
export const SPEC_POSITIONAL = {
    'edit.custom': ['fn'],
    'constraints.custom': ['fn'],
    'guides.custom': ['fn'],
    'guides.prompt': ['text'],
    'looks.custom': ['fragment'],
    'layout.custom': ['fn'],
    'when.modifier': ['key'],
    'when.noModifier': ['key'],
    'when.nearWithin': ['threshold'],
    'format.number': ['specifier'],
    'format.percent': ['specifier'],
    'format.si': ['specifier'],
    'format.time': ['specifier'],
    'format.prefix': ['prefix', 'inner'],
    'format.suffix': ['suffix', 'inner'],
};

/** Keys whose value is the author's data, so `compile()` never looks inside:
 *  rows, schemas, GeoJSON, constants and themes.
 *  @type {string[]} */
export const SPEC_OPAQUE = ['data', 'schema', 'defaults', 'geojson', 'domain', 'theme', 'value', 'datum', 'options'];
