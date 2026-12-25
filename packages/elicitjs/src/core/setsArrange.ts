// setsArrange.ts — where a sets chart's items go (`layout.sets.arrange`): members
// near one another, an item out of every set it is not in, and two sets with
// nothing in common apart. Pure: boxes in, centres out. No scales, no rows.
//
// The drawing it is given is one of its candidates, and it stays unless another is
// clearly better. So a layout of its own output moves nothing, and an edit moves
// only what it has to.

export type ArrangeItem = {
    cx: number, cy: number, hw: number, hh: number,
    /** a circle, spaced by distance rather than as a box */
    round: boolean,
    /** keeps its place; the others go round it */
    fixed: boolean,
};

export type ArrangeSet = {
    /** the items directly in it, as positions in `items` */
    items: number[],
    /** the sets directly in it, as positions in `sets`; each comes earlier in the list */
    sets: number[],
    pad: { top: number, right: number, bottom: number, left: number },
    round: boolean,
    /** the box it keeps when it is empty or not sized to its members */
    box: Box | null,
};

export type ArrangeOptions = {
    /** px between two items */
    gap: number,
    /** px between a set and what is not in it */
    margin: number,
    width: number,
    height: number,
};

type Box = { cx: number, cy: number, hw: number, hh: number };
type Point = { x: number, y: number };
type Score = { clash: number, size: number };

/** px kept between an item and the edge of the plot. */
const EDGE = 16;
/** Clashes that add up to less than this, in px, count as none. */
const SLACK = 0.5;
/** A drawing with no fewer clashes must be this much smaller to replace the one there. */
const SMALLER = 0.75;
/** Steps that pull members together, and the most that then push apart what clashes. */
const PULL = 120;
const CLEAR = 280;
/** Other drawings tried a round, fewer in a large chart so the time stays bounded. */
const RESTARTS = 10;
const WORK = 20000;
const ROUNDS = 6;

/** Seeded, so one input gives one drawing. */
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** How far to move `b` off `a` to leave `room` between them: the shortest way, null when clear. */
function push(a: Box, b: Box, roundA: boolean, roundB: boolean, room: number): Point | null {
    const dx = b.cx - a.cx, dy = b.cy - a.cy;
    if (roundA && roundB) {
        const need = a.hw + b.hw + room;
        const d = Math.hypot(dx, dy);
        if (d >= need) return null;
        return d > 1e-6 ? { x: dx / d * (need - d), y: dy / d * (need - d) } : { x: need, y: 0 };
    }
    if (roundA || roundB) {
        // A circle and a box: from the box's nearest point to the circle's centre.
        const c = roundA ? a : b, r = roundA ? b : a;
        const nx = Math.max(r.cx - r.hw, Math.min(c.cx, r.cx + r.hw));
        const ny = Math.max(r.cy - r.hh, Math.min(c.cy, r.cy + r.hh));
        const ux = nx - c.cx, uy = ny - c.cy;
        const d = Math.hypot(ux, uy);
        const need = c.hw + room;
        if (d >= need) return null;
        // `ux, uy` points from the circle to the box; the move is b's.
        const s = roundA ? 1 : -1;
        if (d > 1e-6) return { x: s * ux / d * (need - d), y: s * uy / d * (need - d) };
    }
    const ox = a.hw + b.hw + room - Math.abs(dx);
    const oy = a.hh + b.hh + room - Math.abs(dy);
    if (ox <= 0 || oy <= 0) return null;
    return ox < oy ? { x: dx >= 0 ? ox : -ox, y: 0 } : { x: 0, y: dy >= 0 ? oy : -oy };
}

/**
 * New centres for the items, or null when the drawing is best left alone.
 * @param sets the sets, a set after every set inside it or holding a subset of it
 */
