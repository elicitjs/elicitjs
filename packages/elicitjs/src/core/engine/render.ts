import { SceneGraph } from '../scene.ts';
import { createMotion } from '../motion.ts';
import { createNodeMotion } from './carry.ts';
import { createFade } from './fade.ts';
import { requestFrame, cancelFrame } from '../util.ts';
import { recomputeInner, layoutPass, resolvePass } from './render/layout.ts';
import { planeState } from './render/plane.ts';
import { buildPass } from './render/build.ts';
import { ghostPass } from './render/ghost.ts';
import { pointerPass, guidePass } from './render/guides.ts';
import { statePass } from './render/state.ts';
import type {
    ChartSpec, Constraint, Datum, Edit, FeatureNode, FieldSchema, GestureEvent, Look, NodeBoxRule,
    SchemaSpec, Theme,
} from '../../types.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

export type RenderDeps = {
    features: any[];
    featureById: Map<string, any>;
    ui: Interaction;
    spec: ChartSpec;
    theme: Theme;
    effects: any;
    renderer: any;
    looks: Look[];
    mode: 'fixed' | 'scale' | 'reflow';
    overflow: any;
    focusOutline: any;
    designW: number;
    authorMargins: { top: number, right: number, bottom: number, left: number };
    dims: { width: number, height: number };
    liveSpec: any;
    schema: Record<string, FieldSchema>;
    schemaSpec: SchemaSpec;
    /** the schema as declared */
    seedSchemaSpec: SchemaSpec;
    /** does a view edit scale sizes with the zoom? */
    magnifies: boolean;
    allGuides: any[];
    datasetConstraints: Constraint[];
    tracksPointer: boolean;
    hasLegends: boolean;
    hasAxisTitles: boolean;
    featureNodes: Record<string, any[]>;
    hierarchyNodes: string | null;
    setsNodes?: string | null;
    setsContained?: boolean;
    hasLayout: boolean;
    layoutTables: string[];
    boxHosts: any[];
    boxHostsOf: (table: string) => any[];
    tableOf: (feature: Feature) => any[];
    /** a row as `getData()` counts it, as the engine does */
    rowIndexOf: (table: string, index: number) => number;
    targetTableOf: (feature: Feature, edit: Edit) => string;
    primaryRows: () => any[];
    isLockedIn: (name: string) => ((d: Datum, i: number) => boolean) | null;
    constraintsIn: (table: string) => Constraint[];
    nodeBoxRule: () => NodeBoxRule | null;
    nodeBoxFor: (table: string) => NodeBoxRule | null;
    nodePortsRule: ((row: Datum, i: number, rows: Datum[]) => Record<string, string> | null) | null;
    nodePortsFor: (table: string) => ((row: Datum, i: number, rows: Datum[]) => Record<string, string> | null) | null;
    /** which rows may hold others, in a chart that draws containers */
    mayHold: ((row: Datum, i: number, rows: Datum[]) => boolean) | null;
    /** settle at render time when this chart may (engine/nodes.ts) */
    settleOwn: () => boolean;
    /** that settle changed the rows: redraw the other charts */
    layoutMoved: () => void;
    /** a frame was drawn: tell the chart's `render` listeners */
    rendered: () => void;
    settledNodes: (from: Record<string, any[]>, before: Datum[] | null, frozen: Set<number> | null, dodge?: any, table?: string | null) => any[];
    heldStill: () => Set<number> | null;
    inFlight: () => number[] | null;
    activeEdits: (feature: Feature) => Edit[];
    fold: ReturnType<typeof import('./fold.ts').createFold>;
    getStage: () => number;
    selectionIn: (table: string) => Set<number>;
    selectionList: (table?: string) => number[];
    selectionPrimary: () => number | null;
    /** the dataset's hovered row */
    hoverRow: () => { table: string, index: number } | null;
    /** is this chart's hover the dataset's? */
    hoverLink: () => true | false | 'receive';
    /** does a hover light its row in every mark over the table? */
    hoverWide: () => boolean;
    portAvailable: (feature: Feature, node: FeatureNode, geoCache?: Map<any, any> | null) => boolean;
    handleKey: (node: any) => string;
    clipNow: () => any;
    visibleAt: (nodes: FeatureNode[], x: number, y: number) => any[];
    handleEvent: (event: GestureEvent) => any;
    /** ms an eased change takes to settle; 0 for none */
    motionDuration: number;
};

