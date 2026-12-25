/**
 * Public API typings for `elicitjs`.
 * Shape interfaces live in `./types`; this file declares the callable surface.
 *
 * Every factory's options are typed on a per-factory interface whose runtime twin
 * is `src/vocabulary.ts`; `npm run check:exports` holds the two to each other.
 */
import type {
  AllocationOptions,
  AnchorOptions,
  ArcOptions,
  AreaOptions,
  AxisOptions,
  AxisRadialOptions,
  AxisScaleOptions,
  ViewZoomOptions,
  ViewPanOptions,
  BarOptions,
  BrushRectOptions,
  BrushSelectOptions,
  BrushSpanOptions,
  CellGridGuideOptions,
  ChartElement,
  ClampOptions,
  CompositeOptions,
  Constraint,
  ConstraintContext,
  ConstraintResult,
  ContainConstraintOptions,
  ContainLayoutOptions,
  SetsConstraintOptions,
  SetsContainLayoutOptions,
  SetsArrangeLayoutOptions,
  SetsDropEditOptions,
  SetsLeaveEditOptions,
  SetsToggleEditOptions,
  SetsUnionEditOptions,
  SetsDifferenceEditOptions,
  SetsGroupEditOptions,
  SetsIntersectEditOptions,
  SetsUiOptions,
  ForceLayoutOptions,
  HubLayoutOptions,
  LayeredLayoutOptions,
  SearchLayoutOptions,
  TidyLayoutOptions,
  TreeLayoutOptions,
  CountOptions,
  CreateOptions,
  DuplicateOptions,
  RemoveOptions,
  CrosshairGuideOptions,
  CustomLayoutOptions,
  DodgeLayoutOptions,
  FlowLayoutOptions,
  GridLayoutOptions,
  LayoutContext,
  LayoutSpec,
  PackLayoutOptions,
  QuadrantsGuideOptions,
  TipGuideOptions,
  AnnotateGuideOptions,
  CurveOptions,
  DeepPartial,
  DotStackOptions,
  DrawOptions,
  Edit,
  EditOptions,
  EditTextOptions,
  Chart,
  ChartGroup,
  ChartSpec,
  DataFor,
  SchemaInput,
  Dataset,
  DatasetSpec,
  ElicitSpec,
  MultiChartSpec,
  EllipseOptions,
  FaceOptions,
  GeoBasemapOptions,
  GeoBrushOptions,
  GeoCreateRectOptions,
  GeoDrawOptions,
  GeoLineOptions,
  GeoPointOptions,
  GeoPolygonOptions,
  GeoRectOptions,
  GeoTextOptions,
  GeoTileOptions,
  GridOptions,
  Guide,
  HistogramOptions,
  IntervalOptions,
  LabeledValueOptions,
  KanbanOptions,
  DataModelOptions,
  FlowchartOptions,
  ConceptMapOptions,
  CausalMapOptions,
  DecisionTreeOptions,
  DecisionTreeNode,
  CardSortOptions,
  WhiteboardOptions,
  StateMachineOptions,
  StateMachineState,
  ArchitectureOptions,
  ArchitectureNode,
  SwimlanesOptions,
  ClassDiagramOptions,
  ClassDiagramClass,
  ClassRelationKind,
  SequenceOptions,
  SequenceParticipant,
  SequenceMessageKind,
  PhasesOptions,
  PhaseTask,
  DiagramColor,
  DiagramDirection,
  LegendEditOptions,
  LegendElementOptions,
  LegendColorOptions,
  UiPart,
  UiContext,
  ContextMenuOptions,
  UiAttachOptions,
  ActionsOptions,
  HandlesOptions,
  NetworkOptions,
  LikertOptions,
  LineConeOptions,
  LineOptions,
  LinkOptions,
  Look,
  RoughLookOptions,
  SketchLookOptions,
  CartoonLookOptions,
  HalftoneLookOptions,
  CustomLookOptions,
  MaintainSumOptions,
  Mark,
  HierarchyNestOptions,
  MatrixOptions,
  MonotonicOptions,
  MoveOptions,
  MultipleChoiceOptions,
  NeedleOptions,
  NetworkConnectOptions,
  NetworkEndpointOptions,
  NewSeriesOptions,
  NodeOptions,
  OptionsGuideOptions,
  OrderingOptions,
  FollowOptions,
  SymmetricOptions,
  PointOptions,
  ShapeOptions,
  TrackOptions,
  ImageOptions,
  ImageGuideOptions,
  ProbabilityTokensOptions,
  PromptGuideOptions,
  ProximityGuideOptions,
  RankingOptions,
  RectOptions,
  RemoveSeriesOptions,
  RegionGuideOptions,
  RegionWidgetOptions,
  RemainingGuideOptions,
  Renderer,
  RotateOptions,
  RuleGuideOptions,
  RuleOptions,
  ScaleCategoriesOptions,
  SelectEditOptions,
  SliderOptions,
  SliderTrackGuideOptions,
  SlideOptions,
  SnapOptions,
  SpacingOptions,
  StackCutOptions,
  StickerOptions,
  TextOptions,
  Theme,
  ThemeName,
  ThemeSpec,
  ThermometerOptions,
  TickOptions,
  ToggleOptions,
  TrendBandOptions,
  TrendEditOptions,
  TrendOptions,
  UniqueOptions,
  WaffleOptions,
} from './types.ts';

