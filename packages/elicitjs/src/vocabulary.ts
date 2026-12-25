// vocabulary.ts: every factory's option list. Factories validate against these.
// This module imports only types, so any module can read it without a cycle.
// `allow-lists.test.js` and `check:exports` keep the lists, types and factories
// in agreement. Each kind's universal options are listed once, not per entry.

import type { MoveOptions } from './types.ts';

// Generated from types.ts by gen:source
const POINT_KEYS = ['shape'];
export const POINT_SHAPE = ['circle', 'square'];
const MOVE_KEYS = ['mode'];
export const MOVE_MODE = ['absolute', 'relative'];
const COUNT_KEYS = ['max', 'strategy'];
export const COUNT_STRATEGY = ['replace', 'reject'];
// End generated options

/** Options every mark accepts. (`constraints` belongs on the spec, not a mark.) */
export const MARK_UNIVERSAL_OPTIONS: string[] = ['channels', 'id', 'edits', 'table', 'tip', 'clip', 'motion', 'contains', 'where'];

/**
 * Top-level constant shorthands every mark desugars into channels
 *  (`fill: 'red'` -> `channels.fill = { value: 'red' }`). `size` and the text
 *  names are read by the marks themselves; `angle` is a rotation in place.
 */
export const MARK_SHORTHANDS: string[] = [
    'fill', 'stroke', 'strokeWidth', 'strokeDash', 'opacity', 'fillOpacity', 'strokeOpacity',
    'size', 'symbol', 'text', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily',
    'textAnchor', 'lineAnchor', 'dx', 'dy',
    'angle', 'image', 'src',
];

/** Options every chart element accepts. `field` and `table` name what its edits write. */
export const ELEMENT_UNIVERSAL_OPTIONS: string[] = ['id', 'edit', 'edits', 'field', 'table'];

/** Options every guide accepts. */
export const GUIDE_UNIVERSAL_OPTIONS: string[] = ['id'];

/**
 * Each mark's options beyond the universal ones and the shorthands. `…X`/`…Y`
 *  variants share their bare mark's entry.
 */
export const MARK_OPTIONS: Record<string, string[]> = {
    arc: ['outerRadius', 'innerRadius', 'padAngle', 'arc', 'start', 'end', 'handles', 'handleSize', 'handleColor'],
    area: ['orientation', 'curve', 'handles', 'handleSize', 'handleColor', 'connect', 'gradient'],
    bar: ['orientation', 'handles', 'handleSize', 'handleColor', 'gradient', 'cornerRadius'],
    composite: ['parts', 'discreteScale'],
    curve: ['orientation', 'length'],
    dotStack: ['orientation', 'gap', 'ghost', 'label'],
    ellipse: [],
    face: ['ink'],
    geoBasemap: ['geojson', 'stroke', 'strokeWidth', 'fill'],
    geoTile: ['url', 'subdomains', 'tileSize', 'minZoom', 'maxZoom', 'zoomOffset', 'attribution', 'attributionSize', 'opacity'],
    geoPoint: [],
    geoPolygon: ['handles', 'handleSize', 'handleColor'],
    geoLine: ['handles', 'handleSize', 'handleColor', 'closed'],
    geoText: ['format'],
    geoRect: [],
    image: [],
    line: ['orientation', 'curve', 'handles', 'handleSize', 'handleColor', 'connect', 'closed'],
    link: [
        'curve', 'curvature', 'spread', 'arrow', 'sourceArrow', 'targetArrow', 'arrowSize',
        'inset', 'sourceInset', 'targetInset', 'loopRadius', 'format',
        'labelBackground', 'labelPadding', 'labelRadius', 'labelOpacity',
        'cornerRadius', 'sourceSide', 'targetSide',
        'sourceOffset', 'targetOffset', 'dock', 'gap',
        'handles', 'handleSize', 'handleColor',
    ],
    needle: ['length', 'handleSize', 'baseWidth', 'tipWidth'],
    node: ['shape', 'format'],
    point: POINT_KEYS,
    shape: [],
    track: ['path', 'join'],
    rect: ['orientation', 'width', 'height', 'cornerRadius', 'gradient'],
    rule: ['orientation', 'discreteScale'],
    sticker: ['padding', 'cornerRadius', 'maxWidth', 'minWidth', 'minHeight', 'lineHeight', 'format'],
    text: ['orientation', 'format', 'wrap', 'lineHeight', 'avoidOverlap'],
    tick: ['orientation', 'inset', 'length'],
    trend: ['anchor', 'probe', 'grip', 'handles', 'handleSize', 'handleColor'],
    trendBand: ['render', 'levels', 'samples', 'seed', 'sigma', 'distribution', 'anchor', 'probe', 'grip', 'handles', 'handleSize', 'handleColor'],
    waffle: ['orientation', 'unit', 'multiple', 'gap', 'shape', 'showEmpty', 'emptyFill'],
};

