/**
 * Where an example's code folds. Two kinds, both on JavaScript and JSON:
 * - the rows of each `data` array after the first, plus GeoJSON `features` and
 *   multi-line `coordinates` arrays (`findFolds`), folded by default so long
 *   tables and map polygons don't bury the spec;
 * - any `{ … }` or `[ … ]` block that opens at the end of a line (`findBlocks`),
 *   open by default, which the reader can collapse to its first line.
 */

/** Lines `start`..`end` (0-based, inclusive) fold away; they hold `rows` rows. */
export type Fold = { start: number; end: number; rows: number; label?: string };

/** A `data` array, or a `data` object whose arrays are tables (`nodes`, `links`). */
const DATA = /(?:(["']?)data\1\s*:|\b(?:const|let|var)\s+data\s*=)\s*([[{])/g;
/** GeoJSON `features: [...]` array (e.g. inside `geojson` or `projection.domain`). */
const GEO_FEATURES = /(["']?)features\1\s*:\s*\[/g;
/** GeoJSON `coordinates: [...]` array (polygons, lines, rings). */
const GEO_COORDS = /(["']?)coordinates\1\s*:\s*\[/g;

/** Skip a string or comment starting at `i`; returns the index after it, or `i`. */
function skip(code: string, i: number): number {
  const c = code[i];
  if (c === '"' || c === "'" || c === '`') {
    for (let j = i + 1; j < code.length; j++) {
      if (code[j] === '\\') j++;
      else if (code[j] === c) return j + 1;
    }
    return code.length;
  }
  if (c === '/' && code[i + 1] === '/') {
    const end = code.indexOf('\n', i);
    return end < 0 ? code.length : end;
  }
  if (c === '/' && code[i + 1] === '*') {
    const end = code.indexOf('*/', i + 2);
    return end < 0 ? code.length : end + 2;
  }
  return i;
}

/**
 * The top level of the bracket at `open`: where each item starts, the key of
 * each value (in an object), and where it closes.
 */
function scan(code: string, open: number) {
  const items: number[] = [];
  const values: { key: string; at: number }[] = [];
  let depth = 0;
  let expecting = true;
  for (let i = open; i < code.length; ) {
    const after = skip(code, i);
    if (after !== i) {
      if (depth === 1 && expecting && !code.startsWith('/', i)) {
        items.push(i);
        expecting = false;
      }
      i = after;
      continue;
    }
    const c = code[i];
    if ('([{'.includes(c)) {
      if (depth === 1 && expecting) {
        items.push(i);
        expecting = false;
      }
      depth++;
    } else if (')]}'.includes(c)) {
      if (--depth === 0) return { items, values, close: i };
    } else if (depth === 1 && c === ',') expecting = true;
    else if (depth === 1 && c === ':' && code[open] === '{') {
      const key = code.slice(items[items.length - 1] ?? open + 1, i).replace(/["'\s]/g, '');
      const at = code.slice(i + 1).search(/\S/) + i + 1;
      values.push({ key, at });
      expecting = false;
    } else if (depth === 1 && expecting && /\S/.test(c)) {
      items.push(i);
      expecting = false;
    }
    i++;
  }
  return null;
}

export function findFolds(code: string): Fold[] {
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const folds: Fold[] = [];
  const seenStart = new Set<number>();
  const addFold = (fold: Fold) => {
    if (seenStart.has(fold.start)) return;
    seenStart.add(fold.start);
    folds.push(fold);
  };
  const foldArray = (open: number) => {
    const array = scan(code, open);
    if (!array || array.items.length < 2) return;
    const first = lineOf(array.items[0]);
    const second = lineOf(array.items[1]);
    const start = second > first ? second : first + 1;
    const closeLine = lineOf(array.close);
    // The closing bracket starts its own line, so the fold is whole lines.
    if (code.slice(lineStarts[closeLine], array.close).trim()) return;
    const end = closeLine - 1;
    const rows = array.items.filter((at) => lineOf(at) >= start).length;
    // Folding one line away saves nothing.
    if (rows && end - start >= 1) addFold({ start, end, rows });
  };
  const foldWholeArray = (open: number, minHidden: number, labelOf: (count: number, lines: number) => string) => {
    const array = scan(code, open);
    if (!array || !array.items.length) return;
    const openLine = lineOf(open);
    const closeLine = lineOf(array.close);
    if (code.slice(lineStarts[closeLine], array.close).trim()) return;
    const start = openLine + 1;
    const end = closeLine - 1;
    if (end - start + 1 < minHidden) return;
    addFold({ start, end, rows: array.items.length, label: labelOf(array.items.length, end - start + 1) });
  };

  for (const m of code.matchAll(DATA)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    if (code[open] === '[') foldArray(open);
    else {
      const object = scan(code, open);
      for (const value of object?.values ?? []) if (code[value.at] === '[') foldArray(value.at);
    }
  }
  for (const m of code.matchAll(GEO_FEATURES)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    foldWholeArray(open, 2, (n) => `${n} GeoJSON feature${n === 1 ? '' : 's'}`);
  }
  for (const m of code.matchAll(GEO_COORDS)) {
    const open = (m.index ?? 0) + m[0].length - 1;
    // Keep small 2-point MultiPoint bboxes visible; fold larger rings and paths.
    foldWholeArray(open, 4, (_n, lines) => `coordinates (${lines} lines)`);
  }
  return folds.sort((a, b) => a.start - b.start || b.end - a.end);
}

/** Lines `start`..`end` (0-based, inclusive): the line that opens a block and the line that closes it. */
export type Block = { start: number; end: number };

/** The fewest lines a block hides when closed; folding fewer saves nothing. */
const MIN_HIDDEN = 3;

/**
 * Every bracket block that opens as the last thing on its line and closes at
 * the start of a later line: `schema: {` … `},`. Blocks nest.
 */
export function findBlocks(code: string): Block[] {
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (offset: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const blocks: Block[] = [];
  for (let i = 0; i < code.length; ) {
    const after = skip(code, i);
    if (after !== i) { i = after; continue; }
    const c = code[i];
    if (c === '{' || c === '[') {
      const line = lineOf(i);
      const lineEnd = line + 1 < lineStarts.length ? lineStarts[line + 1] - 1 : code.length;
      // It must be the last thing on its line, so the closed line reads `key: { … },`.
      if (!code.slice(i + 1, lineEnd).trim()) {
        const block = scan(code, i);
        if (block) {
          const end = lineOf(block.close);
          // The closer must begin its line, so the fold is whole lines.
          if (!code.slice(lineStarts[end], block.close).trim() && end - line >= MIN_HIDDEN) blocks.push({ start: line, end });
        }
      }
    }
    i++;
  }
  return blocks.sort((a, b) => a.start - b.start);
}
