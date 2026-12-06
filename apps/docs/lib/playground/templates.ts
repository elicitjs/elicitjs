/**
 * A starting descriptor for a keyword, filled in from the spec's own fields so
 * an added mark draws something straight away.
 */
import type { Keyword } from './schema';
import { fieldsOf, type Field, type Spec } from './spec';

function pick(spec: Spec) {
  const fields = fieldsOf(spec);
  const isCat = (f: Field) => f.type === 'categorical' || f.type === 'ordinal';
  const isNum = (f: Field) => f.type === 'quantitative' || f.type === 'temporal';
  const cat = fields.find(isCat);
  const nums = fields.filter(isNum);
  return { cat, q1: nums[0], q2: nums[1], fields };
}

const ch = (f?: Field) => (f ? { field: f.name } : undefined);

function clean(obj: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

function markTemplate(type: string, spec: Spec): Record<string, unknown> {
  const { cat, q1, q2 } = pick(spec);
  const band = ch(cat);
  const value = ch(q1);
  const base = type.replace(/[XY]$/, '');
  const horizontal = /X$/.test(type) && ['bar', 'tick', 'rect', 'dotStack', 'waffle'].includes(base);
  let channels: Record<string, unknown> | undefined;
  switch (base) {
    case 'bar':
    case 'tick':
    case 'dotStack':
      channels = horizontal ? clean({ y: band, x: value }) : clean({ x: band, y: value });
      break;
    case 'point':
    case 'ellipse':
    case 'shape':
    case 'sticker':
      channels = clean({ x: ch(q2 ? q1 : cat) ?? value, y: ch(q2) ?? value });
      break;
    case 'text':
      channels = clean({ x: band ?? value, y: value, text: value ?? band });
      break;
    case 'line':
    case 'area':
    case 'curve':
    case 'path':
      channels = clean({ x: band ?? ch(q2 ? q1 : undefined), y: ch(q2) ?? value });
      break;
    case 'rule':
      channels = type === 'ruleX' ? clean({ x: value }) : clean({ y: value });
      break;
    case 'needle':
      channels = clean({ x: value });
      break;
    default:
      channels = undefined;
  }
  return clean({ type, channels: channels && Object.keys(channels).length ? channels : undefined });
}

export function templateFor(kw: Keyword, spec: Spec): Record<string, unknown> {
  const { q1, cat } = pick(spec);
  const domain = (q1?.domain as number[] | undefined) ?? [0, 100];
  switch (kw.owner) {
    case 'mark':
      return markTemplate(kw.type, spec);
    case 'constraint':
      if (kw.type === 'clamp') return { type: 'clamp', min: domain[0], max: domain[1] };
      if (kw.type === 'maintainSum') return clean({ type: 'maintainSum', field: q1?.name, total: 100 });
      if (kw.type === 'snap') return clean({ type: 'snap', field: q1?.name, step: 5 });
      if (kw.type === 'monotonic') return clean({ type: 'monotonic', field: q1?.name });
      if (kw.type === 'count') return { type: 'count', max: 10 };
      return { type: kw.type };
    case 'guide':
      if (kw.type === 'rule') return { type: 'rule', y: (domain[0] + domain[1]) / 2, label: 'midpoint' };
      if (kw.type === 'region') return { type: 'region', y: [domain[0], (domain[0] + domain[1]) / 2], label: 'low' };
      if (kw.type === 'remaining') return clean({ type: 'remaining', field: q1?.name, total: 100 });
      if (kw.type === 'crosshair') return { type: 'crosshair' };
      return { type: kw.type };
    case 'element':
      if (kw.type.startsWith('axis')) return { type: kw.type, title: (kw.type === 'axisX' ? cat : q1)?.name ?? 'title' };
      return { type: kw.type };
    case 'widget':
      return { type: kw.type, question: 'Your question here?' };
    case 'look':
      return { type: kw.type };
    default:
      return { type: kw.type };
  }
}
