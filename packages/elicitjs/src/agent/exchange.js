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
 *   x?: number,
 *   y?: number,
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
 *   id: string,
 *   name: string,
 *   kind: 'create' | 'remove' | 'set' | 'commit' | 'stage',
 *   type: string,
 *   label: string,
 *   scope: 'chart' | 'selection',
 *   enabled: boolean,
 *   tone: 'default' | 'primary' | 'danger',
 *   table?: string | null,
 *   fields: string[],
 *   chart?: string | null,
 *   selected?: number | null,
 *   reason?: string,
 *   value?: any,
 *   choices?: any[],
 *   op: ExchangeOp | null,
 * }} ExchangeAction
 *
 * @typedef {{
 *   current: number,
 *   count: number,
 *   labels: Array<string | null>,
 *   canPrev: boolean,
 *   canNext: boolean,
 * }} ExchangeStagesInfo
 *
 * @typedef {{
 *   title?: string | null,
 *   specId?: string | null,
 *   chartId?: string | null,
 *   library?: string | null,
 *   readiness?: ReadinessSpec,
 *   spec?: any,
 *   stageLabels?: string[],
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
 * Turn an edit name (`addMilestone`, `remove_node`, `setStrength`) into a
 * short sentence-case label for a host toolbar button.
 * @param {string} name
 * @param {'create' | 'remove' | 'set' | 'commit' | 'stage'} kind
 * @returns {string}
 */
function labelFromName(name, kind) {
    const raw = String(name || '').trim();
    if (!raw) return 'Action';
    const trimmed = kind === 'set' && /^set[A-Z_-]/.test(raw) ? raw.slice(3) : raw;
    const words = trimmed
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_\-.:/]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!words.length) return raw;
    return words.map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join(' ');
}

/**
 * Find an unoccupied point inside the plot (inner pixels) for a plane `create`
 * edit fired without explicit coordinates, using only `chart.metrics()` and
 * `chart.scene()`. Mirrors `freeSpot` in the board widgets.
 * @param {any} chart
 * @param {string | null} table
 * @returns {{ x: number, y: number }}
 */
function freeSpot(chart, table) {
    const m = typeof chart.metrics === 'function' ? chart.metrics() : null;
    const w = (m && m.innerWidth > 0) ? m.innerWidth : 200;
    const h = (m && m.innerHeight > 0) ? m.innerHeight : 150;
    const mid = { x: w / 2, y: h / 2 };
    if (typeof chart.scene !== 'function') return mid;

    /** @type {Map<number, { x: number, y: number, width: number, height: number }>} */
    const byRow = new Map();
    const views = chart.scene(table ? { table } : {});
    for (const v of views) {
        if (v.index == null || v.channel != null || !v.box) continue;
        const prev = byRow.get(v.index);
        const area = v.box.width * v.box.height;
        if (!prev || area > prev.width * prev.height) byRow.set(v.index, v.box);
    }
    const boxes = [...byRow.values()];
    if (!boxes.length) return mid;

    const maxW = Math.max(...boxes.map((b) => b.width));
    const maxH = Math.max(...boxes.map((b) => b.height));
    const bw = Math.min(Math.max(maxW, 24), Math.max(24, Math.min(160, w * 0.4)));
    const bh = Math.min(Math.max(maxH, 24), Math.max(24, Math.min(80, h * 0.4)));
    const hw = bw / 2;
    const hh = bh / 2;
    const clearPad = 12;
    const isClear = (/** @type {{ x: number, y: number }} */ p) => boxes.every((b) =>
        p.x + hw + clearPad <= b.x || b.x + b.width + clearPad <= p.x - hw
        || p.y + hh + clearPad <= b.y || b.y + b.height + clearPad <= p.y - hh);

    /** @type {Array<{ x: number, y: number }>} */
    const spots = [];
    for (let x = hw; x <= w - hw; x += 16) {
        for (let y = hh; y <= h - hh; y += 16) spots.push({ x, y });
    }
    spots.sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
    return spots.find(isClear) || mid;
}

