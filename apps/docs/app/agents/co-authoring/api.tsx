import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'exchange(chart, options)',
    json: false,
    summary: (
      <>
        Wraps a live chart in a transport-agnostic co-authoring protocol for MCP Apps, WebSockets, React hooks or custom agent loops. Tracks monotonic revisions, actor attribution, atomic delta writes, touched cells, runtime warnings and submission readiness.
      </>
    ),
    signatures: [
      'exchange(chart, { title?, specId?, chartId?, library?, readiness?, spec?, stageLabels? }) → ExchangeHandle',
      'ex.snapshot() → ExchangeSnapshot',
      'ex.apply(ops, { actor?, baseRev? }) → ExchangeApplyResult',
      'ex.readback(extra?) → ReadbackPayload',
      'ex.describe() → ExchangeDescription',
      'ex.readiness() → { ready, reasons }',
      'ex.warnings() → ExchangeWarning[]',
      'ex.on("change" | "select", cb) → () => boolean',
      'ex.destroy() → void',
    ],
    options: [
      {
        name: 'title / specId / chartId / library',
        type: 'string | null',
        default: '—',
        desc: (
          <>
            Metadata forwarded to <code className="inline">ex.readback()</code>.
          </>
        ),
      },
      {
        name: 'readiness',
        type: 'ReadinessSpec',
        default: '—',
        desc: (
          <>
            Declarative completion rules checked by <code className="inline">ex.readiness()</code> and attached to every snapshot and change event: <code className="inline">requireTouched</code> (<code className="inline">boolean | number | string[]</code>), <code className="inline">includeAgent</code> (default <code className="inline">false</code>), <code className="inline">minRows</code>, <code className="inline">maxRows</code>, <code className="inline">expr</code> and <code className="inline">check</code>.
          </>
        ),
      },
      {
        name: 'spec / stageLabels',
        type: 'unknown / string[]',
        default: '—',
        desc: (
          <>
            Supplies the chart spec or stage label list so <code className="inline">ex.describe()</code> computes stage counts and <code className="inline">stage:prev</code> / <code className="inline">stage:next</code> actions.
          </>
        ),
      },
      {
        name: 'ex.apply(ops, { actor, baseRev })',
        type: 'ExchangeOp | ExchangeOp[]',
        default: '{ actor: "agent" }',
        desc: (
          <>
            Runs one or more operations in a single undoable transaction: <code className="inline">control</code> (<code className="inline">set</code> or <code className="inline">fire</code>, placing plane <code className="inline">create</code> controls at an open point when <code className="inline">x</code> and <code className="inline">y</code> are omitted), row ops (<code className="inline">add</code>, <code className="inline">set</code>, <code className="inline">remove</code>), <code className="inline">setStage</code> and <code className="inline">setDomain</code>. When <code className="inline">baseRev</code> differs from <code className="inline">ex.rev</code>, <code className="inline">apply</code> writes nothing and returns <code className="inline">stale: true</code> with the current rows.
          </>
        ),
      },
      {
        name: 'ex.describe()',
        type: '—',
        default: '—',
        desc: (
          <>
            Returns the chart&rsquo;s edits, host-renderable <code className="inline">actions</code> (<code className="inline">create</code>, <code className="inline">remove</code>, discrete <code className="inline">set</code>, <code className="inline">commit</code> and <code className="inline">stage</code>) with live <code className="inline">enabled</code> state, <code className="inline">choices</code> and executable <code className="inline">op</code> objects, plus <code className="inline">tables</code> and <code className="inline">stages</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <code className="inline">ExchangeHandle</code> exposing <code className="inline">rev</code>, <code className="inline">lastActor</code>, <code className="inline">snapshot</code>, <code className="inline">apply</code>, <code className="inline">readback</code>, <code className="inline">describe</code>, <code className="inline">readiness</code>, <code className="inline">warnings</code>, <code className="inline">on</code> and <code className="inline">destroy</code>. Call <code className="inline">ex.destroy()</code> when unmounting to detach chart and warning listeners.
      </>
    ),
  },
];
