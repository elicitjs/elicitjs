/**
 * Hover a key, a keyword or a field name to read its docs.
 */
import { hoverTooltip } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { pathOf, propertyKey, rootValue, unquote, valueOf } from './jsonTree';
import { docAt, keywordAt, keywordDoc, type Doc } from './hints';
import { walk } from './schema';
import { fieldsOf, getAt, markPathOf, type Spec } from './spec';
import { docNode } from './docNode';

export const specHover = hoverTooltip((view, pos, side) => {
  const { state } = view;
  const node = syntaxTree(state).resolveInner(pos, side);
  const spec = (valueOf(state, rootValue(state)) ?? {}) as Spec;
  let doc: Doc | undefined;

  if (node.name === 'PropertyName' && node.parent?.name === 'Property') {
    const key = propertyKey(state, node.parent);
    if (key == null) return null;
    const path = [...pathOf(state, node.parent.parent!), key];
    doc = docAt(spec, path);
  } else if (node.name === 'String' && node.parent?.name === 'Property') {
    const key = propertyKey(state, node.parent);
    const value = unquote(state.sliceDoc(node.from, node.to));
    const objPath = pathOf(state, node.parent.parent!);
    if (key === 'type') {
      const steps = walk(spec, objPath);
      const kw = keywordAt(steps[steps.length - 1]);
      if (kw) {
        const d = keywordDoc(kw.key);
        doc = { title: kw.type, kind: kw.owner, summary: d?.summary, route: d?.route };
      }
    } else if (key === 'field' || objPath.at(-1) === 'channels') {
      const markPath = markPathOf(objPath);
      const table = markPath ? (getAt(spec, [...markPath, 'table']) as string | undefined) : undefined;
      const f = fieldsOf(spec, table).find((x) => x.name === value);
      doc = f
        ? { title: f.name, kind: `${f.type ?? 'untyped'} field`, summary: f.domain ? `Domain: \`${JSON.stringify(f.domain)}\`` : 'No domain declared.', route: '/schema' }
        : { title: value, kind: 'unknown field', summary: 'The schema does not declare this field. Add it under `schema`.', route: '/schema' };
    }
  }
  if (!doc || (!doc.summary && !doc.type)) return null;
  const shown = doc;
  return {
    pos: node.from,
    end: node.to,
    above: true,
    create: () => ({ dom: docNode(shown) }),
  };
}, { hoverTime: 350 });