export function arrangeSets(items: ArrangeItem[], sets: ArrangeSet[], options: ArrangeOptions): Point[] | null {
    const { gap, margin, width, height } = options;
    const n = items.length;

    // Every item in each set, through the sets inside it.
    const holds: Set<number>[] = [];
    for (const s of sets) holds.push(new Set([...s.items, ...s.sets.flatMap((j) => [...holds[j]])]));
    // A set drawn inside another: a member of it, or one with some of the same members and no others.
    const within = (j: number, i: number): boolean => sets[i].sets.some((k) => k === j || within(j, k))
        || (j < i && holds[j].size > 0 && [...holds[j]].every((m) => holds[i].has(m)));
    const inner: number[][] = sets.map((_, i) => sets.map((__, j) => j).filter((j) => j < i && within(j, i)));
    // Pairs of sets with nothing in common, which must not overlap.
    const apart: [number, number][] = [];
    for (let i = 0; i < sets.length; i++) {
        for (let j = 0; j < i; j++) {
            // An empty set is in the way where it is drawn, and stays there.
            if ((!holds[i].size && !holds[j].size) || inner[i].includes(j)) continue;
            if (![...holds[j]].some((m) => holds[i].has(m))) apart.push([j, i]);
        }
    }
    /** The sets with members that keep their own size. */
    const kept = sets.map((_, s) => s).filter((s) => sets[s].box && sets[s].items.length);
    // Items in the same sets belong together.
    const groups: Map<string, number[]> = new Map();
    const setsOf: number[][] = items.map((_, i) => sets.map((__, s) => s).filter((s) => holds[s].has(i)));
    setsOf.forEach((own, i) => {
        const key = own.join(',');
        const g = groups.get(key);
        if (g) g.push(i); else groups.set(key, [i]);
    });

    const boxOf = (p: Point[], i: number): Box => ({ cx: p[i].x, cy: p[i].y, hw: items[i].hw, hh: items[i].hh });
    /** Each set's box around its members, as the fit will draw it. */
    const boxes = (p: Point[]): (Box | null)[] => {
        const out: (Box | null)[] = [];
        sets.forEach((s, k) => {
            if (s.box) { out.push(s.box); return; }
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            const take = (b: Box | null) => {
                if (!b) return;
                x0 = Math.min(x0, b.cx - b.hw); x1 = Math.max(x1, b.cx + b.hw);
                y0 = Math.min(y0, b.cy - b.hh); y1 = Math.max(y1, b.cy + b.hh);
            };
            for (const m of s.items) take(boxOf(p, m));
            for (const j of inner[k]) take(out[j]);
            if (!Number.isFinite(x0)) { out.push(null); return; }
            if (s.round) {
                const r = Math.hypot((x1 - x0) / 2, (y1 - y0) / 2) + Math.max(s.pad.top, s.pad.right, s.pad.bottom, s.pad.left);
                out.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: r, hh: r });
                return;
            }
            x0 -= s.pad.left; x1 += s.pad.right; y0 -= s.pad.top; y1 += s.pad.bottom;
            out.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 });
        });
        return out;
    };

    /** Can these two items not touch? Asked first: nearly every pair is far apart. */
    const far = (p: Point[], i: number, j: number) => Math.abs(p[i].x - p[j].x) >= items[i].hw + items[j].hw + gap
        || Math.abs(p[i].y - p[j].y) >= items[i].hh + items[j].hh + gap;
    /** The same of an item and a set's box. */
    const clear = (p: Point[], i: number, b: Box) => Math.abs(p[i].x - b.cx) >= items[i].hw + b.hw + margin
        || Math.abs(p[i].y - b.cy) >= items[i].hh + b.hh + margin;
    const inside = (p: Point, i: number): Point => {
        const mx = items[i].hw + EDGE, my = items[i].hh + EDGE;
        return {
            x: mx < width - mx ? Math.max(mx, Math.min(p.x, width - mx)) : width / 2,
            y: my < height - my ? Math.max(my, Math.min(p.y, height - my)) : height / 2,
        };
    };
    /** How far item `i` is past the walls of the sets that keep their own size. */
    const walled = (p: Point[], i: number): Point => {
        let x = p[i].x, y = p[i].y;
        for (const s of kept) {
            const { box: b, pad } = sets[s] as ArrangeSet & { box: Box };
            if (!sets[s].items.includes(i)) continue;
            const x0 = b.cx - b.hw + pad.left + items[i].hw, x1 = b.cx + b.hw - pad.right - items[i].hw;
            const y0 = b.cy - b.hh + pad.top + items[i].hh, y1 = b.cy + b.hh - pad.bottom - items[i].hh;
            x = x0 > x1 ? b.cx : Math.max(x0, Math.min(x, x1));
            y = y0 > y1 ? b.cy : Math.max(y0, Math.min(y, y1));
        }
        return { x: x - p[i].x, y: y - p[i].y };
    };
    const size = (v: Point | null) => (v ? Math.hypot(v.x, v.y) : 0);

    /** How much is wrong with a drawing, in px, and how large its sets are. */
    const score = (p: Point[]): Score => {
        const box = boxes(p);
        let clash = 0, total = 0;
        for (let i = 0; i < n; i++) {
            if (!items[i].fixed) { const q = inside(p[i], i); clash += Math.hypot(q.x - p[i].x, q.y - p[i].y) + (kept.length ? size(walled(p, i)) : 0); }
            for (let j = 0; j < i; j++) {
                if ((items[i].fixed && items[j].fixed) || far(p, i, j)) continue;
                clash += size(push(boxOf(p, j), boxOf(p, i), items[j].round, items[i].round, gap));
            }
            box.forEach((b, s) => {
                if (b && !clear(p, i, b) && !holds[s].has(i)) clash += size(push(b, boxOf(p, i), sets[s].round, items[i].round, margin));
            });
        }
        for (const [a, b] of apart) {
            const A = box[a], B = box[b];
            if (A && B) clash += size(push(A, B, sets[a].round, sets[b].round, margin));
        }
        for (const b of box) if (b) total += b.hw + b.hh;
        return { clash, size: total };
    };
    const better = (a: Score, b: Score) => (a.clash < b.clash - SLACK
        || (a.clash <= b.clash + SLACK && a.size < b.size * SMALLER));

    /** Pull members together, less at each step, then only push apart what clashes. */
    const relax = (from: Point[], pull: boolean): Point[] => {
        const p = from.map((q) => ({ ...q }));
        let most = 0;
        const move = (i: number, dx: number, dy: number) => {
            if (items[i].fixed) return;
            p[i].x += dx; p[i].y += dy;
            most = Math.max(most, Math.abs(dx), Math.abs(dy));
        };
        for (let step = pull ? 0 : PULL; step < PULL + CLEAR; step++) {
            const heat = Math.max(0, 1 - step / PULL);
            most = 0;
            if (heat > 0) {
                const middle = (list: number[]) => ({
                    x: list.reduce((a, i) => a + p[i].x, 0) / list.length,
                    y: list.reduce((a, i) => a + p[i].y, 0) / list.length,
                });
                const centres = holds.map((h) => (h.size ? middle([...h]) : null));
                for (const [, g] of groups) {
                    if (!setsOf[g[0]].length) continue;
                    const c = middle(g);
                    for (const i of g) {
                        const own = setsOf[i].map((s) => centres[s]).filter((q): q is Point => !!q);
                        const tx = own.reduce((a, q) => a + q.x, 0) / own.length;
                        const ty = own.reduce((a, q) => a + q.y, 0) / own.length;
                        move(i, ((tx - p[i].x) * 0.12 + (c.x - p[i].x) * 0.1) * heat, ((ty - p[i].y) * 0.12 + (c.y - p[i].y) * 0.1) * heat);
                    }
                }
            }
            // Two sets with nothing in common: each goes half the way, with all it holds.
            const box = boxes(p);
            for (const [a, b] of apart) {
                const A = box[a], B = box[b];
                const v = A && B ? push(A, B, sets[a].round, sets[b].round, margin) : null;
                if (!v) continue;
                for (const i of holds[a]) move(i, -v.x * 0.3, -v.y * 0.3);
                for (const i of holds[b]) move(i, v.x * 0.3, v.y * 0.3);
            }
            // An item and a set it is not in: the item goes most of the way, the set gives a little.
            const now = boxes(p);
            now.forEach((b, s) => {
                if (!b) return;
                for (let i = 0; i < n; i++) {
                    if (clear(p, i, b) || holds[s].has(i)) continue;
                    const v = push(b, boxOf(p, i), sets[s].round, items[i].round, margin);
                    if (!v) continue;
                    move(i, v.x * 0.55, v.y * 0.55);
                    if (heat > 0 || items[i].fixed) for (const m of holds[s]) move(m, -v.x * 0.1, -v.y * 0.1);
                }
            });
            for (let i = 0; i < n; i++) {
                for (let j = 0; j < i; j++) {
                    if (far(p, i, j)) continue;
                    const v = push(boxOf(p, j), boxOf(p, i), items[j].round, items[i].round, gap);
                    if (!v) continue;
                    const share = items[i].fixed ? 0 : items[j].fixed ? 1 : 0.5;
                    move(i, v.x * share, v.y * share);
                    move(j, -v.x * (1 - share), -v.y * (1 - share));
                }
            }
            for (let i = 0; i < n; i++) {
                if (items[i].fixed) continue;
                if (kept.length) { const v = walled(p, i); p[i].x += v.x; p[i].y += v.y; }
                p[i] = inside(p[i], i);
            }
            if (!heat && most < 0.01) break;
        }
        return p;
    };

    const restarts = Math.min(RESTARTS, Math.floor(WORK / (n * n)));
    const random = mulberry32(n * 7919 + sets.length);
    const scatter = (): Point[] => {
        const out: Point[] = [];
        for (const g of groups.values()) {
            const c = { x: width * (0.1 + 0.8 * random()), y: height * (0.1 + 0.8 * random()) };
            g.forEach((i, k) => {
                const a = k * 2.4;
                out[i] = items[i].fixed ? { x: items[i].cx, y: items[i].cy }
                    : { x: c.x + Math.cos(a) * 12 * Math.sqrt(k), y: c.y + Math.sin(a) * 12 * Math.sqrt(k) };
            });
        }
        return out;
    };

    let best = items.map((it) => ({ x: it.cx, y: it.cy }));
    let at = score(best);
    let moved = false;
    // Until nothing it tries is better, which is what makes its own output stand.
    for (let round = 0; round < ROUNDS; round++) {
        let next = best, nextAt = at;
        const consider = (p: Point[]) => {
            const s = score(p);
            if (better(s, nextAt)) { next = p; nextAt = s; }
        };
        // First only what clashes moves, then members gather, then other drawings.
        consider(relax(best, false));
        consider(relax(best, true));
        for (let k = 0; k < restarts && nextAt.clash > SLACK; k++) consider(relax(scatter(), true));
        if (next === best) break;
        best = next;
        at = nextAt;
        moved = true;
    }
    return moved ? best : null;
}
