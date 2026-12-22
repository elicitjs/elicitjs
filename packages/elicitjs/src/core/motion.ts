// motion.ts — eased drawing. Anything the engine draws can ease toward where it
// belongs: a client opens a track, hands it the pixel values a render should
// arrive at, and gets back values part-way there. The engine keeps rendering
// until every track has arrived. Only the drawing is eased: the data,
// `getData()` and `onChange` never see a value in between.
//
// Two clients. The hierarchy's layout eases ROWS before `build()` (`easeRows`,
// engine/render/live.ts `liveTables`): the eased value is a real value of its column.
// A mark with `motion: true` eases its NODES after `build()` (`easeNodes`,
// engine/carry.ts): a discrete scale has nothing between two slots.
// A third eases how far each row is into each effect state (engine/fade.ts), so
// feedback fades in and out (`effects.motion`). The node client also morphs a
// route that changes form (`morphNodes`, core/morph.ts).

import { warn } from './dev.ts';
import { blendRoutes, shiftRoute, fractionNear, easeOut, endMove, moveBy } from './morph.ts';
import type { Datum, FeatureNode } from '../types.ts';

/** How long a change takes to settle, in ms. */
const DEFAULT_DURATION = 220;

/** Closer than this to its goal (px), and slower than REST_SPEED (px/s), a value has arrived. */
const REST = 0.25;
const REST_SPEED = 5;

/** The longest step one frame takes, in ms (a background tab comes back late). */
const MAX_STEP = 64;

/** The first step after a rest, in ms: the clock is stale, so it is one frame. */
const FIRST_STEP = 16;

const MOTION_KEYS = ['duration'];

/** A route's change of form takes this share of the duration (about 140 ms of 220). */
const MORPH_SHARE = 0.65;

/** A label that moves further than this share of its route in one frame has jumped. */
const LABEL_JUMP = 0.2;

/**
 * `spec.motion` as a duration in ms, or 0 for none. Off when the author says so
 * and when the reader asked the system for reduced motion.
 */
export function resolveMotion(option: any): number {
    if (option === false) return 0;
    let duration = DEFAULT_DURATION;
    if (option && typeof option === 'object') {
        for (const key of Object.keys(option)) {
            if (!MOTION_KEYS.includes(key)) {
                warn('unknown-option', `motion:option:${key}`, `spec.motion has no "${key}" option. It takes: ${MOTION_KEYS.join(', ')}.`, { path: `motion.${key}` });
            }
        }
        if (option.duration !== undefined) {
            if (typeof option.duration === 'number' && option.duration >= 0) duration = option.duration;
            else warn('invalid-value', 'motion:duration', 'spec.motion.duration must be a number of milliseconds, 0 or more.', { path: 'motion.duration' });
        }
    } else if (option !== undefined && option !== true) {
        warn('invalid-value', 'motion:type', 'spec.motion is `false` or `{ duration }`.', { path: 'motion' });
    }
    const reduced = typeof matchMedia === 'function'
        && !!matchMedia('(prefers-reduced-motion: reduce)').matches;
    return reduced ? 0 : duration;
}

/**
 * One step of a critically damped ease toward a goal. It keeps its velocity, so
 * a goal that changes mid-flight (every pointer move) bends the motion instead
 * of restarting it.
 * @param time seconds to settle @param dt seconds
 */
function damp(x: number, v: number, goal: number, time: number, dt: number): { x: number, v: number } {
    const omega = 6 / time;
    const k = omega * dt;
    const decay = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
    const change = x - goal;
    const temp = (v + omega * change) * dt;
    return { x: goal + (change + temp) * decay, v: (v - omega * temp) * decay };
}

export type StepOptions = {
    /** arrive at once (the goals are not comparable with the last ones) */
    snap?: boolean;
    /** keys that are never eased (what the pointer carries) */
    fixed?: (key: any) => boolean;
    /** values to draw a key at instead of its goal: never eased, and where it eases from once let go */
    carried?: (key: any) => Record<string, number> | null | undefined;
    /** a factor on the duration for one key */
    slow?: (key: any, was: Record<string, number>, goal: Record<string, number>) => number;
    /** where a key seen for the first time starts (default: at its goal) */
    start?: (key: any) => Record<string, number> | null | undefined;
};

