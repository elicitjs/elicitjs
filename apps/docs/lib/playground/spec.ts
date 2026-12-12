/**
 * Facts about the spec being edited that the schema cannot know: its fields,
 * tables and marks.
 */
import type { Path } from './schema';

export type Spec = Record<string, unknown>;
export type Field = { name: string; type?: string; domain?: unknown[] };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function channelField(binding: unknown): string | undefined {
  if (typeof binding === 'string') return binding;
  return isObject(binding) && typeof binding.field === 'string' ? binding.field : undefined;
}

function schemaTables(spec: Spec): Spec | undefined {
  const schema = spec.schema;
  if (!isObject(schema) || (schema.structure !== 'table' && schema.structure !== 'network')) return;
  return isObject(schema.tables) ? schema.tables : {};
}

/** The field under the caret. Table metadata such as role is outside the field map. */
export function schemaFieldPath(spec: Spec, path: Path): Path | undefined {
  if (!isObject(spec) || path[0] !== 'schema' || typeof path[1] !== 'string') return;
  const tables = schemaTables(spec);
  if (!tables) return path.slice(0, 2);
  if (path[1] !== 'tables' || typeof path[2] !== 'string') return;
  const table = tables[path[2]];
  if (!isObject(table)) return;
  if (isObject(table.fields)) {
    if (path[3] !== 'fields' || typeof path[4] !== 'string') return;
    return path.slice(0, 5);
  }
  if (typeof path[3] === 'string') return path.slice(0, 4);
}

/** The field schemas of a table: the flat schema, or one table of a structure. */
function fieldTable(spec: Spec, table?: string): Record<string, unknown> {
  const schema = spec.schema;
  if (!isObject(schema)) return {};
  const tables = schemaTables(spec);
  if (tables) {
    const role = table ?? (schema.structure === 'network' ? 'nodes' : 'data');
    const t = tables[role] ?? Object.values(tables).find(t => isObject(t) && t.role === role);
    if (!isObject(t)) return {};
    return isObject(t.fields) ? t.fields : t;
  }
  return schema;
}

export function fieldsOf(spec: Spec, table?: string): Field[] {
  return Object.entries(fieldTable(spec, table)).map(([name, f]) => {
    if (typeof f === 'string') return { name, type: f };
    if (Array.isArray(f)) return { name, type: typeof f[0] === 'string' ? 'categorical' : 'quantitative', domain: f };
    return {
      name,
      type: isObject(f) && typeof f.type === 'string' ? f.type : undefined,
      domain: isObject(f) && Array.isArray(f.domain) ? f.domain : undefined,
    };
  });
}

// A link mark without a table reads the sole links table, even when it has
// a custom name. Avoid guessing while a draft has several possible joins.
export function fieldsForMark(spec: Spec, mark: unknown): Field[] {
  if (!isObject(mark)) return fieldsOf(spec);
  if (typeof mark.table === 'string') return fieldsOf(spec, mark.table);
  if (mark.type !== 'link') return fieldsOf(spec);
  const links = Object.entries(schemaTables(spec) ?? {}).filter(([name, table]) => {
    if (!isObject(table)) return false;
    if (name === 'links' || table.role === 'links') return true;
    const fields = isObject(table.fields) ? table.fields : table;
    return Object.values(fields).some(f => {
      const type = isObject(f) ? f.type : f;
      return type === 'source' || type === 'target' || type === 'parent' || type === 'child';
    });
  });
  return links.length === 1 ? fieldsOf(spec, links[0][0]) : [];
}

export function tablesOf(spec: Spec): string[] {
  return Object.keys(schemaTables(spec) ?? {});
}

