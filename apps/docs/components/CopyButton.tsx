'use client';

import { isValidElement, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

/** The text of a React node: a fence's string, or its children's text joined. */
export function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

async function write(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // An insecure origin or a denied permission: fall back to a selection.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

/**
 * Copies `text` (or what `text()` returns at the click) and says so for a moment.
 * `label` shows a word beside the icon; without it the button is an icon.
 */
export function CopyButton({ text, label, className = '' }: { text: string | (() => string); label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`copy-button${label ? ' has-label' : ''} ${className}`}
      aria-label={copied ? 'Copied' : label ?? 'Copy code'}
      title={copied ? 'Copied' : label ?? 'Copy'}
      onClick={async () => {
        await write(typeof text === 'function' ? text() : text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {label ? <span>{copied ? 'Copied' : label}</span> : null}
    </button>
  );
}

/** A code panel with a copy button in its top corner. */
export function Copyable({ text, children, label }: { text: string | (() => string); children: ReactNode; label?: string }) {
  return (
    <div className="copyable">
      {children}
      <CopyButton text={text} label={label} className="copy-float" />
    </div>
  );
}