export type * from './types.ts';

/** A dataset and one chart over it: `Elicit.dataset(spec).chart(spec)` in one call. */
export declare function Elicit<S extends SchemaInput>(spec: ElicitSpec & { schema: S }): Chart<DataFor<S>>;
export declare namespace Elicit {
  /** A dataset that any number of charts read and write: `ds.chart(spec)`. */
  function dataset<S extends SchemaInput>(spec: DatasetSpec & { schema: S }): Dataset<DataFor<S>>;
  /**
   * Build one or more linked charts over a shared dataset from a single spec.
   * Accepts a multi-chart spec (`{ schema, data, charts: [...] }`) or any
   * single-chart / widget spec, always returning `{ dataset, charts, destroy }`.
   */
  function charts<S extends SchemaInput>(spec: (MultiChartSpec | ElicitSpec) & { schema: S }): ChartGroup<DataFor<S>>;
  function charts(spec: MultiChartSpec | ElicitSpec): ChartGroup;
}

/**
 * MARKS — features that view DATA (`views: 'data'`): one node per row, channels
 * name columns, and a channel carrying an `edit` writes that column back.
 *
 * Closed on purpose (no index signature): these names are the grammar's mark
 * vocabulary, so an unknown one should be an error, not `any`.
 *
 * Every name here is a KEYWORD. The `…X` / `…Y` pairs are the bare mark with its
 * `orientation` pinned — `barY(o) === bar({ ...o, orientation: 'vertical' })` —
 * and a JSON spec may name either. `path` is `line({ connect: 'sequence' })`;
 * `donut` is `arc` with an inner radius; `face`, `node` and `sticker` are
 * `composite`s of ordinary marks. There is no `pie`: a full pie IS `arc()`.
 */
export declare const plot: {
  // Rectangular / interval
  bar(options?: BarOptions): Mark;
  barX(options?: BarOptions): Mark;
  barY(options?: BarOptions): Mark;
  rect(options?: RectOptions): Mark;
  rectX(options?: RectOptions): Mark;
  rectY(options?: RectOptions): Mark;
  tick(options?: TickOptions): Mark;
  tickX(options?: TickOptions): Mark;
  tickY(options?: TickOptions): Mark;
  rule(options?: RuleOptions): Mark;
  ruleX(options?: RuleOptions): Mark;
  ruleY(options?: RuleOptions): Mark;
  waffle(options?: WaffleOptions): Mark;
  waffleX(options?: WaffleOptions): Mark;
  waffleY(options?: WaffleOptions): Mark;
  // Point / token
  point(options?: PointOptions): Mark;
  ellipse(options?: EllipseOptions): Mark;
  /** One path per row: a pictogram, a d3 symbol, any SVG path, with every x/y mark's behaviour. */
  shape(options?: ShapeOptions): Mark;
  /** A value drawn as a length along a route: the `length` channel is the fraction of `path` drawn. */
  track(options?: TrackOptions): Mark;
  /** One picture per row at (x, y), from the `src` channel, like an <img>. */
  image(options?: ImageOptions): Mark;
  dotStack(options?: DotStackOptions): Mark;
  dotStackX(options?: DotStackOptions): Mark;
  dotStackY(options?: DotStackOptions): Mark;
  // Connected sequences. `line` reads a value against a domain axis; `path`
  // connects points in creation order with both axes free.
  line(options?: LineOptions): Mark;
  lineX(options?: LineOptions): Mark;
  lineY(options?: LineOptions): Mark;
  path(options?: LineOptions): Mark;
  polygon(options?: LineOptions): Mark;
  area(options?: AreaOptions): Mark;
  areaX(options?: AreaOptions): Mark;
  areaY(options?: AreaOptions): Mark;
  curve(options?: CurveOptions): Mark;
  curveX(options?: CurveOptions): Mark;
  curveY(options?: CurveOptions): Mark;
  // Angular
  arc(options?: ArcOptions): Mark;
  donut(options?: ArcOptions): Mark;
  needle(options?: NeedleOptions): Mark;
  // Text
  text(options?: TextOptions): Mark;
  textX(options?: TextOptions): Mark;
  textY(options?: TextOptions): Mark;
  // Parametric — channels are PARAMETERS of a curve, not columns of free rows.
  trend(options?: TrendOptions): Mark;
  trendBand(options?: TrendBandOptions): Mark;
  // Glyphs — a composite desugars into its parts, so these return the PARTS.
  composite(options?: CompositeOptions): Mark[];
  face(options?: FaceOptions): Mark[];
  node(options?: NodeOptions): Mark[];
  sticker(options?: StickerOptions): Mark[];
  // Network — the one mark whose geometry comes from a JOIN.
  link(options?: LinkOptions): Mark;
  // Geographic — placed through the chart's `projection`.
  geoBasemap(options?: GeoBasemapOptions): Mark;
  geoTile(options?: GeoTileOptions): Mark;
  geoPoint(options?: GeoPointOptions): Mark;
  geoPolygon(options?: GeoPolygonOptions): Mark;
  geoLine(options?: GeoLineOptions): Mark;
  geoText(options?: GeoTextOptions): Mark;
  geoRect(options?: GeoRectOptions): Mark;
};

