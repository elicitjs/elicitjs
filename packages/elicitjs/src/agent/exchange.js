// @ts-check
// exchange.js — transport-agnostic co-authoring protocol over a live ElicitJS chart.
//
// Gives MCP Apps, AG-UI, WebSockets, React hooks, and custom agent loops one
// protocol: `snapshot()`, `apply(ops, { actor, baseRev })`, `readback()`,
// `describe()`, `readiness()`, `warnings()`, and actor-attributed `on('change')`.

import { onWarning } from '../core/dev.js';
import { compileExpr } from '../json/expr.js';
import { keyFields, changes, readback as buildReadback } from './readback.js';

/**
 * @typedef {{
 *   requireTouched?: boolean | number | string[],
 *   includeAgent?: boolean,
 *   minRows?: number | Record<string, number>,
 *   maxRows?: number | Record<string, number>,
 *   expr?: string,
 *   check?: (ctx: { data: any, tables: Record<string, any[]>, touched: import('../types').TouchedEntry[], stage: number }) => boolean | string | string[],
 * }} ReadinessSpec
 *
 * @typedef {{ ready: boolean, reasons: string[] }} ReadinessResult
 *
 * @typedef {{
 *   control?: string,
 *   chart?: string,
 *   index?: number | string,
 *   set?: any,
 *   fire?: boolean | string,
 *   op?: 'add' | 'set' | 'remove' | 'setStage' | 'setDomain',
 *   table?: string,
 *   key?: any,
 *   row?: Record<string, any>,
 *   values?: Record<string, any>,
 *   field?: string,
 *   value?: any,
 *   stage?: number,
 *   domain?: any[] | null,
 * }} ExchangeOp
 *
 * @typedef {{
 *   title?: string | null,
 *   specId?: string | null,
 *   chartId?: string | null,
 *   library?: string | null,
 *   readiness?: ReadinessSpec,
 * }} ExchangeOptions
 *
 * @typedef {{
 *   actor?: import('../types').Actor,
 *   baseRev?: number,
 * }} ExchangeApplyOptions
 *
 * @typedef {{
 *   ok: boolean,
 *   stale: boolean,
 *   rev: number,
 *   applied: number,
 *   errors: string[],
 *   warnings: Array<{ code: string, message: string, path?: string, hint?: string }>,
 *   data: any,
 *   touched: import('../types').TouchedEntry[],
 * }} ExchangeApplyResult
 */

/** @param {any} v */
function clone(v) {
    try { return structuredClone(v); } catch { return JSON.parse(JSON.stringify(v ?? null)); }
}

/** @param {any} data @returns {Record<string, any[]>} */
function asTables(data) {
    return Array.isArray(data) ? { data } : (data && typeof data === 'object' ? data : {});
}

/**
 * Resolve a row reference (numeric index or string key) to a reported index in the table.
 * @param {any} chart
 * @param {string | null} table
 * @param {number | string} ref
 * @param {Record<string, string>} keys
 * @returns {number}
 */
function resolveRowIndex(chart, table, ref, keys) {
    if (typeof ref === 'number') return ref;
    const data = chart.getData();
    const tables = asTables(data);
    const order = [table, ...Object.keys(tables)].filter((t, i, all) => t != null && all.indexOf(t) === i);
    for (const t of order) {
        const key = keys[/** @type {string} */ (t)] || (Array.isArray(data) ? keys.data : null);
        const rows = tables[/** @type {string} */ (t)];
        if (!key || !Array.isArray(rows)) continue;
        const idx = rows.findIndex((r) => r && String(r[key]) === String(ref));
        if (idx >= 0) return idx;
    }
    return -1;
}

/**
 * Evaluate declarative submission readiness rules against a chart's live state.
 * @param {any} chart
 * @param {ReadinessSpec | undefined} spec
 * @param {((data: any, tables: Record<string, any[]>, touched: any[], stage: number) => any) | null} compiledExpr
 * @returns {ReadinessResult}
 */