/** Each chart element's options beyond the universal ones. */
export const ELEMENT_OPTIONS: Record<string, string[]> = {
    axis: [
        'channel', 'anchor', 'transform', 'ticks', 'tickValues', 'tickFormat', 'tickSize',
        'tickPadding', 'title', 'titleAngle', 'stroke', 'strokeWidth', 'line', 'fill', 'fontSize',
        'fontFamily', 'fontWeight', 'labelAngle', 'titleFill', 'titleFontSize', 'titleFontWeight',
        'titlePadding', 'titleAnchor', 'labelAlign', 'labelOffset', 'offset', 'grid',
        'handleColor', 'handleSize',
    ],
    grid: ['channel', 'ticks', 'tickValues', 'stroke', 'strokeWidth', 'strokeDash', 'opacity', 'zero', 'bandPosition'],
    legend: [
        'channel', 'anchor', 'orientation', 'swatchSize', 'gap', 'labelWidth', 'rampLength',
        'rampThickness', 'ticks', 'tickValues', 'tickFormat', 'title', 'row', 'stroke', 'fill',
        'fontSize', 'handleColor', 'handleSize',
    ],
    axisRadial: [
        'channel', 'channels', 'outerRadius', 'innerRadius', 'bandWidth', 'ticks', 'tickValues',
        'tickFormat', 'tickSize', 'tickPadding', 'bands', 'title', 'fill', 'stroke',
        'strokeWidth', 'fontSize',
    ],
};

/** Each guide's options beyond the universal ones. */
export const GUIDE_OPTIONS: Record<string, string[]> = {
    rule: ['x', 'y', 'stroke', 'strokeDash', 'strokeWidth', 'opacity', 'label'],
    region: ['x', 'y', 'fill', 'opacity', 'stroke', 'label'],
    image: ['src', 'x', 'y', 'fit', 'position', 'repeat', 'opacity'],
    remaining: ['field', 'total', 'unit', 'format', 'anchor', 'label', 'fill', 'fontSize'],
    proximity: ['mark', 'stroke', 'strokeDash', 'strokeWidth', 'opacity'],
    // Survey-instrument guides (widgets/theme.ts).
    prompt: ['y'],
    options: ['labelOffset', 'size', 'control'],
    cellGrid: ['padding'],
    sliderTrack: ['format'],
    quadrants: ['xTitle', 'yTitle'],
    // Pointer-following guides (guides/tip.ts, guides/crosshair.ts).
    tip: ['mark', 'text', 'anchor', 'dx', 'dy', 'fill', 'stroke', 'fontSize', 'format', 'touch'],
    crosshair: ['x', 'y', 'readout', 'stroke', 'strokeDash', 'fontSize', 'format', 'touch'],
    // An annotation about the chart (guides/annotate.ts); its text is the first argument.
    annotate: ['at', 'side', 'line', 'show', 'yield', 'width', 'fill', 'stroke', 'fontSize'],
    custom: ['tracksPointer'],
};