/**
 * CHART ELEMENTS — features that view a SCALE (`views: 'scale'`): they draw
 * chrome for a scale rather than rows, take a singular `channel` instead of a
 * `channels` map, and their edits reshape the schema's DOMAIN.
 */
export declare const elements: {
  axis(options?: AxisOptions): ChartElement;
  axisX(options?: AxisOptions): ChartElement;
  axisY(options?: AxisOptions): ChartElement;
  axisRadial(options?: AxisRadialOptions): ChartElement;
  grid(options?: GridOptions): ChartElement;
  gridX(options?: GridOptions): ChartElement;
  gridY(options?: GridOptions): ChartElement;
  legend(options?: LegendElementOptions): ChartElement;
  legendColor(options?: LegendColorOptions): ChartElement;
  legendSize(options?: LegendElementOptions): ChartElement;
  legendSymbol(options?: LegendElementOptions): ChartElement;
};

/**
 * EDITS — a gesture -> data, through the same scale the channel encodes with.
 *
 * Universal edits work on any mark carrying the channels they govern. The scoped
 * namespaces name what their edits are ABOUT; the JS path is also the JSON
 * keyword and the descriptor's `type` (`edit.line.draw()` <-> `{ "type": "line.draw" }`).
 *
 * NAMESPACE and `scope` are separate: the namespace is the subject, `scope` names
 * a mark capability the engine checks. `edit.network.connect` is in the `network`
 * namespace but carries no scope, because it goes on an ordinary node mark.
 */
