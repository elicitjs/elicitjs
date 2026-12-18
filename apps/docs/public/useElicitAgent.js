'use client';

import { useEffect, useRef, useState } from 'react';
import { Elicit, compile } from 'elicitjs';
import { exchange } from 'elicitjs/agent';

// Give each mounted chart its own agent. A run receives the current answer
// and the changes since the chart opened.
export function agUI(agent) {
  return async (message, receive, signal) => {
    const stop = () => agent.abortRun();
    signal.addEventListener('abort', stop, { once: true });
    try {
      let failure;
      await agent.runAgent({ forwardedProps: { elicit: message } }, {
        onCustomEvent({ event }) {
          if (event.name === 'elicit') receive(event.value);
        },
        onRunErrorEvent({ event }) { failure = new Error(event.message); },
      });
      if (failure) throw failure;
    } finally {
      signal.removeEventListener('abort', stop);
    }
  };
}

export function aiSDK(transport, chatId) {
  return async (message, receive, signal) => {
    const stream = await transport.sendMessages({
      trigger: 'submit-message', chatId, messageId: undefined, messages: [],
      body: { elicit: message }, abortSignal: signal,
    });
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value.type === 'error') throw new Error(value.errorText);
        if (value.type === 'data-elicit') receive(value.data);
      }
    } finally {
      reader.releaseLock();
    }
  };
}

export function useElicitAgent({ spec, send, delay = 350 }) {
  const ref = useRef(null);
  const request = useRef(null);
  const [view, setView] = useState(null);
  const [status, setStatus] = useState('idle');
  useEffect(() => {
    const node = ref.current;
    const group = Elicit.charts(compile(spec));
    node.replaceChildren(...Object.values(group.charts).map(chart => chart.dom()));
    const ex = exchange(group, { spec });
    const controller = new AbortController();
    const { signal } = controller;
    let timer, queued, busy = false, changes = [];
    setView(ex.snapshot());
    setStatus('idle');

    // Serialize runs. Edits made during a reply replace the queued request.
    async function run(kind) {
      clearTimeout(timer);
      if (busy) { queued = kind; return; }
      const { rev, data, stage } = ex.snapshot();
      busy = true;
      setStatus('sending');
      let outcome = kind === 'submit' ? 'submitted' : 'sent';
      let expected = rev;
      let open = true;
      function receive(reply) {
        if (!open || signal.aborted || kind === 'submit') return;
        if (reply?.baseRev !== expected || ex.snapshot().rev !== expected) {
          outcome = 'stale';
          return;
        }
        if (!Array.isArray(reply.ops) || !reply.ops.length ||
            reply.ops.some(op => !op || typeof op !== 'object')) {
          outcome = 'invalid';
          return;
        }
        const result = ex.apply(reply.ops, { actor: 'agent', baseRev: expected });
        expected = result.rev;
        outcome = result.ok ? 'applied' : 'invalid';
      }
      try {
        await send({ kind, rev, data, stage, changes }, receive, signal);
      } catch {
        outcome = 'error';
      } finally {
        open = false;
        busy = false;
        if (!signal.aborted) {
          setStatus(outcome);
          if (queued) {
            const next = queued;
            queued = null;
            run(next);
          }
        }
      }
    }
    request.current = run;
    ex.on('change', event => {
      setView(ex.snapshot());
      changes = event.changes;
      if (event.actor !== 'person') return;
      clearTimeout(timer);
      queued = null;
      timer = setTimeout(() => run('change'), delay);
    });
    return () => {
      clearTimeout(timer);
      controller.abort();
      request.current = null;
      ex.destroy();
      group.destroy();
      node.replaceChildren();
    };
  }, [spec, send, delay]);

  const ready = Boolean(view?.readiness.ready) && status !== 'sending';
  return {
    ref, answer: view?.data, rev: view?.rev, ready, status,
    suggest: () => request.current?.('change'),
    submit: () => { if (ready) request.current?.('submit'); },
  };
}
