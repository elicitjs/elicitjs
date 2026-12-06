'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ExternalLink, Search } from 'lucide-react';

export type PickerItem = {
  key: string;
  label: string;
  /** Shown before the label in a mixed list: "Mark", "Edit". */
  group?: string;
  detail?: string;
  summary?: string;
  route?: string;
  /** A line under the summary, such as what to try. */
  note?: string;
  /** Words it is found by beyond its label: the keywords a spec uses. */
  keywords?: string[];
  run: () => void;
};

/** `code` spans in a hint's text. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <span key={i}>{part}</span>))}
    </>
  );
}

function score(item: PickerItem, q: string): number {
  if (!q) return 1;
  // Several words: every one must match, and the scores add up.
  const words = q.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    let total = 0;
    for (const w of words) {
      const s = score(item, w);
      if (!s) return 0;
      total += s;
    }
    return total / words.length;
  }
  const label = item.label.toLowerCase();
  const kws = item.keywords?.map((k) => k.toLowerCase());
  // A keyword the spec uses outranks a title that merely starts with the word.
  if (kws?.includes(q)) return 60;
  const hay = `${item.group ?? ''} ${label}`.toLowerCase();
  if (label === q) return 100;
  if (label.startsWith(q)) return 50 - label.length / 100;
  if (label.includes(q)) return 30;
  if (hay.includes(q)) return 20;
  // In-order letters: "mxs" finds "maxSum".
  let i = 0;
  for (const ch of hay) if (ch === q[i]) i++;
  if (i === q.length) return 10;
  if (kws?.some((k) => k.startsWith(q))) return 12;
  if (item.summary?.toLowerCase().includes(q)) return 5;
  return 0;
}

type Props = {
  items: PickerItem[];
  placeholder: string;
  onClose: () => void;
  /** A heading over the list. */
  title?: ReactNode;
  className?: string;
  /** Text the search starts with. */
  initialQuery?: string;
  /** Shown in the list while there are no items yet. */
  empty?: string;
};

/** A filterable list with a preview of the highlighted item's docs. Arrow keys, Enter, Escape. */
export function Picker({ items, placeholder, onClose, title, className, initialQuery = '', empty = 'Nothing matches.' }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .map((item, i) => ({ item, s: score(item, q), i }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .map((x) => x.item);
  }, [items, query]);

  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [onClose]);

  const choose = (item: PickerItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };
  const current = shown[active];

  return (
    <div
      ref={box}
      className={`sp-picker ${className ?? ''}`}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActive((a) => Math.min(a + 1, shown.length - 1));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActive((a) => Math.max(a - 1, 0));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          choose(current);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      {title ? <div className="sp-picker-title">{title}</div> : null}
      <label className="sp-picker-search">
        <Search className="size-3.5" />
        <input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} spellCheck={false} />
      </label>
      <div className="sp-picker-body">
        <ul ref={list} className="sp-picker-list" role="listbox">
          {shown.length ? (
            shown.map((item, i) => (
              <li
                key={item.key}
                role="option"
                aria-selected={i === active}
                data-active={i === active}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(item)}
              >
                {item.group ? <span className="sp-picker-group">{item.group}</span> : null}
                <code>{item.label}</code>
                {item.detail ? <span className="sp-picker-detail">{item.detail}</span> : null}
              </li>
            ))
          ) : (
            <li className="sp-picker-none">{items.length ? 'Nothing matches.' : empty}</li>
          )}
        </ul>
        <div className="sp-picker-preview">
          {current ? (
            <>
              <div className="sp-picker-preview-head">
                <code>{current.label}</code>
                {current.detail ? <span>{current.detail}</span> : null}
              </div>
              {current.summary ? (
                <p>
                  <Rich text={current.summary.length > 360 ? `${current.summary.slice(0, 340).replace(/\s\S*$/, '')}…` : current.summary} />
                </p>
              ) : (
                <p className="sp-muted">No description yet.</p>
              )}
              {current.note ? (
                <p className="sp-picker-note">
                  <Rich text={current.note} />
                </p>
              ) : null}
              {current.keywords?.length ? (
                <div className="sp-picker-kws">
                  {current.keywords.slice(0, 14).map((k) => (
                    <code key={k}>{k}</code>
                  ))}
                </div>
              ) : null}
              {current.route ? (
                <a href={current.route} target="_blank" rel="noreferrer" className="sp-doc-link">
                  {current.route} <ExternalLink className="size-3" />
                </a>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      <div className="sp-picker-foot">
        <kbd>↑</kbd>
        <kbd>↓</kbd> choose · <kbd>Enter</kbd> pick · <kbd>Esc</kbd> close
      </div>
    </div>
  );
}
