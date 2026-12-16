// @ts-check
// edit.sets.* — edits over a sets table (`sets: true`).
//   assign     drag-drop replaces memberships with every container enclosing the pointer
//   join       drag-drop adds every container enclosing the pointer (keeps existing)
//   leave      drag-drop removes every container enclosing the pointer (or all if over none)
//   toggle     commit/step toggle (or batch add/remove) of one set for member(s)
//   union      commit merge of two sets: moves members into target set and removes the other
//   intersect  commit extract of A ∩ B into a newly minted set node + memberships

import { makeEdit, mintDatum, acceptPick, acceptGesture, STEP_GESTURES } from './shared.js';
import { membershipOf, setsOf } from '../core/sets.js';
import { toBox } from '../plot/linkRouter.js';
import { insideOutline } from '../plot/linkDock.js';
import { fieldsOf, tableNamed } from '../core/schema.js';
import { warn } from '../core/dev.js';

/**
 * Every set container whose actual outline (rect, circle, ellipse, polygon)
 * encloses `point`, skipping `off` (the dragged row(s) and their descendants)
 * and rows `setsContains` excludes.
 * @param {{ x: number, y: number }} point
 * @param {any[]} rows the node rows
 * @param {import('../types').NodeBoxRule} nodeBox
 * @param {((row: any, i: number, rows: any[]) => boolean) | null | undefined} setsContains
 * @param {Set<number>} [off]
 * @returns {number[]}
 */
export function containersAt(point, rows, nodeBox, setsContains, off = new Set()) {
    /** @type {number[]} */
    const out = [];
    rows.forEach((row, i) => {
        if (!row || off.has(i)) return;
        if (setsContains && !setsContains(row, i, rows)) return;
        const box = nodeBox(row, i, rows);
        if (!box || ![box.cx, box.cy, box.hw, box.hh].every(Number.isFinite)) return;
        const p = toBox(box, point);
        if (Math.abs(p.x - box.cx) > box.hw || Math.abs(p.y - box.cy) > box.hh) return;
        if (!insideOutline(box, point)) return;
        out.push(i);
    });
    return out;
}

/**
 * Update membership rows for `memberId` so it belongs to exactly `nextSetKeys`,
 * preserving existing rows for kept sets and minting new ones for added sets.
 * @param {{ data: any[], schema?: any, channels?: any[], pointer?: any }} ctx
 * @param {import('../core/sets.js').SetsSpec} specM
 * @param {any} memberId
 * @param {any[]} nextSetKeys
 * @param {Record<string, any>} [defaults]
 * @returns {any[] | undefined}
 */
export function setMembershipRows(ctx, specM, memberId, nextSetKeys, defaults = {}) {
    const wanted = new Set(nextSetKeys);
    const existing = new Set();
    const kept = [];
    for (const row of ctx.data) {
        if (!row || row[specM.member] !== memberId) { kept.push(row); continue; }
        const sKey = row[specM.set];
        if (wanted.has(sKey) && !existing.has(sKey)) {
            existing.add(sKey);
            kept.push(row);
        }
    }
    const added = [];
    for (const sKey of nextSetKeys) {
        if (existing.has(sKey)) continue;
        existing.add(sKey);
        const row = mintDatum(/** @type {any} */ (ctx), {
            defaults,
            seed: { [specM.set]: sKey, [specM.member]: memberId },
        });
        if (!row) return undefined;
        added.push(row);
    }
    return [...kept, ...added];
}

/**
 * Shared drag-drop membership edit factory for `assign`, `join` and `leave`.
 * @param {'assign' | 'join' | 'leave'} mode
 * @param {any} options
 * @returns {import('../types').Edit}
 */
