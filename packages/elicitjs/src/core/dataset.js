// @ts-check
import { validateTables, normalizeSchema, normalizeData, denormalizeSchema, enforceRefs, coerceToType, coerceTables, fitToDomain, valueField, domainProblem, readDomain, schemaDefaults } from './schema.js';
import { nestingOf, enforceTree } from './hierarchy.js';
import { membershipOf, enforceSets } from './sets.js';
import { warn } from './dev.js';
import { createTables } from './engine/tables.js';
import { sameCell } from '../constraints/define.js';
import { createHistory } from './engine/history.js';
import { createSelection } from './engine/selection.js';
import { createHover } from './engine/hover.js';

/**
 * The data side of the engine: schema, rows, context, lock, constraints, undo
 * history, selection, hover and the `change` / `select` / `hover` listeners. Charts read and
 * write it; it knows them only through the hooks they attach. `api` is the
 * public `Dataset`.
 */

/**
 * The keys of a spec the dataset reads. Read live, so a later `spec.onChange`
 * is the one called.
 * @typedef {import('../types').DatasetSpec} DatasetSpec
 */

/**
 * The rows and context membership. Engine modules read these at call time.
 * @typedef {object} DataState
 * @property {Record<string, any[]>} tables  one array per table NAME
 * @property {Record<string, WeakSet<object>>} contextRows  context membership, by row identity (see core/lock.js)
 */

/**
 * What a chart drawing the dataset gives it.
 * @typedef {object} ChartHook
 * @property {() => void} update  re-render from the current data
 * @property {() => boolean} settles  can this chart settle a hierarchy (it draws node boxes)?
 * @property {() => any} snapshot  the chart's own state an undo step keeps (its size)
 * @property {(snap: any) => void} restore  put that state back on undo / redo
 * @property {() => boolean} showsHover  does this chart paint the dataset's hover?
 * @property {(what: 'preview' | 'rows' | 'reseed') => void} drop  drop state that no
 *   longer matches the data. 'preview': the uncommitted preview (a domain change).
 *   'rows': also what indexes rows (hover, grab, driver sessions, a stroke), after
 *   another chart's commit. 'reseed': also draw a hierarchy's next layout at
 *   once, for data from outside (`setData`, `set`). Does not render.
 */

/**
 * What `attach` hands back: the chart's own way into the dataset. Commits made
 * through it are this chart's, so the dataset can tell it from the others.
 * @typedef {object} ChartPort
 * @property {() => void} detach
 * @property {() => void} notifyChange  after a commit: redraw the other charts, fire `change`
 * @property {(sel: any, table?: string) => boolean} commitSelectionEdit  a selection edit;
 *   redraws the other charts when it moved
 * @property {(row: { table: string, index: number } | null) => boolean} commitHover  the row
 *   this chart's pointer is over, or null when it left; redraws the other charts when it moved
 * @property {() => boolean} linked  do two or more charts draw this dataset?
 * @property {() => void} recordHistory  before a commit (engine/history.js)
 * @property {(type: string) => void} gestureTxn
 * @property {() => void} endTxn
 * @property {(stroking: boolean) => { space: boolean } | null} settleTurn  may this chart
 *   settle the hierarchy at render time, and push rows apart? (see `layout`)
 * @property {() => boolean} ownsLayout  were the node rows last settled by this chart?
 * @property {() => void} layoutMoved  this chart's render-time settle changed the rows:
 *   redraw the other charts
 */

/**
 * @param {DatasetSpec} spec
 * @param {(dataset: any, spec: import('../types').ChartSpec) => import('../types').Chart} makeChart
 *   builds a chart over this dataset (core/elicit.js's createChart)
 */
