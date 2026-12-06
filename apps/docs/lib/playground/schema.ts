/**
 * The spec's JSON Schema, walked alongside a spec: what may go at a path, which
 * keyword a descriptor is, and where its docs are.
 *
 * The schema is the library's own `spec.schema.json`, generated from its keyword
 * and option tables, so the playground offers exactly what `compile()` takes.
 */
import rawSchema from '@elicit-schema';

export type Schema = {
  $ref?: string;
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  anyOf?: Schema[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  required?: string[];
};

export type Path = (string | number)[];

const root = rawSchema as unknown as Schema & { $defs: Record<string, Schema> };
const defs = root.$defs;

/** The `$defs` name of each def, so a resolved node can say which keyword family it is. */
const defName = new Map<Schema, string>();
for (const [name, def] of Object.entries(defs)) defName.set(def, name);

export const SPEC_SCHEMA: Schema = root;

export function resolve(node: Schema | undefined): Schema | undefined {
  let n = node;
  for (let i = 0; n?.$ref && i < 20; i++) n = defs[n.$ref.replace('#/$defs/', '')];
  return n;
}

/** Every alternative a node allows, with refs resolved and nested anyOfs flattened. */
export function branches(node: Schema | undefined): Schema[] {
  const n = resolve(node);
  if (!n) return [];
  if (n.anyOf) return n.anyOf.flatMap(branches);
  return [n];
}

/** The `type` values a descriptor branch takes: `["bar", "barX", "barY"]`. */
export function typeValues(branch: Schema): string[] {
  const t = branch.properties?.type;
  if (!t) return [];
  if (typeof t.const === 'string') return [t.const];
  if (Array.isArray(t.enum) && branch.required?.includes('type')) return t.enum.filter((v): v is string => typeof v === 'string');
  return [];
}

/** True when a node is a slot of descriptors: objects told apart by `type`. */
export function isDescriptorSlot(node: Schema | undefined): boolean {
  return branches(node).some((b) => typeValues(b).length > 0);
}

/** Which namespace a descriptor def belongs to, from its `$defs` name. */
const FAMILY: Record<string, string> = {
  mark: 'plot',
  edit: 'edit',
  constraint: 'constraints',
  guide: 'guides',
  element: 'elements',
  look: 'looks',
  layout: 'layout',
  widget: 'widgets',
  format: 'format',
  when: 'when',
};

export type Keyword = {
  /** The `type` value: `"barY"`, `"line.draw"`. */
  type: string;
  /** The namespace it lives in: `plot`, `edit`, … */
  namespace: string;
  /** `plot.barY`: the key the docs' hints use. */
  key: string;
  /** The owner whose options it shares: `mark`, `edit`, … */
  owner: string;
  branch: Schema;
};

/** The descriptors a slot takes, one per `type` value. */
export function keywordsOf(node: Schema | undefined): Keyword[] {
  const out: Keyword[] = [];
  for (const b of branches(node)) {
    const name = defName.get(b) ?? '';
    const family = name.split('.')[0];
    const namespace = FAMILY[family] ?? family;
    for (const type of typeValues(b)) {
      out.push({ type, namespace, key: `${namespace}.${type}`, owner: family, branch: b });
    }
  }
  return out;
}

const jsonType = (v: unknown): string =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? 'number' : typeof v;

function accepts(branch: Schema, value: unknown): boolean {
  if (branch.const !== undefined) return branch.const === value;
  if (branch.enum) return branch.enum.includes(value);
  const t = branch.type;
  if (!t) return true;
  const types = Array.isArray(t) ? t : [t];
  const vt = jsonType(value);
  return types.some((x) => x === vt || (x === 'integer' && vt === 'number'));
}

/**
 * The branches that fit a value. A descriptor is matched by its `type`; anything
 * else by its JSON type. With no value (still being typed) every branch fits.
 */
export function branchesFor(node: Schema | undefined, value: unknown): Schema[] {
  const all = branches(node);
  if (value === undefined) return all;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const type = (value as Record<string, unknown>).type;
    const objects = all.filter((b) => accepts(b, value));
    if (typeof type === 'string') {
      const byType = objects.filter((b) => typeValues(b).includes(type));
      if (byType.length) return byType;
      // A slot of descriptors with an unknown type: nothing fits.
      if (objects.some((b) => typeValues(b).length)) return objects.filter((b) => !typeValues(b).length);
    }
    return objects;
  }
  return all.filter((b) => accepts(b, value));
}