export declare const edit: {
  // ── position ──────────────────────────────────────────────────────────────
  move(options?: MoveOptions): Edit;
  /** Name one channel or several. Equivalent to { channel } or { channels }. */
  move(channels: string | string[]): Edit;
  moveSpan(options?: EditOptions): Edit;
  brushSpan(options?: BrushSpanOptions): Edit;
  brushRect(options?: BrushRectOptions): Edit;
  // ── magnitude / angle / discrete step ────────────────────────────────────
  slide(options?: SlideOptions): Edit;
  resize(options?: EditOptions): Edit;
  rotate(options?: RotateOptions): Edit;
  cycle(options?: EditOptions): Edit;
  // ── existence ─────────────────────────────────────────────────────────────
  create(options?: CreateOptions): Edit;
  duplicate(options?: DuplicateOptions): Edit;
  toggle(options?: ToggleOptions): Edit;
  remove(options?: RemoveOptions): Edit;
  // ── value ─────────────────────────────────────────────────────────────────
  set(options?: EditOptions): Edit;
  editText(options?: EditTextOptions): Edit;
  rank(options?: EditOptions): Edit;
  // ── chart state (writes no data row) ─────────────────────────────────────
  select(options?: SelectEditOptions): Edit;
  brushSelect(options?: BrushSelectOptions): Edit;
  // ── escape hatch: the one factory whose options are an open bag, for the
  //    knobs a custom driver (registerDriver) reads off the descriptor ───────
  custom(fn: Edit['apply'], options?: EditOptions & Record<string, unknown>): Edit;

  /** Arbitration predicates for an edit's `when`. */
  when: {
    plain(ctx: import('./types.ts').EditContext): boolean;
    shift(ctx: import('./types.ts').EditContext): boolean;
    noShift(ctx: import('./types.ts').EditContext): boolean;
    alt(ctx: import('./types.ts').EditContext): boolean;
    noAlt(ctx: import('./types.ts').EditContext): boolean;
    modifier(key: string): (ctx: import('./types.ts').EditContext) => boolean;
    noModifier(key: string): (ctx: import('./types.ts').EditContext) => boolean;
    near(ctx: import('./types.ts').EditContext): boolean;
    far(ctx: import('./types.ts').EditContext): boolean;
    nearWithin(threshold: number): (ctx: import('./types.ts').EditContext) => boolean;
  };

  /** Needs SERIES grouping (`scope: 'line'`). */
  line: {
    anchor(options?: AnchorOptions): Edit;
    newSeries(options?: NewSeriesOptions): Edit;
    draw(options?: DrawOptions): Edit;
    sweep(options?: MoveOptions): Edit;
    removeSeries(options?: RemoveSeriesOptions): Edit;
    moveSeries(options?: EditOptions): Edit;
  };
  /**
   * Reshapes the DOMAIN of the scale a chart element draws (the schema), not the
   * dataset. Works on any element that draws one — an axis or a legend.
   */
  scale: {
    /** Returns three edits of type 'scale.categories', told apart by `action`
     *  ('add' | 'rename' | 'remove'). Spread it. */
    categories(options?: ScaleCategoriesOptions): Edit[];
  };
  /** Axis-only: drags a positional RANGE, which only an axis has. */
  axis: {
    scale(options?: AxisScaleOptions): Edit;
  };
  /** The chart's view, declared under `spec.view`: the x and y domains as a window. */
  view: {
    /** The wheel narrows or widens the view about the value under the pointer. */
    zoom(options?: ViewZoomOptions): Edit;
    /** Drag the plot to slide the view along. Composes with zoom. */
    pan(options?: ViewPanOptions): Edit;
  };
  /** Turns a legend into an input; reads geometry only a legend stamps. */
  legend: {
    category(options?: LegendEditOptions): Edit;
    value(options?: EditOptions): Edit;
  };
  /** A whole divided among rows: `cut` splits, `edge` moves value across a
   *  boundary, `merge` fuses — each preserving the total by construction. */
  stack: {
    cut(options?: StackCutOptions): Edit;
    edge(options?: EditOptions): Edit;
    merge(options?: EditOptions): Edit;
  };
  /** A parametric line is edited by its PARAMETERS. */
  trend: {
    intercept(options?: TrendEditOptions): Edit;
    slope(options?: TrendEditOptions): Edit;
    interceptSpread(options?: TrendEditOptions): Edit;
    slopeSpread(options?: TrendEditOptions): Edit;
  };
  waffle: {
    fill(options?: EditOptions): Edit;
  };
  /** The gestures that build a network's TOPOLOGY. Creating and deleting a node
   *  are plain `create`/`remove`. */
  network: {
    connect(options?: NetworkConnectOptions): Edit;
    rewire(options?: EditOptions): Edit;
    reverse(options?: NetworkEndpointOptions): Edit;
  };
  /** The gestures that build a hierarchy's CONTAINMENT. Moving a container is the
   *  plain `move` (its contents are carried), and a node is made and deleted by
   *  plain `create`/`remove`. `fold` folds a node that holds others, or opens it:
   *  it writes the column behind the node mark's `fold` channel. */
  hierarchy: {
    nest(options?: HierarchyNestOptions): Edit;
    fold(options?: EditOptions): Edit;
  };
  /** The gestures that build overlapping set memberships (`sets: true`).
   *  Arbitrate drag modes with `when` (`plain` -> assign, `shift` -> join, `alt` -> leave). */
  sets: {
    assign(options?: SetsDropEditOptions): Edit;
    join(options?: SetsDropEditOptions): Edit;
    leave(options?: SetsLeaveEditOptions): Edit;
    toggle(options?: SetsToggleEditOptions): Edit;
    union(options?: SetsUnionEditOptions): Edit;
    intersect(options?: SetsIntersectEditOptions): Edit;
    difference(options?: SetsDifferenceEditOptions): Edit;
    group(options?: SetsGroupEditOptions): Edit;
  };
  /** Map edits: the universal edits with `lon`/`lat` (or a box's
   *  `west`/`east`/`south`/`north`) named for them, inverted through the chart's
   *  `projection`. A vertex of a geoLine is a row: `move` drags it, `remove` drops it. */
  geo: {
    move(options?: MoveOptions): Edit;
    create(options?: CreateOptions): Edit;
    draw(options?: GeoDrawOptions): Edit;
    moveSeries(options?: EditOptions): Edit;
    brush(options?: GeoBrushOptions): Edit;
    createRect(options?: GeoCreateRectOptions): Edit;
  };
};

/**
 * CONSTRAINTS — pure data invariants over the elicited dataset. They gate and
 * REPAIR every edit, whichever mark fired it. Each returns a descriptor
 * `{ type, field?, options, apply }` (see `ConstraintSpec`); a `field` left out
 * means "the column the dispatching edit writes".
 */
export declare const constraints: {
  /** The extension point: author a rule against a data-only context. One word for
   *  "author your own X" in every grammar namespace — cf. `edit.custom`,
   *  `guides.custom`. */
  custom(
    fn: (ctx: ConstraintContext) => ConstraintResult,
    meta?: { type?: string; field?: string | string[]; options?: Record<string, unknown>; table?: string; guide?: (ctx: any) => any[] },
  ): Constraint;
  clamp(options?: ClampOptions): Constraint;
  maintainSum(options?: MaintainSumOptions): Constraint;
  count(options?: CountOptions): Constraint;
  unique(options?: UniqueOptions): Constraint;
  snap(options?: SnapOptions): Constraint;
  ordering(options?: OrderingOptions): Constraint;
  /** Columns that move with a lead column by the same delta (a range with its mean). */
  follow(options?: FollowOptions): Constraint;
  /** A pair mirrored about a centre column when one end moves. */
  symmetric(options?: SymmetricOptions): Constraint;
  monotonic(options?: MonotonicOptions): Constraint;
  spacing(options?: SpacingOptions): Constraint;
  /** Hierarchy nesting rules: who may contain whom, maxDepth and maxChildren. */
  contain(options?: ContainConstraintOptions): Constraint;
  /** Set membership rules: set/member predicates, cardinality bounds, disjoint and subset rules. */
  sets(options?: SetsConstraintOptions): Constraint;
};

