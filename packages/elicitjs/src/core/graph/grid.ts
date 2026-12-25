// grid.ts: a drawing as cells. Each box stands in one column and one row, and
// nothing else is stored, so whatever moves, everything stays lined up: the boxes of
// a column share the edge they start at, the boxes of a row share their middle, and
// each line is as thick as its thickest box. A container is a block of cells that
// holds nothing else.
//
// Everything here runs to the right: columns follow the links, rows lie across them.
// `turnOf` turns another direction into that frame and back.
import { LABEL_ARM } from './layered.ts';
import { frameOf } from './shared.ts';
import type { Box, Point, Rect } from './shared.ts';

/** Each box's column and row, by box. */
export type Cells = { col: Int16Array, row: Int16Array };

/** A container: the boxes in it, the boxes outside it, and the containers directly inside it. */
export type Frame = { in: number[], out: number[], inner: Frame[] };

/** The room a container keeps round what it holds, by side of the frame that runs right. */
export type Pad = { left: number, right: number, top: number, bottom: number };

/** A link label's size along the links and across them. */
export type LabelSize = { along: number, across: number };

/** `rankGap` between columns, `gap` between rows, in px. */
export type Space = { gap: number, rankGap: number, pad?: Pad };

/** Where a grid puts everything, from its top left: centres, containers in the order given, and the room it takes. */
export type Drawing = { x: Float64Array, y: Float64Array, width: number, height: number, blocks: Rect[] };

/** The room links that turn in one gap need: the ends' clear legs, and a lane for each link. */
const LANES = { column: { ends: 36, lane: 12 }, row: { ends: 30, lane: 10 } };
/** Boxes this close to in line, in px, are read back into one column or row. */
const IN_LINE = 12;
const NO_PAD: Pad = { left: 0, right: 0, top: 0, bottom: 0 };

/** Turn boxes and labels into the frame where the drawing runs right, and centres back. */
export function turnOf(direction: string) {
    const frame = frameOf(direction);
    // `frameOf` turns into the frame that runs down; swapping the axes makes that run right.
    const swap = frameOf('right');
    const level = direction === 'right' || direction === 'left';
    return {
        box: (b: Box): Box => swap.box(frame.box(b)),
        back: (p: Point): Point => frame.back(swap.back(p)),
        label: (l: { w: number, h: number }): LabelSize => (level ? { along: l.w, across: l.h } : { along: l.h, across: l.w }),
    };
}

/**
 * The containers, outermost first, from the boxes each one holds (at any depth).
 * An empty one is left out.
 * @param n how many boxes there are
 */
export function framesOf(n: number, holds: number[][]): Frame[] {
    const sets = holds.filter((h) => h.length).map((h) => new Set(h)).sort((a, b) => b.size - a.size);
    const frames: Frame[] = sets.map((s) => {
        const frame: Frame = { in: [], out: [], inner: [] };
        for (let i = 0; i < n; i++) (s.has(i) ? frame.in : frame.out).push(i);
        return frame;
    });
    // Each container's parent is the smallest one before it that holds it.
    frames.forEach((f, k) => {
        for (let p = k - 1; p >= 0; p--) if (f.in.every((i) => sets[p].has(i))) { frames[p].inner.push(f); return; }
    });
    return frames;
}

/** The cells some boxes span: first and last column, first and last row. */
export function extentOf(which: number[], { col, row }: Cells): [number, number, number, number] {
    let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
    for (const i of which) {
        if (col[i] < c0) c0 = col[i];
        if (col[i] > c1) c1 = col[i];
        if (row[i] < r0) r0 = row[i];
        if (row[i] > r1) r1 = row[i];
    }
    return [c0, c1, r0, r1];
}

/** Take out the columns and rows with nothing in them, and start both at 0. Changes the cells in place. */
export function closeUp(cells: Cells): Cells {
    for (const line of [cells.col, cells.row]) {
        const used = [...new Set(line)].sort((a, b) => a - b);
        const to = new Map(used.map((v, k) => [v, k]));
        for (let i = 0; i < line.length; i++) line[i] = to.get(line[i]) as number;
    }
    return cells;
}

