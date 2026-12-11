/**
 * The playground's helpers: what can be added or set where the caret is, and
 * what to try next given the spec so far. Each one is a text change to the JSON,
 * so it lands in the editor, undoes like typing, and teaches the spec's form.
 */
import type { EditorState } from '@codemirror/state';
import { appendAt, CARET, setAt, type Change } from './edits';
import { keywordAt, keywordDoc, optionDoc, ownerKeys } from './hints';
import { describe, keywordsOf, literalValues, primaryType, propertiesAt, propertySchema, resolve, walk, SPEC_SCHEMA, type Keyword, type Path } from './schema';
import { channelField, editsOf, fieldsOf, getAt, guessType, markPathOf, marksOf, undeclaredColumns, type Spec } from './spec';
import { templateFor } from './templates';

export type Choice = {
  label: string;
  detail?: string;
  summary?: string;
  route?: string;
  /** Opens completion after applying, for a value still to fill in. */
  complete?: boolean;
  run: (state: EditorState) => Change | null;
};

export type Helper = {
  id: string;
  label: string;
  /** A short noun for the menu's title: "mark", "channel". */
  noun: string;
  choices: Choice[];
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Keywords a slot takes, by the schema node at a spec path's items or value. */
function slotKeywords(def: string): Keyword[] {
  return keywordsOf({ $ref: `#/$defs/${def}` });
}

/** Common first, then the rest alphabetically. */
function ranked(kws: Keyword[], common: string[]): Keyword[] {
  const rank = (t: string) => {
    const i = common.indexOf(t);
    return i < 0 ? common.length : i;
  };
  return [...kws].sort((a, b) => rank(a.type) - rank(b.type) || a.type.localeCompare(b.type));
}

function keywordChoice(kw: Keyword, spec: Spec, run: (value: Record<string, unknown>) => (s: EditorState) => Change | null): Choice {
  const d = keywordDoc(kw.key);
  return { label: kw.type, detail: kw.owner, summary: d?.summary, route: d?.route, run: run(templateFor(kw, spec)) };
}

const COMMON_MARKS = ['bar', 'point', 'line', 'area', 'text', 'rule', 'tick', 'needle', 'arc', 'dotStack', 'rect', 'trend', 'waffle'];
const COMMON_EDITS = ['move', 'create', 'remove', 'resize', 'slide', 'line.draw', 'line.sweep', 'rank', 'toggle', 'cycle', 'select', 'brushRect'];
const COMMON_CONSTRAINTS = ['clamp', 'maintainSum', 'snap', 'monotonic', 'count', 'ordering', 'unique'];
const COMMON_GUIDES = ['rule', 'region', 'remaining', 'crosshair', 'tip', 'prompt'];
const CHART_OPTIONS = ['title', 'subtitle', 'caption', 'width', 'height', 'renderer', 'theme', 'margins', 'motion', 'effects', 'axes', 'view'];

/** The mark the caret is in, or the first mark. */
function targetMark(spec: Spec, path: Path): Path | null {
  return markPathOf(path) ?? marksOf(spec)[0]?.path ?? null;
}

// Adding an edit expands a short binding and keeps the original field.
function withEdit(spec: Spec, path: Path, edit: unknown) {
  const binding = getAt(spec, path);
  return (s: EditorState) => typeof binding === 'string'
    ? setAt(s, path, { field: binding, edit })
    : setAt(s, [...path, 'edit'], edit);
}

/** The helpers for the caret's place in the spec. */
export function helpersAt(spec: Spec, path: Path): Helper[] {
  const out: Helper[] = [];
  const isWidget = isObject(spec.widget);
  const markPath = markPathOf(path);
  const mark = markPath ? (getAt(spec, markPath) as Record<string, unknown> | undefined) : undefined;

  // Inside a channel: its field, and an edit on it.
  const chanAt = path.indexOf('channels');
  const inChannel = markPath && chanAt === markPath.length && typeof path[chanAt + 1] === 'string';
  if (markPath && inChannel) {
    const chan = path[chanAt + 1] as string;
    const chanPath = [...markPath, 'channels', chan];
    const fieldPath = typeof getAt(spec, chanPath) === 'string' ? chanPath : [...chanPath, 'field'];
    const table = getAt(spec, [...markPath, 'table']) as string | undefined;
    out.push({
      id: 'field',
      label: `${chan} ← field`,
      noun: 'field',
      choices: fieldsOf(spec, table).map((f) => ({
        label: f.name,
        detail: f.type,
        summary: f.domain ? `Domain: \`${JSON.stringify(f.domain)}\`` : undefined,
        run: (s) => setAt(s, fieldPath, f.name),
      })),
    });
    out.push({
      id: 'channel-edit',
      label: `Edit on ${chan}`,
      noun: 'edit',
      choices: ranked(slotKeywords('slot.edit'), COMMON_EDITS).map((kw) =>
        keywordChoice(kw, spec, (v) => withEdit(spec, chanPath, v))
      ),
    });
  }

  // Inside a mark: channels, edits and its style options.
  if (markPath && mark && typeof mark.type === 'string') {
    const steps = walk(spec, markPath);
    const channelsNode = propertySchema(steps[steps.length - 1].fits, 'channels');
    const channelProps = channelsNode ? propertiesAt({ node: channelsNode, fits: [resolve(channelsNode)!], value: undefined }) : new Map();
    const present = new Set(Object.keys(isObject(mark.channels) ? mark.channels : {}));
    const kwKey = `plot.${mark.type}`;
    const channelNames = [...channelProps.keys()].filter((c) => !present.has(c));
    const documented = channelNames.filter((c) => optionDoc([kwKey], c));
    const rest = channelNames.filter((c) => !documented.includes(c));
    out.push({
      id: 'channel',
      label: 'Channel',
      noun: 'channel',
      choices: [...documented, ...rest].map((c) => {
        const d = optionDoc([kwKey, 'mark', 'channel'], c);
        return { label: c, detail: d ? 'channel' : undefined, summary: d?.desc, complete: true, run: (s) => setAt(s, [...markPath, 'channels', c], CARET) };
      }),
    });
    out.push({
      id: 'mark-edit',
      label: 'Edit',
      noun: 'edit',
      choices: ranked(slotKeywords('slot.edit'), COMMON_EDITS).map((kw) =>
        keywordChoice(kw, spec, (v) => (s) => appendAt(s, [...markPath, 'edits'], v))
      ),
    });
    const props = propertiesAt(steps[steps.length - 1]);
    const STYLE = ['fill', 'stroke', 'opacity', 'strokeWidth', 'size', 'tip', 'cornerRadius', 'curve', 'handles', 'id'];
    const styleChoices: Choice[] = [];
    for (const name of STYLE) {
      if (!props.has(name) || name in mark) continue;
      const d = optionDoc([kwKey, 'mark'], name);
      const start: unknown =
        name === 'fill' ? '#50AEB7' : name === 'stroke' ? '#2B5D87' : name === 'opacity' ? 0.8 : name === 'strokeWidth' ? 2 : name === 'size' ? 6 : name === 'tip' ? true : name === 'cornerRadius' ? 3 : name === 'curve' ? CARET : name === 'handles' ? true : CARET;
      styleChoices.push({ label: name, detail: d?.type, summary: d?.desc, complete: start === CARET, run: (s) => setAt(s, [...markPath, name], start) });
    }
    if (styleChoices.length) out.push({ id: 'style', label: 'Style', noun: 'option', choices: styleChoices });
  }

  // Inside any other descriptor (an edit, a constraint, a guide, a widget): its unset options.
  const steps = walk(spec, path);
  for (let i = steps.length - 1; i >= 0; i--) {
    const kw = keywordAt(steps[i]);
    if (!kw) continue;
    if (kw.owner === 'mark') break;
    const at = path.slice(0, i);
    const value = steps[i].value as Record<string, unknown>;
    const keys = ownerKeys(at, steps, i);
    const choices: Choice[] = [];
    for (const [name, node] of propertiesAt(steps[i])) {
      if (name === 'type' || name in value) continue;
      const d = optionDoc(keys, name);
      const kind = primaryType(node);
      const lits = literalValues(node);
      const start: unknown =
        lits.length && typeof lits[0] !== 'boolean' ? CARET : kind === 'number' ? 0 : kind === 'boolean' ? true : kind === 'array' ? [] : kind === 'object' ? {} : kind === 'descriptor' ? { type: CARET } : CARET;
      choices.push({
        label: name,
        detail: d?.type ?? describe(node),
        summary: d?.desc,
        route: d?.route,
        complete: start === CARET || (typeof start === 'object' && start !== null && (start as Record<string, unknown>).type === CARET),
        run: (s) => setAt(s, [...at, name], start),
      });
    }
    // Documented options first.
    choices.sort((a, b) => Number(!!b.summary) - Number(!!a.summary));
    if (choices.length) out.push({ id: 'options', label: `${kw.type} options`, noun: 'option', choices });
    break;
  }

  // In the schema: declare the data's columns.
  if (path[0] === 'schema' || path[0] === 'data') {
    const cols = undeclaredColumns(spec);
    if (cols.length) {
      out.push({
        id: 'declare',
        label: 'Declare column',
        noun: 'column',
        choices: cols.map((c) => ({ label: c, detail: guessType(spec, c).type, run: (s) => setAt(s, ['schema', c], guessType(spec, c)) })),
      });
    }
  }
  if (path[0] === 'schema' && path.length >= 2 && typeof path[1] === 'string') {
    const field = path[1];
    const input = getAt(spec, ['schema', field]);
    const setType = (type: string) => (s: EditorState) => {
      if (typeof input === 'string') return setAt(s, ['schema', field], type);
      if (Array.isArray(input)) return setAt(s, ['schema', field], { type, domain: input });
      return setAt(s, ['schema', field, 'type'], type);
    };
    out.push({
      id: 'field-type',
      label: `${field}: type`,
      noun: 'type',
      choices: ['quantitative', 'categorical', 'ordinal', 'temporal', 'boolean'].map((t) => ({ label: t, run: setType(t) })),
    });
  }
  if (path[0] === 'data' && Array.isArray(spec.data) && spec.data.length) {
    const last = spec.data[spec.data.length - 1];
    out.push({
      id: 'row',
      label: 'Row',
      noun: 'row',
      choices: [{ label: 'Add a row', detail: 'copy of the last', run: (s) => appendAt(s, ['data'], last) }],
    });
  }

  // Always: add to the chart.
  if (isWidget) {
    out.push({
      id: 'widget',
      label: 'Widget',
      noun: 'widget',
      choices: keywordsOf(SPEC_SCHEMA.properties!.widget).map((kw) =>
        keywordChoice(kw, spec, (v) => (s) => setAt(s, ['widget'], { ...v, question: (spec.widget as Record<string, unknown>).question ?? v.question }))
      ),
    });
  } else {
    out.push({
      id: 'mark',
      label: 'Mark',
      noun: 'mark',
      choices: ranked(slotKeywords('slot.marks'), COMMON_MARKS).map((kw) => keywordChoice(kw, spec, (v) => (s) => appendAt(s, ['marks'], v))),
    });
    const target = targetMark(spec, path);
    if (!markPath && target) {
      out.push({
        id: 'edit',
        label: 'Edit',
        noun: 'edit',
        choices: ranked(slotKeywords('slot.edit'), COMMON_EDITS).map((kw) =>
          keywordChoice(kw, spec, (v) => (s) => appendAt(s, [...target, 'edits'], v))
        ),
      });
    }
    out.push({
      id: 'constraint',
      label: 'Constraint',
      noun: 'constraint',
      choices: ranked(slotKeywords('slot.constraints'), COMMON_CONSTRAINTS).map((kw) => keywordChoice(kw, spec, (v) => (s) => appendAt(s, ['constraints'], v))),
    });
    out.push({
      id: 'guide',
      label: 'Guide',
      noun: 'guide',
      choices: ranked(slotKeywords('slot.guides'), COMMON_GUIDES).map((kw) => keywordChoice(kw, spec, (v) => (s) => appendAt(s, ['guides'], v))),
    });
    out.push({
      id: 'look',
      label: 'Look',
      noun: 'look',
      choices: slotKeywords('slot.looks').map((kw) => keywordChoice(kw, spec, (v) => (s) => appendAt(s, ['looks'], v))),
    });
  }
  const unset = CHART_OPTIONS.filter((k) => !(k in spec));
  out.push({
    id: 'option',
    label: 'Chart option',
    noun: 'option',
    choices: unset.map((k) => {
      const d = optionDoc(['spec'], k);
      const start: unknown =
        k === 'title' ? 'A title' : k === 'subtitle' ? 'A subtitle' : k === 'caption' ? 'A caption under the chart.' : k === 'width' ? 420 : k === 'height' ? 260 : k === 'renderer' ? 'canvas' : k === 'theme' ? CARET : k === 'margins' ? { top: 16, right: 16, bottom: 32, left: 40 } : k === 'motion' ? true : k === 'axes' ? { x: { title: 'x' }, y: { title: 'y' } } : {};
      return { label: k, detail: d?.type, summary: d?.desc, route: d?.route, complete: start === CARET, run: (s) => setAt(s, [k], start) };
    }),
  });
  return out.filter((h) => h.choices.length);
}

export type Suggestion = {
  id: string;
  /** What to try, with `code` in backticks. */
  text: string;
  /** What it does for the person answering. */
  why: string;
  run: (state: EditorState) => Change | null;
};

/** The value channel of a mark: the one its edits most likely write. */
function valueChannel(mark: Record<string, unknown>, spec: Spec): string | null {
  const channels = isObject(mark.channels) ? mark.channels : {};
  const fields = fieldsOf(spec, typeof mark.table === 'string' ? mark.table : undefined);
  const typeOf = (c: string) => {
    const field = channelField(channels[c]);
    const f = fields.find((x) => x.name === field);
    return f?.type;
  };
  for (const c of ['y', 'x', 'theta', 'radius', 'size']) {
    if (c in channels && (typeOf(c) === 'quantitative' || typeOf(c) === 'temporal')) return c;
  }
  return 'y' in channels ? 'y' : 'x' in channels ? 'x' : null;
}

/** What to try next, given what the spec has so far. Best first. */
export function suggestionsFor(spec: Spec): Suggestion[] {
  const out: Suggestion[] = [];
  if (isObject(spec.widget)) {
    if (!spec.caption) out.push({ id: 'caption', text: 'Add a `caption`', why: 'Explain the scale under the question.', run: (s) => setAt(s, ['caption'], 'What the ends of the scale mean.') });
    const w = spec.widget as Record<string, unknown>;
    if (w.type !== 'likert') out.push({ id: 'likert', text: 'Switch to a `likert` widget', why: 'Ask for agreement on a labelled scale.', run: (s) => setAt(s, ['widget'], { type: 'likert', question: w.question ?? 'How much do you agree?' }) });
    if (w.type !== 'allocation') out.push({ id: 'allocation', text: 'Switch to an `allocation` widget', why: 'Ask how a total splits across options.', run: (s) => setAt(s, ['widget'], { type: 'allocation', question: w.question ?? 'Split 100 points.', options: ['A', 'B', 'C'], total: 100 }) });
    return out;
  }
  const cols = undeclaredColumns(spec);
  if (cols.length) {
    out.push({
      id: 'declare',
      text: `Declare ${cols.map((c) => `\`${c}\``).join(', ')} in \`schema\``,
      why: 'Every column needs a type. It picks the scale and how edits write it.',
      run: (s) => {
        // Declare the first; the next suggestion offers the rest.
        const c = cols[0];
        return setAt(s, ['schema', c], guessType(spec, c));
      },
    });
  }
  const marks = marksOf(spec).filter((m) => typeof m.mark.type === 'string');
  if (!marks.length) {
    const kw = slotKeywords('slot.marks').find((k) => k.type === 'bar')!;
    out.push({ id: 'mark', text: 'Add a `bar` mark', why: 'A mark draws the rows of the data.', run: (s) => appendAt(s, ['marks'], templateFor(kw, spec)) });
    return out;
  }
  const { path, mark } = marks[0];
  const type = mark.type as string;
  const base = type.replace(/[XY]$/, '');
  const edits = editsOf(mark);
  const vc = valueChannel(mark, spec);
  const field = vc ? channelField(getAt(mark, ['channels', vc])) : undefined;
  const valueField = fieldsOf(spec, typeof mark.table === 'string' ? mark.table : undefined).find(f => f.name === field);
  if (!edits.length && vc) {
    out.push({
      id: 'move',
      text: `Add a \`move\` edit on \`${vc}\``,
      why: `People drag each ${base} to give their answer.`,
      run: withEdit(spec, [...path, 'channels', vc], { type: 'move' }),
    });
  }
  if (edits.length && !(Array.isArray(spec.constraints) && spec.constraints.length)) {
    if (base === 'bar' && field) {
      out.push({ id: 'sum', text: 'Keep a total with `maintainSum`', why: 'Raising one bar lowers the others, so answers stay a split of 100.', run: (s) => appendAt(s, ['constraints'], { type: 'maintainSum', field, total: 100 }) });
    }
    const dom = (valueField?.domain as number[] | undefined) ?? [0, 100];
    out.push({ id: 'clamp', text: 'Bound answers with `clamp`', why: 'Values stop at a minimum and maximum.', run: (s) => appendAt(s, ['constraints'], { type: 'clamp', min: dom[0], max: Math.round((dom[0] + dom[1]) * 0.8) }) });
    out.push({ id: 'snap', text: 'Round answers with `snap`', why: 'Dragged values land on steps of 5.', run: (s) => appendAt(s, ['constraints'], { type: 'snap', field, step: 5 }) });
  }
  if ((base === 'point' || base === 'line') && !edits.includes('create') && !edits.includes('line.draw')) {
    out.push({
      id: 'create',
      text: base === 'line' ? 'Let people draw the line with `line.draw`' : 'Let people add points with `create`',
      why: base === 'line' ? 'A drag across the chart draws the whole line.' : 'A click on empty space adds a row there.',
      run: (s) => appendAt(s, [...path, 'edits'], base === 'line' ? { type: 'line.draw', samples: 8 } : { type: 'create' }),
    });
  }
  if (base === 'point' && edits.includes('create') && !edits.includes('remove')) {
    out.push({ id: 'remove', text: 'Let people delete points with `remove`', why: 'A double-click removes a point.', run: (s) => appendAt(s, [...path, 'edits'], { type: 'remove', gesture: 'dblclick' }) });
  }
  if (!('tip' in mark)) out.push({ id: 'tip', text: 'Show values on hover with `tip`', why: 'A tooltip reads out each row.', run: (s) => setAt(s, [...path, 'tip'], true) });
  if (!(Array.isArray(spec.guides) && spec.guides.length) && vc) {
    const dom = (valueField?.domain as number[] | undefined) ?? [0, 100];
    const mid = (dom[0] + dom[1]) / 2;
    out.push({ id: 'rule', text: 'Mark a reference value with a `rule` guide', why: 'A line people can compare their answer to.', run: (s) => appendAt(s, ['guides'], vc === 'x' ? { type: 'rule', x: mid, label: 'reference' } : { type: 'rule', y: mid, label: 'reference' }) });
  }
  if (!spec.title) out.push({ id: 'title', text: 'Ask the question in a `title`', why: 'Say what the chart asks.', run: (s) => setAt(s, ['title'], 'Your question here?') });
  if (!(Array.isArray(spec.looks) && spec.looks.length)) out.push({ id: 'look', text: 'Draw it by hand with the `sketch` look', why: 'An experimental hand-drawn style that reads as a draft.', run: (s) => appendAt(s, ['looks'], { type: 'sketch' }) });
  if (!spec.renderer) out.push({ id: 'canvas', text: 'Draw on `canvas`', why: 'The same chart, painted to a canvas instead of SVG.', run: (s) => setAt(s, ['renderer'], 'canvas') });
  return out;
}
