'use client';

import Link from 'next/link';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { LabCredit } from '@/components/site/brand';
import { Tagline } from './Tagline';
import { LandingShowcase } from './LandingShowcase';
import { Story } from './Story';
import { NAV, SHOWCASE, WHO_SEED, byWord, type Page } from './showcase';

/**
 * The landing page (/): the tagline on the left, live interfaces on the right,
 * then the story of how Elicit.js works (Story.tsx). Every interface has a word
 * on the tagline's second reel (showcase.ts): turn the reel and its interface
 * shows large; pick an interface and the reel turns. Every interface's answer
 * also changes one thing in the hero (`Page`), never below it.
 */
export function Landing() {
  const [word, setWord] = useState('anything');
  const [featured, setFeatured] = useState('face');
  const [page, setPage] = useState<Partial<Page>>({});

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
  // The first reel's word, which the subtitle repeats. A new word list remounts
  // the tagline, which starts again on "you" (or its first word).
  const [whoWord, setWhoWord] = useState('you');
  const whoKey = who.join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setWhoWord(who.includes('you') ? 'you' : who[0] ?? 'you'); }, [whoKey]);
  // The subtitle names who asks as the reel does, "your agent" as "your AI agent".
  const subject = whoWord === 'your agent' ? 'your AI agent' : whoWord;
  const weight = page.weight ?? 600, scale = page.scale ?? 1;
  const vars = {
    '--tag-weight': weight,
    '--tag-scale': scale,
    '--sub-scale': page.sub ?? 1,
    '--tag-tracking': `${(page.tracking ?? -0.02).toFixed(3)}em`,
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
    // Full width and clipped across, so the waffle's paint can reach the window's edges.
    <div className="landing-page" data-grid={styles.has('Dot grid') || undefined}>
      <div
        className="landing"
        style={vars}
        data-round={styles.has('Round corners') || undefined}
        data-shadows={styles.has('Shadows') || undefined}
        data-serif={styles.has('Serif headline') || undefined}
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
              key={whoKey}
              who={who}
              what={word}
              onWhat={onWhat}
              onWho={setWhoWord}
              peekEvery={page.peekEvery}
              underline={page.underline}
              fontKey={`${weight} ${scale} ${page.tracking ?? -0.02} ${styles.has('Serif headline')}`}
            />
            {!hidden.has('Subtitle') && (
              <p className="landing-sub">
                Unlike other UI libraries,{' '}
                <b className="landing-sub-who">{subject === 'you' ? 'you are' : `${subject} is`}</b> not
                limited to a set of predefined components like buttons, checkboxes, and dropdowns. Almost
                anything can be a way for users to give <b className="landing-sub-who">{subject}</b> inputs.
                Elicit.js builds them from a concise, declarative grammar.
              </p>
            )}
            {!hidden.has('Buttons') && <div className="landing-actions">{order.map((k) => buttons[k])}</div>}
          </div>
          <LandingShowcase featured={featured} onPick={onPick} onAnswer={onAnswer} sizes={page.sizes} grid={page.grid} />
        </section>
        <Story />
        <footer className="landing-foot">
          <span>Elicit.js · MIT licence</span>
          <LabCredit className="w-auto" />
        </footer>
      </div>
    </div>
  );
}
