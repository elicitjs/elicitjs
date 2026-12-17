import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'createCatalog(options)',
    json: false,
    summary: (
      <>
        Builds a scoped vocabulary for an agent from <code className="inline">elicitjs/agent</code>. A catalog compiles a system prompt, builds a pruned JSON Schema for structured output, validates specs against the catalog&rsquo;s allowlist, repairs common slips and compiles specs for <code className="inline">Elicit()</code>.
      </>
    ),
    signatures: [
      'createCatalog({ preset?, widgets?, marks?, edits?, constraints?, guides?, elements?, layouts?, looks?, maxWidth?, examples? }) → AgentCatalog',
      'catalog.prompt({ mode?, header?, includeBoardData?, includeExamples? }) → string',
      'catalog.schema({ target?, title?, baseSchema? }) → Record<string, unknown>',
      'catalog.validate(json, options?) → ValidationResult',
      'catalog.repair(json, options?) → RepairResult',
      'catalog.compile(json, { repair?, lossy?, validate?, functions? }) → CatalogCompileResult',
    ],
    options: [
      {
        name: 'preset',
        type: "'questions' | 'boards' | 'quantitative' | 'spatial' | 'diagrams' | 'glyphs' | 'full'",
        default: "'full'",
        desc: (
          <>
            Starts the catalog from a built-in slice in <code className="inline">CATALOG_PRESETS</code>. <code className="inline">questions</code> enables survey widgets only. <code className="inline">boards</code> enables diagram widgets only. <code className="inline">quantitative</code>, <code className="inline">spatial</code>, <code className="inline">diagrams</code> and <code className="inline">glyphs</code> scope custom specs to each domain.
          </>
        ),
      },
      {
        name: 'widgets / marks / edits / constraints / guides / elements / layouts / looks',
        type: 'boolean | string[]',
        default: 'from preset',
        desc: (
          <>
            Overrides one bucket of the preset. <code className="inline">true</code> allows every keyword in the bucket, <code className="inline">false</code> disables the bucket and a list allows only those keywords. An unknown keyword throws with closest suggestions.
          </>
        ),
      },
      {
        name: 'maxWidth',
        type: 'number',
        default: '—',
        desc: (
          <>
            Adds a width limit to <code className="inline">prompt()</code>, <code className="inline">validate()</code> and <code className="inline">repair()</code>.
          </>
        ),
      },
      {
        name: 'examples',
        type: 'Array<{ title: string, spec: object }>',
        default: '[]',
        desc: (
          <>
            Few-shot JSON specs appended by <code className="inline">prompt()</code> unless <code className="inline">includeExamples: false</code>.
          </>
        ),
      },
      {
        name: 'catalog.schema({ target })',
        type: "'json-schema' | 'structured'",
        default: "'json-schema'",
        desc: (
          <>
            Prunes <code className="inline">spec.schema.json</code> to the catalog&rsquo;s enabled keywords and removes unreachable definitions. <code className="inline">&quot;structured&quot;</code> also strips unsupported keywords and sets <code className="inline">additionalProperties: false</code> for OpenAI, Anthropic and Gemini structured outputs.
          </>
        ),
      },
      {
        name: 'catalog.compile(json, options)',
        type: '{ repair?, lossy?, validate?, functions? }',
        default: '{ repair: false, lossy: false, validate: true }',
        desc: (
          <>
            Runs optional repair, validates the spec against the catalog, throws a single batched error if validation finds errors, and returns <code className="inline">{'{ spec, json, repairs, validation }'}</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <code className="inline">AgentCatalog</code> with <code className="inline">allow</code>, <code className="inline">prompt</code>, <code className="inline">schema</code>, <code className="inline">validate</code>, <code className="inline">repair</code> and <code className="inline">compile</code>.
      </>
    ),
  },
  {
    name: 'validateSpec(json, options) · auditSpec(input)',
    json: false,
    summary: (
      <>
        Checks a JSON spec statically without a DOM and returns every error, warning and design note in one pass. <code className="inline">auditSpec</code> runs the pre-flight elicitation quality checks alone, either statically or on a mounted chart.
      </>
    ),
    signatures: [
      'validateSpec(json, { functions?, card?, maxWidth?, catalog? }) → { valid, errors, warnings, notes }',
      'auditSpec({ json?, spec?, chart?, data?, controls?, card?, maxWidth? }) → { fix, notes }',
      'CARD_WIDTH // 600',
    ],
    options: [
      {
        name: 'functions',
        type: 'Record<string, Function>',
        default: '{}',
        desc: (
          <>
            Named callbacks available to <code className="inline">{'{ fn }'}</code> references in the JSON spec.
          </>
        ),
      },
      {
        name: 'card / maxWidth',
        type: 'boolean / number',
        default: 'false / 600',
        desc: (
          <>
            When <code className="inline">card: true</code>, flags a chart wider than <code className="inline">maxWidth</code> (default <code className="inline">CARD_WIDTH</code>, 600 px).
          </>
        ),
      },
      {
        name: 'catalog',
        type: 'Pick<AgentCatalog, "allow">',
        default: '—',
        desc: (
          <>
            Restricts allowed keywords to the catalog&rsquo;s allowlist and reports disallowed keywords as <code className="inline">catalog-disallowed</code> errors.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">validateSpec</code> returns <code className="inline">{'{ valid, errors, warnings, notes }'}</code>. Each issue carries <code className="inline">code</code>, <code className="inline">path</code>, <code className="inline">message</code>, and optional <code className="inline">hint</code> and <code className="inline">suggestions</code>. <code className="inline">valid</code> is <code className="inline">true</code> when <code className="inline">errors</code> is empty.
      </>
    ),
  },
  {
    name: 'repairSpec(input, options) · patchSpec(spec, ops)',
    json: false,
    summary: (
      <>
        <code className="inline">repairSpec</code> normalises common LLM slips in a JSON spec without mutating the input. <code className="inline">patchSpec</code> applies an RFC 6902 JSON Patch whose paths can address array items by <code className="inline">id</code>, <code className="inline">name</code> or unique <code className="inline">type</code>.
      </>
    ),
    signatures: [
      'repairSpec(input, { lossy?, maxWidth? }) → { spec, repairs, unfixed }',
      'patchSpec(spec, ops) → spec',
    ],
    options: [
      {
        name: 'lossy',
        type: 'boolean',
        default: 'false',
        desc: (
          <>
            When <code className="inline">false</code>, repairs only unambiguous structural slips: singular root keys, bare objects in array slots, misplaced <code className="inline">constraints</code> or channel <code className="inline">domain</code>, string edit or widget shorthands, keyword casing, and <code className="inline">color</code>/<code className="inline">r</code> aliases. When <code className="inline">true</code>, also rescales seed values to satisfy <code className="inline">maintainSum</code>, clamps out-of-range seeds and shrinks <code className="inline">width</code> to <code className="inline">maxWidth</code>.
          </>
        ),
      },
      {
        name: 'maxWidth',
        type: 'number',
        default: '600',
        desc: (
          <>
            Width ceiling used when <code className="inline">lossy: true</code>.
          </>
        ),
      },
      {
        name: 'ops',
        type: 'JsonPatchOp[]',
        default: 'required',
        desc: (
          <>
            Array of RFC 6902 operations (<code className="inline">add</code>, <code className="inline">remove</code>, <code className="inline">replace</code>, <code className="inline">move</code>, <code className="inline">copy</code>, <code className="inline">test</code>). Path segments can name an array element by index, <code className="inline">id</code>, <code className="inline">name</code> or unique <code className="inline">type</code>, such as <code className="inline">/marks/barY/channels/y</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">repairSpec</code> returns <code className="inline">{'{ spec, repairs, unfixed }'}</code>; each entry in <code className="inline">repairs</code> records <code className="inline">path</code>, <code className="inline">action</code>, <code className="inline">message</code> and <code className="inline">lossy</code>. <code className="inline">patchSpec</code> returns a new patched copy of <code className="inline">spec</code>.
      </>
    ),
  },
  {
    name: 'exchange(chart, options)',
    json: false,
    summary: (
      <>
        Wraps a live chart in a transport-agnostic co-authoring protocol for MCP Apps, WebSockets, React hooks or custom agent loops. Tracks monotonic revisions, actor attribution, atomic delta writes, touched cells, runtime warnings and submission readiness.
      </>
    ),
    signatures: [
      'exchange(chart, { title?, specId?, chartId?, library?, readiness? }) → ExchangeHandle',
      'ex.snapshot() → ExchangeSnapshot',
      'ex.apply(ops, { actor?, baseRev? }) → ExchangeApplyResult',
      'ex.readback(extra?) → ReadbackPayload',
      'ex.describe() → { edits, actions, tables, stage, stageLabel }',
      'ex.readiness() → { ready, reasons }',
      'ex.warnings() → ExchangeWarning[]',
      'ex.on("change", (ev) => void) → () => boolean',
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
        name: 'ex.apply(ops, { actor, baseRev })',
        type: 'ExchangeOp | ExchangeOp[]',
        default: '{ actor: "agent" }',
        desc: (
          <>
            Runs one or more operations in a single undoable transaction: <code className="inline">control</code> (<code className="inline">set</code> or <code className="inline">fire</code>), row ops (<code className="inline">add</code>, <code className="inline">set</code>, <code className="inline">remove</code>), <code className="inline">setStage</code> and <code className="inline">setDomain</code>. When <code className="inline">baseRev</code> differs from <code className="inline">ex.rev</code>, <code className="inline">apply</code> writes nothing and returns <code className="inline">stale: true</code> with the current rows.
          </>
        ),
      },
      {
        name: 'ex.describe()',
        type: '—',
        default: '—',
        desc: (
          <>
            Lists every edit on the chart, the chart&rsquo;s named commit actions (<code className="inline">gesture: &quot;commit&quot;</code>) that a host can render as buttons, the table names and the current stage.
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
  {
    name: 'readback(options) · changes · unchanged · answerText',
    json: false,
    summary: (
      <>
        Builds compact, model-readable diffs and summaries of elicited rows without a DOM. Uses <code className="inline">touched</code> entries from <code className="inline">chart.getTouched()</code> when supplied so a person moving a handle away and back still counts as answered.
      </>
    ),
    signatures: [
      'keyFields(schema) → Record<string, string>',
      'changes(start, now, keys?) → string[]',
      'unchanged(start, now, keys?, touched?) → string[] | null',
      'answerText({ now, keys?, fields?, title?, chartId? }) → string',
      'readback({ start, now, keys?, touched?, stage?, stageLabel?, title?, specId?, chartId?, synced?, library?, submitted? }) → ReadbackPayload',
      'ROWS_LIMIT // 50',
    ],
    options: [
      {
        name: 'start / now',
        type: 'Datum[] | Record<string, Datum[]>',
        default: 'required',
        desc: (
          <>
            The starting seed rows and the current rows, as returned by <code className="inline">getData()</code>.
          </>
        ),
      },
      {
        name: 'keys',
        type: 'Record<string, string>',
        default: '{}',
        desc: (
          <>
            Map from table name to key field, returned by <code className="inline">keyFields(chart.getSchema())</code>. Tables with a key column diff by key rather than row position.
          </>
        ),
      },
      {
        name: 'touched',
        type: 'TouchedEntry[]',
        default: '—',
        desc: (
          <>
            Entries from <code className="inline">chart.getTouched()</code>. <code className="inline">unchanged</code> excludes rows that appear in <code className="inline">touched</code> even when their values match <code className="inline">start</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        <code className="inline">readback</code> returns <code className="inline">{'{ content: [{ type: "text", text }], structuredContent }'}</code>, including full rows while the total count stays at or below <code className="inline">ROWS_LIMIT</code> (50).
      </>
    ),
  },
];
