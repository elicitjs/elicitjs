// @ts-check
import { SceneGraph } from '../scene.js';
import { createMotion } from '../motion.js';
import { createNodeMotion } from './carry.js';
import { createFade } from './fade.js';
import { requestFrame, cancelFrame } from '../util.js';
import { recomputeInner, layoutPass, resolvePass } from './render/layout.js';
import { planeState } from './render/plane.js';
import { buildPass } from './render/build.js';
import { ghostPass } from './render/ghost.js';
import { pointerPass, guidePass } from './render/guides.js';
import { statePass } from './render/state.js';

/**
 * @typedef {object} RenderDeps
 * @property {any[]} features
 * @property {Map<string, any>} featureById
 * @property {any} ui
 * @property {import('../../types').ChartSpec} spec
 * @property {any} theme
 * @property {any} effects
 * @property {any} renderer
 * @property {import('../../types').Look[]} looks
 * @property {'fixed' | 'scale' | 'reflow'} mode
 * @property {any} overflow
 * @property {any} focusOutline
 * @property {number} designW
 * @property {{ top: number, right: number, bottom: number, left: number }} authorMargins
 * @property {{ width: number, height: number }} dims
 * @property {any} liveSpec
 * @property {Record<string, import('../../types').FieldSchema>} schema
 * @property {import('../../types').SchemaSpec} schemaSpec
 * @property {import('../../types').SchemaSpec} seedSchemaSpec  the schema as declared
 * @property {boolean} magnifies  does a view edit scale sizes with the zoom?
 * @property {any[]} allGuides
 * @property {import('../../types').Constraint[]} datasetConstraints
 * @property {boolean} tracksPointer
 * @property {boolean} hasLegends
 * @property {boolean} hasAxisTitles
 * @property {Record<string, any[]>} featureNodes
 * @property {string | null} hierarchyNodes
 * @property {string | null} [setsNodes]
 * @property {boolean} [setsContained]
 * @property {boolean} hasLayout
 * @property {string[]} layoutTables
 * @property {any[]} boxHosts
 * @property {(table: string) => any[]} boxHostsOf
 * @property {(feature: any) => any[]} tableOf
 * @property {(table: string, index: number) => number} rowIndexOf  a row as `getData()` counts it, as the engine does
 * @property {(feature: any, edit: import('../../types').Edit) => string} targetTableOf
 * @property {() => any[]} primaryRows
 * @property {(name: string) => ((d: any, i: number) => boolean) | null} isLockedIn
 * @property {(table: string) => import('../../types').Constraint[]} constraintsIn
 * @property {() => import('../../types').NodeBoxRule | null} nodeBoxRule
 * @property {((row: any, i: number, rows: any[]) => Record<string, string> | null) | null} nodePortsRule
 * @property {((row: any, i: number, rows: any[]) => boolean) | null} mayHold  which rows may hold others, in a chart that draws containers
 * @property {() => boolean} settleOwn  settle at render time when this chart may (engine/nodes.js)
 * @property {() => void} layoutMoved  that settle changed the rows: redraw the other charts
 * @property {() => void} rendered  a frame was drawn: tell the chart's `render` listeners
 * @property {(from: Record<string, any[]>, before: any[] | null, frozen: Set<number> | null, dodge?: any, table?: string | null) => any[]} settledNodes
 * @property {() => Set<number> | null} heldStill
 * @property {() => number[] | null} inFlight
 * @property {(feature: any) => import('../../types').Edit[]} activeEdits
 * @property {ReturnType<typeof import('./fold.js').createFold>} fold
 * @property {() => number} getStage
 * @property {(table: string) => Set<number>} selectionIn
 * @property {(table?: string) => number[]} selectionList
 * @property {() => number | null} selectionPrimary
 * @property {() => { table: string, index: number } | null} hoverRow  the dataset's hovered row
 * @property {() => true | false | 'receive'} hoverLink  is this chart's hover the dataset's?
 * @property {() => boolean} hoverWide  does a hover light its row in every mark over the table?
 * @property {(feature: any, node: any, geoCache?: Map<any, any> | null) => boolean} portAvailable
 * @property {(node: any) => string} handleKey
 * @property {() => any} clipNow
 * @property {(nodes: any[], x: number, y: number) => any[]} visibleAt
 * @property {(event: any) => any} handleEvent
 * @property {number} motionDuration  ms an eased change takes to settle; 0 for none
 */