/** The options every widget reads. `stage` is per widget: `lineCone` owns its stages. */
export const WIDGET_UNIVERSAL_OPTIONS: string[] = ['question', 'onChange', 'width', 'height', 'theme'];

/** Each widget's options beyond the universal ones. The seed is `value`, the range `domain`. */
export const WIDGET_OPTIONS: Record<string, string[]> = {
    likert: ['options', 'value', 'stage'],
    multipleChoice: ['options', 'maxChoices', 'value', 'stage'],
    slider: ['domain', 'step', 'value', 'format', 'stage'],
    matrix: ['questions', 'options', 'value', 'stage'],
    lineCone: ['xTitle', 'yTitle', 'value', 'samples', 'seed', 'render'],
    ranking: ['options', 'stage'],
    allocation: ['options', 'total', 'strategy', 'step', 'labels', 'value', 'stage'],
    probabilityTokens: ['bins', 'maxTokens', 'stage'],
    interval: ['category', 'value', 'domain', 'symmetric', 'stage'],
    histogram: ['bins', 'domain', 'value', 'stage'],
    region: ['domain', 'value', 'stage'],
    thermometer: ['domain', 'step', 'value', 'stage'],
    labeledValue: ['input', 'value', 'domain', 'label', 'stage'],
    kanban: ['columns'],
    dataModel: ['tables', 'relationships'],
    flowchart: ['steps', 'links'],
    conceptMap: ['concepts', 'links'],
    causalMap: ['factors', 'links'],
    decisionTree: ['tree'],
    cardSort: ['cards', 'categories', 'open'],
    whiteboard: ['notes', 'links'],
    stateMachine: ['states', 'transitions', 'initial', 'direction'],
    architecture: ['nodes', 'relationships', 'direction'],
    swimlanes: ['lanes', 'steps', 'links', 'direction'],
    classDiagram: ['classes', 'relations', 'direction'],
    sequence: ['participants', 'messages', 'autonumber', 'showActivations'],
    phases: ['phases', 'tasks', 'links'],
};

/**
 * The options each `ui.*` part reads (ui/). Not spec keywords: the `ui` layer
 *  is attached to a chart and has no JSON form.
 */
export const UI_OPTIONS: Record<string, string[]> = {
    attach: ['motion'],
    contextMenu: ['items'],
    actions: ['on', 'items', 'reach', 'placement'],
    handles: ['on', 'resize', 'rotate', 'move'],
    network: ['ports', 'links', 'menu', 'resize', 'edits'],
    sets: ['table', 'items', 'sets', 'selection', 'reach', 'edits'],
};

/**
 * The options every edit honours: the descriptor fields the engine reads off any
 *  edit. Options only some edits read are in `EDIT_OPTIONS`; a driver's own knobs
 *  are in its `Driver.options`.
 */
export const EDIT_UNIVERSAL_OPTIONS: string[] = [
    'type', 'name', 'gesture', 'channel', 'channels', 'when', 'pick', 'threshold',
    'scope', 'constrain', 'guide', 'stage', 'advance', 'target',
    'cardinality', 'inverts', 'viewport', 'magnifies', 'slot', 'table', 'apply',
    'targets', 'cursor', 'grabs',
];

/**
 * Each edit's options beyond `EDIT_UNIVERSAL_OPTIONS`, keyed by its dotted `type`.
 *  A type with no entry is not validated.
 */
