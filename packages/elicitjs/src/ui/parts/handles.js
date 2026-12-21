// @ts-check
import { warn } from '../../core/dev.js';
import { UI_OPTIONS } from '../../vocabulary.js';
import { rootOf, valueOf } from '../bind.js';
import { anchorPoint, nearestView, turnOffset } from '../place.js';
import { warnUnknownUiOptions, warnUnknownNested, UI_NESTED } from '../guard.js';
import { keyboardFocus } from '../dom.js';

// The smallest a grip may make a box, in chart pixels.
const MIN_SIZE = 12;
// How near a side's middle another handle counts as being there, in pixels.
const TAKEN = 8;
// How far a rotate or move grip sits out from its side, past the grip's own radius, in pixels.
const OUT = 14;
// How far a corner grip keeps from another handle (a port), in pixels: past a
// port's icon reach in ui.network (14) by the grip's own radius.
const CLEAR = 20;
// A Shift-drag turns in steps of this many degrees.
const SNAP = 15;

/**
 * Handles on a mark's box. `resize` puts a grip on each side the mark sizes
 * from data: left and right where it binds `width`, top and bottom where it
 * binds `height`. Dragging a grip moves that side and leaves the opposite one
 * where it is. `rotate` puts a grip above the box that turns it, writing the
 * mark's `angle` field. `move` puts a grip below it that moves it, writing its
 * `x` and `y` fields. Each drag is one undo step.
 * @param {import('../../types').HandlesOptions} [options]
 * @returns {import('../../types').UiPart}
 */
