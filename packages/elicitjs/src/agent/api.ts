/**
 * Type declarations for `elicitjs/agent` — the library-level agent SDK:
 * collect-all validation, deterministic repair, pre-flight elicitation audit,
 * curated catalogs (prompt & scoped JSON Schema compilation), JSON Patch with
 * named array segments, and semantic readback diffs.
 *
 * Kept separate from the core grammar (`elicitjs`) so apps can embed ElicitJS
 * into any agent framework (MCP, Vercel AI SDK, LangGraph, json-render, A2UI,
 * OpenUI, AG-UI) without bloating core chart bundles.
 */
import type { Actor, Chart, ChartGroup, ChangeSource, ElicitSpec, JsonSpec, TouchedEntry } from '../api.ts';

// ── Validation ───────────────────────────────────────────────────────────────

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
  hint?: string;
  suggestions?: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  notes: ValidationIssue[];
}

export interface ValidateOptions {
  functions?: Record<string, (...args: any[]) => any>;
  card?: boolean;
  maxWidth?: number;
  catalog?: Pick<AgentCatalog, 'allow'>;
}

export declare function validateSpec(json: unknown, options?: ValidateOptions): ValidationResult;

// ── Repair ───────────────────────────────────────────────────────────────────

export interface SpecRepair {
  path: string;
  action: string;
  message: string;
  lossy: boolean;
}

export interface RepairOptions {
  lossy?: boolean;
  maxWidth?: number;
}

export interface RepairResult<T = JsonSpec> {
  spec: T;
  repairs: SpecRepair[];
  unfixed: string[];
}

export declare function repairSpec<T = JsonSpec>(input: T, options?: RepairOptions): RepairResult<T>;

// ── Audit ────────────────────────────────────────────────────────────────────

export declare const CARD_WIDTH: number;

export interface AuditInput {
  json?: unknown;
  spec?: unknown;
  chart?: { getData?: () => unknown };
  data?: unknown;
  controls?: Array<{ field?: string; type?: string; name?: string }>;
  card?: boolean;
  maxWidth?: number;
}

export interface AuditResult {
  fix: string[];
  notes: string[];
}

export declare function auditSpec(input: AuditInput): AuditResult;

// ── Patch ────────────────────────────────────────────────────────────────────

export interface JsonPatchOp {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  value?: unknown;
  from?: string;
}

export declare function patchSpec<T = JsonSpec>(spec: T, ops: JsonPatchOp[]): T;

// ── Catalogs ─────────────────────────────────────────────────────────────────

export type CatalogPreset =
  | 'questions'
  | 'boards'
  | 'quantitative'
  | 'spatial'
  | 'diagrams'
  | 'glyphs'
  | 'full';

export interface CatalogOptions {
  preset?: CatalogPreset;
  widgets?: boolean | string[];
  marks?: boolean | string[];
  edits?: boolean | string[];
  constraints?: boolean | string[];
  guides?: boolean | string[];
  elements?: boolean | string[];
  layouts?: boolean | string[];
  looks?: boolean | string[];
  maxWidth?: number;
  examples?: Array<{ title: string; spec: Record<string, unknown> }>;
}

export interface PromptOptions {
  mode?: 'compact' | 'chat' | 'build';
  header?: string;
  includeBoardData?: boolean;
  includeExamples?: boolean;
}

export interface SchemaOptions {
  target?: 'json-schema' | 'structured';
  title?: string;
  baseSchema?: Record<string, unknown>;
}

export interface CatalogCompileOptions {
  repair?: boolean;
  lossy?: boolean;
  validate?: boolean;
  functions?: Record<string, (...args: any[]) => any>;
}

export interface CatalogCompileResult {
  spec: ElicitSpec;
  json: JsonSpec;
  repairs: SpecRepair[];
  validation: ValidationResult | null;
}

export interface AgentCatalog {
  allow: Record<string, Set<string>>;
  prompt(options?: PromptOptions): string;
  schema(options?: SchemaOptions): Record<string, unknown>;
  validate(json: unknown, options?: Omit<ValidateOptions, 'catalog'>): ValidationResult;
  repair<T = JsonSpec>(json: T, options?: RepairOptions): RepairResult<T>;
  compile(json: unknown, options?: CatalogCompileOptions): CatalogCompileResult;
}

export declare const WIDGET_PURPOSE: Record<string, string>;
export declare const BOARD_DATA: Record<string, string>;
export declare const WIDGET_JSON_COMMON: string[];
export declare const CATALOG_PRESETS: Record<CatalogPreset, Omit<CatalogOptions, 'preset' | 'maxWidth' | 'examples'>>;

export declare function createCatalog(options?: CatalogOptions): AgentCatalog;

// ── Readback ─────────────────────────────────────────────────────────────────

export declare const ROWS_LIMIT: number;

export interface AnswerTextOptions {
  now: unknown;
  keys?: Record<string, string>;
  fields?: string[];
  title?: string | null;
  chartId?: string | null;
}

