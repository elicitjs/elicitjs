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
import type { ElicitSpec, JsonSpec } from '../index.js';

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

export function validateSpec(json: unknown, options?: ValidateOptions): ValidationResult;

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

export function repairSpec<T = JsonSpec>(input: T, options?: RepairOptions): RepairResult<T>;

// ── Audit ────────────────────────────────────────────────────────────────────

export const CARD_WIDTH: number;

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

export function auditSpec(input: AuditInput): AuditResult;

// ── Patch ────────────────────────────────────────────────────────────────────

export interface JsonPatchOp {
  op: 'add' | 'remove' | 'replace' | 'move' | 'copy' | 'test';
  path: string;
  value?: unknown;
  from?: string;
}

export function patchSpec<T = JsonSpec>(spec: T, ops: JsonPatchOp[]): T;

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

export const WIDGET_PURPOSE: Record<string, string>;
export const BOARD_DATA: Record<string, string>;
export const WIDGET_JSON_COMMON: string[];
export const CATALOG_PRESETS: Record<CatalogPreset, Omit<CatalogOptions, 'preset' | 'maxWidth' | 'examples'>>;

export function createCatalog(options?: CatalogOptions): AgentCatalog;

// ── Readback ─────────────────────────────────────────────────────────────────

export const ROWS_LIMIT: number;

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

export function keyFields(schema: unknown): Record<string, string>;
export function changes(start: unknown, now: unknown, keys?: Record<string, string>): string[];
export function unchanged(start: unknown, now: unknown, keys?: Record<string, string>): string[] | null;
export function answerText(options: AnswerTextOptions): string;
export function readback(options: ReadbackOptions): ReadbackPayload;

// ── Fuzzy matching ───────────────────────────────────────────────────────────

export function levenshtein(a: string, b: string): number;
export function closestKeywords(query: string, candidates: Iterable<string>, limit?: number): string[];
export function formatSuggestions(query: string, candidates: string[], limit?: number): string;
