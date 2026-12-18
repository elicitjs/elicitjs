'use client';

import { useMemo, useState } from 'react';
import { HttpAgent } from '@ag-ui/client';
import { DefaultChatTransport } from 'ai';
import { agUI, aiSDK, useElicitAgent } from '@/public/useElicitAgent';
import styles from '../live.module.css';

const spec = {
  widget: {
    type: 'allocation', width: 340, height: 240,
    theme: {
      axis: { labelFill: 'var(--muted-foreground)', stroke: 'var(--border-strong)' },
      widget: { label: 'var(--foreground)', accent: 'var(--primary)' },
      guide: { rule: { stroke: 'var(--muted-foreground)' } },
      constraint: { color: 'var(--destructive)' },
    },
    options: ['Rent', 'Food', 'Travel', 'Savings'],
    total: 100, step: 1, strategy: 'cap', labels: true,
    value: [35, 20, 15, 10],
  },
};

// Both clients parse their own stream. Only the HTTP response comes from the demo.
function localTransport(protocol, record) {
  const ag = protocol === 'AG-UI';
  async function fetch(_, init) {
    const body = JSON.parse(init.body);
    const { threadId, runId } = body;
    const message = ag ? body.forwardedProps.elicit : body.elicit;
    const { data, rev, kind } = message;
    const value = 100 - data.slice(0, 3).reduce((sum, row) => sum + row.share, 0);
    const reply = kind === 'change'
      ? { baseRev: rev, ops: [{ op: 'set', index: 3, field: 'share', value }] }
      : null;
    record({ message, reply });
    const events = ag ? [
      { type: 'RUN_STARTED', threadId, runId },
      ...(reply ? [{ type: 'CUSTOM', name: 'elicit', value: reply }] : []),
      { type: 'RUN_FINISHED', threadId, runId },
    ] : [
      { type: 'start' },
      ...(reply ? [{ type: 'data-elicit', data: reply }] : []),
      { type: 'finish' },
    ];
    await new Promise(resolve => setTimeout(resolve, 800));
    const stream = events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('');
    return new Response(ag ? stream : stream + 'data: [DONE]\n\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }
  return ag
    ? agUI(new HttpAgent({ url: '/budget', fetch }))
    : aiSDK(new DefaultChatTransport({ api: '/budget', fetch }), 'budget');
}

const labels = {
  idle: 'The budget starts with 20 points to spare.',
  sending: 'Waiting for the agent…',
  applied: 'The agent assigned the remaining points to savings.',
  stale: 'Your edit replaced the earlier proposal.',
  submitted: 'The agent received your budget.',
  invalid: 'The chart rejected the proposal.',
  error: 'The request failed. Try again.',
};

export function BudgetDemo() {
  const [protocol, setProtocol] = useState('AG-UI');
  return (
    <div className={styles.demo}>
      <div className={styles.controls}>
        {['AG-UI', 'AI SDK'].map(name => (
          <button key={name} aria-pressed={protocol === name} onClick={() => setProtocol(name)}>{name}</button>
        ))}
      </div>
      <Budget key={protocol} protocol={protocol} />
    </div>
  );
}

function Budget({ protocol }) {
  const [log, setLog] = useState([]);
  const send = useMemo(() => localTransport(protocol, entry => setLog(old => [entry, ...old].slice(0, 5))), [protocol]);
  const { ref, answer, rev, ready, status, suggest, submit } = useElicitAgent({ spec, send });
  return (
    <>
      <div className={styles.plot} ref={ref} />
      <output>Revision {rev} · {answer?.map(row => row.cat + ' ' + row.share).join(' · ')}</output>
      <div className={styles.controls}>
        <button disabled={!ready} onClick={suggest}>Ask the agent</button>
        <button disabled={!ready} onClick={submit}>Submit budget</button>
      </div>
      <div role="status">{labels[status]}</div>
      <details>
        <summary>Messages ({log.length})</summary>
        {log.map((entry, i) => <pre key={i} style={{ overflow: 'auto' }}>{JSON.stringify(entry, null, 2)}</pre>)}
      </details>
    </>
  );
}
