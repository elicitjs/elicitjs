'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import * as elicit from '@elicit';
import { chartThemeFor, useChartMode } from '../lib/chartTheme';
import recorded from '../app/agents/mcp/_demos/recorded.json';

type Rows = unknown;
type Card = { spec: Record<string, unknown>; data: Rows; status: string; rev: number; serverRev: number };
type Step = {
  hidden: boolean;
  note?: string;
  kind: 'say' | 'call' | 'card';
  who?: 'person' | 'agent';
  text?: string;
  tool?: string;
  args?: unknown;
  isError?: boolean;
  svg?: string;
  preview?: { spec: Record<string, unknown>; data?: Rows };
  action?: 'drag' | 'submit' | 'poll' | 'undo';
  sync?: unknown;
  context?: string;
  message?: string;
  reply?: unknown;
  card?: Card;
};
type Demo = { id: string; title: string; steps: Step[] };

const DEMOS = recorded.demos as unknown as Record<string, Demo>;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
/** JSON with two-space indents, and each flat object (a row) on one line. */
const json = (v: unknown) =>
  JSON.stringify(v, null, 2).replace(/\{\n\s+([^{}\[\]]*?)\n\s*\}/g, (_, body: string) => `{ ${body.split(/,\n\s+/).join(', ')} }`);

/** `code` and **bold** in a step's note. */
function inline(text: string): ReactNode {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i} className="inline">{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**')) return <b key={i}>{part.slice(2, -2)}</b>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const ACTION_LABEL: Record<string, string> = {
  drag: 'The person changes the card',
  submit: 'The person presses Submit',
  poll: 'The card polls the server',
  undo: 'The person presses Undo',
};

/**
 * A conversation between a person, an agent and the `elicitjs-mcp` server, one
 * step at a time. Every input and result was recorded from the real server by
 * packages/mcp/scripts/record-demos.js, from app/agents/mcp/_demos/scenarios.json.
 * The card beside the conversation shows the chart as it stands after the
 * current step.
 */
export function McpDemo({ id, panel = 'card' }: { id: string; panel?: 'card' | 'check' }) {
  const demo = DEMOS[id];
  if (!demo) throw new Error(`No MCP demo "${id}" in app/agents/mcp/_demos/recorded.json`);
  const hidden = demo.steps.filter((s) => s.hidden);
  const steps = demo.steps.filter((s) => !s.hidden);
  const [at, setAt] = useState(0);
  const log = useRef<HTMLOListElement>(null);

  // The card after the current step, or after the hidden steps that set the scene.
  const upTo = [...hidden, ...steps.slice(0, at + 1)];
  const card = [...upTo].reverse().find((s) => s.card)?.card ?? null;
  const shown = [...upTo].reverse().find((s) => s.svg || s.preview) ?? null;

  // Keep the newest step in view inside the log, without scrolling the page.
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [at]);

  return (
    <div className="mcp-demo" data-demo={id}>
      <div className="mcp-demo-bar">
        <span className="agent-chat-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="mcp-demo-title">{demo.title}</span>
        <span className="mcp-demo-count" aria-live="polite">
          Step {at + 1} of {steps.length}
        </span>
        <span className="mcp-demo-controls">
          <button type="button" className="agent-button" onClick={() => setAt(0)} disabled={at === 0}>
            Restart
          </button>
          <button type="button" className="agent-button" onClick={() => setAt((a) => Math.max(0, a - 1))} disabled={at === 0}>
            Back
          </button>
          <button
            type="button"
            className="agent-button agent-submit"
            data-next
            onClick={() => setAt((a) => Math.min(steps.length - 1, a + 1))}
            disabled={at === steps.length - 1}
          >
            Next
          </button>
        </span>
      </div>
      <div className="mcp-demo-body">
        <ol className="mcp-demo-log" ref={log}>
          {steps.slice(0, at + 1).map((s, i) => (
            <StepView key={`${i}-${i === at}`} step={s} current={i === at} />
          ))}
        </ol>
        <div className="mcp-demo-side">
          {panel === 'check' ? <CheckPanel step={shown} /> : <CardPanel card={card} />}
        </div>
      </div>
    </div>
  );
}

