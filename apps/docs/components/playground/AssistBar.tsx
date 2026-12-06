'use client';

import { useState } from 'react';
import { ChevronRight, ExternalLink, Plus } from 'lucide-react';
import type { Choice, Helper } from '../../lib/playground/assist';
import type { Doc } from '../../lib/playground/hints';
import type { Path } from '../../lib/playground/schema';
import { Picker, Rich } from './Picker';

/** Helpers that act on the caret's place, not the chart as a whole. */
const CONTEXTUAL = new Set(['field', 'channel-edit', 'channel', 'mark-edit', 'style', 'options', 'declare', 'field-type', 'row']);

type Crumb = { label: string; path: Path };

type Props = {
  crumbs: Crumb[];
  doc: Doc | undefined;
  helpers: Helper[];
  onChoose: (choice: Choice) => void;
  onCrumb: (path: Path) => void;
  /** The docs examples that use the keyword the caret is in. */
  examples?: { keyword: string; count: number };
  onExamples?: (keyword: string) => void;
};

export function AssistBar({ crumbs, doc, helpers, onChoose, onCrumb, examples, onExamples }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const local = helpers.filter((h) => CONTEXTUAL.has(h.id));
  const global = helpers.filter((h) => !CONTEXTUAL.has(h.id));

  const button = (h: Helper, kind: 'local' | 'global') => (
    <div key={h.id} className="sp-helper">
      <button
        type="button"
        className={`sp-chip ${kind === 'local' ? 'sp-chip-local' : ''}${open === h.id ? ' active' : ''}`}
        onClick={() => setOpen(open === h.id ? null : h.id)}
        aria-expanded={open === h.id}
      >
        {kind === 'global' ? <Plus className="size-3" /> : null}
        {h.label}
      </button>
      {open === h.id ? (
        <Picker
          placeholder={`Find a ${h.noun}…`}
          title={kind === 'global' ? `Add a ${h.noun}` : h.label}
          onClose={() => setOpen(null)}
          items={h.choices.map((c, i) => ({
            key: `${c.label}-${i}`,
            label: c.label,
            detail: c.detail,
            summary: c.summary,
            route: c.route,
            run: () => onChoose(c),
          }))}
        />
      ) : null}
    </div>
  );

  return (
    <div className="sp-assist">
      <div className="sp-crumbs">
        {crumbs.map((c, i) => (
          <span key={i} className="sp-crumb">
            {i ? <ChevronRight className="size-3 sp-crumb-sep" /> : null}
            <button type="button" onClick={() => onCrumb(c.path)} className={i === crumbs.length - 1 ? 'current' : ''}>
              {c.label}
            </button>
          </span>
        ))}
      </div>
      <div className="sp-docline">
        {doc ? (
          <>
            <code className="sp-docline-title">{doc.title}</code>
            <span className="sp-docline-kind">{doc.kind}</span>
            {doc.summary ? (
              <span className="sp-docline-text">
                <Rich text={doc.summary.length > 220 ? `${doc.summary.slice(0, 200).replace(/\s\S*$/, '')}…` : doc.summary} />
              </span>
            ) : doc.type ? (
              <span className="sp-docline-text">{doc.type}</span>
            ) : null}
            {examples ? (
              <button
                type="button"
                className="sp-docline-examples"
                onClick={() => onExamples?.(examples.keyword)}
                title={`Open a docs example that uses ${examples.keyword}`}
              >
                {examples.count === 1 ? '1 example' : `${examples.count} examples`} use <code>{examples.keyword}</code>
              </button>
            ) : null}
            {doc.route ? (
              <a href={doc.route} target="_blank" rel="noreferrer" className="sp-docline-link" title="Open the docs">
                <ExternalLink className="size-3" />
              </a>
            ) : null}
          </>
        ) : (
          <span className="sp-muted">Put the caret on a key to read about it. Type, or use the buttons below.</span>
        )}
      </div>
      <div className="sp-helpers">
        {local.map((h) => button(h, 'local'))}
        {local.length ? <span className="sp-helpers-sep" /> : null}
        {global.map((h) => button(h, 'global'))}
      </div>
    </div>
  );
}
