'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, RotateCcw } from 'lucide-react';
import * as elicit from '@elicit';
import { chartThemeFor, useChartMode } from '../../lib/chartTheme';
import { parsePath } from '../../lib/playground/spec';
import type { RuntimeIssue } from '../../lib/playground/lint';

type Rows = Record<string, unknown>[];
type ChartData = Rows | Record<string, Rows>;
type Chart = { dom: () => HTMLElement; getData: () => ChartData; on: (ev: string, cb: () => void) => () => void; destroy: () => void };

/** A build failure: its message, and the spec path it names when it names one. */
export type BuildError = { message: string; path?: (string | number)[] };

function toBuildError(err: unknown): BuildError {
  const raw = err instanceof Error ? err.message : String(err);
  const m = raw.match(/^\[elicit\] compile: ([^:]+): ([\s\S]*)$/);
  if (m) return { message: m[2], path: m[1] === 'spec' ? [] : parsePath(m[1]) };
  return { message: raw.replace(/^\[elicit\]\s*/, '') };
}

function groups(data: ChartData): { name: string | null; rows: Rows }[] {
  if (Array.isArray(data)) return [{ name: null, rows: data }];
  return Object.entries(data ?? {}).map(([name, rows]) => ({ name, rows: Array.isArray(rows) ? rows : [] }));
}

function cell(v: unknown): string {
  if (v == null) return String(v);
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** The rows as JSON-ready values: dates as ISO strings, numbers rounded for reading. */
export function plainRows(data: ChartData): unknown {
  return JSON.parse(
    JSON.stringify(data, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v))
  );
}

function DataTable({ rows, previous }: { rows: Rows; previous: Rows | undefined }) {
  const columns = useMemo(() => {
    const cols = new Set<string>();
    for (const r of rows) Object.keys(r).forEach((k) => cols.add(k));
    return [...cols];
  }, [rows]);
  if (!rows.length) return <p className="sp-empty">No rows yet. Add some with a gesture on the chart, or under <code>data</code>.</p>;
  return (
    <table className="sp-table">
      <thead>
        <tr>
          <th className="sp-idx">#</th>
          {columns.map((c) => (
            <th key={c}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={previous && !previous[i] ? 'sp-new' : undefined}>
            <td className="sp-idx">{i}</td>
            {columns.map((c) => {
              const changed = previous?.[i] && cell(previous[i][c]) !== cell(r[c]);
              const v = r[c];
              return (
                <td key={`${c}-${changed ? cell(v) : ''}`} className={`${typeof v === 'number' ? 'sp-num' : typeof v === 'string' ? 'sp-str' : ''}${changed ? ' sp-changed' : ''}`}>
                  {cell(v)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Props = {
  /** The spec to draw: parsed, valid JSON. */
  spec: unknown;
  /** Bumped to rebuild with the same spec. */
  rerun: number;
  tryText?: string;
  /** The docs page the spec came from. */
  sourceRoute?: string;
  stale: boolean;
  onIssues: (issues: RuntimeIssue[]) => void;
  onError: (error: BuildError | null) => void;
  /** Write the chart's current rows into the spec's `data`. */
  onUseData: (data: unknown) => void;
  onReset: () => void;
};

export function ChartPane({ spec, rerun, tryText, sourceRoute, stale, onIssues, onError, onUseData, onReset }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const mode = useChartMode();
  const [chart, setChart] = useState<Chart | null>(null);
  const [data, setData] = useState<ChartData>([]);
  const [tab, setTab] = useState(0);
  const [edited, setEdited] = useState(false);
  const prev = useRef<ChartData | null>(null);
  const cb = useRef({ onIssues, onError });
  cb.current = { onIssues, onError };

  useEffect(() => {
    const el = host.current;
    if (!el || spec == null) return;
    el.replaceChildren();
    elicit.setTheme(chartThemeFor(mode) as Parameters<typeof elicit.setTheme>[0]);
    // A fresh build reports every warning again.
    elicit.setWarnings(true);
    const issues: RuntimeIssue[] = [];
    let timer = 0;
    const report = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => cb.current.onIssues([...issues]), 60);
    };
    const off = elicit.onWarning((w) => {
      issues.push({
        severity: 'warning',
        code: w.code,
        message: w.message,
        hint: w.hint,
        path: w.path ? parsePath(w.path) : undefined,
      });
      report();
      return false;
    });
    let made: Chart | null = null;
    try {
      const compiled = elicit.compile(spec as Record<string, unknown>);
      // A live draft can omit the schema. Keep the engine's empty-schema fallback.
      made = elicit.Elicit({ ...compiled, schema: compiled.schema ?? {} }) as unknown as Chart;
      el.append(made.dom());
      cb.current.onError(null);
    } catch (err) {
      cb.current.onError(toBuildError(err));
    }
    report();
    setChart(made);
    setEdited(false);
    prev.current = null;
    return () => {
      window.clearTimeout(timer);
      off();
      made?.destroy();
    };
  }, [spec, rerun, mode]);

  useEffect(() => {
    if (!chart) {
      setData([]);
      return;
    }
    const read = (fromEdit: boolean) => {
      try {
        const next = chart.getData();
        setData((cur) => {
          prev.current = fromEdit ? cur : null;
          return next;
        });
        if (fromEdit) setEdited(true);
      } catch {
        setData([]);
      }
    };
    read(false);
    return chart.on('change', () => read(true));
  }, [chart]);

  const gs = groups(data);
  const shown = gs[Math.min(tab, gs.length - 1)] ?? { name: null, rows: [] };
  const prevGroup = prev.current ? groups(prev.current).find((g) => g.name === shown.name) : undefined;
  const total = gs.reduce((n, g) => n + g.rows.length, 0);

  return (
    <div className="sp-right">
      <section className={`sp-card sp-chart-card${stale ? ' sp-stale' : ''}`}>
        <div className="sp-card-head">
          <span className="sp-card-title">Chart</span>
          {tryText ? <span className="sp-try">Try: {tryText}</span> : null}
          {sourceRoute ? (
            <a className="sp-source" href={sourceRoute} target="_blank" rel="noreferrer" title="The docs page this example is from">
              {sourceRoute}
            </a>
          ) : null}
          <button type="button" className="sp-icon-btn" onClick={onReset} title="Redraw from the spec">
            <RotateCcw className="size-3.5" />
          </button>
        </div>
        <div className="sp-chart" ref={host} />
        {stale ? <div className="sp-stale-note">Showing the last spec that worked. Fix the problem on the left to redraw.</div> : null}
      </section>
      <section className="sp-card sp-data-card">
        <div className="sp-card-head">
          <span className="sp-card-title">Data</span>
          {gs.length > 1 ? (
            <div className="sp-tabs" role="tablist">
              {gs.map((g, i) => (
                <button key={g.name ?? i} type="button" role="tab" aria-selected={i === tab} className={i === tab ? 'active' : ''} onClick={() => setTab(i)}>
                  {g.name} <span>{g.rows.length}</span>
                </button>
              ))}
            </div>
          ) : (
            <span className="sp-muted">{total === 1 ? '1 row' : `${total} rows`} · updates as you answer</span>
          )}
          <button
            type="button"
            className={`sp-text-btn${edited ? ' sp-pulse' : ''}`}
            disabled={!chart}
            onClick={() => onUseData(plainRows(data))}
            title="Replace the spec's data with these rows"
          >
            <ArrowDownToLine className="size-3.5" /> Use as seed data
          </button>
        </div>
        <div className="sp-data">
          <DataTable rows={shown.rows} previous={prevGroup?.rows} />
        </div>
      </section>
    </div>
  );
}