/** The schema of a property of an object node. */
export function propertySchema(nodes: Schema[], key: string): Schema | undefined {
  const found: Schema[] = [];
  for (const n of nodes) {
    const p = n.properties?.[key];
    if (p) found.push(p);
    else if (n.additionalProperties && typeof n.additionalProperties === 'object') found.push(n.additionalProperties);
  }
  if (!found.length) return undefined;
  return found.length === 1 ? found[0] : { anyOf: found };
}

export function itemSchema(nodes: Schema[]): Schema | undefined {
  const found = nodes.map((n) => n.items).filter(Boolean) as Schema[];
  if (!found.length) return undefined;
  return found.length === 1 ? found[0] : { anyOf: found };
}

function child(value: unknown, key: string | number): unknown {
  if (value == null || typeof value !== 'object') return undefined;
  return (value as Record<string | number, unknown>)[key];
}

export type Step = {
  /** The schema the value at this step must match. */
  node: Schema | undefined;
  /** The branches its current value fits. */
  fits: Schema[];
  value: unknown;
};

/**
 * Walk a path from the spec root, matching each value to its schema branch.
 * Returns one step per path segment, plus the root.
 */
export function walk(spec: unknown, path: Path): Step[] {
  const steps: Step[] = [];
  let node: Schema | undefined = SPEC_SCHEMA;
  let value: unknown = spec;
  steps.push({ node, fits: branchesFor(node, value), value });
  for (const seg of path) {
    const fits = steps[steps.length - 1].fits;
    const objects = fits.filter((b) => b.type === 'object' || b.properties || b.additionalProperties);
    const arrays = fits.filter((b) => b.type === 'array' || b.items);
    node = typeof seg === 'number' ? itemSchema(arrays) : propertySchema(objects, seg);
    value = child(value, seg);
    steps.push({ node, fits: branchesFor(node, value), value });
  }
  return steps;
}

/** The properties an object at this step can take: name -> schema. */
export function propertiesAt(step: Step): Map<string, Schema> {
  const out = new Map<string, Schema>();
  for (const b of step.fits) {
    for (const [k, v] of Object.entries(b.properties ?? {})) if (!out.has(k)) out.set(k, v);
  }
  return out;
}

/** True when an object at this step takes keys of its own choosing (a schema, data rows). */
export function isOpenObject(step: Step): boolean {
  return step.fits.some((b) => b.additionalProperties !== false && !b.properties);
}

/** The literal values a node allows: enum members, consts and booleans. */
export function literalValues(node: Schema | undefined): unknown[] {
  const out: unknown[] = [];
  for (const b of branches(node)) {
    if (b.const !== undefined) out.push(b.const);
    if (b.enum) out.push(...b.enum);
    if (b.type === 'boolean') out.push(true, false);
  }
  return [...new Set(out)];
}

/** A one-word type for display: `number`, `"a" | "b"`, `object`. */
export function describe(node: Schema | undefined): string {
  const parts = new Set<string>();
  for (const b of branches(node)) {
    if (b.enum) b.enum.forEach((v) => parts.add(JSON.stringify(v)));
    else if (b.const !== undefined) parts.add(JSON.stringify(b.const));
    else if (typeValues(b).length) parts.add('descriptor');
    else if (b.properties?.fn && Object.keys(b.properties).length === 1) parts.add('{ fn }');
    else if (b.properties?.expr && Object.keys(b.properties).length === 1) parts.add('{ expr }');
    else if (b.type) parts.add(Array.isArray(b.type) ? b.type.join(' | ') : b.type);
    else if (b.items) parts.add('array');
    else if (b.properties || b.additionalProperties) parts.add('object');
  }
  if (!parts.size) return 'any';
  const list = [...parts];
  return list.length > 6 ? `${list.slice(0, 6).join(' | ')} | …` : list.join(' | ');
}

/** The JSON type a fresh value of this node most likely has. */
export function primaryType(node: Schema | undefined): 'string' | 'number' | 'boolean' | 'object' | 'array' | 'descriptor' | 'any' {
  const bs = branches(node);
  if (bs.some((b) => typeValues(b).length)) return 'descriptor';
  for (const b of bs) {
    if (b.enum || b.const !== undefined) {
      const v = b.enum ? b.enum[0] : b.const;
      if (typeof v === 'string') return 'string';
      if (typeof v === 'boolean') return 'boolean';
      if (typeof v === 'number') return 'number';
    }
    const t = Array.isArray(b.type) ? b.type[0] : b.type;
    if (t === 'string' || t === 'number' || t === 'boolean' || t === 'object' || t === 'array') return t;
    if (t === 'integer') return 'number';
    if (b.items) return 'array';
    if (b.properties || b.additionalProperties) return 'object';
  }
  return 'any';
}