/**
 * What every pass in `render/` reads: the dependencies and the state that lives as
 * long as the chart. Made once in `createRender`; a pass never copies it.
 * @typedef {RenderDeps & {
 *   chart: import('./state.js').ChartState,
 *   scene: SceneGraph,
 *   motion: ReturnType<typeof createMotion> | null,
 *   fade: ReturnType<typeof createFade> | null,
 *   nodeMotion: ReturnType<typeof createNodeMotion>,
 *   layoutTracks: Map<string, any>,
 *   layoutSigs: Map<string, string>,
 *   strokeMemos: Map<string, { key: any[], rows: any[] }>,
 * }} PassContext
 */

/**
 * The font family an attached element inherits from the page, or null.
 * @param {HTMLElement} el
 * @returns {string | null}
 */
function hostFamilyOf(el) {
    if (!el.isConnected || typeof getComputedStyle !== 'function') return null;
    return getComputedStyle(el).fontFamily || null;
}

/**
 * Rendering: the chart's container and size, and `update()`, which rebuilds the
 * scene graph from current state in named passes and hands it to the renderer.
 * The passes are in `render/`: layout and resolve (`layout.js`), the plane
 * (`plane.js`), build (`build.js`, drawing the tables from `live.js`), ghost
 * (`ghost.js`), pointer and guides (`guides.js`), and state (`state.js`).
 *
 * @param {import('./state.js').ChartState} chart
 * @param {RenderDeps} deps
 */
export function createRender(chart, deps) {
    const {
        features, featureById, ui, spec, theme, effects, looks, renderer, mode, overflow, focusOutline, designW, dims, schemaSpec, tracksPointer, featureNodes, hasLayout, layoutTables, layoutMoved, activeEdits, handleKey, clipNow, motionDuration, rendered,
    } = deps;
    const handleEvent = (/** @type {any} */ event) => deps.handleEvent(event);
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
    /** @param {{ width?: number, height?: number }} size */
    const applyResize = (size) => {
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

    // Motion (core/motion.js): what is drawn eases to where it belongs. Each client
    // opens a track; `update()` starts the frame and keeps rendering until all arrive.
    const motion = motionDuration > 0 ? createMotion(motionDuration) : null;
    // Spatial layouts are one client: each layout table's rows ease to where they settle.
    /** @type {Map<string, any>} */
    const layoutTracks = new Map();
    if (motion && hasLayout) {
        for (const t of layoutTables) layoutTracks.set(t, motion.track(`layout:${t}`));
    }
    /** @type {Map<string, string>} The last layout signature per table (render/live.js). */
    const layoutSigs = new Map();
    // A third: how far each row is into each effect state (engine/fade.js).
    const fade = motion ? createFade(motion) : null;
    // The other client: a mark with `motion: true` eases its built nodes (engine/carry.js).
    const nodeMotion = createNodeMotion(chart, {
        motion, features, featureById, ui, featureNodes, activeEdits, handleKey, schemaSpec,
    });
    /** The pending animation frame, or 0. */
    let frame = 0;
    /** When the last update began. */
    let drawnAt = 0;
    // An eased frame. A pointer event is delivered just before the frame it belongs
    // to: when it has drawn already, this frame only waits for the next one.
    /** @param {number} [time] the frame's start */
    const onFrame = (time) => {
        frame = 0;
        if (typeof time === 'number' && drawnAt > time) { frame = requestFrame(onFrame); return; }
        update();
    };
    const stopMotion = () => {
        if (!frame) return;
        cancelFrame(frame);
        frame = 0;
    };
    /** @type {Map<string, { key: any[], rows: any[] }>} The stroke's settled rows per table, kept between frames while nothing they read changed (render/live.js). */
    const strokeMemos = new Map();

    /** @type {PassContext} */
    const ctx = { ...deps, chart, scene, motion, fade, nodeMotion, layoutTracks, layoutSigs, strokeMemos };

    // LOOK: a geometry look redraws the finished scene. It runs last and
    // only on what the renderer is handed: `featureNodes`, which picking, guides and
    // edits read, keep the true geometry.
    const geometryLooks = looks.filter((look) => look.kind === 'geometry' && typeof look.transform === 'function');
    const lookPass = () => {
        for (const look of geometryLooks) {
            scene.children = /** @type {any} */ (look.transform)(scene.children);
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