export interface ReadbackOptions {
  start: unknown;
  now: unknown;
  keys?: Record<string, string>;
  touched?: TouchedEntry[];
  stage?: number | null;
  stageLabel?: string | null;
  title?: string | null;
  specId?: string | null;
  chartId?: string | null;
  synced?: boolean;
  library?: string | null;
  submitted?: boolean;
}

export interface ReadbackPayload {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent: Record<string, unknown>;
}

export declare function keyFields(schema: unknown): Record<string, string>;
export declare function changes(start: unknown, now: unknown, keys?: Record<string, string>): string[];
export declare function unchanged(start: unknown, now: unknown, keys?: Record<string, string>, touched?: TouchedEntry[]): string[] | null;
export declare function answerText(options: AnswerTextOptions): string;
export declare function readback(options: ReadbackOptions): ReadbackPayload;

// ── Co-authoring exchange protocol ───────────────────────────────────────────

export interface ReadinessSpec {
  requireTouched?: boolean | number | string[];
  includeAgent?: boolean;
  minRows?: number | Record<string, number>;
  maxRows?: number | Record<string, number>;
  expr?: string;
  check?: (ctx: {
    data: unknown;
    tables: Record<string, unknown[]>;
    touched: TouchedEntry[];
    stage: number;
  }) => boolean | string | string[];
}

export interface ReadinessResult {
  ready: boolean;
  reasons: string[];
}

export interface ExchangeOp {
  control?: string;
  chart?: string;
  index?: number | string;
  set?: unknown;
  fire?: boolean | string;
  x?: number;
  y?: number;
  op?: 'add' | 'set' | 'remove' | 'setStage' | 'setDomain';
  table?: string;
  key?: unknown;
  row?: Record<string, unknown>;
  values?: Record<string, unknown>;
  field?: string;
  value?: unknown;
  stage?: number;
  domain?: unknown[] | null;
}

export type ExchangeActionKind = 'create' | 'remove' | 'set' | 'commit' | 'stage';

export interface ExchangeAction {
  id: string;
  name: string;
  kind: ExchangeActionKind;
  type: string;
  label: string;
  scope: 'chart' | 'selection';
  enabled: boolean;
  tone: 'default' | 'primary' | 'danger';
  table?: string | null;
  fields: string[];
  chart?: string | null;
  selected?: number | null;
  reason?: string;
  value?: unknown;
  choices?: unknown[];
  op: ExchangeOp | null;
}

export interface ExchangeStagesInfo {
  current: number;
  count: number;
  labels: Array<string | null>;
  canPrev: boolean;
  canNext: boolean;
}

export interface ExchangeSelectEvent {
  selection: Array<number | { table: string; index: number }>;
  actions: ExchangeAction[];
}

export interface ExchangeOptions {
  title?: string | null;
  specId?: string | null;
  chartId?: string | null;
  library?: string | null;
  readiness?: ReadinessSpec;
  spec?: unknown;
  stageLabels?: string[];
}

export interface ExchangeApplyOptions {
  actor?: Actor;
  baseRev?: number;
}

export interface ExchangeWarning {
  code: string;
  message: string;
  path?: string;
  hint?: string;
}

export interface ExchangeApplyResult {
  ok: boolean;
  stale: boolean;
  rev: number;
  applied: number;
  errors: string[];
  warnings: ExchangeWarning[];
  data: unknown;
  touched: TouchedEntry[];
}

export interface ExchangeSnapshot {
  rev: number;
  by: Actor;
  data: unknown;
  schema: unknown;
  stage: number;
  stageLabel: string | null;
  touched: TouchedEntry[];
  readiness: ReadinessResult;
  canUndo: boolean;
  canRedo: boolean;
}

export interface ExchangeChangeEvent {
  rev: number;
  actor: Actor;
  source: ChangeSource;
  data: unknown;
  changes: string[];
  touched: TouchedEntry[];
  readiness: ReadinessResult;
  stage: number;
  stageLabel: string | null;
}

export interface ExchangeDescription {
  edits: unknown[];
  actions: ExchangeAction[];
  tables: string[];
  charts?: Array<string | null>;
  stage: number;
  stageLabel: string | null;
  stages: ExchangeStagesInfo | null;
}

export interface ExchangeHandle {
  readonly rev: number;
  readonly lastActor: Actor;
  snapshot(): ExchangeSnapshot;
  apply(ops: ExchangeOp | ExchangeOp[], options?: ExchangeApplyOptions): ExchangeApplyResult;
  readback(extra?: Partial<ReadbackOptions>): ReadbackPayload;
  describe(): ExchangeDescription;
  readiness(): ReadinessResult;
  warnings(): ExchangeWarning[];
  on(event: 'change', cb: (event: ExchangeChangeEvent) => void): () => boolean;
  on(event: 'select', cb: (event: ExchangeSelectEvent) => void): () => boolean;
  destroy(): void;
}

export declare function exchange(chart: Chart<any> | ChartGroup<any>, options?: ExchangeOptions): ExchangeHandle;

// ── Fuzzy matching ───────────────────────────────────────────────────────────

export declare function levenshtein(a: string, b: string): number;
export declare function closestKeywords(query: string, candidates: Iterable<string>, limit?: number): string[];
export declare function formatSuggestions(query: string, candidates: string[], limit?: number): string;