function StepView({ step, current }: { step: Step; current: boolean }) {
  const cls = `mcp-step${current ? ' mcp-step-current' : ''}`;
  if (step.kind === 'say') {
    return (
      <li className={cls}>
        {step.who === 'person' ? (
          <p className="agent-msg agent-msg-person">{step.text}</p>
        ) : (
          <div className="agent-msg agent-msg-agent">
            <span className="agent-avatar" aria-hidden="true">AI</span>
            <p className="mcp-agent-text">{step.text}</p>
          </div>
        )}
      </li>
    );
  }
  if (step.kind === 'call') {
    return (
      <li className={cls}>
        <div className={`mcp-event${step.isError ? ' mcp-event-error' : ''}`}>
          <div className="mcp-event-head">
            <span className="mcp-badge mcp-badge-agent">Tool call</span>
            <code className="inline">{step.tool}</code>
            {step.isError ? <span className="mcp-badge mcp-badge-error">Error result</span> : null}
          </div>
          {step.note ? <p className="mcp-note">{inline(step.note)}</p> : null}
          <Detail label="Input" open={current} text={json(step.args)} />
          <Detail label="Result the agent reads" open={current} text={step.text ?? ''} />
        </div>
      </li>
    );
  }
  return (
    <li className={cls}>
      {step.action === 'submit' && step.message ? <p className="agent-msg agent-msg-person">{step.message}</p> : null}
      <div className="mcp-event mcp-event-card">
        <div className="mcp-event-head">
          <span className="mcp-badge mcp-badge-card">{step.action === 'poll' ? 'Card' : 'Person'}</span>
          <span>{ACTION_LABEL[step.action ?? 'drag']}</span>
        </div>
        {step.note ? <p className="mcp-note">{inline(step.note)}</p> : null}
        <Detail label="card_sync input" open={false} text={json(step.sync)} />
        {step.reply !== undefined ? <Detail label="card_sync reply" open={current} text={json(step.reply)} /> : null}
        {step.context ? <Detail label="Context the host passes to the agent" open={current} text={step.context} /> : null}
      </div>
    </li>
  );
}

function Detail({ label, text, open }: { label: string; text: string; open: boolean }) {
  return (
    <details className="mcp-detail" open={open}>
      <summary>{label}</summary>
      <pre className="code">{text}</pre>
    </details>
  );
}

/** A spec drawn as a chart that only shows: the demo's gestures come from the recording. */
function Chart({ spec, data }: { spec: Record<string, unknown>; data?: Rows }) {
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ReturnType<typeof elicit.Elicit> | null>(null);
  const mode = useChartMode();
  const key = JSON.stringify(spec);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    const chart = elicit.Elicit(elicit.compile({ ...clone(spec), responsive: 'scale' }) as Parameters<typeof elicit.Elicit>[0]);
    el.replaceChildren(chart.dom());
    chartRef.current = chart;
    return () => {
      chartRef.current = null;
      chart.destroy();
      el.replaceChildren();
    };
    // `key` stands for the spec.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, mode]);

  useEffect(() => {
    if (chartRef.current && data !== undefined) chartRef.current.setData(clone(data) as never);
  }, [data, key, mode]);

  const width = Number((spec.width as number) ?? ((spec.widget as { width?: number } | undefined)?.width ?? 480));
  return <div ref={host} className="mcp-chart" style={{ maxWidth: width }} inert />;
}

function CardPanel({ card }: { card: Card | null }) {
  return (
    <div className="agent-card mcp-card">
      <div className="mcp-side-label">
        The card
        {card ? (
          <span className={`mcp-revs${card.rev === card.serverRev ? '' : ' mcp-revs-apart'}`}>
            card at rev {card.rev} · server at rev {card.serverRev}
          </span>
        ) : null}
      </div>
      <div className="agent-card-chart">
        {card ? <Chart spec={card.spec} data={card.data} /> : <p className="mcp-empty">The host draws the card after a successful <code className="inline">ask_with_visual</code>.</p>}
      </div>
      <div className="agent-card-foot">
        <span className="mcp-status" aria-live="polite">{card ? card.status : 'Waiting for the chart…'}</span>
        <span className="agent-card-actions" aria-hidden="true">
          <span className="agent-button mcp-fake">Undo</span>
          <span className="agent-button mcp-fake">Reset</span>
          <span className="agent-button agent-submit mcp-fake">Submit</span>
        </span>
      </div>
    </div>
  );
}

/** The recorded SVG with a viewBox from its width and height, so it scales to the panel. */
function scalable(svg: string) {
  if (/^<svg[^>]*viewBox=/.test(svg)) return svg;
  const w = /^<svg[^>]*\swidth="([\d.]+)"/.exec(svg)?.[1];
  const h = /^<svg[^>]*\sheight="([\d.]+)"/.exec(svg)?.[1];
  return w && h ? svg.replace('<svg', `<svg viewBox="0 0 ${w} ${h}"`) : svg;
}

function CheckPanel({ step }: { step: Step | null }) {
  const label = step?.svg ? 'The SVG that check_spec returned' : step?.preview?.data ? 'The chart with the final rows' : 'The checked spec';
  return (
    <div className="agent-card mcp-card">
      <div className="mcp-side-label">{label}</div>
      <div className="agent-card-chart">
        {step?.svg ? (
          <div className="mcp-chart mcp-svg" dangerouslySetInnerHTML={{ __html: scalable(step.svg) }} />
        ) : step?.preview ? (
          <Chart spec={step.preview.spec} data={step.preview.data} />
        ) : (
          <p className="mcp-empty">The chart appears after the first <code className="inline">check_spec</code>.</p>
        )}
      </div>
    </div>
  );
}