/**
 * Collect stage labels and the highest declared edit stage from an optional
 * `spec` / `stageLabels` option so `describe()` can expose Prev / Next actions
 * without modifying the core `Chart` surface.
 * @param {any} spec
 * @param {string[] | undefined} explicitLabels
 * @returns {{ labels: Array<string | null>, maxDeclaredStage: number }}
 */
function extractStageMeta(spec, explicitLabels) {
    /** @type {Array<string | null>} */
    let labels = [];
    if (Array.isArray(explicitLabels)) {
        labels = explicitLabels.map((l) => (l != null ? String(l) : null));
    } else if (spec && Array.isArray(spec.stageLabels)) {
        labels = spec.stageLabels.map((/** @type {any} */ l) => (l != null ? String(l) : null));
    } else if (spec && Array.isArray(spec.charts)) {
        const first = spec.charts.find((/** @type {any} */ c) => c && Array.isArray(c.stageLabels));
        if (first) labels = first.stageLabels.map((/** @type {any} */ l) => (l != null ? String(l) : null));
    }

    let maxDeclaredStage = -1;
    /** @param {any} node */
    const scan = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
            for (const item of node) scan(item);
            return;
        }
        // Only treat numeric `stage` on edit objects (has `edit` or `type` or `apply`).
        if (Number.isInteger(node.stage) && node.stage >= 0
            && (typeof node.edit === 'string' || typeof node.type === 'string' || typeof node.apply === 'function')) {
            if (node.stage > maxDeclaredStage) maxDeclaredStage = node.stage;
        }
        for (const [k, v] of Object.entries(node)) {
            if (k === 'data' || k === 'schema') continue;
            if (v && typeof v === 'object') scan(v);
        }
    };
    if (spec) scan(spec);
    return { labels, maxDeclaredStage };
}

/**
 * Resolve the primary selected row index for a given table from `getSelectionAll()`.
 * Bare numeric refs belong to the primary table; `{ table, index }` refs belong
 * to their named table.
 * @param {any} chart
 * @param {string | null} table
 * @param {string} primaryTable
 * @returns {number | null}
 */
function selectedIndexFor(chart, table, primaryTable) {
    const refs = typeof chart.getSelectionAll === 'function'
        ? chart.getSelectionAll()
        : (typeof chart.getSelection === 'function' && chart.getSelection() != null ? [chart.getSelection()] : []);
    if (!Array.isArray(refs) || !refs.length) return null;
    const want = table || primaryTable;
    for (const ref of refs) {
        if (typeof ref === 'number' && want === primaryTable) return ref;
        if (ref && typeof ref === 'object' && ref.table === want && typeof ref.index === 'number') return ref.index;
    }
    return null;
}

/**
 * Classify a named `gesture: 'commit'` edit into a host-renderable action kind.
 * Uses edit capabilities (`cardinality`, `action`) before `type`.
 * @param {any} edit
 * @returns {'create' | 'remove' | 'set' | 'commit'}
 */
