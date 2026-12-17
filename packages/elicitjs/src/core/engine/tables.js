// @ts-check
import { resolveLock, resolveContext, lockConstraint } from '../lock.js';
import { isBareForm, fieldsOf, linksIn, tableNamed as namedTable } from '../schema.js';
import { treeProblems, removedInside, nestingOf } from '../hierarchy.js';
import { setsProblems } from '../sets.js';
import { applyConstraint } from '../../constraints/define.js';
import { constraintLabel, describe } from '../guards.js';
import { warn, joinPath } from '../dev.js';

/**
 * The dataset's accessors: which table a feature draws and an edit writes,
 * which rows are context or locked, what the chart reports, each table's
 * constraints, and `checkRows`, the invariants every write runs. Rows are read
 * from `state.tables` at call time.
 *
 * @param {import('../dataset.js').DataState} state
 * @param {{ spec: import('../dataset.js').DatasetSpec, schemaSpec: import('../../types').SchemaSpec, seedSchemaSpec?: import('../../types').SchemaSpec }} deps
 *   `seedSchemaSpec`: the schema as declared, which bounds a value under a zoom
 */
export function createTables(state, deps) {
    const { spec, schemaSpec, seedSchemaSpec } = deps;

    // The one table a feature draws.
    /** @param {any} feature @returns {any[]} */
    const tableOf = (feature) => state.tables[feature.table] || [];
    // A table as an edit's or a constraint's `table` gives it (`tableNamed` in
    // core/schema.js). Undefined when it names none.
    /** @param {any} named @returns {string | undefined} */
    const tableNamed = (named) => namedTable(schemaSpec, named).table;
    /** @param {any} named */
    const declaredTables = (named) => namedTable(schemaSpec, named).why.replace(/\.$/, '');
    // The table an edit writes: its `table` (a role or a name), else its mark's
    // table. The one resolver, so computeEdit and runEdit can't disagree.
    /** @param {any} feature @param {import('../../types').Edit} edit @returns {string} */
    const targetTableOf = (feature, edit) => {
        if (!edit || edit.table == null) return feature.table;
        const found = tableNamed(edit.table);
        if (found) return found;
        warn(
            'unknown-table', `edit:table:${edit.type}:${edit.table}`,
            `edit ${edit.type}({ table: "${edit.table}" }): ${declaredTables(edit.table)}. ` +
            `It writes the table its mark draws ("${feature.table}") instead.`, { path: joinPath(feature.specPath, 'edits') }
        );
        return feature.table;
    };
    // The primary table's rows.
    const primaryRows = () => state.tables[schemaSpec.primary];

    // Context rows (spec.context): drawn and locked, left out of what the chart
    // reports. Decided once over the seed and held by row identity, so an answer
    // dragged into the context region is never swallowed.
    const seedContext = () => {
        state.contextRows = {};
        let seen = 0;
        let matched = 0;
        for (const name of Object.keys(state.tables)) {
            const pred = resolveContext(spec.context, name);
            if (!pred) continue;
            /** @type {WeakSet<object>} */
            const set = new WeakSet();
            state.tables[name].forEach((d, i) => {
                seen++;
                if (d && typeof d === 'object' && pred(d, i)) { set.add(d); matched++; }
            });
            state.contextRows[name] = set;
        }
        if (seen && !matched) {
            warn(
                'ignored-option', 'spec:context:none',
                `spec.context matched none of the ${seen} seeded rows, so nothing is drawn as ` +
                `context. It is asked once, of the rows in \`data\` (and kept by setData).`, { path: 'context' }
            );
        }
    };
    /** @param {string} name @param {any} d @returns {boolean} */
    const isContextRow = (name, d) =>
        !!(state.contextRows[name] && d && typeof d === 'object' && state.contextRows[name].has(d));
    // A table's rows minus context rows. The index-addressed API uses these
    // indices, so `getData()[i]` and `select(i)` name the same row.
    /** @param {string} name @returns {any[]} */
    const reportedRows = (name) => {
        const rows = state.tables[name] || [];
        return state.contextRows[name] ? rows.filter((d) => !isContextRow(name, d)) : rows;
    };
    // Selection and scene queries translate many indices at once. Context
    // membership is fixed for each table array. Undo and reseeds replace it.
    /** @type {WeakMap<any[], { internal: number[], reported: number[] }>} */
    const indices = new WeakMap();
    /** @param {string} name */
    const indicesOf = (name) => {
        const rows = state.tables[name] || [];
        const cached = indices.get(rows);
        if (cached) return cached;
        /** @type {number[]} */
        const internal = [];
        /** @type {number[]} */
        const reported = [];
        rows.forEach((row, j) => {
            if (isContextRow(name, row)) return;
            reported[j] = internal.length;
            internal.push(j);
        });
        const maps = { internal, reported };
        indices.set(rows, maps);
        return maps;
    };
    /** @param {string} name @param {number} i */
    const rowIndexOf = (name, i) => state.contextRows[name] ? indicesOf(name).internal[i] ?? -1 : i;
    /** @param {string} name @param {number} j */
    const reportedIndexOf = (name, j) => state.contextRows[name] ? indicesOf(name).reported[j] ?? null : j;
    // The reported dataset for getData/onChange: a bare array for a single-table
    // chart, else keyed by table.
    const shapeData = () => {
        if (isBareForm(schemaSpec)) return reportedRows(schemaSpec.primary);
        /** @type {Record<string, any[]>} */
        const out = {};
        for (const name of Object.keys(state.tables)) out[name] = reportedRows(name);
        return out;
    };

    // Locked rows (spec.lock, see core/lock.js), resolved per table and memoized.
    // Seed counts are read live because setData re-seeds.
    /** @type {Record<string, number>} */
    let seedCounts = {};
    // Count the rows each table was seeded with (at Elicit() and on setData).
    const recountSeed = () => {
        seedCounts = {};
        for (const name of Object.keys(state.tables)) seedCounts[name] = state.tables[name].length;
    };
    /** @type {Record<string, ((d: any, i: number) => boolean) | null>} */
    const lockPredicates = {};
    /** @type {Record<string, import('../../types').Constraint | null>} */
    const lockConstraints = {};
    /** @param {string} name @param {import('../../types').Actor} [actor] @returns {((d: any, i: number) => boolean) | null} */
    const isLockedIn = (name, actor = 'person') => {
        const key = `${name}\0${actor}`;
        if (!(key in lockPredicates)) {
            // Context rows are locked too. `contextRows` is read live; setData and undo rebuild it.
            const lock = resolveLock(spec.lock, () => seedCounts[name] || 0, name, actor);
            lockPredicates[key] = !(name in state.contextRows) ? lock
                : lock ? (d, i) => isContextRow(name, d) || lock(d, i)
                : (d) => isContextRow(name, d);
        }
        return lockPredicates[key];
    };
    /** @param {string} name @param {import('../../types').Actor} [actor] @returns {import('../../types').Constraint | null} */
    const lockRowsIn = (name, actor = 'person') => {
        const key = `${name}\0${actor}`;
        if (!(key in lockConstraints)) {
            const pred = isLockedIn(name, actor);
            lockConstraints[key] = pred ? lockConstraint(pred) : null;
        }
        return lockConstraints[key];
    };

    // `spec.constraints`, bucketed by table (deduped by identity). A constraint
    // applies to the primary table unless its `table` names a role or table.
    /** @type {Record<string, import('../../types').Constraint[]>} */
    const constraintsByTable = {};
    /** @param {import('../../types').Constraint} c @param {string} table */
    const promoteConstraint = (c, table) => {
        const list = constraintsByTable[table] || (constraintsByTable[table] = []);
        if (!list.includes(c)) list.push(c);
    };
    /** Where a constraint sits in `spec.constraints`, for a warning's path. @param {any} c */
    const constraintPath = (c) => {
        const i = (spec.constraints || []).indexOf(c);
        return i < 0 ? undefined : `constraints[${i}]`;
    };
    for (const c of spec.constraints || []) {
        if (!c) continue;
        const named = /** @type {any} */ (c).table;
        const found = tableNamed(named);
        const table = found || schemaSpec.primary;
        promoteConstraint(c, table);
        // A rule about a table or a column that is not there never applies. Say so.
        if (named != null && !found) {
            warn(
                'unknown-table', `constraint:table:${constraintLabel(c)}:${named}`,
                `constraint ${constraintLabel(c)}({ table: "${named}" }): ${declaredTables(named)}. ` +
                `It runs on "${schemaSpec.primary}" instead.`, { path: constraintPath(c) }
            );
        }
        if (typeof c === 'function') continue;
        const declared = fieldsOf(schemaSpec, table);
        // With no schema there is nothing to check a name against.
        if (!Object.keys(declared).length) continue;
        const missing = /** @type {string[]} */ ((Array.isArray(c.field) ? c.field : [c.field])
            .filter((f) => typeof f === 'string' && !declared[f]));
        if (!missing.length) continue;
        const elsewhere = Object.keys(schemaSpec.tables)
            .filter((n) => n !== table && missing.some((f) => schemaSpec.tables[n].fields[f]));
        warn(
            'unknown-column', `constraint:field:${constraintLabel(c)}:${table}:${missing.join(',')}`,
            `constraint ${constraintLabel(c)} names ${missing.map((f) => `"${f}"`).join(', ')}, which table ` +
            `"${table}" does not declare, so the rule never applies. Declared columns: ` +
            `${Object.keys(declared).map((f) => `"${f}"`).join(', ')}.` +
            (elsewhere.length
                ? ` Table ${elsewhere.map((n) => `"${n}"`).join(', ')} declares it, but this rule runs on "${table}".`
                : ''), { path: constraintPath(c) }
        );
    }
    /** @param {string} table @returns {import('../../types').Constraint[]} */
    const constraintsIn = (table) => constraintsByTable[table] || [];

    // A table's invariants over proposed rows: its constraints, then `extra` (an
    // edit's `constrain`), then the lock, last, so no repair can write a read-only
    // row. A nesting proposal must also keep the tree; refused here, not repaired
    // after commit, so trial commits never offer such a drop. Edits and
    // `Dataset.set` both go through it.
    /**
     * @param {string} table
     * @param {any[]} rows the proposed rows
     * @param {{ activeIndex?: number | null, field?: string, fields?: string[], scales?: any, markChannels?: any, children?: 'remove' | 'keep', preview?: boolean, tables?: Record<string, any[]>, actor?: import('../../types').Actor }} [context]
     *   the touched row and column(s); an edit also passes its scales and channels,
     *   which give a constraint's `domain` (else the schema's), and a removal what
     *   becomes of the nodes inside (`edit.remove({ children })`)
     * @param {import('../../types').Constraint[]} [extra]
     * @returns {any[] | null} the repaired rows, or null if rejected
     */
    const checkRows = (table, rows, context = {}, extra = []) => {
        const actor = context.actor || 'person';
        // A node removed from a tree takes every row inside it, so the rules below
        // judge the whole removal. A locked row inside refuses it. With
        // `children: 'keep'` they stay, and the edit moves them up (`keptChildren`).
        const inside = context.children === 'keep' ? [] : removedInside(schemaSpec, state.tables, table, rows);
        if (inside.length) {
            const committed = state.tables[table] || [];
            const locked = isLockedIn(table, actor);
            if (locked && inside.some((i) => locked(committed[i], i))) {
                // A preview or a trial (is Remove available?) refuses without a word.
                if (!context.preview) warn(
                    'write-refused', `remove:inside:locked:${table}`,
                    `removing a row of "${table}" removes the rows inside it too, and one of them is ` +
                    `locked, so nothing is removed.`
                );
                return null;
            }
            const key = /** @type {import('../hierarchy.js').NestingSpec} */ (nestingOf(schemaSpec)).key;
            const gone = new Set(inside.map((i) => committed[i][key]));
            rows = rows.filter((r) => !r || !gone.has(r[key]));
        }
        const lockRows = lockRowsIn(table, actor);
        const invariants = [...constraintsIn(table), ...extra, ...(lockRows ? [lockRows] : [])];
        const tablesView = context.tables || state.tables;
        const cctx = {
            activeIndex: context.activeIndex ?? null,
            scales: context.scales, markChannels: context.markChannels,
            // The column being written, for a constraint with no `field`;
            // `fields` is every column, when the edit writes several.
            field: context.field,
            fields: context.fields,
            tables: tablesView, table,
            schema: fieldsOf(schemaSpec, table),
            // The table as declared: with `schema`, the limit on a value (`valueDomain`).
            seedSchema: seedSchemaSpec ? fieldsOf(seedSchemaSpec, table) : undefined,
            schemaSpec,
            locked: isLockedIn(table, actor),
            isContext: (/** @type {any} */ d) => isContextRow(table, d),
        };
        let out = rows;
        const before = state.tables[table] || [];
        for (const constraint of invariants) {
            const r = applyConstraint(constraint, out, before, cctx);
            if (r === false) return null;
            if (r === true || r === undefined) continue;
            // Anything but an array would become the dataset, so warn and ignore it.
            // Only hand-written constraints can get here; defineConstraint normalizes.
            if (!Array.isArray(r)) {
                warn(
                    'authoring', `constraint:return:${constraintLabel(constraint)}`,
                    `constraint ${constraintLabel(constraint)} returned ${describe(r)}; a constraint must ` +
                    `return the repaired rows (an array), false to reject the edit, or ` +
                    `true/undefined to accept it unchanged. Ignoring the return value.`, { path: constraintPath(constraint) }
                );
                continue;
            }
            out = r;
        }
        const links = linksIn(schemaSpec, table);
        if (links && links.tree && treeProblems(schemaSpec, { ...tablesView, [table]: out }, table).length) return null;
        if (links && links.sets && setsProblems(schemaSpec, { ...tablesView, [table]: out }, table).length) return null;
        return out;
    };

    // The seed check: each constraint that declares `audit` names the rows of its
    // table that already break it. They are kept (never dropped); one warning
    // names them. Runs over the seed and after setData.
    const auditRows = () => {
        for (const [table, list] of Object.entries(constraintsByTable)) {
            const rows = state.tables[table] || [];
            if (!rows.length) continue;
            for (const c of list) {
                if (typeof c === 'function' || typeof c.audit !== 'function') continue;
                const bad = c.audit({
                    data: rows, oldData: rows, activeIndex: null, field: undefined, fields: [],
                    table, tables: state.tables, schema: fieldsOf(schemaSpec, table), schemaSpec,
                    locked: isLockedIn(table), isContext: (d) => isContextRow(table, d),
                });
                if (!bad || !bad.length) continue;
                const shown = bad.slice(0, 10).join(', ') + (bad.length > 10 ? ', …' : '');
                warn(
                    'seed-rows', `constraint:seed:${constraintLabel(c)}:${table}:${bad.join(',')}`,
                    `constraint ${constraintLabel(c)}: row${bad.length === 1 ? '' : 's'} ${shown} of ` +
                    `"${table}" (from \`data\` or setData()) break${bad.length === 1 ? 's' : ''} it. ` +
                    `They are kept as they are; the rule judges what an edit adds. Fix the data or the rule.`, { path: constraintPath(c) }
                );
            }
        }
    };

    return {
        tableOf, targetTableOf, tableNamed, primaryRows, auditRows,
        seedContext, isContextRow, reportedRows, rowIndexOf, reportedIndexOf, shapeData,
        recountSeed, isLockedIn, lockRowsIn, constraintsIn, checkRows,
    };
}