export function createDataset(spec, makeChart) {
    // The dataset owns a clone of the schema: a domain edit (edit.axis.*) writes it,
    // never the caller's spec. `normalizeSchema` applies the author-side sugars
    // once; `getSchema()` denormalizes on the way out.
    /** @type {import('../types').SchemaSpec} */
    const schemaSpec = normalizeSchema(structuredClone(spec.schema || {}));
    // The schema as declared: the ceiling a zoom widens back to, and what
    // `setDomain(field, null)` restores.
    const seedSchemaSpec = structuredClone(schemaSpec);

    // structuredClone keeps seed `Date` values; `normalizeData` splits rows per table.
    /** @type {DataState} */
    const state = {
        tables: normalizeData(structuredClone(spec.data ?? null), schemaSpec),
        contextRows: {},
    };
    // A temporal column holds Dates, whatever the seed spelled them as.
    coerceTables(schemaSpec, state.tables);

    const accessors = createTables(state, { spec, schemaSpec, seedSchemaSpec });
    const {
        seedContext, isContextRow, recountSeed, shapeData, primaryRows, reportedRows,
        rowIndexOf, reportedIndexOf, isLockedIn, checkRows, auditRows,
    } = accessors;

    // Context rows (spec.context) are decided once, over the seed.
    seedContext();
    // Seed row counts for `lock: 'seed'`.
    recountSeed();
    // Check the seed rows against the schema once. An edit cannot add an
    // undeclared column, so the seed is the only source of a mismatch.
    validateTables(schemaSpec, state.tables);
    // A hierarchy must be a tree and sets must be acyclic: drop flagged rows.
    enforceTree(schemaSpec, state.tables);
    enforceSets(schemaSpec, state.tables);
    // Name the seed rows a constraint already rejects (kept as they are).
    auditRows();

    /** @type {ChartHook[]} */
    const charts = [];
    // A hierarchy's node rows are settled in one chart's pixels (core/fit.js).
    // `owner` is the chart whose pixels they were last settled in: it committed
    // them, or took data from outside. Only the owner re-settles at render time;
    // every other chart draws the stored boxes. `pending`: data from outside
    // (the seed, `setData`, `set`) waits to be spaced by the first chart that
    // settles it.
    /** @type {{ owner: ChartHook | null, pending: boolean }} */
    const layout = { owner: null, pending: true };
    const refresh = () => { for (const c of [...charts]) c.update(); };
    // Redraw every chart but `from` (the one that committed and renders itself),
    // first dropping what `what` names (see ChartHook.drop).
    /** @param {ChartHook | null} from @param {'preview' | 'rows' | 'reseed'} what */
    const refreshOthers = (from, what) => {
        for (const c of [...charts]) {
            if (c === from) continue;
            c.drop(what);
            c.update();
        }
    };

    // `change` per committed edit; `select` and `hover` on a selection or hover
    // change (no data moved).
    /** @type {{ change: Set<Function>, select: Set<Function>, hover: Set<Function> }} */
    const listeners = { change: new Set(), select: new Set(), hover: new Set() };

    // ── Actor attribution & touched-cell tracking ──────────────────────────────
    let stepCount = 0;
    // Row arrays and changed rows are replaced (never mutated in place), so holding
    // the table-array references avoids a full structuredClone on every drag tick.
    /** @type {Record<string, any[]>} */
    let committedTables = { ...state.tables };
    /**
     * Touched cells per table: tableName -> Map<rowId, { key?: any, index: number, fields: Set<string>, actor: import('../types').Actor }>
     * @type {Map<string, Map<string, { key?: any, index: number, fields: Set<string>, actor: import('../types').Actor }>>}
     */
    let touched = new Map();

    /** Key column of a table, if declared `key: true`. @param {string} table */
    const keyFieldOf = (table) => {
        const t = schemaSpec.tables[table];
        if (!t || !t.fields) return null;
        return Object.keys(t.fields).find((f) => t.fields[f] && t.fields[f].key === true) || null;
    };

    const snapshotTouched = () => {
        /** @type {Array<[string, Array<[string, { key?: any, index: number, fields: string[], actor: import('../types').Actor }]>]>} */
        const out = [];
        for (const [table, rows] of touched.entries()) {
            out.push([table, [...rows.entries()].map(([id, entry]) => [id, {
                ...(entry.key !== undefined ? { key: structuredClone(entry.key) } : {}),
                index: entry.index,
                fields: [...entry.fields],
                actor: entry.actor,
            }])]);
        }
        return out;
    };

    /** @param {any} snap */
    const restoreTouched = (snap) => {
        touched = new Map();
        if (!Array.isArray(snap)) return;
        for (const [table, entries] of snap) {
            const m = new Map();
            for (const [id, entry] of entries) {
                m.set(id, {
                    ...(entry.key !== undefined ? { key: structuredClone(entry.key) } : {}),
                    index: entry.index,
                    fields: new Set(entry.fields),
                    actor: entry.actor,
                });
            }
            touched.set(table, m);
        }
    };

    /** Record modified/added cells by diffing `committedTables` against current `state.tables`.
     *  @param {import('../types').Actor} actor */
    const recordTouchedDiff = (actor) => {
        for (const table of Object.keys(state.tables)) {
            const beforeAll = committedTables[table] || [];
            const afterAll = state.tables[table] || [];
            if (beforeAll === afterAll) continue;
            const before = state.contextRows[table] ? beforeAll.filter((d) => !isContextRow(table, d)) : beforeAll;
            const after = reportedRows(table);
            const keyField = keyFieldOf(table);
            let map = touched.get(table);
            const ensureMap = () => (map || (map = new Map(), touched.set(table, map), map));
            const sameLen = before.length === after.length;

            if (keyField) {
                /** @type {Map<string, any> | null} */
                let prevByKey = null;
                const getPrev = (/** @type {string} */ kStr) => {
                    if (!prevByKey) prevByKey = new Map(before.map((r) => [String(r && r[keyField]), r]));
                    return prevByKey.get(kStr);
                };
                let keysChanged = !sameLen;
                for (let idx = 0; idx < after.length; idx++) {
                    const r = after[idx];
                    if (!r || typeof r !== 'object') continue;
                    if (sameLen && before[idx] === r) continue;
                    const k = r[keyField];
                    const kStr = String(k);
                    const id = `k:${kStr}`;
                    const samePos = sameLen && before[idx] && String(before[idx][keyField]) === kStr;
                    if (!samePos) keysChanged = true;
                    const prev = samePos ? before[idx] : getPrev(kStr);
                    const changed = !prev
                        ? Object.keys(r)
                        : Object.keys(r).filter((f) => !sameCell(prev[f], r[f]));
                    if (!changed.length) {
                        const existing = map && map.get(id);
                        if (existing) existing.index = idx;
                        continue;
                    }
                    const m = ensureMap();
                    const entry = m.get(id) || { key: k, index: idx, fields: new Set(), actor };
                    entry.index = idx;
                    entry.actor = actor;
                    for (const f of changed) entry.fields.add(f);
                    m.set(id, entry);
                }
                if (map && keysChanged) {
                    const liveKeys = new Set();
                    for (let idx = 0; idx < after.length; idx++) {
                        const r = after[idx];
                        if (!r || typeof r !== 'object') continue;
                        const id = `k:${String(r[keyField])}`;
                        liveKeys.add(id);
                        const existing = map.get(id);
                        if (existing) existing.index = idx;
                    }
                    for (const id of [...map.keys()]) if (!liveKeys.has(id)) map.delete(id);
                }
            } else {
                for (let idx = 0; idx < after.length; idx++) {
                    const r = after[idx];
                    if (!r || typeof r !== 'object') continue;
                    if (sameLen && before[idx] === r) continue;
                    const prev = sameLen ? before[idx] : undefined;
                    const changed = !prev
                        ? Object.keys(r)
                        : Object.keys(r).filter((f) => !sameCell(prev[f], r[f]));
                    if (!changed.length) continue;
                    const id = `i:${idx}`;
                    const m = ensureMap();
                    const entry = m.get(id) || { index: idx, fields: new Set(), actor };
                    entry.index = idx;
                    entry.actor = actor;
                    for (const f of changed) entry.fields.add(f);
                    m.set(id, entry);
                }
                if (map && !sameLen) {
                    for (const id of [...map.keys()]) {
                        const i = Number(id.slice(2));
                        if (i >= after.length) map.delete(id);
                    }
                }
            }
        }
    };

    /** @returns {import('../types').TouchedEntry[]} */
    const getTouched = () => {
        /** @type {import('../types').TouchedEntry[]} */
        const out = [];
        for (const [table, map] of touched.entries()) {
            for (const entry of map.values()) {
                out.push({
                    table,
                    index: entry.index,
                    ...(entry.key !== undefined ? { key: structuredClone(entry.key) } : {}),
                    fields: [...entry.fields].sort(),
                    actor: entry.actor,
                });
            }
        }
        return out;
    };

    // Notify a committed change; undo/redo notify through it too. One deep copy
    // per notification, so no listener holds the dataset's own rows.
    /** @param {{ actor?: import('../types').Actor, source?: import('../types').ChangeSource, ops?: import('../types').RowOp[] }} [meta] */
    const notifyChange = (meta = {}) => {
        const actor = meta.actor || history.activeActor() || 'person';
        const source = meta.source || 'edit';
        if (source !== 'undo' && source !== 'redo') recordTouchedDiff(actor);
        committedTables = { ...state.tables };
        stepCount += 1;
        // Rows may have moved under the selection: follow them and tell `select` listeners.
        selectionFns.commitSelectionEdit(null);
        if (!spec.onChange && !listeners.change.size) return;
        const data = structuredClone(shapeData());
        /** @type {import('../types').ChangeInfo} */
        const info = {
            actor,
            step: stepCount,
            source,
            ...(meta.ops ? { ops: structuredClone(meta.ops) } : {}),
        };
        if (spec.onChange) spec.onChange(data, info);
        for (const cb of [...listeners.change]) cb(data, info);
    };

    // The selected rows, as table-qualified keys (engine/selection.js).
    /** @type {Set<string>} */
    const selected = new Set();
    const { api: selectionApi, ...selectionFns } = createSelection(state, {
        schemaSpec, selected, listeners, primaryRows, reportedRows, rowIndexOf, reportedIndexOf,
        update: refresh,
    });

    // The hovered row, shared by the charts whose hover is linked (engine/hover.js).
    const { api: hoverApi, ...hoverFns } = createHover(state, {
        schemaSpec, listeners, reportedRows, rowIndexOf, reportedIndexOf, update: refresh,
    });
    // The chart whose pointer set the hover. Only it clears the hover by leaving.
    /** @type {ChartHook | null} */
    let hoverOwner = null;
    // Row indices moved under the hover: drop it. The caller redraws.
    const clearHover = () => { hoverOwner = null; hoverFns.commitHover(null); };

    // One snapshot per gesture (engine/history.js).
    const history = createHistory(state, {
        schemaSpec, charts, layout, isContextRow,
        snapshotTouched, restoreTouched,
        update: refresh,
        notifyChange: (info) => { clearHover(); notifyChange(info); },
    });

    // Hover links once a second chart draws the dataset, so redraw the others
    // when the count crosses that line. Deferred: a chart may not have rendered yet.
    /** @param {ChartHook | null} but */
    const relink = (but) => setTimeout(() => { for (const c of [...charts]) if (c !== but) c.update(); }, 0);

    // Attach a chart; returns its port. Rendering the other charts never commits,
    // so a fan-out cannot loop back.
    /** @param {ChartHook} hook @returns {ChartPort} */
    const attach = (hook) => {
        charts.push(hook);
        if (charts.length === 2) relink(hook);
        return {
            detach: () => {
                const i = charts.indexOf(hook);
                if (i >= 0) charts.splice(i, 1);
                if (hoverOwner === hook) clearHover();
                if (i >= 0 && charts.length === 1) relink(null);
                // The rows keep its layout; no chart re-settles them until a commit.
                if (layout.owner === hook) layout.owner = null;
                history.forget(hook);
            },
            notifyChange: () => {
                // A commit settles in the committing chart's pixels (compute.js).
                if (hook.settles()) layout.owner = hook;
                // Another chart's hover names rows this commit may have moved.
                if (hoverOwner !== hook) clearHover();
                refreshOthers(hook, 'rows');
                notifyChange();
            },
            commitSelectionEdit: (sel, table) => {
                const moved = selectionFns.commitSelectionEdit(sel, table);
                if (moved) for (const c of [...charts]) if (c !== hook) c.update();
                return moved;
            },
            commitHover: (row) => {
                // A chart that leaves a row clears only the hover it set.
                if (!row && hoverOwner !== hook) return false;
                const moved = hoverFns.commitHover(row);
                hoverOwner = row ? hook : null;
                if (moved) for (const c of [...charts]) if (c !== hook && c.showsHover()) c.update();
                return moved;
            },
            linked: () => charts.length > 1,
            recordHistory: () => history.recordHistory(hook),
            gestureTxn: (type) => history.gestureTxn(type, hook),
            endTxn: () => history.endTxn(hook),
            settleTurn: (stroking) => {
                // Nothing is spaced mid-stroke; outside data waits for the release.
                if (layout.pending && !stroking) {
                    layout.pending = false;
                    layout.owner = hook;
                    return { space: true };
                }
                return layout.owner === hook ? { space: false } : null;
            },
            ownsLayout: () => layout.owner === hook,
            layoutMoved: () => refreshOthers(hook, 'rows'),
        };
    };

    // ── The public Dataset (types.d.ts) ────────────────────────────────────────

    // Replaces the rows and re-seeds. Skips constraints (they gate gestures);
    // under `lock: 'seed'` the new rows become the read-only seed.
    /** @param {any[] | Record<string, any[]>} data */
    const setData = (data) => {
        // A bare array is the primary table; an object names its tables.
        const next = normalizeData(structuredClone(data ?? null), schemaSpec);
        coerceTables(schemaSpec, next);
        // Keep the context rows (same objects, so membership survives) ahead of
        // the new rows.
        for (const name of Object.keys(state.contextRows)) {
            const keep = (state.tables[name] || []).filter((d) => isContextRow(name, d));
            if (keep.length) next[name] = [...keep, ...(next[name] || [])];
        }
        state.tables = next;
        // A reseed is new seed data, so it gets the same contract check as spec.data.
        // Check against the declared domain (seedSchemaSpec) so a zoomed view never warns.
        validateTables(schemaSpec, state.tables, 'setData()', seedSchemaSpec);
        // A hierarchy or sets table gets the same ref and structure repairs a commit gets.
        if (nestingOf(schemaSpec) || membershipOf(schemaSpec)) {
            enforceRefs(schemaSpec, state.tables);
            enforceTree(schemaSpec, state.tables);
            enforceSets(schemaSpec, state.tables);
        }
        auditRows();
        recountSeed();
        layout.pending = true;
        for (const c of charts) c.drop('reseed');
        // A reseed is a new starting point, so undo history and touched tracking are cleared.
        touched = new Map();
        committedTables = { ...state.tables };
        history.reset();
        selectionFns.resetSelection();
        clearHover();
        refresh();
    };

    // Sets a field's domain as one undoable step. `null` restores the declared domain.
    /** @param {string} field @param {any[] | null} domain @param {{ table?: string, actor?: import('../types').Actor }} [options] */
    const setDomain = (field, domain, options = {}) => {
        const actor = (options && options.actor) || history.activeActor() || 'person';
        const table = options && options.table != null ? options.table : schemaSpec.primary;
        const t = Object.hasOwn(schemaSpec.tables, table) ? schemaSpec.tables[table] : null;
        if (!t || !Object.hasOwn(t.fields, field)) {
            warn(
                'unknown-column', `setDomain:field:${table}.${field}`,
                `setDomain("${field}"): table "${table}" declares no field "${field}". ` +
                `Declared fields: ${t ? Object.keys(t.fields).map((f) => `"${f}"`).join(', ') : 'none'}.`
            );
            return false;
        }
        const seed = seedSchemaSpec.tables[table] && seedSchemaSpec.tables[table].fields[field];
        const next = domain === null ? (seed && seed.domain) : readDomain(domain, t.fields[field].type);
        const current = t.fields[field].domain;
        if (domain === null && next === undefined && current === undefined) return false;
        // Declared with no domain: null takes a written one away again (a map's window).
        if (domain === null && !Array.isArray(next) && t.fields[field].domain !== undefined) {
            history.endTxn();
            history.recordHistory(undefined, actor);
            const { domain: _written, ...bare } = t.fields[field];
            t.fields[field] = bare;
            for (const c of charts) c.drop('preview');
            notifyChange({ actor, source: 'domain' });
            history.endTxn();
            refresh();
            return true;
        }
        if (!Array.isArray(next)) {
            warn('bad-call', `setDomain:domain:${field}`, `setDomain("${field}"): expected a domain array or null to restore the declared domain.`);
            return false;
        }
        const problem = domainProblem(next, t.fields[field]);
        if (problem) {
            warn(
                'bad-call', `setDomain:shape:${table}.${field}`,
                `setDomain("${field}", ${JSON.stringify(next)}): ${problem}, so the domain is not set.`
            );
            return false;
        }
        if (Array.isArray(current) && current.length === next.length
            && current.every((v, i) => sameCell(v, next[i]))) return false;
        history.endTxn();
        history.recordHistory(undefined, actor);
        t.fields[field] = { ...t.fields[field], domain: structuredClone(next) };
        for (const c of charts) c.drop('preview');
        notifyChange({ actor, source: 'domain' });
        history.endTxn();
        refresh();
        return true;
    };

    // Atomically write multiple field domains as one undoable step (`chart.view.*`).
    /**
     * @param {{ table?: string, field: string, domain: any[] | null }[]} writes
     * @param {{ actor?: import('../types').Actor }} [options]
     * @returns {boolean}
     */
    const setDomains = (writes, options = {}) => {
        if (!Array.isArray(writes) || !writes.length) return false;
        const actor = (options && options.actor) || history.activeActor() || 'person';
        /** @type {{ table: string, field: string, clear?: boolean, domain?: any[] }[]} */
        const pending = [];
        for (const w of writes) {
            const table = w.table != null ? w.table : schemaSpec.primary;
            const field = w.field;
            const t = Object.hasOwn(schemaSpec.tables, table) ? schemaSpec.tables[table] : null;
            if (!t || !Object.hasOwn(t.fields, field)) continue;
            const seed = seedSchemaSpec.tables[table] && seedSchemaSpec.tables[table].fields[field];
            const next = w.domain === null ? (seed && seed.domain) : readDomain(w.domain, t.fields[field].type);
            const current = t.fields[field].domain;
            if (w.domain === null && next === undefined && current === undefined) continue;
            if (w.domain === null && !Array.isArray(next) && current !== undefined) {
                pending.push({ table, field, clear: true });
                continue;
            }
            if (!Array.isArray(next) || domainProblem(next, t.fields[field])) continue;
            if (Array.isArray(current) && current.length === next.length
                && current.every((v, i) => sameCell(v, next[i]))) continue;
            pending.push({ table, field, domain: structuredClone(next) });
        }
        if (!pending.length) return false;
        history.endTxn();
        history.recordHistory(undefined, actor);
        for (const p of pending) {
            const fields = schemaSpec.tables[p.table].fields;
            if (p.clear) {
                const { domain: _written, ...bare } = fields[p.field];
                fields[p.field] = bare;
            } else {
                fields[p.field] = { ...fields[p.field], domain: p.domain };
            }
        }
        for (const c of charts) c.drop('preview');
        notifyChange({ actor, source: 'domain' });
        history.endTxn();
        refresh();
        return true;
    };

    // Writes one cell from outside any chart, as one undoable step. The proposal
    // runs the table's invariants (constraints, then the lock) like an edit's; a
    // rejection changes nothing. `index` counts reported rows, like `select`.
    /** @param {string} field @param {any} value @param {{ index?: number, table?: string, actor?: import('../types').Actor }} [options] */
    const set = (field, value, options = {}) => {
        const actor = (options && options.actor) || history.activeActor() || 'person';
        const table = options && options.table != null ? options.table : schemaSpec.primary;
        const index = options && options.index != null ? options.index : 0;
        const t = Object.hasOwn(schemaSpec.tables, table) ? schemaSpec.tables[table] : null;
        if (!t || !Object.hasOwn(t.fields, field)) {
            warn(
                'unknown-column', `set:field:${table}.${field}`,
                `set("${field}"): table "${table}" declares no field "${field}". ` +
                `Declared fields: ${t ? Object.keys(t.fields).map((f) => `"${f}"`).join(', ') : 'none'}.`
            );
            return false;
        }
        const rows = state.tables[table] || [];
        const i = Number.isInteger(index) && index >= 0 ? rowIndexOf(table, index) : -1;
        if (i < 0 || i >= rows.length) {
            warn(
                'bad-call', `set:index:${table}`,
                `set("${field}", …, { index: ${index} }): table "${table}" has ` +
                `${reportedRows(table).length} rows; index counts them from 0, context rows left out.`
            );
            return false;
        }
        // The value in the form the field stores (a typed "250" is the number 250).
        const coerced = coerceToType(value, t.fields[field]);
        if (coerced === undefined) {
            warn(
                'type-mismatch', `set:value:${table}.${field}`,
                `set("${field}", ${JSON.stringify(value)}): a ${t.fields[field].type} field cannot hold this value.`
            );
            return false;
        }
        // Outside the declared domain: a closed list refuses it, a range clamps it.
        // A zoom narrows the drawn domain, not the limit (`valueField`).
        const seedTable = seedSchemaSpec.tables[table];
        const limited = valueField(t.fields[field], seedTable && seedTable.fields[field]);
        const fit = fitToDomain(coerced, limited);
        if (!fit.ok) {
            warn(
                'out-of-domain', `set:domain:${table}.${field}`,
                `set("${field}", ${JSON.stringify(value)}): the value is not in the field's domain ` +
                `${JSON.stringify(limited && limited.domain)}, so nothing is written. Add it to the domain, ` +
                `or declare the field open: true.`
            );
            return false;
        }
        const stored = fit.value;
        if (sameCell(rows[i][field], stored)) return false;
        const locked = isLockedIn(table, actor);
        if (locked && locked(rows[i], i)) {
            warn(
                'write-refused', `set:locked:${table}.${field}:${i}`,
                `set("${field}", ${JSON.stringify(value)}, { index: ${index} }): row ${index} of "${table}" is locked, so nothing is written.`
            );
            return false;
        }
        const proposed = rows.map((d, j) => (j === i ? { ...d, [field]: stored } : d));
        const checked = checkRows(table, proposed, { activeIndex: i, field, actor });
        if (!checked) return false;
        // A repair may rebuild rows with the values they already had: nothing to commit.
        const same = (/** @type {any} */ a, /** @type {any} */ b) => a === b || (!!a && !!b
            && Object.keys(a).length === Object.keys(b).length
            && Object.keys(a).every((k) => sameCell(a[k], b[k])));
        if (checked.length === rows.length && checked.every((d, j) => same(d, rows[j]))) return false;
        history.endTxn();
        history.recordHistory(undefined, actor);
        state.tables[table] = checked;
        // Drop rows whose `ref` no longer resolves, as a commit does.
        enforceRefs(schemaSpec, state.tables);
        history.endTxn();
        // Data from outside: every chart redraws; the first to render settles a hierarchy.
        layout.pending = true;
        clearHover();
        refreshOthers(null, 'reseed');
        notifyChange({ actor, source: 'set' });
        return true;
    };

    // Apply row-level authoring ops (`add`, `set`, `remove`) as one undoable step,
    // running schema coercion, constraints, actor-aware locks and ref/tree/sets checks.
    /**
     * @param {import('../types').RowOp | import('../types').RowOp[]} input
     * @param {import('../types').ApplyOptions} [options]
     * @returns {boolean}
     */
    const apply = (input, options = {}) => {
        const ops = Array.isArray(input) ? input : [input];
        if (!ops.length) return false;
        const actor = (options && options.actor) || history.activeActor() || 'person';
        let anyChanged = false;
        /** @type {import('../types').RowOp[]} */
        const committedOps = [];

        const close = history.holding() ? null : history.transaction(actor);
        try {
            for (const op of ops) {
                if (!op || typeof op !== 'object') continue;
                const table = op.table != null ? op.table : schemaSpec.primary;
                const t = Object.hasOwn(schemaSpec.tables, table) ? schemaSpec.tables[table] : null;
                if (!t) {
                    warn('unknown-table', `apply:table:${table}`, `apply(): unknown table "${table}".`);
                    continue;
                }
                const rows = state.tables[table] || [];
                const keyField = keyFieldOf(table);
                const seedTable = seedSchemaSpec.tables[table];

                const resolveRowIndex = () => {
                    if (op.key !== undefined && keyField) {
                        const found = rows.findIndex((r) => !isContextRow(table, r) && r && sameCell(r[keyField], op.key));
                        if (found >= 0) return found;
                        return rows.findIndex((r) => !isContextRow(table, r) && r && String(r[keyField]) === String(op.key));
                    }
                    if (Number.isInteger(op.index) && /** @type {number} */ (op.index) >= 0) {
                        return rowIndexOf(table, /** @type {number} */ (op.index));
                    }
                    return -1;
                };

                /** @type {any[] | null} */
                let proposed = null;
                /** @type {number | null} */
                let activeIndex = null;
                /** @type {string | undefined} */
                let field;
                /** @type {string[] | undefined} */
                let fields;

                if (op.op === 'add') {
                    const base = schemaDefaults(t.fields);
                    const rawRow = op.row && typeof op.row === 'object' ? { ...base, ...structuredClone(op.row) } : base;
                    let ok = true;
                    for (const [k, v] of Object.entries(rawRow)) {
                        if (!Object.hasOwn(t.fields, k)) continue;
                        const coerced = coerceToType(v, t.fields[k]);
                        if (coerced === undefined && v !== undefined && v !== null) {
                            warn('type-mismatch', `apply:add:${table}.${k}`, `apply(add): "${k}" cannot hold ${JSON.stringify(v)}.`);
                            ok = false; break;
                        }
                        if (coerced !== undefined) {
                            const limited = valueField(t.fields[k], seedTable && seedTable.fields[k]);
                            const fit = fitToDomain(coerced, limited);
                            if (!fit.ok) {
                                warn('out-of-domain', `apply:add:domain:${table}.${k}`, `apply(add): "${k}" value ${JSON.stringify(v)} is outside its domain.`);
                                ok = false; break;
                            }
                            rawRow[k] = fit.value;
                        }
                    }
                    if (!ok) continue;
                    proposed = [...rows, rawRow];
                    activeIndex = proposed.length - 1;
                } else if (op.op === 'set') {
                    const i = resolveRowIndex();
                    if (i < 0 || i >= rows.length) {
                        warn('bad-call', `apply:set:target:${table}`, `apply(set): no matching row in "${table}".`);
                        continue;
                    }
                    const locked = isLockedIn(table, actor);
                    if (locked && locked(rows[i], i)) {
                        warn('write-refused', `apply:set:locked:${table}:${i}`, `apply(set): row is locked for "${actor}".`);
                        continue;
                    }
                    const patch = op.values && typeof op.values === 'object'
                        ? op.values
                        : (typeof op.field === 'string' ? { [op.field]: op.value } : null);
                    if (!patch || !Object.keys(patch).length) continue;
                    const nextRow = { ...rows[i] };
                    let ok = true;
                    /** @type {string[]} */
                    const written = [];
                    for (const [k, v] of Object.entries(patch)) {
                        if (!Object.hasOwn(t.fields, k)) {
                            warn('unknown-column', `apply:set:field:${table}.${k}`, `apply(set): table "${table}" declares no field "${k}".`);
                            ok = false; break;
                        }
                        const coerced = coerceToType(v, t.fields[k]);
                        if (coerced === undefined) {
                            warn('type-mismatch', `apply:set:value:${table}.${k}`, `apply(set): "${k}" cannot hold ${JSON.stringify(v)}.`);
                            ok = false; break;
                        }
                        const limited = valueField(t.fields[k], seedTable && seedTable.fields[k]);
                        const fit = fitToDomain(coerced, limited);
                        if (!fit.ok) {
                            warn('out-of-domain', `apply:set:domain:${table}.${k}`, `apply(set): "${k}" value ${JSON.stringify(v)} is outside its domain.`);
                            ok = false; break;
                        }
                        nextRow[k] = fit.value;
                        written.push(k);
                    }
                    if (!ok || !written.length) continue;
                    proposed = rows.map((d, j) => (j === i ? nextRow : d));
                    activeIndex = i;
                    field = written[0];
                    fields = written;
                } else if (op.op === 'remove') {
                    const i = resolveRowIndex();
                    if (i < 0 || i >= rows.length) {
                        warn('bad-call', `apply:remove:target:${table}`, `apply(remove): no matching row in "${table}".`);
                        continue;
                    }
                    const locked = isLockedIn(table, actor);
                    if (locked && locked(rows[i], i)) {
                        warn('write-refused', `apply:remove:locked:${table}:${i}`, `apply(remove): row is locked for "${actor}".`);
                        continue;
                    }
                    proposed = rows.filter((_, j) => j !== i);
                    activeIndex = null;
                } else {
                    warn('bad-call', `apply:op:${String(op.op)}`, `apply(): unknown op "${String(op.op)}"; use "add", "set", or "remove".`);
                    continue;
                }

                const checked = checkRows(table, proposed, { activeIndex, field, fields, actor });
                if (!checked) continue;
                const sameRow = (/** @type {any} */ a, /** @type {any} */ b) => a === b || (!!a && !!b
                    && Object.keys(a).length === Object.keys(b).length
                    && Object.keys(a).every((k) => sameCell(a[k], b[k])));
                if (checked.length === rows.length && checked.every((d, j) => sameRow(d, rows[j]))) continue;

                history.recordHistory(undefined, actor);
                state.tables[table] = checked;
                enforceRefs(schemaSpec, state.tables);
                anyChanged = true;
                committedOps.push(op);
            }
        } finally {
            if (close) close();
        }
        if (!anyChanged) return false;
        layout.pending = true;
        clearHover();
        refreshOthers(null, 'reseed');
        notifyChange({ actor, source: 'apply', ops: committedOps });
        return true;
    };

    // Subscribe to `change`, `select` or `hover`; returns an unsubscribe function.
    /** @param {string} type @param {Function} cb */
    const on = (type, cb) => {
        if (type !== 'change' && type !== 'select' && type !== 'hover') {
            warn('unknown-name', `on:${type}`, `on("${type}"): no such event. A dataset fires "change", "select" and "hover"; a chart also fires "stage", "render" and "destroy".`);
            return () => false;
        }
        const set = listeners[/** @type {'change' | 'select' | 'hover'} */ (type)];
        set.add(cb);
        return () => set.delete(cb);
    };

    // A chart asked to redraw while a transaction is held waits for it to close,
    // so it draws (and eases) once for the whole action. A transaction left open
    // past the current task draws at the end of it anyway.
    /** @type {Set<() => void>} */
    const due = new Set();
    let dueSoon = false;
    const drawDue = () => {
        dueSoon = false;
        const fns = [...due];
        due.clear();
        for (const fn of fns) fn();
    };
    /** @param {() => void} fn */
    const later = (fn) => {
        due.add(fn);
        if (!dueSoon) { dueSoon = true; queueMicrotask(drawDue); }
    };
    /** @overload @param {{ actor?: import('../types').Actor }} [options] @returns {() => void} */
    /** @overload @param {() => unknown} run @param {{ actor?: import('../types').Actor }} [options] @returns {void} */
    /** @param {(() => unknown) | { actor?: import('../types').Actor }} [runOrOptions] @param {{ actor?: import('../types').Actor }} [options] */
    function transaction(runOrOptions, options) {
        const message = '[elicit] transaction: pass a synchronous callback. Await asynchronous work before opening the transaction.';
        const isOpts = runOrOptions !== undefined && typeof runOrOptions === 'object' && runOrOptions !== null;
        const run = isOpts ? undefined : /** @type {(() => unknown) | undefined} */ (runOrOptions);
        const opts = isOpts ? /** @type {{ actor?: import('../types').Actor }} */ (runOrOptions) : options;
        if (run !== undefined && (typeof run !== 'function' || Object.prototype.toString.call(run) === '[object AsyncFunction]')) {
            throw new TypeError(message);
        }
        const close = history.transaction(opts && opts.actor);
        const finish = () => { close(); if (!history.holding()) drawDue(); };
        if (run === undefined) return finish;
        try {
            const result = run();
            if (result != null && typeof /** @type {any} */ (result).then === 'function') {
                // The caller receives the synchronous error. Don't leave a rejected promise unhandled.
                Promise.resolve(result).catch(() => {});
                throw new TypeError(message);
            }
        } finally {
            finish();
        }
    }

    /** @type {import('../types').Dataset} */
    const api = {
        chart: (chartSpec) => makeChart(dataset, chartSpec),
        // A deep copy; structuredClone keeps Date values.
        getData: () => structuredClone(shapeData()),
        // A deep copy of the live schema, in the spelling the author gave.
        getSchema: () => structuredClone(denormalizeSchema(schemaSpec)),
        getTouched,
        setData,
        setDomain,
        set,
        apply,
        undo: history.undo,
        redo: history.redo,
        canUndo: history.canUndo,
        canRedo: history.canRedo,
        transaction,
        on,
        ...selectionApi,
        ...hoverApi,
    };

    const dataset = {
        api,
        get tables() { return state.tables; },
        set tables(v) { state.tables = v; },
        get contextRows() { return state.contextRows; },
        set contextRows(v) { state.contextRows = v; },
        schemaSpec, seedSchemaSpec, setDomains,
        ...accessors,
        selection: selected,
        selectionIn: selectionFns.selectionIn,
        selectionPrimary: selectionFns.selectionPrimary,
        selectionList: selectionFns.selectionList,
        selectionApi,
        hoverRow: hoverFns.hoverRow,
        listeners,
        // Commits, history and selection edits go through a chart's port.
        attach,
        // Is a transaction held? Then a redraw waits (`later`).
        holding: history.holding,
        activeActor: history.activeActor,
        later,
    };
    return dataset;
}

/** @typedef {ReturnType<typeof createDataset>} Dataset */