/**
 * What every pass in `render/` reads: the dependencies and the state that lives as
 * long as the chart. Made once in `createRender`; a pass never copies it.
 */
export type PassContext = RenderDeps & {
  chart: ChartState,
  scene: SceneGraph,
  motion: ReturnType<typeof createMotion> | null,
  fade: ReturnType<typeof createFade> | null,
  nodeMotion: ReturnType<typeof createNodeMotion>,
  layoutTracks: Map<string, any>,
  layoutSigs: Map<string, string>,
  strokeMemos: Map<string, { key: any[], rows: Datum[] }>,
};

/** The font family an attached element inherits from the page, or null. */
function hostFamilyOf(el: HTMLElement): string | null {
    if (!el.isConnected || typeof getComputedStyle !== 'function') return null;
    return getComputedStyle(el).fontFamily || null;
}

/**
 * Rendering: the chart's container and size, and `update()`, which rebuilds the
 * scene graph from current state in named passes and hands it to the renderer.
 * The passes are in `render/`: layout and resolve (`layout.ts`), the plane
 * (`plane.ts`), build (`build.ts`, drawing the tables from `live.ts`), ghost
 * (`ghost.ts`), pointer and guides (`guides.ts`), and state (`state.ts`).
 */
export function createRender(chart: ChartState, deps: RenderDeps) {
    const {
        features, featureById, ui, spec, theme, effects, looks, renderer, mode, overflow, focusOutline, designW, dims, schemaSpec, tracksPointer, featureNodes, hasLayout, layoutTables, layoutMoved, activeEdits, handleKey, clipNow, motionDuration, rendered,
    } = deps;
    const handleEvent = (event: GestureEvent) => deps.handleEvent(event);
    // Set up container. 'fixed' pins pixel dims; 'scale' and 'reflow' fill the parent's width.
    const container = document.createElement('div');
    if (typeof spec.id === 'string' && spec.id.trim()) container.dataset.elicitChart = spec.id.trim();
    container.style.position = 'relative';
    if (mode === 'scale') {
        container.style.width = '100%';
        container.style.height = 'auto';
    } else if (mode === 'reflow') {
        container.style.width = '100%';
        container.style.height = `${chart.curH}px`;
    } else {
        container.style.width = `${chart.curW}px`;
        container.style.height = `${chart.curH}px`;
    }

    // measure (reflow only): re-read the container width; returns whether it changed.
    const measure = () => {
        if (mode !== 'reflow') return false;
        const w = container.clientWidth || designW;
        if (w > 0 && w !== chart.curW) {
            chart.curW = w;
            recomputeInner(chart, dims);
            return true;
        }
        return false;
    };

    // Adopt new outer pixel dims (axis drag in `grow` mode) on the chart and container.
    const applyResize = (size: { width?: number, height?: number }) => {
        if (typeof size.width === 'number' && size.width > 0) chart.curW = size.width;
        if (typeof size.height === 'number' && size.height > 0) chart.curH = size.height;
        if (mode === 'fixed') {
            container.style.width = `${chart.curW}px`;
            container.style.height = `${chart.curH}px`;
        } else if (mode === 'reflow') {
            container.style.height = `${chart.curH}px`;
        }
        recomputeInner(chart, dims);
    };

    const scene = new SceneGraph();

    // Motion (core/motion.ts): what is drawn eases to where it belongs. Each client
    // opens a track; `update()` starts the frame and keeps rendering until all arrive.
    const motion = motionDuration > 0 ? createMotion(motionDuration) : null;
    // Spatial layouts are one client: each layout table's rows ease to where they settle.
    const layoutTracks: Map<string, any> = new Map();
    if (motion && hasLayout) {
        for (const t of layoutTables) layoutTracks.set(t, motion.track(`layout:${t}`));
    }
    /** The last layout signature per table (render/live.ts). */
    const layoutSigs: Map<string, string> = new Map();
    // A third: how far each row is into each effect state (engine/fade.ts).
    const fade = motion ? createFade(motion) : null;
    // The other client: a mark with `motion: true` eases its built nodes (engine/carry.ts).
    const nodeMotion = createNodeMotion(chart, {
        motion, features, featureById, ui, featureNodes, activeEdits, handleKey, schemaSpec,
    });
    /** The pending animation frame, or 0. */
    let frame = 0;
    /** When the last update began. */
    let drawnAt = 0;
    // An eased frame. A pointer event is delivered just before the frame it belongs
    // to: when it has drawn already, this frame only waits for the next one.
    /** @param time the frame's start */
    const onFrame = (time?: number) => {
        frame = 0;
        if (typeof time === 'number' && drawnAt > time) { frame = requestFrame(onFrame); return; }
        update();
    };
    const stopMotion = () => {
        if (!frame) return;
        cancelFrame(frame);
        frame = 0;
    };
    /** The stroke's settled rows per table, kept between frames while nothing they read changed (render/live.ts). */
    const strokeMemos: Map<string, { key: any[], rows: Datum[] }> = new Map();

    const ctx: PassContext = { ...deps, chart, scene, motion, fade, nodeMotion, layoutTracks, layoutSigs, strokeMemos };

    // LOOK: a geometry look redraws the finished scene. It runs last and
    // only on what the renderer is handed: `featureNodes`, which picking, guides and
    // edits read, keep the true geometry.
    const geometryLooks = looks.filter((look) => look.kind === 'geometry' && typeof look.transform === 'function');
    const lookPass = () => {
        for (const look of geometryLooks) {
            scene.children = (look.transform as any)(scene.children);
        }
    };

    const readsFont = !!(spec.title || spec.subtitle || spec.caption)
        || deps.allGuides.some((g) => g && typeof g.reserve === 'function');

    // Rebuild the scene graph from current state, pass by pass, and render.
    const update = () => {
        drawnAt = typeof performance !== 'undefined' ? performance.now() : 0;
        measure(); // reflow: pick up the container's current width before drawing
        // A title or an annotation with no font of its own is drawn in the font the
        // chart inherits, so it is measured in that font too.
        if (readsFont) chart.hostFamily = hostFamilyOf(container);
        if (motion) motion.begin();
        scene.clear();
        layoutPass(ctx);
        const moved = resolvePass(ctx);
        const { planeOnTop, hasWheel, planeCursor, planeGated } = planeState(ctx);
        buildPass(ctx);
        ghostPass(ctx);
        pointerPass(ctx);
        guidePass(ctx);
        statePass(ctx);
        lookPass();

        renderer.render({
            container,
            scene,
            width: chart.curW,
            height: chart.curH,
            margins: chart.effectiveMargins,
            scales: chart.scales,
            spec,
            planeOnTop,
            planeCursor,
            planeGated,
            tracksPointer,
            hasWheel,
            clip: clipNow(),
            responsive: mode,
            overflow,
            focusOutline,
            effects,
            looks,
            theme,
            onEvent: handleEvent
        });
        rendered();
        // Keep drawing until everything eased has arrived.
        if (motion && motion.moving() && !frame) frame = requestFrame(onFrame);
        // The other charts draw what this settle wrote; they do not settle it again.
        if (moved) layoutMoved();
    };

    return { container, measure, applyResize, update, stopMotion, followsPointer: nodeMotion.followsPointer };
}