function makeSetsDrop(mode, options = {}) {
    const type = `sets.${mode}`;
    const { defaults = {}, ...rest } = acceptPick(options, type, ['direct'],
        'the sets driver serves it from the node you press, and commits on release', true);
    return makeEdit({
        type,
        gesture: 'drag',
        pick: 'direct',
        table: 'sets',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const specM = membershipOf(c.schemaSpec, c.table);
            if (!specM || ctx.index == null || !c.nodeBox) return undefined;
            const rows = (c.tables || {})[specM.nodes] || [];
            const graph = setsOf(c.schemaSpec, c.tables, c.table);
            const raw = c.session && Array.isArray(c.session.setsTargets) && c.session.setsTargets.length
                ? c.session.setsTargets
                : [ctx.index];
            const rawSet = new Set(raw);
            // Leave out members whose containing set is also being dragged.
            const targets = raw.filter((/** @type {number} */ i) =>
                rows[i] && rows[i][specM.key] != null && !graph.ancestorsOf(i).some((a) => rawSet.has(a)));
            if (!targets.length) return undefined;

            const off = new Set(targets.flatMap((/** @type {number} */ i) => [i, ...graph.descendantsOf(i)]));
            const under = containersAt(ctx.pointer, rows, c.nodeBox, c.setsContains, off);
            const underKeys = under.map((idx) => rows[idx][specM.key]).filter((k) => k != null);

            let next = ctx.data;
            let changed = false;
            for (const i of targets) {
                const memberId = rows[i][specM.key];
                const curKeys = graph.setsOf(i).map((idx) => rows[idx] && rows[idx][specM.key]).filter((k) => k != null);
                /** @type {any[]} */
                let desired;
                if (mode === 'assign') {
                    desired = underKeys;
                } else if (mode === 'join') {
                    desired = [...new Set([...curKeys, ...underKeys])];
                } else {
                    desired = underKeys.length
                        ? curKeys.filter((k) => !underKeys.includes(k))
                        : [];
                }
                const same = desired.length === curKeys.length && desired.every((k) => curKeys.includes(k));
                if (same) continue;
                const updated = setMembershipRows({ ...ctx, data: next }, specM, memberId, desired, defaults);
                if (!updated) return undefined;
                next = updated;
                changed = true;
            }
            return changed ? next : undefined;
        },
    });
}

/**
 * assign — drop a node into every set container under the pointer (replaces its
 * current sets; over none removes it from all sets).
 * @param {import('../types').SetsDropEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function assign(options = {}) {
    return makeSetsDrop('assign', options);
}

/**
 * join — drop a node onto set container(s) to add them while keeping its
 * existing memberships (pair with `when: edit.when.shift`).
 * @param {import('../types').SetsDropEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function join(options = {}) {
    return makeSetsDrop('join', options);
}

/**
 * leave — drop a node onto set container(s) to remove them while keeping its
 * other memberships, or outside all sets to leave every set (`when: edit.when.alt`).
 * @param {import('../types').SetsLeaveEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function leave(options = {}) {
    return makeSetsDrop('leave', options);
}

/**
 * Resolve a set row index from either a set key or row index on an event.
 * @param {any[]} nodeRows
 * @param {import('../core/sets.js').SetsSpec} specM
 * @param {any} keyVal
 * @param {any} idxVal
 * @returns {number}
 */
function resolveNodeIndex(nodeRows, specM, keyVal, idxVal) {
    if (typeof idxVal === 'number' && idxVal >= 0 && idxVal < nodeRows.length) return idxVal;
    if (keyVal !== undefined && keyVal !== null) {
        return nodeRows.findIndex((r) => r && r[specM.key] === keyVal);
    }
    return -1;
}