function actionKindOf(edit) {
    if (edit.cardinality === 'append' || edit.cardinality === 'appendMany' || edit.cardinality === 'toggle' || edit.action === 'add') {
        return 'create';
    }
    if (edit.cardinality === 'delete' || edit.action === 'remove') {
        return 'remove';
    }
    if (edit.type === 'set') {
        return 'set';
    }
    return 'commit';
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
    /** @type {Set<(ev: any) => void>} */
    const selectListeners = new Set();

    const stageMeta = extractStageMeta(options.spec, options.stageLabels);
    /** @type {import('../types').Actor | null} */
    let activeActor = null;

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
    const offSelect = typeof chart.on === 'function'
        ? chart.on('select', () => {
            if (!selectListeners.size) return;
            const selection = typeof chart.getSelectionAll === 'function' ? chart.getSelectionAll() : [];
            const ev = { selection, actions: describe().actions };
            for (const cb of [...selectListeners]) cb(ev);
        })
        : () => {};
    const offStages = allCharts()
        .filter((/** @type {any} */ c) => c && typeof c.on === 'function')
        .map((/** @type {any} */ c) => c.on('stage', () => {
            emitChange(chart.getData(), { actor: activeActor || 'person', source: 'edit' });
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

        activeActor = actor;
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
                        const isPlane = !!(info && info.pick === 'plane');
                        if ('fire' in op && isPlane) {
                            const pt = (typeof op.x === 'number' && typeof op.y === 'number')
                                ? { x: op.x, y: op.y }
                                : freeSpot(targetChart, table);
                            const gesture = typeof op.fire === 'string' ? op.fire : (info.gesture || 'commit');
                            targetChart.control(op.control).emit({ type: gesture, x: pt.x, y: pt.y });
                            applied += 1;
                            continue;
                        }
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
                        if (isGroup && op.chart == null) {
                            let moved = 0;
                            for (const c of allCharts()) {
                                if (c && typeof c.setStage === 'function') {
                                    c.setStage(op.stage);
                                    moved += 1;
                                }
                            }
                            if (moved) applied += 1;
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
            activeActor = null;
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

    /** Describe the chart's editable controls, host-renderable actions, stages and tables. */
    const describe = () => {
        const list = allCharts();
        const data = chart.getData();
        const tableMap = asTables(data);
        const tables = Object.keys(tableMap);
        const primaryTable = Array.isArray(data) ? 'data' : (tables[0] || 'data');

        const edits = list.flatMap((/** @type {any} */ c) => {
            const own = typeof c.edits === 'function' ? c.edits() : [];
            return isGroup ? own.map((/** @type {any} */ e) => ({ ...e, chart: c.id })) : own;
        });

        /** @type {ExchangeAction[]} */
        const actions = [];
        /** @type {Set<string>} */
        const seenAction = new Set();

        for (const e of edits) {
            if (!e || e.gesture !== 'commit' || !e.name || e.type === 'editText') continue;
            const dedupKey = `${e.chart || ''}:${e.name}`;
            if (seenAction.has(dedupKey)) continue;
            seenAction.add(dedupKey);

            const kind = actionKindOf(e);
            const scope = (kind === 'create' || e.pick === 'plane' || e.table == null) ? 'chart' : 'selection';
            const tone = kind === 'remove' ? 'danger' : 'default';
            const label = labelFromName(e.name, kind);
            const targetChart = chartFor(e.chart, e.name);
            const multi = isGroup && list.length > 1;
            const chartTag = multi && e.chart ? { chart: e.chart } : {};
            const id = multi && e.chart ? `${e.chart}:${e.name}` : e.name;

            if (scope === 'chart') {
                const enabled = !!e.available;
                actions.push({
                    id,
                    name: e.name,
                    kind,
                    type: e.type,
                    label,
                    scope,
                    enabled,
                    tone,
                    table: e.table ?? null,
                    fields: e.fields || [],
                    ...chartTag,
                    ...(!enabled ? { reason: 'Not available in this stage.' } : {}),
                    op: enabled ? { control: e.name, ...chartTag, fire: true } : null,
                });
                continue;
            }

            const choices = kind === 'set' && targetChart && typeof targetChart.control === 'function'
                ? (() => {
                    const acc = targetChart.control(e.name, 0).accepts();
                    return acc && Array.isArray(acc.domain) && acc.domain.length
                        && acc.measure !== 'quantitative' && acc.measure !== 'temporal'
                        ? [...acc.domain]
                        : undefined;
                })()
                : undefined;

            const selIdx = selectedIndexFor(chart, e.table, primaryTable);
            if (selIdx == null) {
                actions.push({
                    id,
                    name: e.name,
                    kind,
                    type: e.type,
                    label,
                    scope,
                    enabled: false,
                    tone,
                    table: e.table ?? null,
                    fields: e.fields || [],
                    ...chartTag,
                    selected: null,
                    ...(choices ? { choices } : {}),
                    reason: 'Select an item first.',
                    op: null,
                });
                continue;
            }

            // Re-check row-level availability (stage, locks, where filter, stepFires) on the selected row.
            const hasRowCheck = !!(targetChart && typeof targetChart.edits === 'function');
            const rowEdits = hasRowCheck ? targetChart.edits({ mark: e.mark, index: selIdx }) : [];
            const rowEdit = rowEdits.find((/** @type {any} */ r) => r && r.name === e.name);
            const enabled = hasRowCheck ? !!(rowEdit && rowEdit.available) : !!e.available;

            if (!enabled) {
                actions.push({
                    id,
                    name: e.name,
                    kind,
                    type: e.type,
                    label,
                    scope,
                    enabled: false,
                    tone,
                    table: e.table ?? null,
                    fields: e.fields || [],
                    ...chartTag,
                    selected: selIdx,
                    ...(choices ? { choices } : {}),
                    reason: 'Not available for the selected item.',
                    op: null,
                });
                continue;
            }

            if (kind === 'set') {
                const tableName = e.table || primaryTable;
                const rows = tableMap[tableName];
                const row = Array.isArray(rows) ? rows[selIdx] : null;
                const field = e.fields && e.fields.length === 1 ? e.fields[0] : null;
                const value = row && field ? row[field] : undefined;
                actions.push({
                    id,
                    name: e.name,
                    kind,
                    type: e.type,
                    label,
                    scope,
                    enabled: true,
                    tone,
                    table: e.table ?? null,
                    fields: e.fields || [],
                    ...chartTag,
                    selected: selIdx,
                    ...(value !== undefined ? { value } : {}),
                    ...(choices ? { choices } : {}),
                    op: { control: e.name, ...chartTag, index: selIdx, set: value },
                });
                continue;
            }

            actions.push({
                id,
                name: e.name,
                kind,
                type: e.type,
                label,
                scope,
                enabled: true,
                tone,
                table: e.table ?? null,
                fields: e.fields || [],
                ...chartTag,
                selected: selIdx,
                op: { control: e.name, ...chartTag, index: selIdx, fire: true },
            });
        }

        const stage = currentStage();
        const stageLabel = currentStageLabel();
        const hasStages = stageMeta.labels.length > 0 || stageMeta.maxDeclaredStage >= 0 || stage > 0 || stageLabel != null;
        /** @type {ExchangeStagesInfo | null} */
        let stages = null;
        if (hasStages) {
            const count = Math.max(
                stageMeta.labels.length,
                stageMeta.maxDeclaredStage >= 0 ? stageMeta.maxDeclaredStage + 2 : 0,
                stage + 1,
            );
            /** @type {Array<string | null>} */
            const labels = [];
            for (let i = 0; i < count; i++) {
                labels.push(stageMeta.labels[i] ?? (i === stage ? stageLabel : null));
            }
            const canPrev = stage > 0;
            const canNext = stage < count - 1;
            stages = { current: stage, count, labels, canPrev, canNext };
            const prevLabel = canPrev ? labels[stage - 1] : null;
            const nextLabel = canNext ? labels[stage + 1] : null;
            actions.push({
                id: 'stage:prev',
                name: 'stage:prev',
                kind: 'stage',
                type: 'stage',
                label: prevLabel ? `Back: ${prevLabel}` : 'Back',
                scope: 'chart',
                enabled: canPrev,
                tone: 'default',
                table: null,
                fields: [],
                op: canPrev ? { op: 'setStage', stage: stage - 1 } : null,
            });
            actions.push({
                id: 'stage:next',
                name: 'stage:next',
                kind: 'stage',
                type: 'stage',
                label: nextLabel ? `Next: ${nextLabel}` : 'Next',
                scope: 'chart',
                enabled: canNext,
                tone: 'primary',
                table: null,
                fields: [],
                op: canNext ? { op: 'setStage', stage: stage + 1 } : null,
            });
        }

        return {
            edits,
            actions,
            tables,
            ...(isGroup ? { charts: Object.keys(target.charts) } : {}),
            stage,
            stageLabel,
            stages,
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

    /** Subscribe to normalized exchange events (`'change'` or `'select'`).
     *  @param {'change' | 'select'} event @param {(ev: any) => void} cb */
    const on = (event, cb) => {
        if (destroyed) return () => false;
        if (event === 'change') {
            changeListeners.add(cb);
            return () => changeListeners.delete(cb);
        }
        if (event === 'select') {
            selectListeners.add(cb);
            return () => selectListeners.delete(cb);
        }
        return () => false;
    };

    const destroy = () => {
        if (destroyed) return;
        destroyed = true;
        offChange();
        offSelect();
        for (const off of offStages) off();
        offWarn();
        changeListeners.clear();
        selectListeners.clear();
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