export const EDIT_OPTIONS: Record<string, string[]> = {
    move: MOVE_KEYS,
    moveSpan: [],
    brushSpan: ['edgeInset', 'spans'],
    brushRect: ['edgeInset', 'resize', 'move'],
    slide: ['axis', 'increase', 'extent', 'mode'],
    resize: [],
    rotate: ['relativeTo', 'pivot', 'fold'],
    cycle: [],
    create: ['defaults'],
    duplicate: ['defaults', 'mode'],
    toggle: ['defaults'],
    remove: ['children'],
    set: [],
    editText: ['inline', 'multiline', 'overflow'],
    rank: [],
    select: ['exclusive', 'toggle', 'multi'],
    brushSelect: ['shape', 'multi', 'exclusive', 'clear', 'live'],
    // A custom edit declares whatever capabilities it needs.
    custom: ['defaults', 'into', 'inline', 'multiline', 'spans'],
    'line.anchor': ['into', 'series'],
    'line.newSeries': ['along', 'value', 'samples', 'series'],
    'line.draw': ['along', 'value', 'samples', 'minDist', 'series', 'into', 'defaults'],
    'line.sweep': ['mode'],
    'line.removeSeries': ['series'],
    'line.moveSeries': [],
    'axis.scale': ['field', 'mode'],
    'view.zoom': ['factor', 'limit', 'minSpan', 'min', 'max', 'mode'],
    'view.pan': ['limit'],
    'scale.categories': ['field', 'mode'],
    'legend.category': [],
    'legend.value': [],
    'stack.cut': ['defaults', 'label'],
    'stack.edge': [],
    'stack.merge': [],
    'trend.intercept': ['anchor'],
    'trend.slope': ['anchor'],
    'trend.interceptSpread': ['anchor'],
    'trend.slopeSpread': ['anchor'],
    'waffle.fill': [],
    'network.connect': ['defaults'],
    'network.rewire': [],
    'network.reverse': [],
    'hierarchy.nest': ['defaults'],
    'hierarchy.fold': [],
    'sets.assign': ['defaults'],
    'sets.join': ['defaults'],
    'sets.leave': [],
    'sets.toggle': ['defaults'],
    'sets.union': [],
    'sets.intersect': ['defaults'],
    'sets.difference': ['defaults'],
    'sets.group': ['defaults'],
    'geo.move': ['mode'],
    'geo.create': ['defaults'],
    'geo.draw': ['minDist', 'into', 'defaults'],
    'geo.moveSeries': [],
    'geo.brush': ['resize', 'move', 'edgeInset'],
    'geo.createRect': ['defaults', 'width', 'height', 'edgeInset'],
};

/**
 * What every constraint reads: `table`, the table it is about (a name or a role;
 *  default the primary table).
 */
export const CONSTRAINT_UNIVERSAL_OPTIONS: string[] = ['table'];

/**
 * Constraints: the options each reads beyond `CONSTRAINT_UNIVERSAL_OPTIONS`.
 *  `field` is one name or an ordered list, and omitting it means "the column the
 *  dispatching edit writes".
 */
export const CONSTRAINT_OPTIONS: Record<string, string[]> = {
    clamp: ['min', 'max', 'field'],
    snap: ['step', 'origin', 'field'],
    count: COUNT_KEYS,
    unique: ['field', 'max', 'strategy'],
    maintainSum: ['total', 'field', 'strategy'],
    ordering: ['field', 'strategy'],
    monotonic: ['field', 'along', 'direction', 'series'],
    spacing: ['field', 'min', 'series'],
    follow: ['field', 'lead'],
    symmetric: ['field', 'about'],
    contain: ['parent', 'child', 'maxDepth', 'maxChildren'],
    sets: ['set', 'member', 'maxSets', 'minSets', 'maxMembers', 'minMembers', 'maxDepth', 'disjoint', 'subset'],
    custom: [],
};

/**
 * Spatial layout processes (`spec.layout`): what every layout reads, then each one's own.
 *  `where` picks the rows a layout acts on; `table` is ignored by a scoped layout.
 */
export const LAYOUT_UNIVERSAL_OPTIONS: string[] = ['table', 'where'];