/**
 * Whether the cells can be drawn: no two boxes in one cell, no box inside a container
 * it is not in, and no two separate containers over each other.
 */
export function sound(cells: Cells, frames: Frame[] = []): boolean {
    const { col, row } = cells;
    const n = col.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (col[i] === col[j] && row[i] === row[j]) return false;
    if (!frames.length) return true;
    const spans = frames.map((f) => extentOf(f.in, cells));
    for (let k = 0; k < frames.length; k++) {
        const [c0, c1, r0, r1] = spans[k];
        for (const i of frames[k].out) if (col[i] >= c0 && col[i] <= c1 && row[i] >= r0 && row[i] <= r1) return false;
        // Two containers may still overlap where neither has a box.
        for (let m = k + 1; m < frames.length; m++) {
            if (frames[k].in.includes(frames[m].in[0])) continue;
            const [d0, d1, s0, s1] = spans[m];
            if (c0 <= d1 && d0 <= c1 && r0 <= s1 && s0 <= r1) return false;
        }
    }
    return true;
}

/**
 * Read a drawing into cells: boxes that start within 12 px of each other share a
 * column, boxes whose middles do share a row. Two boxes may land in one cell, so
 * check it with `sound`.
 * @param boxes where each box is, in the frame that runs right
 * @param near how close in line two boxes share a line, in px, for a drawing with small gaps
 */
export function gridOf(boxes: Box[], near: number = IN_LINE): Cells {
    const lines = (at: (b: Box) => number) => {
        const v = boxes.map(at);
        const out = new Int16Array(boxes.length);
        let line = 0;
        v.map((_, i) => i).sort((a, b) => v[a] - v[b] || a - b).forEach((i, k, order) => {
            if (k && v[i] - v[order[k - 1]] > near) line++;
            out[i] = line;
        });
        return out;
    };
    return { col: lines((b) => b.cx - b.hw), row: lines((b) => b.cy) };
}

/**
 * Set a grid out in px. The room between two neighbouring lines is the most of the
 * gap asked for, a label between two boxes side by side there, and a lane for each
 * link that turns there; where a container begins or ends, its padding comes on top.
 * @param cells closed up (`closeUp`)
 * @param boxes the sizes, in the frame that runs right
 * @param labels each link's label size, or null
 */