export type Track = {
    /** The values to draw this frame for each key, on their way to `goals`. A key seen for the first time starts at its goal, or at `start(key)`. */
    step: (goals: Map<any, Record<string, number>>, options?: StepOptions) => Map<any, Record<string, number>>;
    /** was this key drawn at its goal on the last step? */
    arrived: (key: any) => boolean;
};

export type RouteGoal = {
    /** the route this frame */
    points: [number, number][];
    /** [source end, the legs, target end]: a change eases */
    form: string[];
    /** where the two nodes are: what was drawn moves with them */
    ends: [number, number][] | null;
    /** where its label sits, or null */
    label: { x: number, y: number } | null;
};

export type Morph = {
    /** The routes drawn off their goal this frame. A key whose form changed (or whose label jumped) goes from what was drawn to its goal, eased out; the others are drawn at their goal and left out. */
    step: (goals: Map<any, RouteGoal>, options?: { snap?: boolean, fixed?: (key: any) => boolean }) =>
  Map<any, { points: [number, number][], label: { x: number, y: number } | null }>;
};

export type Motion = {
    /** start a frame: every track steps by the same time */
    begin: () => void;
    /** a named group of keyed values, kept between frames */
    track: (name: string) => Track;
    /** a named group of routes, kept between frames */
    morph: (name: string) => Morph;
    /** did any track stop short of its goals this frame? */
    moving: () => boolean;
};

/** @param duration ms to settle */
export function createMotion(duration: number): Motion {
    const tracks: Map<string, Track> = new Map();
    let lastTime = 0;
    let dt = 0;
    let moving = false;
    const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    const begin = () => {
        const t = now();
        // Nothing was moving: most of the time since the last frame was a wait, not a step.
        dt = Math.min(Math.max(t - lastTime, 0), moving ? MAX_STEP : FIRST_STEP) / 1000;
        lastTime = t;
        moving = false;
    };

    const makeTrack = (): Track => {
        let state: Map<any, Record<string, { x: number, v: number }>> = new Map();
        /** Keys drawn short of their goal on the last step. */
        let short: Set<any> = new Set();
        return {
            arrived: (key) => !short.has(key),
            step(goals, { snap = false, fixed, slow, carried, start } = {}) {
                const next: typeof state = new Map();
                const out: Map<any, Record<string, number>> = new Map();
                short = new Set();
                for (const [key, goal] of goals) {
                    let was = snap ? undefined : state.get(key);
                    const from0 = !was && !snap && start ? start(key) : null;
                    if (from0) {
                        was = {};
                        for (const name of Object.keys(from0)) was[name] = { x: from0[name], v: 0 };
                    }
                    const held = !was || !!(fixed && fixed(key));
                    const hand = carried ? carried(key) : null;
                    const from: Record<string, number> = {};
                    if (was) for (const name of Object.keys(was)) from[name] = was[name].x;
                    const time = (duration * (!held && slow ? slow(key, from, goal) : 1)) / 1000;
                    const at: Record<string, { x: number, v: number }> = {};
                    const drawn: Record<string, number> = {};
                    for (const name of Object.keys(goal)) {
                        const g = goal[name];
                        const p = was && was[name];
                        let s = { x: g, v: 0 };
                        if (hand && hand[name] !== undefined) {
                            // In the hand: drawn where it is held. Not `moving`, since
                            // the pointer's own events redraw it.
                            s = { x: hand[name], v: 0 };
                            if (Math.abs(s.x - g) >= REST) short.add(key);
                        } else if (p && !held) {
                            const d = damp(p.x, p.v, g, time, dt);
                            if (Math.abs(d.x - g) >= REST || Math.abs(d.v) >= REST_SPEED) { s = d; moving = true; short.add(key); }
                        }
                        at[name] = s;
                        drawn[name] = s.x;
                    }
                    next.set(key, at);
                    out.set(key, drawn);
                }
                state = next;
                return out;
            },
        };
    };

    const morphTime = duration * MORPH_SHARE;
    const morphs: Map<string, Morph> = new Map();
    const makeMorph = (): Morph => {
        let state: Map<any, any> = new Map();
        return {
            step(goals, { snap = false, fixed } = {}) {
                const next: Map<any, any> = new Map();
                const out: Map<any, any> = new Map();
                for (const [key, goal] of goals) {
                    const prev = snap ? undefined : state.get(key);
                    const points = goal.points;
                    const labelF = goal.label ? fractionNear(points, goal.label) : null;
                    let run: any = null;
                    const held = !!(fixed && fixed(key));
                    // Held, or just let go: what the pointer placed is drawn at once.
                    if (prev && !held && !prev.held) {
                        const formed = prev.form.join('|') !== goal.form.join('|');
                        const jumped = labelF != null && prev.labelF != null && Math.abs(labelF - prev.labelF) > LABEL_JUMP;
                        if (formed || jumped) {
                            // What was drawn, carried by how each end's node moved, so the
                            // route stays on its nodes while it changes form.
                            const moved = (k: number) => (goal.ends && prev.ends
                                ? { x: goal.ends[k][0] - prev.ends[k][0], y: goal.ends[k][1] - prev.ends[k][1] }
                                : null);
                            const s = moved(0), e = moved(1);
                            const from = shiftRoute(prev.drawn, s, e);
                            let labelFrom: { x: number, y: number } | null = null;
                            if (prev.labelDrawn && goal.label) {
                                const f = prev.labelF || 0;
                                labelFrom = {
                                    x: prev.labelDrawn.x + (s ? s.x : 0) * (1 - f) + (e ? e.x : 0) * f,
                                    y: prev.labelDrawn.y + (s ? s.y : 0) * (1 - f) + (e ? e.y : 0) * f,
                                };
                            }
                            run = { from, base: points, labelFrom, labelBase: goal.label, t: 0 };
                        } else if (prev.run) {
                            run = prev.run;
                            run.t += (dt * 1000) / (morphTime || 1);
                        }
                    }
                    let drawn = points;
                    let labelDrawn = goal.label;
                    if (run && run.t < 1) {
                        const k = easeOut(run.t);
                        drawn = blendRoutes(run.from, run.base, points, k);
                        if (goal.label && run.labelFrom && run.labelBase) {
                            labelDrawn = {
                                x: goal.label.x + (1 - k) * (run.labelFrom.x - run.labelBase.x),
                                y: goal.label.y + (1 - k) * (run.labelFrom.y - run.labelBase.y),
                            };
                        }
                        moving = true;
                        out.set(key, { points: drawn, label: labelDrawn });
                    } else run = null;
                    next.set(key, { drawn, form: goal.form, ends: goal.ends, labelF, labelDrawn, run, held });
                }
                state = next;
                return out;
            },
        };
    };

    return {
        begin,
        track(name) {
            let t = tracks.get(name);
            if (!t) { t = makeTrack(); tracks.set(name, t); }
            return t;
        },
        morph(name) {
            let m = morphs.get(name);
            if (!m) { m = makeMorph(); morphs.set(name, m); }
            return m;
        },
        moving: () => moving,
    };
}