/**
 * LAYOUT — chart-level spatial settling processes (`spec.layout`). Each reads
 * rendered mark boxes (`nodeBox`, glyph extents) and writes settled positions
 * and sizes back into the dataset through the channels' scales on commit/release,
 * with live drag previews and `motion` easing. The root layouts work on any table;
 * `network.*` and `hierarchy.*` need that structure and work on its nodes.
 */
export declare const layout: {
  /** Layouts that place a network's nodes by its links. */
  network: {
    /** Ranks for flowcharts and causal maps: links run one way, crossings cut. */
    layered(options?: LayeredLayoutOptions): LayoutSpec;
    /** Draws `flow`, `untangled`, `compact` and `hub`, and keeps the easiest to read. Four searches. */
    readable(options?: SearchLayoutOptions): LayoutSpec;
    /** Every link runs one way, with few crossings. Found by search, slower than `layered`. */
    flow(options?: SearchLayoutOptions): LayoutSpec;
    /** The fewest crossings, whichever way the links run. Found by search. */
    untangled(options?: SearchLayoutOptions): LayoutSpec;
    /** The smallest drawing. Found by search. */
    compact(options?: SearchLayoutOptions): LayoutSpec;
    /** The node with the most links in the middle, its neighbours round it. Found by search. */
    hub(options?: HubLayoutOptions): LayoutSpec;
    /** A tidy tree for trees and mind maps, or rings with `direction: 'radial'`. */
    tree(options?: TreeLayoutOptions): LayoutSpec;
    /** A spread for concept maps: linked nodes `length` px apart (stress majorization). */
    force(options?: ForceLayoutOptions): LayoutSpec;
  };
  /** Layouts that need a hierarchy. */
  hierarchy: {
    /** Container enclosure geometry: inner `padding`, optional auto-fit (`fit`), walls and carry. */
    contain(options?: ContainLayoutOptions): LayoutSpec;
  };
  /** Layouts that need a sets table (`sets: true`). */
  sets: {
    /** Container enclosure geometry for sets: inner `padding`, auto-fit (`fit`, default true), walls and carry. */
    contain(options?: SetsContainLayoutOptions): LayoutSpec;
    /** Auto-layout for sets: clusters co-members, clears non-members from boxes/circles, and dodges items. */
    arrange(options?: SetsArrangeLayoutOptions): LayoutSpec;
  };
  /** Line a hand layout up into rows and columns, moving rows as little as it can. */
  tidy(options?: TidyLayoutOptions): LayoutSpec;
  /** Push overlapping rows apart by `gap` px. */
  dodge(options?: DodgeLayoutOptions): LayoutSpec;
  /** Line items up left to right, wrapping when a fixed width limits them. */
  row(options?: FlowLayoutOptions): LayoutSpec;
  /** Stack items top to bottom, wrapping when a fixed height limits them. */
  column(options?: FlowLayoutOptions): LayoutSpec;
  /** Place items in equal cells, `columns` to a row. */
  grid(options?: GridLayoutOptions): LayoutSpec;
  /** Draw items together where they are, touching at `gap` px (`keep`: 'distance' | 'angle'). */
  pack(options?: PackLayoutOptions): LayoutSpec;
  /** Author your own spatial settling process against `LayoutContext`. */
  custom(fn: (ctx: LayoutContext) => void, options?: CustomLayoutOptions): LayoutSpec;
};

/**
 * GUIDES — features that view chart STATE (`views: 'state'`). They draw the rule
 * and the state (a target line, a catchment, what is left to allocate), are
 * derived from the live chart rather than from a row, and write nothing.
 */
