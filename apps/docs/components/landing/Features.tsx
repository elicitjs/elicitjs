'use client';

import Link from 'next/link';
import { FEATURES, type Feature } from './feature-list';

const SPEC = `const chart = Elicit({
  data: [{ cause: "Rent", share: 40 }],
  marks: [barY({ channels: {
    x: { field: "cause" },
    y: { field: "share", edit: move() },
  } })],
});`;

/** An answer as the reader would log it: one row a line, numbers to two places. */
function rowsOf(answer: unknown): string {
  const round = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
  const table = (rows: unknown[]) => {
    const shown = rows.slice(0, 6).map((r) => '  ' + JSON.stringify(r, round));
    if (rows.length > 6) shown.push(`  … ${rows.length - 6} more`);
    return `[\n${shown.join(',\n')}\n]`;
  };
  if (Array.isArray(answer)) return table(answer);
  if (answer && typeof answer === 'object') {
    // A network: its first table, which holds the nodes.
    const [name, rows] = Object.entries(answer)[0] ?? [];
    return Array.isArray(rows) ? `${name}: ${table(rows)}` : '';
  }
  return '';
}

const Card = ({ f }: { f: Feature }) => (
  <Link href={f.href} className="landing-card">
    <h3>{f.title}</h3>
    <p>{f.text}</p>
  </Link>
);

/**
 * What Elicit.js does, below the hero: how it works in three steps (the last
 * shows the large interface's answer as it changes), then one card a feature.
 * The card sort's categories group the cards.
 */
export function Features({ groups, answer, what }: {
  groups: { name: string; cards: string[] }[];
  answer: unknown;
  what: string;
}) {
  const sorted = new Set(groups.flatMap((g) => g.cards));
  const rest = FEATURES.filter((f) => !sorted.has(f.title));
  const byTitle = (t: string) => FEATURES.find((f) => f.title === t)!;

  return (
    <section className="landing-features" aria-labelledby="landing-features-title">
      <h2 id="landing-features-title">How it works</h2>
      <ol className="landing-steps">
        <li>
          <h3>Write a spec</h3>
          <p>Say what the data is, how to draw it and which gestures change it.</p>
          <pre><code>{SPEC}</code></pre>
        </li>
        <li>
          <h3>People answer on it</h3>
          <p>They drag, draw, click or type on the chart. Each gesture writes a value back into the data, in its own units.</p>
        </li>
        <li>
          <h3>Read the rows</h3>
          <p>
            The answer is data. This is <em>{what}</em>, above, as you change it.
          </p>
          <pre className="landing-answer" aria-live="polite"><code>{rowsOf(answer)}</code></pre>
        </li>
      </ol>

      <h2>What Elicit.js does</h2>
      {groups.map((g) => (
        <div key={g.name} className="landing-group">
          <h3>{g.name}</h3>
          <div className="landing-cards">{g.cards.map((t) => <Card key={t} f={byTitle(t)} />)}</div>
        </div>
      ))}
      {rest.length > 0 && (
        <div className="landing-group">
          {groups.length > 0 && <h3>Not sorted</h3>}
          <div className="landing-cards">{rest.map((f) => <Card key={f.title} f={f} />)}</div>
        </div>
      )}
    </section>
  );
}