/**
 * Ease a table's rows: each column in `columns` is drawn part-way to the row's
 * value, in pixels through the column's own scale. Returns `rows` itself once
 * every row has arrived; otherwise only rows still moving are new objects.
 * @param rows the rows a render should arrive at
 */
export function easeRows(
    track: Track,
    rows: Datum[],
    columns: { field: string, encode: (v: any) => number, invert: (px: number) => any }[],
    { keyOf, snap, fixed, slow }: { keyOf: (row: Datum, i: number) => any, snap?: boolean, fixed?: (i: number) => boolean,
  slow?: (i: number, was: Record<string, number>, goal: Record<string, number>) => number },
): any[] {
    const goals: Map<any, Record<string, number>> = new Map();
    const indexOf: Map<any, number> = new Map();
    rows.forEach((row, i) => {
        if (!row) return;
        const goal: Record<string, number> = {};
        for (const c of columns) {
            const px = c.encode(row[c.field]);
            if (Number.isFinite(px)) goal[c.field] = px;
        }
        const key = keyOf(row, i);
        goals.set(key, goal);
        indexOf.set(key, i);
    });
    const at = (key: any) => (indexOf.get(key) as number);
    const drawn = track.step(goals, {
        snap,
        fixed: fixed ? (key) => fixed(at(key)) : undefined,
        slow: slow ? (key, was, goal) => slow(at(key), was, goal) : undefined,
    });
    let out = rows;
    for (const [key, values] of drawn) {
        const goal = goals.get(key) as Record<string, number>;
        let patch: Record<string, any> | null = null;
        for (const c of columns) {
            if (values[c.field] === undefined || values[c.field] === goal[c.field]) continue;
            (patch || (patch = {}))[c.field] = c.invert(values[c.field]);
        }
        if (!patch) continue;
        if (out === rows) out = rows.slice();
        out[at(key)] = { ...rows[at(key)], ...patch };
    }
    return out;
}