export declare const guides: {
  /** A reference line at a value, positioned through the scales. */
  rule(options?: RuleGuideOptions): Guide;
  /** A shaded band between two values — an acceptable range, a target zone. */
  region(options?: RegionGuideOptions): Guide;
  /** A picture behind the marks: the whole plot, or a box placed in data space. */
  image(options?: ImageGuideOptions): Guide;
  /** What is left to allocate under a rule. Reads its target from a
   *  `maintainSum` constraint when you don't pass one, so the number the reader
   *  is held to and the number they are shown cannot drift. */
  remaining(options?: RemainingGuideOptions): Guide;
  /** The catchment of a proximity pick — how far it reaches to find a mark. */
  proximity(options?: ProximityGuideOptions): Guide;
  /** The escape hatch: arbitrary read-only nodes from the live context. Named to
   *  match `edit.custom` / `constraints.custom`. */
  custom(fn: (ctx: any) => import('./types.ts').FeatureNode[], options?: { tracksPointer?: boolean }): Guide;
  /** A question prompt above an instrument. */
  prompt(text: string, options?: PromptGuideOptions): Guide;
  /** A choice's options, one per category, drawn in the theme's design (rings by default). */
  options(options?: OptionsGuideOptions): Guide;
  /** A matrix instrument's cell grid. */
  cellGrid(options?: CellGridGuideOptions): Guide;
  /** A slider's track. */
  sliderTrack(options?: SliderTrackGuideOptions): Guide;
  /** The quadrant frame of a correlation plot (axes through the centre, high/low labels). */
  quadrants(labels?: QuadrantsGuideOptions): Guide;
  /** The row under the pointer, drawn as a box of its values. */
  tip(options?: TipGuideOptions): Guide;
  /** Rules that follow the pointer, with the axis value read out at the plot edge. */
  crosshair(options?: CrosshairGuideOptions): Guide;
  /** A short annotation about the chart (what to do, or what a piece means), beside the plot or inside it, with a line to what it is about. */
  annotate(text: string, options?: AnnotateGuideOptions): Guide;
};

/**
 * UI — menus, icons and handles laid over a chart after it is made. Not a grammar
 * namespace: nothing here goes in a spec, and none of it has a JSON form. A part
 * drives the chart through external control, so each action needs a NAMED edit
 * in the spec, except a value in an existing cell (a category, a width), which
 * `chart.set` writes when no edit is declared for it.
 */
export declare const ui: {
  /** Lay parts over a chart. Torn down by `detach()` or by `chart.destroy()`. */
  attach(chart: Chart, parts: UiPart | (UiPart | UiPart[])[], options?: UiAttachOptions): { detach(): void };
  /** A part of your own. */
  custom(mount: (ctx: UiContext) => void | (() => void)): UiPart;
  /** A menu on right-click, over a mark or over empty space. */
  contextMenu(options?: ContextMenuOptions): UiPart;
  /** Icon buttons beside the drawn piece the pointer is near. */
  actions(options?: ActionsOptions): UiPart;
  /** Handles on a mark's box: grips that resize it. */
  handles(options?: HandlesOptions): UiPart;
  /** The preset for a node-link chart: port icons, link icons, a menu, resize grips. */
  network(options?: NetworkOptions): UiPart;
  /** The preset for a sets chart: item membership chips, set Union/Intersect/Difference/Dissolve controls, and multi-select batch bar. */
  sets(options?: SetsUiOptions): UiPart;
};

/**
 * WIDGETS — named survey instruments. Each is a pure recipe over the core API and
 * returns a whole `ElicitSpec`; in JSON it sits under `widget`. How they are drawn
 * is the design `theme.widget.design` names: `'ring'` (the default), `'box'`
 * (`theme: 'survey'`), `'block'` (`'surveyBlocks'`), `'line'` (`'surveyLines'`),
 * or one registered with `authoring.registerDesign`.
 */
