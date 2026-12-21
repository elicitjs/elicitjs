'use client';

/**
 * The landing page's tagline: "With Elicit.js [you] can elicit with [anything]",
 * on four lines, the wordmark set in the sentence and both bracketed words reels. Until you touch one, each reel now and then
 * peeks at the word above it and the word below, the way someone peeks round
 * a door: a small dip, a look, then a spring back. Drag a reel up or down,
 * tap it, or focus it and use the wheel or arrow keys.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { ElicitWordmark } from '@/components/site/brand';
import { WORDS } from './showcase';

/** The second reel's words: one for each interface on the page (showcase.ts). */
const WHAT = WORDS;
/** The word a reel starts on: the one between its two peeks ("you" on the first). */
const startOf = (words: string[]) => (words === WHAT ? 1 : Math.max(0, words.indexOf('you')));

const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
/** How far a peek shows of the next word, as a share of a line. */
const PEEK = 0.46;

type Reel = {
  el: HTMLElement;
  items: HTMLElement[];
  i: number;
  touched: boolean;
  drag: { y0: number; b: number; moved: number } | null;
  anim?: Animation;
  set: (n: number, ms?: number) => void;
  peek: (dir: -1 | 1) => Promise<void>;
};

export function Tagline({ what, onWhat, onWho, who, peekEvery = 4800, underline, fontKey }: {
  what?: string;
  onWhat?: (word: string) => void;
  /** Called with the first reel's word each time it turns to one. */
  onWho?: (word: string) => void;
  /** The first reel's words. Remount the tagline (a new `key`) to change them. */
  who: string[];
  /** The time between peeks, in ms; 0 for none. */
  peekEvery?: number;
  /** A line under the last word: points from 0 to 1, y up. */
  underline?: [number, number][];
  /** Changes when the tagline's font does, so the reels measure their words again. */
  fontKey?: string;
}) {
  const root = useRef<HTMLHeadingElement>(null);
  const reelsRef = useRef<Reel[]>([]);
  const remeasureRef = useRef<() => void>(() => {});
  const onWhatRef = useRef(onWhat);
  onWhatRef.current = onWhat;
  const onWhoRef = useRef(onWho);
  onWhoRef.current = onWho;
  const peekRef = useRef(peekEvery);
  peekRef.current = peekEvery;

  useEffect(() => {
    const h1 = root.current;
    if (!h1) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cleanups: (() => void)[] = [];

    const reels: Reel[] = [...h1.querySelectorAll<HTMLElement>('.reel')].map((el) => {
      const track = el.querySelector<HTMLElement>('.reel-track')!;
      const items = [...track.children] as HTMLElement[];
      const u = () => items[0].offsetHeight;
      const put = (y: number, ms = 0) => {
        track.style.transition = ms ? `transform ${ms}ms ${SPRING}` : 'none';
        track.style.transform = `translateY(${y}px)`;
      };
      const start = Number(el.dataset.start) || 0;
      const r: Reel = {
        el, items, i: start, touched: false, drag: null,
        set(n, ms = 620) {
          r.i = Math.max(0, Math.min(items.length - 1, n));
          items.forEach((s, k) => s.classList.toggle('is-current', k === r.i));
          el.style.width = `${items[r.i].offsetWidth}px`;
          el.setAttribute('aria-valuenow', String(r.i));
          el.setAttribute('aria-valuetext', items[r.i].textContent || '');
          put(-r.i * u(), reduce ? 0 : ms);
          if (el.dataset.reel === 'what') onWhatRef.current?.(items[r.i].textContent || '');
          if (el.dataset.reel === 'who') onWhoRef.current?.(items[r.i].textContent || '');
        },
        // dir -1 peeks at the word above, +1 at the word below.
        peek(dir) {
          return new Promise((done) => {
            const next = items[r.i + dir];
            if (reduce || r.touched || r.drag || !next) return done();
            const b = -r.i * u();
            const at = (k: number) => ({ transform: `translateY(${b - dir * k * u()}px)` });
            el.classList.add('is-peeking');
            // Widen to the word it peeks at, so the whole word shows, then settle back.
            el.style.width = `${Math.max(items[r.i].offsetWidth, next.offsetWidth)}px`;
            const back = setTimeout(() => { if (!r.touched) el.style.width = `${items[r.i].offsetWidth}px`; }, 820);
            const an = track.animate(
              [
                { ...at(0) },
                { ...at(-0.05), offset: 0.1, easing: 'cubic-bezier(.3,0,.3,1)' }, // a small dip the other way
                { ...at(PEEK), offset: 0.36, easing: 'cubic-bezier(.2,.7,.3,1)' }, // lean round to look
                { ...at(PEEK - 0.05), offset: 0.47, easing: 'ease-in-out' },
                { ...at(PEEK), offset: 0.56, easing: 'cubic-bezier(.5,0,.2,1)' }, // a second look
                { ...at(-0.09), offset: 0.79, easing: 'ease-out' }, // spring back past home
                { ...at(0.025), offset: 0.9, easing: 'ease-in-out' },
                { ...at(0) },
              ],
              { duration: 1500 },
            );
            const finish = () => { clearTimeout(back); el.classList.remove('is-peeking'); done(); };
            an.onfinish = finish;
            an.oncancel = finish;
            r.anim = an;
          });
        },
      };

      const scale = () => el.getBoundingClientRect().height / el.offsetHeight || 1;
      const touch = () => { r.touched = true; r.anim?.cancel(); };
      const down = (e: PointerEvent) => {
        touch();
        el.setPointerCapture(e.pointerId);
        el.classList.add('is-grabbing');
        r.drag = { y0: e.clientY, b: -r.i * u(), moved: 0 };
      };
      const move = (e: PointerEvent) => {
        if (!r.drag || e.pointerType === 'touch') return;
        const dy = (e.clientY - r.drag.y0) / scale();
        r.drag.moved = Math.max(r.drag.moved, Math.abs(dy));
        let y = r.drag.b + dy;
        const lo = -(items.length - 1) * u();
        if (y > 0) y *= 0.35; // rubber band past either end
        if (y < lo) y = lo + (y - lo) * 0.35;
        put(y);
      };
      const up = (e: PointerEvent) => {
        if (!r.drag) return;
        el.classList.remove('is-grabbing');
        const { y0, b, moved } = r.drag;
        r.drag = null;
        // A vertical swipe belongs to the page. Only a tap turns the reel.
        if (e.type === 'pointercancel') {
          put(-r.i * u());
          return;
        }
        const dy = (e.clientY - y0) / scale();
        if (moved < 4) r.set((r.i + 1) % items.length);
        else r.set(Math.round(-(b + dy) / u()));
      };
      let wheelAt = 0;
      const wheel = (e: WheelEvent) => {
        if (e.ctrlKey || document.activeElement !== el) return;
        e.preventDefault();
        touch();
        const now = performance.now();
        if (now - wheelAt < 260) return;
        wheelAt = now;
        r.set(r.i + Math.sign(e.deltaY));
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        touch();
        r.set(r.i + (e.key === 'ArrowDown' ? 1 : -1));
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('wheel', wheel, { passive: false });
      el.addEventListener('keydown', key);
      cleanups.push(() => {
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.removeEventListener('wheel', wheel);
        el.removeEventListener('keydown', key);
        r.anim?.cancel();
      });
      r.set(start, 0);
      return r;
    });

    reelsRef.current = reels;

    // Widths follow the font: measure again once it loads and when the hero's
    // width (and so the font size) changes. Not the h1 itself: it shrinks to
    // its content, so a reel widening for a peek would resize it.
    const remeasure = () => reels.forEach((r) => {
      if (!r.drag && !r.el.classList.contains('is-peeking')) r.set(r.i, 0);
    });
    remeasureRef.current = remeasure;
    document.fonts?.ready.then(remeasure);
    const ro = new ResizeObserver(remeasure);
    ro.observe(h1.parentElement ?? h1);
    cleanups.push(() => ro.disconnect());

    // The peeks: each reel looks up, then down, in turn; again a few seconds
    // later, while the tagline is on screen and some reel is still untouched.
    let alive = true, visible = true, timer = 0;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(h1);
    const wait = (ms: number) => new Promise((res) => { timer = window.setTimeout(res, ms); });
    const loop = async () => {
      await wait(1100);
      while (alive && reels.some((r) => !r.touched)) {
        if (visible && !document.hidden && peekRef.current > 0) {
          for (const r of reels) {
            if (!alive) return;
            await r.peek(-1);
            await wait(240);
            await r.peek(1);
            await wait(520);
          }
        }
        await wait(peekRef.current || 1000);
      }
    };
    if (!reduce) loop();
    cleanups.push(() => { alive = false; clearTimeout(timer); io.disconnect(); });

    return () => cleanups.forEach((f) => f());
  }, []);

  // A new weight or size changes the words' widths.
  useEffect(() => { remeasureRef.current(); }, [fontKey]);

  // Turn the second reel to `what` when the page picks it (a click on an interface).
  useEffect(() => {
    const r = reelsRef.current.find((x) => x.el.dataset.reel === 'what');
    const n = what ? WHAT.indexOf(what) : -1;
    if (!r || n < 0 || n === r.i) return;
    r.touched = true;
    r.anim?.cancel();
    r.set(n);
  }, [what]);

  const reel = (name: string, label: string, words: string[], extra?: ReactNode) => (
    <span className="reel-wrap">
      <span
        className="reel"
        data-reel={name}
        data-start={startOf(words)}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={words.length - 1}
        aria-valuenow={startOf(words)}
        aria-valuetext={words[startOf(words)]}
      >
        <span className="reel-track" aria-hidden="true">
          {words.map((w, k) => (
            <span key={w} className={k === startOf(words) ? 'is-current' : undefined}>{w}</span>
          ))}
        </span>
      </span>
      <i className="reel-chevron is-up" aria-hidden="true" />
      <i className="reel-chevron is-down" aria-hidden="true" />
      {extra}
    </span>
  );

  // The underline: the drawn line, stretched across the word.
  const line = underline && underline.length > 1 && (
    <svg className="landing-underline" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
      <path d={underline.map(([x, y], k) => `${k ? 'L' : 'M'}${(x * 100).toFixed(2)},${(18 - y * 16).toFixed(2)}`).join(' ')} />
    </svg>
  );

  return (
    <h1 ref={root} className="landing-tagline">
      <span className="landing-tagline-line">
        With {/* The outlines are 1000 units to the em, 730 above the baseline and 181
            below: this sets the wordmark at the text's own size, on its baseline. */}
        <ElicitWordmark className="inline-block h-[0.911em] align-[-0.181em] ml-[0.04em]" />
        <span className="sr-only">Elicit.js</span>
      </span>{' '}
      <span className="landing-tagline-line">{reel('who', 'Who asks', who.length ? who : ['you'])}</span>{' '}
      <span className="landing-tagline-line">can elicit with</span>{' '}
      <span className="landing-tagline-line">{reel('what', 'What people answer with', WHAT, line)}</span>
    </h1>
  );
}