/**
 * The numbers that place each scene primitive. A path has no entry: its position
 * is baked into `d`. One that says how it was placed (`node.placed`, a `shape`)
 * eases by its centre and is redrawn there; a track's bar eases by how far along
 * its route it reaches (`node.reach`); any other path is drawn at once.
 */
const NODE_GEOMETRY: Record<string, string[]> = {
    rect: ['x', 'y', 'width', 'height'],
    image: ['x', 'y', 'width', 'height'],
    circle: ['cx', 'cy', 'r'],
    ellipse: ['cx', 'cy', 'rx', 'ry'],
    line: ['x1', 'y1', 'x2', 'y2'],
    text: ['x', 'y'],
};

/** A placed path moves by its centre. */
const PLACED = ['cx', 'cy'];

/** The fields that place this node, or undefined when it cannot be eased. */
export function geometryOf(node: FeatureNode): string[] | undefined {
    if (!node) return undefined;
    // A node that rides a route (a link's line, marker, label) moves only with it (`morphNodes`).
    if (node.rides) return [];
    // A track's bar eases by how far along its route it is drawn.
    if (node.track) return Number.isFinite(node.reach) ? ['reach'] : [];
    return NODE_GEOMETRY[node.type] || (node.placed ? PLACED : undefined);
}

/** Which axis a geometry field runs along; sizes have none. */
const FIELD_AXIS: Record<string, 'x' | 'y'> = { x: 'x', cx: 'x', x1: 'x', x2: 'x', y: 'y', cy: 'y', y1: 'y', y2: 'y' };

/** Move whatever is drawn about a node (its edit box, its outline shape) with it. */
const SATELLITES = ['editBox', 'effectShape'];

/**
 * Ease built nodes: each is drawn part-way from where it was last drawn to where
 * `build()` just put it. Mutates the nodes, so hit-testing, effects and both
 * renderers see the eased geometry. Only nodes `geometryOf` can place move.
 * @param nodes the nodes one feature built this frame
 * @param options
 *   `shift`: draw this node that far from its goal (the pointer carries it).
 *   `redraw`: a moved node whose shape is baked from its position (`node.placed`)
 *   or a track's bar drawn part-way along its route (`node.reach`)
 * @returns the nodes drawn short of their goal this frame
 */
export function easeNodes(
    track: Track,
    nodes: FeatureNode[],
    { keyOf, snap, fixed, shift, redraw }: { keyOf: (node: FeatureNode, n: number) => any, snap?: boolean,
  fixed?: (node: FeatureNode) => boolean,
  shift?: (node: FeatureNode) => { x?: number, y?: number } | null | undefined,
  redraw?: (node: FeatureNode) => void },
): Set<any> {
    const goals: Map<any, Record<string, number>> = new Map();
    const nodeOf: Map<any, any> = new Map();
    const held: Map<any, Record<string, number>> = new Map();
    nodes.forEach((node, n) => {
        const fields = geometryOf(node);
        if (!fields) return;
        const goal: Record<string, number> = {};
        for (const f of fields) if (Number.isFinite(node[f])) goal[f] = node[f];
        const key = keyOf(node, n);
        goals.set(key, goal);
        nodeOf.set(key, node);
        const by = shift ? shift(node) : null;
        if (by) {
            const at: Record<string, number> = {};
            for (const f of Object.keys(goal)) {
                const axis = FIELD_AXIS[f];
                at[f] = goal[f] + ((axis && by[axis]) || 0);
            }
            held.set(key, at);
        }
    });
    const drawn = track.step(goals, {
        snap,
        fixed: fixed ? (key) => fixed(nodeOf.get(key)) : undefined,
        carried: held.size ? (key) => held.get(key) : undefined,
    });
    const short: Set<any> = new Set();
    for (const [key, values] of drawn) {
        const node = nodeOf.get(key);
        const goal = goals.get(key) as Record<string, number>;
        let dx = 0, dy = 0, changed = false;
        for (const f of Object.keys(values)) {
            if (values[f] === goal[f]) continue;
            changed = true;
            // The first position field on each axis says how far the node moved.
            if (FIELD_AXIS[f] === 'x' && !dx) dx = values[f] - goal[f];
            if (FIELD_AXIS[f] === 'y' && !dy) dy = values[f] - goal[f];
            node[f] = values[f];
        }
        if (((dx || dy) && node.placed) || (changed && node.track)) { if (redraw) redraw(node); }
        if (dx || dy) {
            for (const name of SATELLITES) {
                const part = node[name];
                if (!part || typeof part !== 'object') continue;
                const moved = { ...part };
                for (const f of Object.keys(FIELD_AXIS)) {
                    if (Number.isFinite(moved[f])) moved[f] += FIELD_AXIS[f] === 'x' ? dx : dy;
                }
                node[name] = moved;
            }
        }
        if (!track.arrived(key)) short.add(node);
    }
    return short;
}