export declare const widgets: {
  likert(options?: LikertOptions): ElicitSpec;
  multipleChoice(options?: MultipleChoiceOptions): ElicitSpec;
  slider(options?: SliderOptions): ElicitSpec;
  matrix(options?: MatrixOptions): ElicitSpec;
  lineCone(options?: LineConeOptions): ElicitSpec;
  ranking(options?: RankingOptions): ElicitSpec;
  allocation(options?: AllocationOptions): ElicitSpec;
  probabilityTokens(options?: ProbabilityTokensOptions): ElicitSpec;
  interval(options?: IntervalOptions): ElicitSpec;
  histogram(options?: HistogramOptions): ElicitSpec;
  region(options?: RegionWidgetOptions): ElicitSpec;
  thermometer(options?: ThermometerOptions): ElicitSpec;
  labeledValue(options?: LabeledValueOptions): ElicitSpec;
  /** Columns of cards. `kanban.ui(chart)` adds a card, a column and a bin. */
  kanban: WidgetWithUi<KanbanOptions>;
  /** Tables of fields and the relationships between them. `dataModel.ui(chart)` adds fields, tables and a menu for each end. */
  dataModel: WidgetWithUi<DataModelOptions>;
  /** Steps, decisions and links. `flowchart.ui(chart)` adds linked steps and a menu. */
  flowchart: WidgetWithUi<FlowchartOptions>;
  /** Concepts joined by labelled links. `conceptMap.ui(chart)` adds linked concepts and a menu. */
  conceptMap: WidgetWithUi<ConceptMapOptions>;
  /** Factors joined by + and - links. `causalMap.ui(chart)` adds linked factors and a menu for each sign. */
  causalMap: WidgetWithUi<CausalMapOptions>;
  /** Decisions, chances and outcomes as a tree. `decisionTree.ui(chart)` adds branches and a menu. */
  decisionTree: WidgetWithUi<DecisionTreeOptions>;
  /** Cards to sort into categories. `cardSort.ui(chart)` adds and removes categories. */
  cardSort: WidgetWithUi<CardSortOptions>;
  /** Coloured notes, boxes and text, joined by links. `whiteboard.ui(chart)` adds a toolbar and a menu. */
  whiteboard: WidgetWithUi<WhiteboardOptions>;
  /** States, composite states and the transitions between them. `stateMachine.ui(chart)` adds linked states and a menu. */
  stateMachine: WidgetWithUi<StateMachineOptions>;
  /** People, systems, containers, databases and queues in boundaries (C4). `architecture.ui(chart)` adds linked elements and a menu for kind and colour. */
  architecture: WidgetWithUi<ArchitectureOptions>;
  /** Steps in the lanes of the teams that do them, and the flows between. `swimlanes.ui(chart)` adds linked steps and a menu. */
  swimlanes: WidgetWithUi<SwimlanesOptions>;
  /** UML classes and the relations between them. `classDiagram.ui(chart)` adds classes and a menu for stereotypes, kinds and multiplicities. */
  classDiagram: WidgetWithUi<ClassDiagramOptions>;
  /** Participants side by side and the messages between them, in order. `sequence.ui(chart)` adds messages and participants and a menu for kinds. */
  sequence: WidgetWithUi<SequenceOptions>;
  /** A plan of action across discrete phases, with optional task dependencies and status. `phases.ui(chart)` adds tasks, links and a menu for status, section and colour. */
  phases: WidgetWithUi<PhasesOptions>;
};

/**
 * A widget that needs controls beside the chart. `ui(chart)` returns the `ui`
 * parts for its own edits: `ui.attach(chart, widgets.kanban.ui(chart))`.
 */
export type WidgetWithUi<O> = ((options?: O) => ElicitSpec) & { ui(chart: Chart): UiPart[] };

/**
 * The AUTHORING KIT — what you build new vocabulary FROM. Deliberately outside the
 * grammar namespaces: none of these can appear in a spec.
 *
 * Also importable directly: `import { encodeChannel } from 'elicitjs/authoring'`.
 */
export declare const authoring: typeof import('./authoring/index.ts');

/**
 * FORMATTERS — each returns a `(value) => string`. Every one is sugar over a d3
 * format specifier, which is why a `format` option also accepts the specifier
 * STRING directly: that keeps the option declarative (and expressible in JSON)
 * while the named helpers stay the readable spelling in JS.
 */
export declare const format: {
  /** A d3 number specifier, e.g. `'.1f'`. */
  number(specifier?: string): (v: any) => string;
  /** Default `'.0%'`. */
  percent(specifier?: string): (v: any) => string;
  /** SI prefix, default `'.2s'`. */
  si(specifier?: string): (v: any) => string;
  /** A d3 time specifier, default `'%Y-%m-%d'`. */
  time(specifier?: string): (v: any) => string;
  /** Wrap another format with a leading / trailing string. */
  prefix(prefix: string, inner?: string): (v: any) => string;
  suffix(suffix: string, inner?: string): (v: any) => string;
};

/**
 * LOOKS — how the finished chart is drawn (`spec.looks`). A look changes no data,
 * no scale and no hit geometry. Experimental: names and options may change.
 * `scope` is 'marks' (the default) or 'frame'.
 */
export declare const looks: {
  /** A hand-drawn redraw of the chart's shapes: wobbling, doubled lines and
   *  hatched fills. Geometry, so it draws in any renderer. */
  rough(options?: RoughLookOptions): Look;
  /** A hand-drawn look in pixels: lines wobble and double, fills take a pencil
   *  grain. A shader: canvas renderer only. */
  sketch(options?: SketchLookOptions): Look;
  /** Flat colour and an ink outline. A shader: canvas renderer only. */
  cartoon(options?: CartoonLookOptions): Look;
  /** The chart as a screen of dots. A shader: canvas renderer only. */
  halftone(options?: HalftoneLookOptions): Look;
  /** Your own shader. `fragment` is GLSL ES 1.00 defining `vec4 look(vec2 uv)`:
   *  the pixel at `uv`, read from `u_frame` (premultiplied alpha). It can also
   *  read `u_resolution`, `u_pixelRatio`, `u_seed`, its own `uniforms`, and call
   *  `chartPx(uv)`, `toUv(px)`, `hash(p)` and `noise(p)`. Canvas renderer only. */
  custom(fragment: string, options?: CustomLookOptions): Look;
};

export declare class D3Renderer implements Renderer {
  render(context: import('./types.ts').RenderContext): void;
  readonly supports: import('./types.ts').RendererSupports;
  destroy(): void;
}