/** Keyed by type: a scoped layout's type is its dotted path (`network.layered`). */
export const LAYOUT_OPTIONS: Record<string, string[]> = {
    dodge: ['gap', 'in'],
    row: ['gap', 'in', 'stretch'],
    column: ['gap', 'in', 'stretch'],
    grid: ['columns', 'gap', 'in'],
    pack: ['gap', 'keep', 'in'],
    tidy: ['snap', 'gap', 'in'],
    custom: [],
    'hierarchy.contain': ['padding', 'fit'],
    'sets.contain': ['padding', 'fit'],
    'sets.arrange': ['gap', 'margin', 'place'],
    'network.layered': ['direction', 'gap', 'rankGap', 'place'],
    'network.readable': ['direction', 'gap', 'rankGap', 'place'],
    'network.flow': ['direction', 'gap', 'rankGap', 'place'],
    'network.untangled': ['direction', 'gap', 'rankGap', 'place'],
    'network.compact': ['direction', 'gap', 'rankGap', 'place'],
    'network.hub': ['gap', 'place'],
    'network.tree': ['direction', 'gap', 'rankGap', 'place'],
    'network.force': ['length', 'gap', 'place'],
};

/** Looks (`spec.looks`, experimental): what every look reads, then each one's own. */
export const LOOK_UNIVERSAL_OPTIONS: string[] = ['scope'];

export const LOOK_OPTIONS: Record<string, string[]> = {
    // Geometry (looks/rough.ts).
    rough: ['roughness', 'fill', 'seed'],
    // Shaders (looks/shaders.ts).
    sketch: ['amount', 'grain', 'seed'],
    cartoon: ['levels', 'outline', 'ink'],
    halftone: ['size', 'angle'],
    custom: ['uniforms', 'seed'],
};

// ── The JSON spec grammar ────────────────────────────────────────────────────
// What `compile()` (src/json) needs to know about an option beyond its name. A
// factory call `ns.keyword(options)` is written `{ "type": "keyword", ...options }`,
// and the namespace comes from where the descriptor sits.

/** The bare mark behind a keyword (`barX` -> `bar`, `donut` -> `arc`, `polygon` -> `line`), or null. */
export function baseMark(keyword: string): string | null {
    if (MARK_OPTIONS[keyword]) return keyword;
    const alias = ({ path: 'line', polygon: 'line', donut: 'arc' } as Record<string, string>)[keyword];
    if (alias) return alias;
    const bare = keyword.slice(0, -1);
    return /[XY]$/.test(keyword) && MARK_OPTIONS[bare] ? bare : null;
}