export function setOut(
    cells: Cells,
    boxes: Box[],
    links: [number, number][],
    labels: (LabelSize | null)[],
    frames: Frame[],
    { gap, rankGap, pad = NO_PAD }: Space,
): Drawing {
    const { col, row } = cells;
    const n = boxes.length;
    let cols = 0, rows = 0;
    for (let i = 0; i < n; i++) { cols = Math.max(cols, col[i] + 1); rows = Math.max(rows, row[i] + 1); }
    const wide = new Float64Array(cols), tall = new Float64Array(rows);
    for (let i = 0; i < n; i++) {
        wide[col[i]] = Math.max(wide[col[i]], 2 * boxes[i].hw);
        tall[row[i]] = Math.max(tall[row[i]], 2 * boxes[i].hh);
    }

    // The room before each line, by line; none before the first or after the last.
    const beforeCol = new Float64Array(cols + 1).fill(rankGap), beforeRow = new Float64Array(rows + 1).fill(gap);
    const turnsCol = new Uint16Array(cols + 1), turnsRow = new Uint16Array(rows + 1);
    links.forEach(([s, t], k) => {
        const dc = col[t] - col[s], dr = row[t] - row[s];
        const c = Math.max(col[s], col[t]), r = Math.max(row[s], row[t]);
        const label = labels[k];
        if (label && dr === 0 && Math.abs(dc) === 1) beforeCol[c] = Math.max(beforeCol[c], label.along + 2 * LABEL_ARM);
        if (label && dc === 0 && Math.abs(dr) === 1) beforeRow[r] = Math.max(beforeRow[r], label.across + 2 * LABEL_ARM);
        // A link turns in the gap before its target, coming from its source's side.
        if (dc && dr) { turnsCol[dc > 0 ? col[t] : col[s]]++; turnsRow[dr > 0 ? row[t] : row[s]]++; }
    });
    const lanes = (turns: number, { ends, lane }: { ends: number, lane: number }) => (turns ? ends + turns * lane : 0);
    for (let c = 1; c < cols; c++) beforeCol[c] = Math.max(beforeCol[c], lanes(turnsCol[c], LANES.column));
    for (let r = 1; r < rows; r++) beforeRow[r] = Math.max(beforeRow[r], lanes(turnsRow[r], LANES.row));
    beforeCol[0] = beforeRow[0] = beforeCol[cols] = beforeRow[rows] = 0;

    // The walls of the containers that begin or end at a line, one inside the other.
    const deep: Map<Frame, Pad> = new Map();
    const starts = { col: new Float64Array(cols + 1), row: new Float64Array(rows + 1) };
    const stops = { col: new Float64Array(cols + 1), row: new Float64Array(rows + 1) };
    const spans = frames.map((f) => extentOf(f.in, cells));
    for (let k = frames.length - 1; k >= 0; k--) {
        const [c0, c1, r0, r1] = spans[k];
        const d = { ...pad };
        for (const inner of frames[k].inner) {
            const [d0, d1, s0, s1] = spans[frames.indexOf(inner)], e = deep.get(inner) as Pad;
            if (d0 === c0) d.left = Math.max(d.left, pad.left + e.left);
            if (d1 === c1) d.right = Math.max(d.right, pad.right + e.right);
            if (s0 === r0) d.top = Math.max(d.top, pad.top + e.top);
            if (s1 === r1) d.bottom = Math.max(d.bottom, pad.bottom + e.bottom);
        }
        deep.set(frames[k], d);
        starts.col[c0] = Math.max(starts.col[c0], d.left);
        stops.col[c1 + 1] = Math.max(stops.col[c1 + 1], d.right);
        starts.row[r0] = Math.max(starts.row[r0], d.top);
        stops.row[r1 + 1] = Math.max(stops.row[r1 + 1], d.bottom);
    }

    const left = new Float64Array(cols), top = new Float64Array(rows);
    let width = 0, height = 0;
    for (let c = 0; c <= cols; c++) {
        width += beforeCol[c] + stops.col[c] + starts.col[c];
        if (c < cols) { left[c] = width; width += wide[c]; }
    }
    for (let r = 0; r <= rows; r++) {
        height += beforeRow[r] + stops.row[r] + starts.row[r];
        if (r < rows) { top[r] = height; height += tall[r]; }
    }
    const x = new Float64Array(n), y = new Float64Array(n);
    for (let i = 0; i < n; i++) { x[i] = left[col[i]] + boxes[i].hw; y[i] = top[row[i]] + tall[row[i]] / 2; }
    const blocks = frames.map((f, k) => {
        const d = deep.get(f) as Pad;
        let x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const i of f.in) {
            x1 = Math.max(x1, x[i] + boxes[i].hw);
            y0 = Math.min(y0, y[i] - boxes[i].hh);
            y1 = Math.max(y1, y[i] + boxes[i].hh);
        }
        return { x0: left[spans[k][0]] - d.left, y0: y0 - d.top, x1: x1 + d.right, y1: y1 + d.bottom };
    });
    return { x, y, width, height, blocks };
}

/** The boxes where a drawing puts them. */
export const boxesAt = (drawing: Drawing, boxes: Box[]): Box[] =>
    boxes.map((b, i) => ({ cx: drawing.x[i], cy: drawing.y[i], hw: b.hw, hh: b.hh }));