export declare class CanvasRenderer implements Renderer {
  render(context: import('./types.ts').RenderContext): void;
  readonly supports: import('./types.ts').RendererSupports;
  destroy(): void;
}

/** The built-in named themes. `default`, `survey` and `dark` are ElicitJS's own;
 *  the other fourteen are Flint's house styles (https://github.com/microsoft/flint-chart). */
export declare const themes: Record<ThemeName, DeepPartial<Theme> & { extends?: ThemeName }>;
export declare function setTheme(theme: ThemeSpec | null): void;
export declare function resolveTheme(partial?: ThemeSpec): Theme;
export declare const DEFAULT_THEME: Theme;

/**
 * Developer diagnostics are ON by default and print with an `[elicit]` prefix.
 * A consumer's production build goes quiet on its own (`NODE_ENV`); call this to
 * silence them explicitly.
 */
export declare function setWarnings(enabled: boolean): void;

/** A warning's stable code. The docs' /warnings page lists what each means. */
export type WarningCode =
  | 'unknown-option' | 'invalid-value' | 'ignored-option' | 'missing-option'
  | 'ignored-channel' | 'implicit-channel' | 'channel-form'
  | 'no-schema' | 'undeclared-data' | 'unknown-column' | 'unknown-table'
  | 'schema-incomplete' | 'type-mismatch' | 'out-of-domain' | 'seed-rows'
  | 'scale-mismatch' | 'structure-mismatch' | 'degraded-drawing'
  | 'edit-never-fires' | 'edit-conflict' | 'write-refused'
  | 'unknown-name' | 'bad-call' | 'renderer-unsupported' | 'load-failed'
  | 'function-threw' | 'authoring';

/** One developer warning, as `onWarning` hands it over. */
export interface WarningRecord {
  /** Stable kebab-case code, e.g. `unknown-option`. */
  code: WarningCode;
  /** The sentence printed after `[elicit] <code>: `. */
  message: string;
  /** Where in the spec, from its root (`marks[0].channels.y.edit`), when known. */
  path?: string;
  /** What to do. */
  hint: string;
  /** The dedup key: one warning per key until `setWarnings` is called again. */
  key: string;
}

/**
 * Get each warning as a record. The listener runs before the console line;
 * return `false` to keep the line out of the console. Returns a function that
 * removes the listener.
 */
export declare function onWarning(listener: (warning: WarningRecord) => boolean | void): () => void;

// ── The JSON spec layer ─────────────────────────────────────────────────────
/** A function in a JSON spec: the name it was registered under, or an expression. */
export type JsonFunction = { fn: string } | { expr: string };
/** What `compile` takes. A JSON spec is the JavaScript spec with every factory
 *  call written `{ "type": "<keyword>", ...options }` and every function written
 *  as a `JsonFunction`. */
export type JsonSpec = Record<string, unknown>;
export interface CompileOptions {
  /** Functions the spec names with `{ "fn": "<name>" }`. Wins over `registerFunction`. */
  functions?: Record<string, Function>;
}
/**
 * Compile a JSON spec into the spec `Elicit()`, `Elicit.dataset()` or
 * `dataset.chart()` takes: `Elicit(compile(json))`. A compiled spec builds one
 * chart, so compile again for another.
 */
export declare function compile<J extends JsonSpec>(json: J, options?: CompileOptions): CompiledSpec<J>;
export type CompiledSpec<J extends JsonSpec> =
  J extends { charts: unknown[] } ? MultiChartSpec :
  J extends { widget: object } ? ElicitSpec :
  J extends { schema: unknown } ? Exclude<keyof J, keyof DatasetSpec> extends never ? DatasetSpec : ElicitSpec :
  'schema' extends keyof J ? ChartSpec & Partial<DatasetSpec> : ChartSpec;
/** Register a function under the name a JSON spec refers to it by. */
export declare function registerFunction(name: string, fn: Function): void;

/** What `recorder()` returns: the library's namespaces, recording. */
export interface Recorder {
  plot: typeof plot;
  elements: typeof elements;
  edit: typeof edit;
  constraints: typeof constraints;
  guides: typeof guides;
  looks: typeof looks;
  layout: typeof layout;
  widgets: typeof widgets;
  format: typeof format;
  /** The JSON for a spec built from these namespaces, and the functions it names.
   *  Throws, with the path, for a value that has no JSON form. */
  toJSON(spec: object): { json: JsonSpec; functions: Record<string, Function> };
  /** Run `fn` with the namespaces building for real, as a function the spec keeps may need. */
  live<T>(fn: () => T): T;
  /** From now on the namespaces build for real. */
  stop(): void;
}
/**
 * Record a spec written in JavaScript as its JSON spec. Build the spec from the
 * recorder's namespaces, then call `toJSON(spec)`. An arrow function that reads as
 * an expression becomes an `expr`; any other function is named, from `functions`
 * or after its option, and returned alongside.
 */
export declare function recorder(options?: CompileOptions): Recorder;
