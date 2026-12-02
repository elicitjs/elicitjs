'use client';

import { useEffect, useRef, useState } from 'react';
import * as elicit from '@elicit';
import { chartThemeFor, useChartMode } from '../lib/chartTheme';
import { Copyable } from './CopyButton';
import { FoldedCode } from './FoldedCode';

type Row = Record<string, unknown>;
type Rows = Row[] | Record<string, Row[]>;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const num = (v: unknown) => (typeof v === 'number' ? (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 100) / 100) : v);

/** A row's values for `fields`, as "Hiring 40", "week 3, signups 120" or "Likely". */
function rowText(row: Row, fields: string[], key?: string) {
  const values = fields.map((f) => (key || fields.length === 1 ? String(num(row[f])) : `${f} ${num(row[f])}`));
  return key ? `${row[key]} ${values.join(', ')}` : values.join(', ');
}

/**
 * The answer in one line, the way the MCP card words its Submit message.
 * `groups` are fields that only group rows (a line's `series`), left out of a drawn line.
 */
export function answerText(start: Rows, now: Rows, groups: Set<string> = new Set()): string {
  if (!Array.isArray(now)) {
    const nodes = (now.nodes ?? []) as Row[];
    const links = (now.links ?? []) as Row[];
    const label = (r: Row) => String(r.label ?? r.id);
    const byId = new Map(nodes.map((n) => [n.id, label(n)]));
    const linked = links.map((l) => `${byId.get(l.source) ?? l.source} → ${byId.get(l.target) ?? l.target}`);
    return `ideas ${nodes.map(label).join(', ')}${linked.length ? `; links ${linked.join(', ')}` : ''}`;
  }
  const before = Array.isArray(start) ? start : [];
  if (!now.length) return 'nothing yet';
  const fields = Object.keys(now[0]);
  if (!before.length) {
    // Rows the person drew: say how many, and where the line starts and ends.
    const numeric = fields.filter((f) => typeof now[0][f] === 'number' && !groups.has(f));
    const first = rowText(now[0], numeric);
    const last = rowText(now[now.length - 1], numeric);
    return `${now.length} points, from ${first} to ${last}`;
  }
  const changed = fields.filter((f) => now.some((r, i) => JSON.stringify(r[f]) !== JSON.stringify(before[i]?.[f])));
  const key = fields.find((f) => !changed.includes(f) && typeof now[0][f] === 'string');
  const shown = changed.length ? changed : fields.filter((f) => f !== key);
  const rows = shown.includes('rank') ? [...now].sort((a, b) => Number(a.rank) - Number(b.rank)) : now;
  return rows.map((r) => rowText(r, shown, key)).join('; ');
}

/** The setup request to paste into an agent, with a Copy prompt button. */
export function SetupPrompt({ text }: { text: string }) {
  return (
    <div className="setup-prompt">
      <Copyable text={text} label="Copy prompt">
        <pre className="code">{text}</pre>
      </Copyable>
    </div>
  );
}

/**
 * A chat between a person and an agent, with a live Elicit.js card in the
 * agent's reply. Moving the card updates the line the agent would read; Submit
 * sends it as the person's next message, and `after` is the agent's answer to
 * it (`{answer}` is replaced with what they gave).
 */
export function AgentChat({
  prompt,
  reply,
  spec,
  code,
  after,
}: {
  prompt: string;
  reply: string;
  spec: Record<string, unknown>;
  code?: string;
  after?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof elicit.Elicit> | null>(null);
  const kept = useRef<Rows | null>(null);
  const [start, setStart] = useState<Rows>([]);
  const [now, setNow] = useState<Rows>([]);
  const [sent, setSent] = useState<{ message: string; answer: string } | null>(null);
  const [run, setRun] = useState(0);
  const mode = useChartMode();

  const title = String((spec.title as string) ?? ((spec.widget as Row | undefined)?.question as string) ?? 'the card');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    // `scale` fits the card to a narrow column; the wrapper's max-width keeps it at its design size.
    const chart = elicit.Elicit(elicit.compile({ ...clone(spec), responsive: 'scale' }) as Parameters<typeof elicit.Elicit>[0]);
    const first = clone(chart.getData()) as Rows;
    // A colour-mode change redraws the card with the person's rows as they were.
    if (kept.current) chart.setData(clone(kept.current) as never);
    el.replaceChildren(chart.dom());
    chartRef.current = chart;
    setStart(first);
    setNow(clone(chart.getData()) as Rows);
    const off = chart.on('change', (rows: Rows) => {
      kept.current = clone(rows);
      setNow(clone(rows));
    });
    return () => {
      off();
      chart.destroy();
      el.replaceChildren();
    };
  }, [spec, mode, run]);

  // Categorical fields only group the rows of a drawn line.
  const schema = (spec.schema ?? {}) as Record<string, { type?: string }>;
  const groups = new Set(Object.keys(schema).filter((f) => schema[f]?.type === 'categorical'));
  const answer = answerText(start, now, groups);
  const message = `My answer to "${title}": ${answer}.`;

  return (
    <div className="agent-chat">
      <div className="agent-chat-bar" aria-hidden="true">
        <span className="agent-chat-dots">
          <i />
          <i />
          <i />
        </span>
        Agent chat
      </div>
      <div className="agent-chat-body">
        <p className="agent-msg agent-msg-person">{prompt}</p>
        <div className="agent-msg agent-msg-agent">
          <span className="agent-avatar" aria-hidden="true">AI</span>
          <div className="agent-reply">
            <p>{reply}</p>
            {code ? (
              <Copyable text={code}>
                <FoldedCode code={code} language="jsx" className="code code-folding" />
              </Copyable>
            ) : null}
            <div className="agent-card">
              <div className="agent-card-chart">
                <div ref={host} style={{ maxWidth: Number(spec.width ?? 480) }} />
              </div>
              <div className="agent-card-foot">
                <span className="agent-reads" aria-live="polite">
                  <b>The agent reads</b> {answer}
                </span>
                <span className="agent-card-actions">
                  <button
                    type="button"
                    className="agent-button"
                    onClick={() => {
                      kept.current = null;
                      setSent(null);
                      setRun((r) => r + 1);
                    }}
                  >
                    Reset
                  </button>
                  <button type="button" className="agent-button agent-submit" onClick={() => setSent({ message, answer })}>
                    Submit
                  </button>
                </span>
              </div>
            </div>
          </div>
        </div>
        {sent ? (
          <>
            <p className="agent-msg agent-msg-person">{sent.message}</p>
            {after ? (
              <div className="agent-msg agent-msg-agent">
                <span className="agent-avatar" aria-hidden="true">AI</span>
                <div className="agent-reply">
                  <p>{after.replace('{answer}', sent.answer)}</p>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The MCP server's tools, in groups, as cards. */
export function ToolGroups({ groups }: { groups: { title: string; text: string; tools: string[] }[] }) {
  return (
    <div className="tool-groups">
      {groups.map((g) => (
        <div className="tool-group" key={g.title}>
          <h3>{g.title}</h3>
          <p>{g.text}</p>
          <div className="tool-chips">
            {g.tools.map((t) => (
              <code key={t} className="inline">
                {t}
              </code>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
