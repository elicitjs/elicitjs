/**
 * What the docs say about a keyword or an option, read from the API tables
 * (hints.generated.json, made by scripts/gen-playground-hints.mjs).
 */
import { schemaFieldPath, type Spec } from './spec';
import data from './hints.generated.json';
import { keywordsOf, walk, type Keyword, type Path, type Step } from './schema';
import { PURPOSE } from './purpose';

export type OptionDoc = { type?: string; default?: string; desc?: string };
type Entry = { route: string; summary: string; options: Record<string, OptionDoc> };

const KEYS = data.keys as Record<string, number[]>;
const ENTRIES = data.entries as Entry[];

/** The owner whose shared options a keyword's family documents. */
const OWNER: Record<string, string> = { mark: 'mark', edit: 'edit' };

/** A field schema's own keys, which no API table lists. */
const FIELD_DOCS: Record<string, OptionDoc> = {
  type: { type: '"quantitative" | "categorical" | "ordinal" | "temporal" | "boolean" | …', desc: 'The measurement type. It picks the scale and how edits write the column.' },
  domain: { type: 'array', desc: 'The values the column may take: `[min, max]` for a number, the list of categories otherwise. Axes and edits read it.' },
  default: { desc: 'The value a minted row gets when no gesture sets it.' },
  open: { type: 'boolean', desc: 'Lets an edit add a category that is not in the domain yet.' },
  key: { type: 'boolean', desc: 'Marks the column that identifies a row.' },
  to: { type: 'string', desc: 'The table a `ref` column points at.' },
};

export type Doc = {
  /** What it is called: `barY`, `fill`, `"field"`. */
  title: string;
  /** `mark`, `edit option`, `channel`, … */
  kind: string;
  summary?: string;
  type?: string;
  default?: string;
  route?: string;
};

/** A summary without the import line most API tables open with. */
const trimSummary = (s: string) => s.replace(/^Import `[^`]+` from `elicitjs`\.\s*/, '');

export function keywordDoc(key: string): { summary: string; route: string } | undefined {
  const ids = KEYS[key];
  const purpose = PURPOSE[key];
  if (!ids?.length) return purpose ? { summary: purpose.line, route: purpose.route ?? '' } : undefined;
  const withSummary = ids.map((i) => ENTRIES[i]).find((e) => e.summary) ?? ENTRIES[ids[0]];
  const summary = trimSummary(withSummary.summary);
  if (!purpose) return { summary, route: withSummary.route };
  return { summary: `${purpose.line} ${summary}`, route: purpose.route ?? withSummary.route };
}

/** An option's docs, from the first of `keys` that documents it. */
export function optionDoc(keys: string[], name: string): (OptionDoc & { route: string }) | undefined {
  for (const key of keys) {
    for (const id of KEYS[key] ?? []) {
      const e = ENTRIES[id];
      if (e.options[name]) return { ...e.options[name], route: e.route };
    }
  }
  return undefined;
}

/** The keyword a step's value is, when it is a descriptor. */
export function keywordAt(step: Step | undefined): Keyword | undefined {
  if (!step || !step.value || typeof step.value !== 'object') return undefined;
  const type = (step.value as Record<string, unknown>).type;
  if (typeof type !== 'string') return undefined;
  return keywordsOf(step.node).find((k) => k.type === type);
}

/** The keyword of the descriptor the path is in: the deepest one along it. */
export function keywordNear(spec: unknown, path: Path): string | undefined {
  const steps = walk(spec, path);
  for (let i = steps.length - 1; i >= 0; i--) {
    const kw = keywordAt(steps[i]);
    if (kw) return kw.type;
  }
  return undefined;
}

/** The keys whose docs cover the options of the object at `steps[i]`. */
export function ownerKeys(path: Path, steps: Step[], i: number): string[] {
  const kw = keywordAt(steps[i]);
  if (kw) return [kw.key, OWNER[kw.owner] ?? kw.owner].filter(Boolean);
  if (i === 0) return ['spec'];
  const seg = path[i - 1];
  const parentSeg = path[i - 2];
  if (parentSeg === 'channels') return ['channel'];
  if (seg === 'tip') return ['mark'];
  if (seg === 'axes') return ['axis'];
  if (seg === 'legend') return ['legend'];
  return [];
}

/** The docs for what sits at a path: a descriptor's keyword, or the option it is. */
export function docAt(spec: unknown, path: Path): Doc | undefined {
  const steps = walk(spec, path);
  const last = steps[steps.length - 1];
  const kw = keywordAt(last);
  if (kw) {
    const d = keywordDoc(kw.key);
    return { title: kw.type, kind: kw.owner === 'mark' ? 'mark' : kw.owner, summary: d?.summary, route: d?.route };
  }
  if (!path.length) {
    return {
      title: 'spec',
      kind: 'chart',
      summary: 'The whole chart as data: its rows, their `schema`, the `marks` that draw them, and its options. `Elicit(compile(json))` builds it.',
      route: '/json',
    };
  }
  const seg = path[path.length - 1];
  if (typeof seg === 'number') return docAt(spec, path.slice(0, -1));
  const parentSeg = path[path.length - 2];
  // A field in the schema.
  const field = schemaFieldPath(spec as Spec, path);
  if (field && path.length === field.length) {
    return { title: seg, kind: 'field', summary: 'Use a type name, a numeric pair, a list of category names or an object with field options.', route: '/schema' };
  }
  if (field && path.length === field.length + 1 && FIELD_DOCS[seg]) {
    return { title: seg, kind: 'field option', ...FIELD_DOCS[seg], summary: FIELD_DOCS[seg].desc, route: '/schema' };
  }
  if (parentSeg === 'channels') {
    const markSteps = steps.length - 3;
    const keys = [...ownerKeys(path, steps, markSteps), 'channel'];
    const d = optionDoc(keys, seg);
    return { title: seg, kind: 'channel', summary: d?.desc ?? 'A channel maps a column, or a constant, to what the mark draws.', type: d?.type, default: d?.default, route: d?.route ?? '/concepts' };
  }
  const keys = ownerKeys(path, steps, steps.length - 2);
  const d = optionDoc(keys, seg);
  if (!d) return undefined;
  const owner = keywordAt(steps[steps.length - 2]);
  return {
    title: seg,
    kind: owner ? `${owner.type} option` : steps.length === 2 ? 'chart option' : 'option',
    summary: d.desc,
    type: d.type,
    default: d.default,
    route: d.route,
  };
}