export function handles(options = {}) {
    warnUnknownUiOptions('handles', options, UI_OPTIONS.handles);
    const { on = {}, resize = true, rotate = false, move = false } = options;
    warnUnknownNested('ui.handles on', 'SceneQuery', on, UI_NESTED.query);
    // `on` is a SceneQuery: it picks the mark and the rows that get grips. A row
    // is picked when any piece of it matches; the grips sit on its body.
    const narrowed = Object.keys(on || {}).some((k) => k !== 'mark');
    return {
        type: 'handles',
        mount(ctx) {
            const { chart } = ctx;
            const doc = ctx.layer.ownerDocument;
            if (!resize && !rotate && !move) return () => {};
            // An icon grip's side, px.
            const gripSize = chart.theme.ui.size;

            // What each kind of grip needs the mark to bind.
            const fields = (/** @type {string} */ m, /** @type {string} */ ch) => !!chart.scale(ch, { mark: m });
            const can = {
                resize: (/** @type {string} */ m) => fields(m, 'width') || fields(m, 'height'),
                rotate: (/** @type {string} */ m) => fields(m, 'angle'),
                move: (/** @type {string} */ m) => fields(m, 'x') || fields(m, 'y'),
            };
            const asked = /** @type {('resize' | 'rotate' | 'move')[]} */ ([resize && 'resize', rotate && 'rotate', move && 'move'].filter(Boolean));
            // The mark: the one named, else the first that binds what any asked grip needs.
            const marks = on.mark != null ? [on.mark]
                : [...new Set(chart.scene(on).filter((v) => v.index != null).map((v) => rootOf(v.mark)))];
            const mark = marks.find((m) => asked.some((k) => can[k](m)));
            const where = on.mark != null ? `mark "${on.mark}"` : (narrowed ? 'no mark the `on` query matches' : 'no mark');
            const NEEDS = {
                resize: `a field on its "width" or "height" channel, so there is nothing to resize. Bind one: width: { field, scale: { range } }`,
                rotate: `a field on its "angle" channel, so there is nothing to turn. Bind one: angle: { field }`,
                move: `a field on its "x" or "y" channel, so there is nothing to move`,
            };
            // Resize is on by default: it warns only when asked for, or when it is the only grip.
            const quiet = (/** @type {string} */ k) => k === 'resize' && options.resize === undefined && (rotate || move);
            for (const k of asked) {
                if ((mark == null || !can[k](mark)) && !quiet(k)) warn('edit-never-fires', `ui:handles:${k}`, `ui.handles: ${mark != null ? `mark "${mark}"` : where} binds ${NEEDS[k]}.`);
            }
            if (mark == null) return () => {};

            // A position channel the grips can write, or null.
            /** @param {'x' | 'y'} axis */
            const posOf = (axis) => {
                const s = chart.scale(axis, { mark });
                return s && s.invert ? valueOf(chart, 'handles', { mark, channel: axis }) : null;
            };
            const positions = { x: posOf('x'), y: posOf('y') };

            // The row's box: the largest piece the mark draws for it.
            /** @param {number} index */
            const bodyOf = (index) => chart.scene({ mark, index })
                .filter((v) => v.box && v.channel == null)
                .sort((a, b) => /** @type {any} */ (b.box).width * /** @type {any} */ (b.box).height - /** @type {any} */ (a.box).width * /** @type {any} */ (a.box).height)[0] || null;

            // The row the grips are on: the hovered row, else the selected one. Keyboard
            // focus on a grip holds them where they are.
            /** @type {number | null} */
            let active = null;
            /** @type {number | null} the row the pointer is near */
            let hovered = null;
            let dragging = false;
            /** @type {(() => void)[]} */
            const offs = [];
            /** @type {HTMLButtonElement[]} */
            const grips = [];

            /**
             * A grip on the active row. `begin` reads the row as the stroke starts, from
             * the point pressed, and returns the stroke's own state (or null to refuse);
             * `apply` writes from that state and the pointer; `key` turns a key into a
             * pointer step for `apply`.
             * Every write of one stroke is one undo step; Escape takes it back.
             * @template S
             * @param {HTMLButtonElement} grip
             * @param {() => import('../../types').Point | null} anchor
             * @param {{ begin: (index: number, body: import('../../types').SceneView, from: import('../../types').Point) => S | null, apply: (state: S, move: { point: import('../../types').Point, dx: number, dy: number, shift: boolean }) => void, key?: (state: S, e: KeyboardEvent) => { point: import('../../types').Point, dx: number, dy: number, shift: boolean } | null }} how
             */
            const addGrip = (grip, anchor, how) => {
                grip.type = 'button';
                grip.hidden = true;
                grips.push(grip);
                offs.push(ctx.place(grip, () => (active != null ? anchor() : null)));
                /** @type {{ index: number, state: S, end: () => void, heard: () => void, wrote: boolean } | null} */
                let stroke = null;
                const start = (/** @type {import('../../types').Point} */ from) => {
                    if (active == null) return false;
                    const body = bodyOf(active);
                    if (!body || !body.box || !body.center) return false;
                    const state = how.begin(active, body, from);
                    if (state == null) return false;
                    // `wrote`: did anything commit? A write the dataset refuses, or one
                    // that changes nothing, leaves no undo step to take back.
                    const s = { index: active, state, end: chart.transaction(), heard: () => {}, wrote: false };
                    s.heard = chart.on('change', () => { s.wrote = true; });
                    stroke = s;
                    dragging = true;
                    return true;
                };
                /** @param {{ point: import('../../types').Point, dx: number, dy: number, shift: boolean }} m */
                const apply = (m) => {
                    if (!stroke) return;
                    how.apply(stroke.state, m);
                };
                /** @param {boolean} keep */
                const finish = (keep) => {
                    if (!stroke) return;
                    const s = stroke;
                    stroke = null;
                    dragging = false;
                    s.heard();
                    s.end();
                    if (!keep && s.wrote) chart.undo();
                };
                const scale = () => chart.metrics().scale || 1;
                /** @param {{ point: import('../../types').Point, dx: number, dy: number, event: any }} m */
                const read = (m) => ({ point: m.point, dx: m.dx / scale(), dy: m.dy / scale(), shift: !!(m.event && m.event.shiftKey) });
                offs.push(ctx.drag(grip, {
                    start: (m) => { start(m.point); },
                    move: (m) => apply(read(m)),
                    end: (m) => { apply(read(m)); finish(true); },
                    cancel: () => finish(false),
                }));
                const onKey = (/** @type {KeyboardEvent} */ e) => {
                    if (!e.key.startsWith('Arrow')) return;
                    const at = anchor();
                    if (!how.key || !at || !start(at) || !stroke) return;
                    const step = how.key(stroke.state, e);
                    if (step) { e.preventDefault(); apply(step); }
                    finish(true);
                };
                grip.addEventListener('keydown', onKey);
                offs.push(() => { grip.removeEventListener('keydown', onKey); grip.remove(); });
            };

            // ── Resize ──────────────────────────────────────────────────────────
            // One axis of resizing: the size channel beside a position channel.
            /** @param {'x' | 'y'} axis */
            const axisOf = (axis) => {
                const sizeChannel = axis === 'x' ? 'width' : 'height';
                if (!chart.scale(sizeChannel, { mark })) return null;
                const size = valueOf(chart, 'handles', { mark, channel: sizeChannel });
                if (!size) return null;
                if (!size.scale.invert) {
                    warn('scale-mismatch', `ui:handles:scale:${sizeChannel}`, `ui.handles: the "${sizeChannel}" channel of mark "${mark}" has no continuous scale to read a size back through, so it can't be resized.`);
                    return null;
                }
                if (!positions[axis]) warn('scale-mismatch', `ui:handles:anchor:${axis}`, `ui.handles: mark "${mark}" binds no invertible "${axis}" channel, so a grip resizes it about its centre.`);
                return { axis, sizeChannel, size };
            };
            const axes = resize ? /** @type {NonNullable<ReturnType<typeof axisOf>>[]} */ ([axisOf('x'), axisOf('y')].filter(Boolean)) : [];

            // The other handles of the active row (a node's ports): the mark's own and
            // its parts', on the row's table.
            const othersOf = (/** @type {number} */ index) => {
                const body = bodyOf(index);
                return chart.scene({ index }).filter((v) => v.channel != null && v.center && v.table === (body && body.table)
                    && (v.mark === mark || String(v.mark).startsWith(`${mark}/`)))
                    .map((v) => /** @type {import('../../types').Point} */ (v.center));
            };
            // Grips take the corners where another handle holds the middle of a side.
            const cornered = (/** @type {import('../../types').SceneView} */ body, /** @type {import('../../types').Point[]} */ others) => ['top', 'right', 'bottom', 'left'].some((side) => {
                const mid = anchorPoint(body, side);
                return !!mid && others.some((o) => Math.hypot(o.x - mid.x, o.y - mid.y) < TAKEN);
            });
            // Screen scale for keeping UI clearances and reaches constant on screen when shrunk.
            const screenScale = () => Math.min(1, chart.metrics().scale || 1);
            // A corner, moved out along the diagonal until it is clear of every other handle.
            /** @param {import('../../types').SceneView} body @param {string} corner @param {import('../../types').Point[]} others */
            const clearCorner = (body, corner, others) => {
                const c = anchorPoint(body, corner);
                const m = body.center;
                if (!c || !m) return c;
                const clear = CLEAR / screenScale();
                const len = Math.hypot(c.x - m.x, c.y - m.y) || 1;
                const u = { x: (c.x - m.x) / len, y: (c.y - m.y) / len };
                let out = 0;
                while (out < clear && others.some((o) => Math.hypot(c.x + u.x * out - o.x, c.y + u.y * out - o.y) < clear)) out += 1;
                return { x: c.x + u.x * out, y: c.y + u.y * out };
            };

            // A grip moves the sides it names: `{ axis, dir }` each, one on a side,
            // one or two on a corner. The opposite sides stay where they are.
            /** @param {HTMLButtonElement} grip @param {{ a: NonNullable<ReturnType<typeof axisOf>>, dir: number }[]} moves @param {() => import('../../types').Point | null} anchor */
            const resizeGrip = (grip, moves, anchor) => {
                // The box's own axis on screen, turned with it.
                const unit = (/** @type {'x' | 'y'} */ axis, /** @type {number} */ angle) => turnOffset(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, angle);
                const named = new Set(moves.map((m) => m.a.axis));
                /** @typedef {{ at: number, centred: boolean }} Placed */
                addGrip(grip, anchor, {
                    begin(index, body) {
                        const box = /** @type {import('../../types').Box} */ (body.box);
                        const center = /** @type {import('../../types').Point} */ (body.center);
                        // Where each position channel puts the box: its centre, or its leading edge.
                        /** @param {'x' | 'y'} k @returns {Placed | null} */
                        const placedOn = (k) => {
                            const pos = positions[k];
                            const at = pos && pos.scale.encode ? Number(pos.scale.encode(pos.read(index))) : NaN;
                            if (!Number.isFinite(at)) return null;
                            const lead = k === 'x' ? box.x : box.y;
                            const centre = k === 'x' ? center.x : center.y;
                            return { at, centred: !(Math.abs(at - lead) < 1) || Math.abs(at - centre) < 1 };
                        };
                        // An upright box moves only along the grip's own axes.
                        const angle = body.angle || 0;
                        return {
                            index,
                            size0: { x: box.width, y: box.height },
                            angle,
                            placed: {
                                x: angle || named.has('x') ? placedOn('x') : null,
                                y: angle || named.has('y') ? placedOn('y') : null,
                            },
                        };
                    },
                    apply(s, m) {
                        // Each side's growth, from the pointer's travel along the box's own axis.
                        const local = { x: 0, y: 0 };
                        const lead = { x: 0, y: 0 };
                        for (const { a, dir } of moves) {
                            const u = unit(a.axis, s.angle);
                            const delta = m.dx * u.x + m.dy * u.y;
                            const [lo, hi] = (a.size.scale.range || [MIN_SIZE, Infinity]).map(Number).sort((p, q) => p - q);
                            const size0 = s.size0[a.axis];
                            // Whole pixels: a pointer's position carries sub-pixel noise.
                            const next = Math.max(Math.max(MIN_SIZE, lo), Math.min(hi, Math.round(size0 + dir * delta)));
                            const grew = next - size0;
                            a.size.write(s.index, /** @type {any} */ (a.size.scale.invert)(next));
                            local[a.axis] = dir * grew / 2;
                            // A box placed by its leading edge gives back half the growth on that axis.
                            const p = s.placed[a.axis];
                            if (p && !p.centred) lead[a.axis] = grew / 2;
                        }
                        // The centre moves half the growth, turned with the box.
                        const shift = turnOffset(local.x, local.y, s.angle);
                        for (const k of /** @type {('x' | 'y')[]} */ (['x', 'y'])) {
                            const pos = positions[k], p = s.placed[k];
                            if (!pos || !p || !pos.scale.invert) continue;
                            const by = shift[k] - lead[k];
                            if (Math.abs(by) > 1e-9) pos.write(s.index, pos.scale.invert(p.at + by));
                        }
                    },
                    // Arrow keys step the sides, Shift for a larger step.
                    key(s, e) {
                        const step = /** @type {Record<string, [number, number]>} */ ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[e.key];
                        if (!step) return null;
                        const d = e.shiftKey ? 16 : 4;
                        let dx = 0, dy = 0;
                        for (const { a } of moves) {
                            const along = a.axis === 'x' ? step[0] : step[1];
                            if (!along) continue;
                            const u = unit(a.axis, s.angle);
                            dx += u.x * along * d;
                            dy += u.y * along * d;
                        }
                        return dx || dy ? { point: { x: 0, y: 0 }, dx, dy, shift: false } : null;
                    },
                });
            };

            // A grip on the middle of each side the mark sizes, while no other handle is there.
            for (const a of axes) {
                for (const dir of [-1, 1]) {
                    const grip = doc.createElement('button');
                    grip.className = 'elicit-ui-handle';
                    grip.dataset.axis = a.axis;
                    const edge = a.axis === 'x' ? (dir < 0 ? 'left' : 'right') : (dir < 0 ? 'top' : 'bottom');
                    grip.setAttribute('aria-label', `Resize from the ${edge}`);
                    resizeGrip(grip, [{ a, dir }], () => {
                        const body = active != null ? bodyOf(active) : null;
                        if (!body || active == null || cornered(body, othersOf(active))) return null;
                        return anchorPoint(body, edge);
                    });
                }
            }
            // Where a port holds a side's middle, the grips take the corners instead: all
            // four, each moving both its sides, when the mark sizes both ways; else the two
            // on one side of the sizing axis. Each sits clear of every port.
            const ax = axes.find((a) => a.axis === 'x'), ay = axes.find((a) => a.axis === 'y');
            /** @type {[string, number, number][]} corner, x way, y way */
            const corners = ax && ay ? [['top-left', -1, -1], ['top-right', 1, -1], ['bottom-left', -1, 1], ['bottom-right', 1, 1]]
                : ax ? [['bottom-left', -1, 0], ['bottom-right', 1, 0]]
                    : ay ? [['top-right', 0, -1], ['bottom-right', 0, 1]] : [];
            for (const [corner, sx, sy] of corners) {
                const grip = doc.createElement('button');
                grip.className = 'elicit-ui-handle';
                grip.dataset.axis = ax && ay ? 'xy' : ax ? 'x' : 'y';
                grip.dataset.corner = corner;
                grip.setAttribute('aria-label', `Resize from the ${corner} corner`);
                const moves = [...(ax && sx ? [{ a: ax, dir: sx }] : []), ...(ay && sy ? [{ a: ay, dir: sy }] : [])];
                resizeGrip(grip, moves, () => {
                    const body = active != null ? bodyOf(active) : null;
                    if (!body || active == null) return null;
                    const others = othersOf(active);
                    return cornered(body, others) ? clearCorner(body, corner, others) : null;
                });
            }

            // ── Rotate ──────────────────────────────────────────────────────────
            const turnValue = rotate && can.rotate(mark) ? valueOf(chart, 'handles', { mark, channel: 'angle' }) : null;
            if (turnValue && turnValue.scale.encode && !turnValue.scale.invert) {
                warn('scale-mismatch', 'ui:handles:scale:angle', `ui.handles: the "angle" channel of mark "${mark}" has no continuous scale to read an angle back through, so it can't be turned.`);
            } else if (turnValue) {
                const tv = turnValue;
                // The angle drawn, in degrees: through the scale, or the column itself.
                const drawn = (/** @type {number} */ index) => Number(tv.scale.encode ? tv.scale.encode(tv.read(index)) : tv.read(index)) || 0;
                const write = (/** @type {number} */ index, /** @type {number} */ deg) => tv.write(index, tv.scale.invert ? tv.scale.invert(deg) : deg);
                // Out from the middle of the top side, turned with the box.
                const anchor = () => {
                    const body = active != null ? bodyOf(active) : null;
                    const top = body ? anchorPoint(body, 'top') : null;
                    if (!body || !top) return null;
                    const n = turnOffset(0, -1, body.angle || 0);
                    const out = (OUT + gripSize / 2) / screenScale();
                    return { x: top.x + n.x * out, y: top.y + n.y * out };
                };
                // The pointer's direction from the centre, in degrees counter-clockwise.
                const bearing = (/** @type {import('../../types').Point} */ c, /** @type {import('../../types').Point} */ p) => Math.atan2(-(p.y - c.y), p.x - c.x) * 180 / Math.PI;
                const grip = doc.createElement('button');
                grip.className = 'elicit-ui-handle';
                grip.dataset.kind = 'rotate';
                grip.setAttribute('aria-label', 'Rotate');
                grip.appendChild(ctx.icon('rotate'));
                addGrip(grip, anchor, {
                    begin(index, body, from) {
                        const c = /** @type {import('../../types').Point} */ (body.center);
                        return { index, c, deg0: drawn(index), b0: bearing(c, from) };
                    },
                    apply(s, m) {
                        // The pointer's turn about the centre since the press, the short way round.
                        const turned = ((bearing(s.c, m.point) - s.b0 + 540) % 360) - 180;
                        let deg = s.deg0 + turned;
                        if (m.shift) deg = Math.round(deg / SNAP) * SNAP;
                        write(s.index, Math.round(deg * 100) / 100);
                    },
                    // Arrow keys turn it: left and up counter-clockwise, Shift for a larger step.
                    key(s, e) {
                        const dir = /** @type {any} */ ({ ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 })[e.key];
                        if (!dir) return null;
                        const a = (s.b0 + dir * (e.shiftKey ? SNAP : 5)) * Math.PI / 180;
                        return { point: { x: s.c.x + Math.cos(a) * 100, y: s.c.y - Math.sin(a) * 100 }, dx: 0, dy: 0, shift: false };
                    },
                });
            }

            // ── Move ────────────────────────────────────────────────────────────
            if (move && (positions.x || positions.y)) {
                const anchor = () => {
                    const body = active != null ? bodyOf(active) : null;
                    const bottom = body ? anchorPoint(body, 'bottom') : null;
                    if (!body || !bottom) return null;
                    const n = turnOffset(0, 1, body.angle || 0);
                    const out = (OUT + gripSize / 2) / screenScale();
                    return { x: bottom.x + n.x * out, y: bottom.y + n.y * out };
                };
                const grip = doc.createElement('button');
                grip.className = 'elicit-ui-handle';
                grip.dataset.kind = 'move';
                grip.setAttribute('aria-label', 'Move');
                grip.appendChild(ctx.icon('move'));
                addGrip(grip, anchor, {
                    begin(index) {
                        /** @param {'x' | 'y'} k */
                        const at = (k) => {
                            const pos = positions[k];
                            const v = pos && pos.scale.encode ? Number(pos.scale.encode(pos.read(index))) : NaN;
                            return Number.isFinite(v) ? v : null;
                        };
                        return { index, x0: at('x'), y0: at('y') };
                    },
                    apply(s, m) {
                        // Whole pixels, like a resize.
                        const dx = Math.round(m.dx), dy = Math.round(m.dy);
                        if (positions.x && s.x0 != null && positions.x.scale.invert) positions.x.write(s.index, positions.x.scale.invert(s.x0 + dx));
                        if (positions.y && s.y0 != null && positions.y.scale.invert) positions.y.write(s.index, positions.y.scale.invert(s.y0 + dy));
                    },
                    // Arrow keys move it, Shift for a larger step.
                    key(s, e) {
                        const d = /** @type {any} */ ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] })[e.key];
                        if (!d) return null;
                        const step = e.shiftKey ? 16 : 4;
                        return { point: { x: 0, y: 0 }, dx: d[0] * step, dy: d[1] * step, shift: false };
                    },
                });
            } else if (move) {
                warn('scale-mismatch', 'ui:handles:move:scale', `ui.handles: mark "${mark}" binds no "x" or "y" channel with a continuous scale to read a position back through, so it can't be moved.`);
            }

            /** @param {number | null} index */
            const setActive = (index) => {
                if (index === active) return;
                active = index;
                ctx.refresh();
            };
            // The rows that can take grips: those `on` picks, read each time, as rows come and go.
            const rows = () => {
                const picked = narrowed ? new Set(chart.scene({ ...on, mark }).map((v) => v.index)) : null;
                return chart.scene({ mark }).filter((v) => v.index != null && v.box && v.channel == null && !v.locked
                    && (!picked || picked.has(v.index)));
            };
            // The primary selected row: the lowest selected index.
            const selectedRow = () => {
                if (!chart.getSelectionAll().length) return null;
                const picked = rows().filter((v) => v.selected).map((v) => /** @type {number} */ (v.index));
                return picked.length ? Math.min(...picked) : null;
            };
            const pinned = () => grips.includes(/** @type {any} */ (doc.activeElement)) && keyboardFocus(doc.activeElement);
            const update = () => {
                if (dragging || pinned()) return;
                setActive(hovered != null ? hovered : selectedRow());
            };
            // How near the pointer must come: past a box's side to reach a grip out from it.
            const reach = gripSize + (rotate || move ? OUT + gripSize : 0);
            offs.push(ctx.onPointer((e) => {
                if (dragging) return;
                const target = /** @type {any} */ (e.event.target);
                if (target && target.closest && target.closest('.elicit-ui-handle')) return;
                if (e.type === 'leave' || !e.point) { hovered = null; update(); return; }
                if (e.type !== 'move') return;
                // A drag elsewhere on the chart: no hovered row. The selected row keeps its grips.
                if (/** @type {any} */ (e.event).buttons) { hovered = null; update(); return; }
                const near = nearestView(rows(), e.point, reach / screenScale());
                hovered = near && near.index != null ? near.index : null;
                update();
            }));
            offs.push(chart.on('select', update));
            offs.push(ctx.onRender(update));
            // Focus leaving the grips: once it has moved, show what is hovered or selected.
            /** @type {any} */
            let later = null;
            const onFocusOut = (/** @type {FocusEvent} */ e) => {
                if (grips.includes(/** @type {any} */ (e.relatedTarget))) return;
                clearTimeout(later);
                later = setTimeout(update, 0);
            };
            for (const grip of grips) grip.addEventListener('focusout', onFocusOut);
            offs.push(() => { clearTimeout(later); for (const grip of grips) grip.removeEventListener('focusout', onFocusOut); });
            update();

            return () => { offs.splice(0).forEach((off) => off()); };
        },
    };
}