/**
 * toggle — toggle (or explicitly add/remove) membership in one set for a row
 * or list of rows. Defaults to `gesture: 'commit'` for `ui.sets()` and `chart.control()`.
 *
 * Event payload: `{ set: setKey | undefined, setIndex?: number, action?: 'toggle' | 'add' | 'remove', members?: number[] }`
 * @param {import('../types').SetsToggleEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function toggle(options = {}) {
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(options, 'sets.toggle', ['direct'], 'it toggles set membership on the named node(s)', true),
        'sets.toggle', STEP_GESTURES, 'one gesture is one step, and a drag would toggle on every tick'
    );
    return makeEdit({
        type: 'sets.toggle',
        gesture: 'commit',
        pick: 'direct',
        table: 'sets',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const specM = membershipOf(c.schemaSpec, c.table);
            if (!specM) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const setKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.set;
            const setIdx = resolveNodeIndex(nodeRows, specM, setKeyArg, payload.setIndex);
            if (setIdx < 0) return undefined;
            const setKey = nodeRows[setIdx][specM.key];
            if (setKey == null) return undefined;

            const memberIndices = Array.isArray(payload.members) && payload.members.length
                ? payload.members
                : (ctx.index != null ? [ctx.index] : []);
            if (!memberIndices.length) return undefined;

            const action = payload.action === 'add' || payload.action === 'remove' ? payload.action : 'toggle';
            const graph = setsOf(c.schemaSpec, c.tables, c.table);
            let next = ctx.data;
            let changed = false;

            for (const mIdx of memberIndices) {
                if (mIdx < 0 || mIdx >= nodeRows.length || !nodeRows[mIdx] || mIdx === setIdx) continue;
                const memberId = nodeRows[mIdx][specM.key];
                if (memberId == null) continue;
                const curKeys = graph.setsOf(mIdx).map((idx) => nodeRows[idx] && nodeRows[idx][specM.key]).filter((k) => k != null);
                const has = curKeys.includes(setKey);
                let desired = curKeys;
                if (action === 'add' && !has) desired = [...curKeys, setKey];
                else if (action === 'remove' && has) desired = curKeys.filter((k) => k !== setKey);
                else if (action === 'toggle') desired = has ? curKeys.filter((k) => k !== setKey) : [...curKeys, setKey];
                if (desired === curKeys) continue;
                const updated = setMembershipRows({ ...ctx, data: next }, specM, memberId, desired, defaults);
                if (!updated) return undefined;
                next = updated;
                changed = true;
            }
            return changed ? next : undefined;
        },
    });
}

/**
 * The sets table a union or intersect reads: its `table` (a name, a role, or
 * `"sets"` for the only sets table), through the resolver `targetTableOf` uses.
 * These edits write the mark's table, so they can't hand `table` to the engine.
 * Warns and returns null when it names no table.
 * @param {any} c the edit context
 * @param {string} type
 * @param {any} named
 * @returns {import('../core/sets.js').SetsSpec | null}
 */
function membershipNamed(c, type, named) {
    const { table, why } = tableNamed(c.schemaSpec, named);
    if (table) return membershipOf(c.schemaSpec, table);
    warn(
        'unknown-table', `edit:table:${type}:${named}`,
        `edit ${type}({ table: "${named}" }): ${why.replace(/\.$/, '')}. It changes nothing.`
    );
    return null;
}

/**
 * union — merge another set into the targeted set: every member of the other set
 * joins this set (deduplicated) and the other set node is removed in one commit.
 *
 * Event payload: `{ with: otherSetKey | undefined, withIndex?: number }`
 * @param {import('../types').SetsUnionEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function union(options = {}) {
    const { table: setsTable = 'sets', ...rest } = acceptGesture(
        acceptPick(options, 'sets.union', ['direct'], 'it merges another set into the named set', true),
        'sets.union', STEP_GESTURES, 'one gesture is one step'
    );
    const e = makeEdit({
        type: 'sets.union',
        gesture: 'commit',
        pick: 'direct',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const specM = membershipNamed(c, 'sets.union', setsTable);
            if (!specM || ctx.index == null) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            if (ctx.index < 0 || ctx.index >= nodeRows.length) return undefined;
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const otherKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.with;
            const otherIdx = resolveNodeIndex(nodeRows, specM, otherKeyArg, payload.withIndex);
            if (otherIdx < 0 || otherIdx === ctx.index) return undefined;

            const keepKey = nodeRows[ctx.index][specM.key];
            const dropKey = nodeRows[otherIdx][specM.key];
            if (keepKey == null || dropKey == null) return undefined;

            const memRows = (c.tables || {})[specM.table] || [];
            /** @type {Set<string>} */
            const seen = new Set();
            /** @type {any[]} */
            const nextMem = [];
            for (const r of memRows) {
                if (!r) continue;
                const s = r[specM.set] === dropKey ? keepKey : r[specM.set];
                const m = r[specM.member] === dropKey ? keepKey : r[specM.member];
                if (s === m) continue;
                const pk = `${s}\0${m}`;
                if (seen.has(pk)) continue;
                seen.add(pk);
                nextMem.push(s === r[specM.set] && m === r[specM.member] ? r : { ...r, [specM.set]: s, [specM.member]: m });
            }
            const nextNodes = nodeRows.filter((/** @type {any} */ _, /** @type {number} */ i) => i !== otherIdx);
            return { rows: nextNodes, tables: { [specM.table]: nextMem } };
        },
    });
    /** @type {any} */ (e).multiTable = true;
    return e;
}