/** The bare element behind a keyword (`axisX` -> `axis`, `legendColor` -> `legend`), or null. */
export function baseElement(keyword: string): string | null {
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
const LOCK_ARGS = ['datum', 'index', 'table', 'actor'];
const TICK = ['value', 'index'];
const VALUE = ['value'];
const TIP = ['datum', 'ctx'];

/**
 * An option key that holds factory results: the namespaces its descriptors are
 *  looked up in, and the signature of a function given in their place.
 *  `marks` and `parts` also take elements, as the engine does.
 */
export const SPEC_SLOTS: Record<string, { ns: string[], fn?: string[] | string }> = {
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

/**
 * Every option that takes a function, by owner. An owner is a keyword's dotted
 *  path (`plot.rect`, `guides.rule`, `edit.stack.cut`), a kind (`mark`, `channel`,
 *  `axis`, `grid`, `legend`, `tip`, `outline`, `widget`) or `spec` for the top level.
 *  A function reference anywhere else is an error.
 */
export const SPEC_FUNCTIONS: Record<string, Record<string, string[] | string>> = {
    spec: { lock: LOCK_ARGS, context: ROW_IN_TABLE, onChange: 'fn', projection: 'fn' },
    scales: { '*': 'fn' },
    channel: { fn: ROW, scale: 'fn' },
    mark: { ...Object.fromEntries(MARK_SHORTHANDS.map((k) => [k, ROW])), tip: TIP, contains: ROW, where: ROW },
    'plot.rect': { width: ROW, height: ROW, cornerRadius: ROW },
    'plot.bar': { cornerRadius: ROW },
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
    'guides.image': { src: 'ctx', x: 'ctx', y: 'ctx', opacity: 'ctx', fit: 'ctx', position: 'ctx', repeat: 'ctx' },
    'guides.remaining': {
        field: 'ctx', total: 'ctx', unit: 'ctx', anchor: 'ctx', fill: 'ctx', fontSize: 'ctx',
        label: ['remaining', 'used', 'total'],
    },
    'guides.tip': { text: TIP, anchor: 'ctx', dx: 'ctx', dy: 'ctx', fill: 'ctx', stroke: 'ctx', fontSize: 'ctx', touch: 'ctx' },
    'guides.crosshair': { readout: 'ctx', stroke: 'ctx', strokeDash: 'ctx', fontSize: 'ctx', touch: 'ctx' },
    'guides.proximity': { stroke: 'ctx', strokeDash: 'ctx', strokeWidth: 'ctx', opacity: 'ctx' },
    'guides.annotate': { at: 'ctx', fill: 'ctx', stroke: 'ctx' },
    'guides.custom': { fn: 'ctx' },
    'edit.custom': { fn: 'ctx' },
    'edit.stack.cut': { label: ['n'] },
    'constraints.contain': { parent: ROW, child: ROW },
    'constraints.sets': { set: ROW, member: ROW, disjoint: ['setA', 'setB'], subset: ['sub', 'sup'] },
    'constraints.custom': { fn: 'ctx', guide: 'fn' },
    'layout.hierarchy.contain': { where: ROW },
    'layout.sets.contain': { where: ROW },
    'layout.sets.arrange': { where: ROW },
    'layout.dodge': { where: ROW, in: ROW },
    'layout.tidy': { where: ROW, in: ROW },
    'layout.network.layered': { where: ROW },
    'layout.network.readable': { where: ROW },
    'layout.network.flow': { where: ROW },
    'layout.network.untangled': { where: ROW },
    'layout.network.compact': { where: ROW },
    'layout.network.hub': { where: ROW },
    'layout.network.tree': { where: ROW },
    'layout.network.force': { where: ROW },
    'layout.row': { in: ROW, where: ROW },
    'layout.column': { in: ROW, where: ROW },
    'layout.grid': { in: ROW, where: ROW },
    'layout.pack': { in: ROW, where: ROW },
    'layout.custom': { fn: 'ctx', where: ROW },
    widget: { onChange: 'fn' },
};

// Short factory calls use the same options as their JSON descriptors.
export function moveOptions(input: MoveOptions | string | string[] | null | undefined): MoveOptions {
    if (input == null) return {};
    if (typeof input === 'string') return { channel: input };
    return Array.isArray(input) ? { channels: input } : input;
}

export const SPEC_SHORTHANDS: Record<string, (input: any) => any> = {
    'edit.move': moveOptions,
    'edit.geo.move': moveOptions,
    'edit.line.sweep': moveOptions,
};

/**
 * A factory's leading positional parameters, by dotted path. In JSON each is a
 *  key of the descriptor: `edit.custom(fn, options)` <-> `{ "type": "custom", "fn": … }`.
 *  A `when` or `format` member listed here is called; one that is not is the value itself.
 */
export const SPEC_POSITIONAL: Record<string, string[]> = {
    'edit.custom': ['fn'],
    'constraints.custom': ['fn'],
    'guides.custom': ['fn'],
    'guides.prompt': ['text'],
    'guides.annotate': ['text'],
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

/**
 * Keys whose value is the author's data, so `compile()` never looks inside:
 *  rows, schemas, GeoJSON, constants and themes.
 */
export const SPEC_OPAQUE: string[] = ['accessibility', 'data', 'schema', 'defaults', 'geojson', 'domain', 'theme', 'value', 'datum', 'options'];