/** The columns in the data rows that the schema does not declare yet. */
export function undeclaredColumns(spec: Spec): string[] {
  // The declare-column helper writes to the top-level field map only.
  if (schemaTables(spec)) return [];
  const declared = new Set(fieldsOf(spec).map((f) => f.name));
  const rows = Array.isArray(spec.data) ? spec.data : [];
  const out = new Set<string>();
  for (const row of rows.slice(0, 50)) {
    if (isObject(row)) for (const k of Object.keys(row)) if (!declared.has(k)) out.add(k);
  }
  return [...out];
}

/** A column's type, guessed from its values. */
export function guessType(spec: Spec, column: string): { type: string; domain?: unknown[] } {
  const rows = Array.isArray(spec.data) ? spec.data : [];
  const values = rows.map((r) => (isObject(r) ? r[column] : undefined)).filter((v) => v != null);
  if (values.length && values.every((v) => typeof v === 'number')) {
    const nums = values as number[];
    const max = Math.max(...nums);
    return { type: 'quantitative', domain: [Math.min(0, ...nums), niceCeil(max)] };
  }
  if (values.length && values.every((v) => typeof v === 'boolean')) return { type: 'boolean' };
  if (values.length && values.every((v) => typeof v === 'string' && /^\d{4}-\d\d(-\d\d)?/.test(v))) return { type: 'temporal' };
  return { type: 'categorical', domain: [...new Set(values)] };
}

function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

/** The path of the mark a path sits inside: `['marks', 0]`, or a composite's part. */
export function markPathOf(path: Path): Path | null {
  let found: Path | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    if ((path[i] === 'marks' || path[i] === 'parts') && typeof path[i + 1] === 'number') {
      found = path.slice(0, i + 2);
      // Nested arrays of marks: marks[0][1].
      let j = i + 2;
      while (typeof path[j] === 'number') found = path.slice(0, ++j);
    }
  }
  return found;
}

export function getAt(spec: unknown, path: Path): unknown {
  let v = spec;
  for (const seg of path) {
    if (v == null || typeof v !== 'object') return undefined;
    v = (v as Record<string | number, unknown>)[seg];
  }
  return v;
}

/** Every mark in the spec, with its path. */
export function marksOf(spec: Spec): { path: Path; mark: Record<string, unknown> }[] {
  const out: { path: Path; mark: Record<string, unknown> }[] = [];
  const visit = (v: unknown, path: Path) => {
    if (Array.isArray(v)) v.forEach((x, i) => visit(x, [...path, i]));
    else if (isObject(v)) {
      out.push({ path, mark: v });
      if (Array.isArray(v.parts)) visit(v.parts, [...path, 'parts']);
    }
  };
  visit(spec.marks, ['marks']);
  return out;
}

/** The `type` values of every edit anywhere in a mark: its `edits` and each channel's `edit`. */
export function editsOf(mark: Record<string, unknown>): string[] {
  const out: string[] = [];
  const add = (e: unknown) => {
    if (Array.isArray(e)) e.forEach(add);
    else if (isObject(e) && typeof e.type === 'string') out.push(e.type);
  };
  add(mark.edits);
  if (isObject(mark.channels)) for (const c of Object.values(mark.channels)) if (isObject(c)) add(c.edit);
  return out;
}

/** Parse a warning's path, `marks[0].channels.y.edit`, into segments. */
export function parsePath(s: string): Path {
  const out: Path = [];
  for (const m of s.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    if (m[2] != null) out.push(Number(m[2]));
    else out.push(m[1]);
  }
  return out;
}

export function formatPath(path: Path): string {
  return path.reduce<string>((s, seg) => (typeof seg === 'number' ? `${s}[${seg}]` : s ? `${s}.${seg}` : seg), '');
}

/** Edit distance, for "did you mean". */
export function distance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** The closest names to a misspelt one, best first. */
export function closest(name: string, options: string[], max = 3): string[] {
  const limit = Math.max(2, Math.floor(name.length / 3));
  return options
    .map((o) => ({ o, d: distance(name, o) }))
    .filter((x) => x.d <= limit || x.o.toLowerCase().startsWith(name.toLowerCase()))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((x) => x.o);
}