/**
 * Morph routes that change form. A mark stamps `rides` on the nodes of a row that
 * move with its route: `'route'` (the line, and its hit path), `'source'` or
 * `'target'` (what sits at that end: a marker, a handle), `'label'` (its label and
 * plate). The route node carrying `routeForm` gives the goal (its `points`) and
 * `routeEnds` where its two nodes are. While a
 * row morphs, its route nodes are drawn as the eased polyline, an end's nodes turn
 * and move with that end, and the label moves with its eased place. Mutates nodes.
 * @param nodes the nodes one feature built this frame
 */
export function morphNodes(
    morph: Morph,
    nodes: FeatureNode[],
    { snap, fixed }: { snap?: boolean, fixed?: (index: number) => boolean },
) {
    const rows: Map<number, { route: any, label: any, nodes: FeatureNode[] }> = new Map();
    for (const node of nodes) {
        if (!node || !node.rides || typeof node.index !== 'number') continue;
        let row = rows.get(node.index);
        if (!row) { row = { route: null, label: null, nodes: [] }; rows.set(node.index, row); }
        if (node.rides === 'route' && node.routeForm && Array.isArray(node.points) && node.points.length > 1) row.route = node;
        if (node.rides === 'label' && node.type === 'text' && !row.label) row.label = node;
        row.nodes.push(node);
    }
    const goals: Map<number, RouteGoal> = new Map();
    for (const [index, row] of rows) {
        if (!row.route) continue;
        goals.set(index, {
            points: row.route.points,
            form: row.route.routeForm,
            ends: row.route.routeEnds || null,
            label: row.label && Number.isFinite(row.label.x) && Number.isFinite(row.label.y) ? { x: row.label.x, y: row.label.y } : null,
        });
    }
    if (!goals.size) return;
    const drawn = morph.step(goals, { snap, fixed });
    for (const [index, at] of drawn) {
        const row = rows.get(index) as { route: any, label: any, nodes: any[] };
        const goal = (goals.get(index) as RouteGoal).points;
        const ends = {
            source: endMove(goal, at.points, 'source'),
            target: endMove(goal, at.points, 'target'),
        };
        const label = (goals.get(index) as RouteGoal).label;
        const ldx = label && at.label ? at.label.x - label.x : 0;
        const ldy = label && at.label ? at.label.y - label.y : 0;
        for (const node of row.nodes) {
            if (node.rides === 'route') {
                node.points = at.points;
                node.curve = 'linear';
                delete node.d;
            } else if (node.rides === 'source' || node.rides === 'target') {
                const m = ends[(node.rides as 'source' | 'target')];
                if (Array.isArray(node.points)) node.points = node.points.map((p: [number, number]) => moveBy(m, p[0], p[1]));
                if (Number.isFinite(node.cx)) [node.cx, node.cy] = moveBy(m, node.cx, node.cy);
            } else if (node.rides === 'label' && (ldx || ldy)) {
                if (Number.isFinite(node.x)) { node.x += ldx; node.y += ldy; }
                if (node.editBox) node.editBox = { ...node.editBox, x: node.editBox.x + ldx, y: node.editBox.y + ldy };
            }
        }
    }
}