/**
 * intersect — extract the members shared by this set and another set into a
 * newly minted set node (with memberships) in one commit. Returns no-op if the
 * two sets share no members.
 *
 * Event payload: `{ with: otherSetKey | undefined, withIndex?: number, defaults?: Record<string, any> }`
 * @param {import('../types').SetsIntersectEditOptions} [options]
 * @returns {import('../types').Edit}
 */
export function intersect(options = {}) {
    const { defaults = {}, table: setsTable = 'sets', ...rest } = acceptGesture(
        acceptPick(options, 'sets.intersect', ['direct'], 'it extracts the intersection of two sets', true),
        'sets.intersect', STEP_GESTURES, 'one gesture is one step'
    );
    const e = makeEdit({
        type: 'sets.intersect',
        gesture: 'commit',
        pick: 'direct',
        ...rest,
        apply: (/** @type {import('../types').EditContext} */ ctx) => {
            const c = /** @type {any} */ (ctx);
            const specM = membershipNamed(c, 'sets.intersect', setsTable);
            if (!specM || ctx.index == null) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            if (ctx.index < 0 || ctx.index >= nodeRows.length) return undefined;
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const otherKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.with;
            const otherIdx = resolveNodeIndex(nodeRows, specM, otherKeyArg, payload.withIndex);
            if (otherIdx < 0 || otherIdx === ctx.index) return undefined;

            const graph = setsOf(c.schemaSpec, c.tables, specM.table);
            const mA = graph.membersOf(ctx.index);
            const mB = new Set(graph.membersOf(otherIdx));
            const shared = mA.filter((idx) => mB.has(idx));
            if (!shared.length) return undefined;

            // Seed new set node near the centroid of shared members (in data coords if x/y exist).
            const seed = { ...defaults, ...(payload.defaults || {}) };
            const nodeSchema = fieldsOf(c.schemaSpec, specM.nodes);
            for (const coord of ['x', 'y']) {
                if (seed[coord] === undefined && nodeSchema[coord] && nodeSchema[coord].type === 'quantitative') {
                    const vals = shared.map((idx) => nodeRows[idx] && nodeRows[idx][coord]).filter((v) => typeof v === 'number');
                    if (vals.length) seed[coord] = vals.reduce((a, b) => a + b, 0) / vals.length;
                }
            }
            const newNode = mintDatum(/** @type {any} */ ({
                data: nodeRows, schema: nodeSchema, channels: [], pointer: ctx.pointer,
            }), { seed: Object.keys(seed).length ? seed : { [specM.key]: undefined }, label: 'Set' });
            if (!newNode || newNode[specM.key] == null) return undefined;

            const newKey = newNode[specM.key];
            const memRows = (c.tables || {})[specM.table] || [];
            const memSchema = fieldsOf(c.schemaSpec, specM.table);
            const addedMem = [];
            for (const mIdx of shared) {
                const mKey = nodeRows[mIdx] && nodeRows[mIdx][specM.key];
                if (mKey == null) continue;
                const row = mintDatum(/** @type {any} */ ({
                    data: memRows, schema: memSchema, channels: [], pointer: ctx.pointer,
                }), { seed: { [specM.set]: newKey, [specM.member]: mKey } });
                if (row) addedMem.push(row);
            }
            if (!addedMem.length) return undefined;
            return {
                rows: [...nodeRows, newNode],
                tables: { [specM.table]: [...memRows, ...addedMem] },
            };
        },
    });
    /** @type {any} */ (e).multiTable = true;
    return e;
}