function evaluateReadiness(chart, spec, compiledExpr) {
    if (!spec) return { ready: true, reasons: [] };
    /** @type {string[]} */
    const reasons = [];
    const data = chart.getData();
    const tables = asTables(data);
    const allTouched = typeof chart.getTouched === 'function' ? chart.getTouched() : [];
    const touched = spec.includeAgent ? allTouched : allTouched.filter((/** @type {any} */ t) => t.actor === 'person');
    const stage = typeof chart.getStage === 'function' ? chart.getStage() : 0;

    if (spec.requireTouched === true) {
        if (!touched.length) reasons.push('No answer has been changed yet.');
    } else if (typeof spec.requireTouched === 'number') {
        if (touched.length < spec.requireTouched) {
            reasons.push(`At least ${spec.requireTouched} item${spec.requireTouched === 1 ? '' : 's'} must be answered (${touched.length} so far).`);
        }
    } else if (Array.isArray(spec.requireTouched)) {
        const touchedFields = new Set(touched.flatMap((/** @type {any} */ t) => t.fields || []));
        const missing = spec.requireTouched.filter((f) => !touchedFields.has(f));
        if (missing.length) {
            reasons.push(`Still waiting on: ${missing.join(', ')}.`);
        }
    }

    if (typeof spec.minRows === 'number') {
        const count = Array.isArray(data) ? data.length : Object.values(tables).reduce((n, r) => n + (Array.isArray(r) ? r.length : 0), 0);
        if (count < spec.minRows) reasons.push(`Need at least ${spec.minRows} row${spec.minRows === 1 ? '' : 's'} (${count} now).`);
    } else if (spec.minRows && typeof spec.minRows === 'object') {
        for (const [t, min] of Object.entries(spec.minRows)) {
            const count = Array.isArray(tables[t]) ? tables[t].length : 0;
            if (count < min) reasons.push(`Table "${t}" needs at least ${min} row${min === 1 ? '' : 's'} (${count} now).`);
        }
    }

    if (typeof spec.maxRows === 'number') {
        const count = Array.isArray(data) ? data.length : Object.values(tables).reduce((n, r) => n + (Array.isArray(r) ? r.length : 0), 0);
        if (count > spec.maxRows) reasons.push(`At most ${spec.maxRows} row${spec.maxRows === 1 ? '' : 's'} allowed (${count} now).`);
    } else if (spec.maxRows && typeof spec.maxRows === 'object') {
        for (const [t, max] of Object.entries(spec.maxRows)) {
            const count = Array.isArray(tables[t]) ? tables[t].length : 0;
            if (count > max) reasons.push(`Table "${t}" allows at most ${max} row${max === 1 ? '' : 's'} (${count} now).`);
        }
    }

    if (compiledExpr) {
        try {
            if (!compiledExpr(data, tables, touched, stage)) {
                reasons.push(`Readiness condition (${spec.expr}) is not satisfied.`);
            }
        } catch (err) {
            reasons.push(`Readiness expression failed: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    if (typeof spec.check === 'function') {
        const res = spec.check({ data, tables, touched, stage });
        if (res === false) reasons.push('Custom readiness check failed.');
        else if (typeof res === 'string' && res) reasons.push(res);
        else if (Array.isArray(res)) reasons.push(...res.filter((s) => typeof s === 'string' && s));
    }

    return { ready: reasons.length === 0, reasons };
}

/**
 * Wrap a live ElicitJS `Chart` or `ChartGroup` (from `Elicit.charts(spec)`) in
 * the transport-agnostic co-authoring protocol.
 *
 * @param {any} target
 * @param {ExchangeOptions} [options]
 */
export function exchange(target, options = {}) {
    const isGroup = !!(target && target.dataset && target.charts && typeof target.dom !== 'function');
    const chart = isGroup ? target.dataset : target;
    const allCharts = () => (isGroup ? Object.values(target.charts) : [target]);
    const primaryChart = () => allCharts()[0] || chart;
    /** @param {string | undefined} id @param {string | undefined} controlName */
    const chartFor = (id, controlName) => {
        if (isGroup && typeof id === 'string') return target.charts[id] || null;
        const list = allCharts();
        if (typeof id === 'string') return list.find((/** @type {any} */ c) => c && c.id === id) || null;
        if (typeof controlName === 'string' && list.length > 1) {
            const match = list.find((/** @type {any} */ c) => typeof c.edits === 'function'
                && c.edits().some((/** @type {any} */ e) => e.name === controlName));
            if (match) return match;
        }
        return list[0] || chart;
    };

    let seed = clone(chart.getData());
    const keys = keyFields(chart.getSchema());
    let rev = 0;
    /** @type {import('../types').Actor} */
    let lastActor = 'seed';
    let destroyed = false;

    /** @type {Array<{ code: string, message: string, path?: string, hint?: string }>} */
    const capturedWarnings = [];
    /** @type {Set<(ev: any) => void>} */
    const changeListeners = new Set();

    let compiledReadiness = null;
    if (options.readiness && typeof options.readiness.expr === 'string') {
        compiledReadiness = compileExpr(options.readiness.expr, ['data', 'tables', 'touched', 'stage']);
    }

    const currentStage = () => {
        const c = primaryChart();
        return c && typeof c.getStage === 'function' ? c.getStage() : 0;
    };
    const currentStageLabel = () => {
        const c = primaryChart();
        return c && typeof c.getStageLabel === 'function' ? c.getStageLabel() : null;
    };

    const readiness = () => evaluateReadiness(primaryChart(), options.readiness, compiledReadiness);

    const offWarn = onWarning((w) => {
        capturedWarnings.push({
            code: w.code,
            message: w.message,
            ...(w.path ? { path: w.path } : {}),
            ...(w.hint ? { hint: w.hint } : {}),
        });
    });

    const emitChange = (/** @type {any} */ data, /** @type {any} */ info) => {
        const actor = (info && info.actor) || 'person';
        const source = (info && info.source) || 'edit';
        rev += 1;
        lastActor = actor;
        if (!changeListeners.size) return;
        const touched = typeof chart.getTouched === 'function' ? chart.getTouched() : [];
        const ev = {
            rev,
            actor,
            source,
            data: clone(data),
            changes: changes(seed, data, keys),
            touched,
            readiness: readiness(),
            stage: currentStage(),
            stageLabel: currentStageLabel(),
        };
        for (const cb of [...changeListeners]) cb(ev);
    };

    const offChange = chart.on('change', emitChange);
    const offStages = allCharts()
        .filter((/** @type {any} */ c) => c && typeof c.on === 'function')
        .map((/** @type {any} */ c) => c.on('stage', () => {
            emitChange(chart.getData(), { actor: 'person', source: 'edit' });
        }));

    const snapshot = () => ({
        rev,
        by: lastActor,
        data: clone(chart.getData()),
        schema: clone(chart.getSchema()),
        stage: currentStage(),
        stageLabel: currentStageLabel(),
        touched: typeof chart.getTouched === 'function' ? chart.getTouched() : [],
        readiness: readiness(),
        canUndo: typeof chart.canUndo === 'function' ? chart.canUndo() : false,
        canRedo: typeof chart.canRedo === 'function' ? chart.canRedo() : false,
    });

    /**
     * Apply one or more delta ops (control ops, row authoring ops, stage/domain ops)
     * as a single undoable transaction, with optional optimistic concurrency (`baseRev`).
     * @param {ExchangeOp | ExchangeOp[]} input
     * @param {ExchangeApplyOptions} [applyOptions]
     * @returns {ExchangeApplyResult}
     */
    const apply = (input, applyOptions = {}) => {
        const actor = applyOptions.actor || 'agent';
        const baseRev = applyOptions.baseRev;
        if (baseRev != null && baseRev !== rev) {
            return {
                ok: false,
                stale: true,
                rev,
                applied: 0,
                errors: [`Stale write: expected rev ${baseRev}, but chart is at rev ${rev}.`],
                warnings: [],
                data: clone(chart.getData()),
                touched: typeof chart.getTouched === 'function' ? chart.getTouched() : [],
            };
        }

        const ops = Array.isArray(input) ? input : [input];
        /** @type {string[]} */
        const errors = [];
        /** @type {Array<{ code: string, message: string, path?: string, hint?: string }>} */
        const stepWarnings = [];
        let applied = 0;

        const offStepWarn = onWarning((w) => {
            stepWarnings.push({
                code: w.code,
                message: w.message,
                ...(w.path ? { path: w.path } : {}),
                ...(w.hint ? { hint: w.hint } : {}),
            });
            return false;
        });

        try {
            chart.transaction(() => {
                for (const op of ops) {
                    if (!op || typeof op !== 'object') {
                        errors.push('Each op must be an object.');
                        continue;
                    }
                    if (typeof op.control === 'string') {
                        const targetChart = chartFor(op.chart, op.control);
                        if (!targetChart) {
                            errors.push(`control "${op.control}": no chart named ${JSON.stringify(op.chart)}.`);
                            continue;
                        }
                        const edits = typeof targetChart.edits === 'function' ? targetChart.edits() : [];
                        const info = edits.find((/** @type {any} */ e) => e.name === op.control);
                        const table = info ? info.table : null;
                        const idx = op.index !== undefined ? resolveRowIndex(chart, table, op.index, keys) : 0;
                        if (idx < 0) {
                            errors.push(`control "${op.control}": no row matching ${JSON.stringify(op.index)}.`);
                            continue;
                        }
                        const ctl = targetChart.control(op.control, idx);
                        if ('set' in op) {
                            ctl.set(op.set);
                            applied += 1;
                        } else if ('fire' in op) {
                            ctl.fire(typeof op.fire === 'string' ? op.fire : undefined);
                            applied += 1;
                        } else {
                            errors.push(`control "${op.control}": needs "set" or "fire".`);
                        }
                        continue;
                    }
                    if (op.op === 'add' || op.op === 'set' || op.op === 'remove') {
                        if (chart.apply(op, { actor })) applied += 1;
                        continue;
                    }
                    if (op.op === 'setStage') {
                        if (typeof op.stage !== 'number') {
                            errors.push('setStage op requires numeric "stage".');
                            continue;
                        }
                        const targetChart = chartFor(op.chart, undefined);
                        if (!targetChart || typeof targetChart.setStage !== 'function') {
                            errors.push(`setStage: no chart named ${JSON.stringify(op.chart)}.`);
                            continue;
                        }
                        targetChart.setStage(op.stage);
                        applied += 1;
                        continue;
                    }
                    if (op.op === 'setDomain') {
                        if (typeof op.field !== 'string') {
                            errors.push('setDomain op requires string "field".');
                            continue;
                        }
                        if (chart.setDomain(op.field, op.domain ?? null, { table: op.table, actor })) applied += 1;
                        continue;
                    }
                    errors.push(`Unknown exchange op: ${JSON.stringify(op)}.`);
                }
            }, { actor });
        } catch (err) {
            errors.push(err instanceof Error ? err.message : String(err));
        } finally {
            offStepWarn();
        }

        return {
            ok: errors.length === 0 && stepWarnings.length === 0,
            stale: false,
            rev,
            applied,
            errors,
            warnings: stepWarnings,
            data: clone(chart.getData()),
            touched: typeof chart.getTouched === 'function' ? chart.getTouched() : [],
        };
    };

    /** Describe the chart's editable controls, host-renderable commit actions and tables. */
    const describe = () => {
        const list = allCharts();
        const edits = list.flatMap((/** @type {any} */ c) => {
            const own = typeof c.edits === 'function' ? c.edits() : [];
            return isGroup ? own.map((/** @type {any} */ e) => ({ ...e, chart: c.id })) : own;
        });
        const actions = edits
            .filter((/** @type {any} */ e) => e && e.gesture === 'commit' && e.name)
            .map((/** @type {any} */ e) => ({
                name: e.name,
                type: e.type,
                table: e.table,
                fields: e.fields || [],
                ...(e.chart ? { chart: e.chart } : {}),
            }));
        const tables = Object.keys(asTables(chart.getData()));
        return {
            edits,
            actions,
            tables,
            ...(isGroup ? { charts: Object.keys(target.charts) } : {}),
            stage: currentStage(),
            stageLabel: currentStageLabel(),
        };
    };

    /** Build a semantic readback payload using true touched-cell tracking.
     *  @param {Partial<import('./readback.js').ReadbackOptions>} [extra] */
    const readback = (extra = {}) => buildReadback({
        start: seed,
        now: clone(chart.getData()),
        keys,
        touched: typeof chart.getTouched === 'function' ? chart.getTouched() : undefined,
        stage: currentStage(),
        stageLabel: currentStageLabel(),
        title: options.title,
        specId: options.specId,
        chartId: options.chartId,
        library: options.library,
        ...extra,
    });

    /** Subscribe to normalized exchange events (`'change'`).
     *  @param {'change'} event @param {(ev: any) => void} cb */
    const on = (event, cb) => {
        if (destroyed || event !== 'change') return () => false;
        changeListeners.add(cb);
        return () => changeListeners.delete(cb);
    };

    const destroy = () => {
        if (destroyed) return;
        destroyed = true;
        offChange();
        for (const off of offStages) off();
        offWarn();
        changeListeners.clear();
    };

    return {
        get rev() { return rev; },
        get lastActor() { return lastActor; },
        snapshot,
        apply,
        readback,
        describe,
        readiness,
        warnings: () => capturedWarnings.slice(),
        on,
        destroy,
    };
}
