/**
 * A doc card as DOM, for the editor's completion info and hover tooltips.
 */
import type { Doc } from './hints';

/** Text with `code` spans, as elements. */
export function richText(parent: HTMLElement, text: string) {
  for (const [i, part] of text.split('`').entries()) {
    if (!part) continue;
    if (i % 2) {
      const code = document.createElement('code');
      code.textContent = part;
      parent.append(code);
    } else parent.append(part);
  }
}

export function docNode(doc: Doc): HTMLElement {
  const box = document.createElement('div');
  box.className = 'sp-doc';
  const head = document.createElement('div');
  head.className = 'sp-doc-head';
  const title = document.createElement('code');
  title.className = 'sp-doc-title';
  title.textContent = doc.title;
  const kind = document.createElement('span');
  kind.className = 'sp-doc-kind';
  kind.textContent = doc.kind;
  head.append(title, kind);
  box.append(head);
  if (doc.type) {
    const t = document.createElement('div');
    t.className = 'sp-doc-type';
    t.textContent = doc.default && doc.default !== '—' ? `${doc.type} · default ${doc.default}` : doc.type;
    box.append(t);
  }
  if (doc.summary) {
    const p = document.createElement('p');
    richText(p, doc.summary.length > 420 ? `${doc.summary.slice(0, 400).replace(/\s\S*$/, '')}…` : doc.summary);
    box.append(p);
  }
  if (doc.route) {
    const a = document.createElement('a');
    a.href = doc.route;
    a.target = '_blank';
    a.rel = 'noreferrer';
    a.className = 'sp-doc-link';
    a.textContent = `Docs: ${doc.route}`;
    box.append(a);
  }
  return box;
}
