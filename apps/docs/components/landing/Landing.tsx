'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { LabCredit } from '@/components/site/brand';
import { Tagline } from './Tagline';
import { LandingShowcase } from './LandingShowcase';
import { Features } from './Features';
import { NAV, SHOWCASE, WHO_SEED, byWord, type Page } from './showcase';

/**
 * The landing page (/): the tagline on the left, live interfaces on the right,
 * then what Elicit.js does. Every interface has a word on the tagline's second
 * reel (showcase.ts): turn the reel and its interface shows large; pick an
 * interface and the reel turns. Every interface's answer also changes one
 * thing on this page (`Page`).
 */
export function Landing() {
  const [word, setWord] = useState('anything');
  const [featured, setFeatured] = useState('face');
  const [page, setPage] = useState<Partial<Page>>({});
  const [answers, setAnswers] = useState<Record<string, unknown>>({});

  const onWhat = (w: string) => {
    setWord(w);
    const s = byWord(w);
    if (s) setFeatured(s.id);
  };
  const onPick = (id: string) => {
    setFeatured(id);
    setWord(SHOWCASE.find((s) => s.id === id)?.word ?? 'anything');
  };
  const onAnswer = (id: string, data: unknown) => {
    const s = SHOWCASE.find((x) => x.id === id);
    if (!s) return;
    setAnswers((a) => ({ ...a, [id]: data }));
    setPage((p) => ({ ...p, ...s.page(data) }));
  };

  // The house sizes the navigation bar's links, which sit outside this page.
  useEffect(() => {
    const root = document.documentElement.style;
    for (const n of NAV) root.setProperty(`--nav-${n.toLowerCase()}`, String(page.nav?.[n] ?? 1));
  }, [page.nav]);
  useEffect(() => () => { for (const n of NAV) document.documentElement.style.removeProperty(`--nav-${n.toLowerCase()}`); }, []);

  const hidden = new Set(page.hidden ?? []);
  const styles = new Set(page.styles ?? ['Round corners']);
  const who = page.who ?? WHO_SEED;
  const weight = page.weight ?? 600, scale = page.scale ?? 1;
  const vars = {
    '--tag-weight': weight,
    '--tag-scale': scale,
    '--sub-scale': page.sub ?? 1,
    '--split-l': `${((page.split ?? 0.41) * 100).toFixed(1)}fr`,
    '--split-r': `${((1 - (page.split ?? 0.41)) * 100).toFixed(1)}fr`,
    '--fill': page.fill ?? 0,
    ...(page.accent ? { '--landing-accent': `oklch(var(--accent-l) ${page.accent.c.toFixed(3)} ${page.accent.h.toFixed(1)})` } : {}),
  } as CSSProperties;

  const buttons: Record<string, ReactNode> = {
    'Get started': <Link key="start" className="landing-btn is-primary" href="/start">Get started</Link>,
    'Try the playground': <Link key="play" className="landing-btn" href="/playground">Try the playground</Link>,
    Install: hidden.has('Install command') ? null : (
      <span key="install" className="landing-install"><span aria-hidden="true">$</span> npm install elicitjs</span>
    ),
  };
  const order = page.order ?? Object.keys(buttons);

  return (
    <div
      className="landing"
      style={vars}
      data-round={styles.has('Round corners') || undefined}
      data-shadows={styles.has('Shadows') || undefined}
      data-serif={styles.has('Serif headline') || undefined}
      data-grid={styles.has('Dot grid') || undefined}
    >
      <section className="landing-hero">
        <div className="landing-paint" aria-hidden="true" />
        <div className="landing-copy">
          <div className="landing-pins" aria-hidden="true">
            {(page.pins ?? []).map(([x, y], i) => (
              <i key={i} style={{ left: `${(x * 100).toFixed(2)}%`, top: `${(y * 100).toFixed(2)}%` }} />
            ))}
          </div>
          <Tagline
            key={who.join('|')}
            who={who}
            what={word}
            onWhat={onWhat}
            peekEvery={page.peekEvery}
            underline={page.underline}
            fontKey={`${weight} ${scale} ${styles.has('Serif headline')}`}
          />
          {!hidden.has('Subtitle') && (
            <p className="landing-sub">
              Almost anything can be a way for users to give you inputs. Elicit.js builds them from
              a concise, declarative grammar.
            </p>
          )}
          {!hidden.has('Buttons') && <div className="landing-actions">{order.map((k) => buttons[k])}</div>}
        </div>
        <LandingShowcase featured={featured} onPick={onPick} onAnswer={onAnswer} sizes={page.sizes} />
      </section>
      {!hidden.has('Feature cards') && (
        <Features
          groups={page.groups ?? []}
          answer={answers[featured]}
          what={SHOWCASE.find((s) => s.id === featured)?.what ?? ''}
        />
      )}
      {!hidden.has('Footer') && (
        <footer className="landing-foot">
          <span>Elicit.js · MIT licence</span>
          <LabCredit className="w-auto" />
        </footer>
      )}
    </div>
  );
}
