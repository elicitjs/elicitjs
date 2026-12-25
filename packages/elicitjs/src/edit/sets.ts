// edit.sets.* — edits over a sets table (`sets: true`).
//   assign     drag-drop replaces memberships with the containers enclosing the pointer
//   join       drag-drop adds the containers enclosing the pointer (keeps existing)
//   leave      drag-drop removes the containers enclosing the pointer (or all if over none)
//   toggle     commit/step toggle (or batch add/remove) of one set for member(s)
//   union      commit merge of two sets: moves members into target set and removes the other
//   intersect  commit extract of A ∩ B into a newly minted set node + memberships
//   difference commit extract of A \ B into a newly minted set node + memberships
//   group      commit extract of the named node(s) into a newly minted set node + memberships
//
// A set inside another holds its members for both, so an edit records a member only
// in the innermost sets: a second row for the outer one would count towards `maxSets`
// and stay behind when the inner set moves out.

import { makeEdit, mintDatum, acceptPick, acceptGesture, editOptions, COMMIT_GESTURES, DRAG_GESTURES } from './shared.ts';
import { membershipOf, setsOf } from '../core/sets.ts';
import { toBox } from '../plot/linkRouter.ts';
import { insideOutline } from '../plot/linkDock.ts';
import { fieldsOf, tableNamed } from '../core/schema.ts';
import { linkProblems, refEdgesOf } from '../core/relations.ts';
import { treeProblems } from '../core/hierarchy.ts';
import { warn } from '../core/dev.ts';
import type { SetsSpec } from '../core/sets.ts';
import type {
    Datum, Edit, EditContext, NodeBoxRule, Schema, SchemaSpec, SetsDifferenceEditOptions, SetsDropEditOptions,
    SetsGroupEditOptions, SetsIntersectEditOptions, SetsLeaveEditOptions, SetsToggleEditOptions, SetsUnionEditOptions,
} from '../types.ts';

/**
 * Every set container whose actual outline (rect, circle, ellipse, polygon)
 * encloses `point`, skipping `off` (the dragged row(s) and their descendants)
 * and rows `setsContains` excludes.
 * @param rows the node rows
 */
export function containersAt(
    point: { x: number, y: number },
    rows: Datum[],
    nodeBox: NodeBoxRule,
    setsContains: ((row: Datum, i: number, rows: Datum[]) => boolean) | null | undefined,
    off: Set<number> = new Set(),
): number[] {
    const out: number[] = [];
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
 */
export function setMembershipRows(
    ctx: { data: Datum[], schema?: Schema, channels?: any[], pointer?: any },
    specM: SetsSpec,
    memberId: any,
    nextSetKeys: any[],
    defaults: Record<string, any> = {},
): any[] | undefined {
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
        const row = mintDatum(ctx as any, {
            defaults,
            seed: { [specM.set]: sKey, [specM.member]: memberId },
        });
        if (!row) return undefined;
        added.push(row);
    }
    return [...kept, ...added];
}

/** Shared drag-drop membership edit factory for `assign`, `join` and `leave`. */
function makeSetsDrop(mode: 'assign' | 'join' | 'leave', options: any = {}): Edit {
    const type = `sets.${mode}`;
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(editOptions(options, type), type, ['direct'],
            'the sets driver serves it from the node you press, and commits on release', true),
        type, DRAG_GESTURES, 'it drops a dragged node onto set containers (or "commit" for external control)'
    );
    return makeEdit({
        gesture: 'drag',
        table: 'sets',
        ...rest,
        type,
        pick: 'direct',
        apply: (ctx: EditContext) => {
            const c = ctx as any;
            const specM = membershipOf(c.schemaSpec, c.table);
            if (!specM || ctx.index == null || !c.nodeBox) return undefined;
            const rows = (c.tables || {})[specM.nodes] || [];
            const graph = setsOf(c.schemaSpec, c.tables, c.table);
            const raw = c.session && Array.isArray(c.session.setsTargets) && c.session.setsTargets.length
                ? c.session.setsTargets
                : [ctx.index];
            const rawSet: Set<number> = new Set(raw);
            // Leave out members whose containing set is also being dragged.
            const targets = raw.filter((i: number) =>
                rows[i] && rows[i][specM.key] != null && !graph.ancestorsOf(i).some((a) => rawSet.has(a)));
            if (!targets.length) return undefined;

            const off: Set<number> = new Set(targets.flatMap((i: number) => [i, ...graph.descendantsOf(i)]));
            const under = containersAt(ctx.pointer, rows, c.nodeBox, c.setsContains, off);
            const keysOf = (list: number[]) => list.map((idx) => rows[idx] && rows[idx][specM.key]).filter((k) => k != null);
            const receiving = graph.innermost(under);

            let next = ctx.data;
            let changed = false;
            for (const i of targets) {
                const memberId = rows[i][specM.key];
                const cur = graph.setsOf(i);
                const curKeys = keysOf(cur);
                let desired: unknown[];
                if (mode === 'assign') {
                    desired = keysOf(receiving);
                } else if (mode === 'join') {
                    const has = new Set(graph.ancestorsOf(i));
                    desired = [...curKeys, ...keysOf(receiving.filter((s) => !has.has(s)))];
                } else {
                    // Out of a set is out of the sets inside it too.
                    const left = new Set(under.flatMap((s) => [s, ...graph.descendantsOf(s)]));
                    desired = under.length ? keysOf(cur.filter((s) => !left.has(s))) : [];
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
 */
export function assign(options: SetsDropEditOptions = {}): Edit {
    return makeSetsDrop('assign', options);
}

/**
 * join — drop a node onto set container(s) to add them while keeping its
 * existing memberships (pair with `when: edit.when.shift`).
 */
export function join(options: SetsDropEditOptions = {}): Edit {
    return makeSetsDrop('join', options);
}

/**
 * leave — drop a node onto set container(s) to remove them while keeping its
 * other memberships, or outside all sets to leave every set (`when: edit.when.alt`).
 */
export function leave(options: SetsLeaveEditOptions = {}): Edit {
    return makeSetsDrop('leave', options);
}

/** Resolve a set row index from either a set key or row index on an event. */
function resolveNodeIndex(nodeRows: Datum[], specM: SetsSpec, keyVal: any, idxVal: any): number {
    if (typeof idxVal === 'number' && idxVal >= 0 && idxVal < nodeRows.length) return idxVal;
    if (keyVal !== undefined && keyVal !== null) {
        return nodeRows.findIndex((r) => r && r[specM.key] === keyVal);
    }
    return -1;
}

/**
 * The set keys available for a sets commit payload (`toggle`, `union`, `intersect`),
 * narrowed by `setsContains` when available and excluding `excludeIdx` (e.g. self).
 */
function setKeysFor(
    ctx: any,
    setsTable: any,
    excludeIdx: number | null = null,
): { specM: SetsSpec, keys: any[] } | null {
    const resolved = tableNamed(ctx.schemaSpec, setsTable).table;
    const specM = resolved ? membershipOf(ctx.schemaSpec, resolved) : null;
    if (!specM) return null;
    const nodeRows = (ctx.tables || {})[specM.nodes] || [];
    const keys: any[] = [];
    nodeRows.forEach((row: Datum, i: number) => {
        if (!row || i === excludeIdx) return;
        if (ctx.setsContains && !ctx.setsContains(row, i, nodeRows)) return;
        const k = row[specM.key];
        if (k != null) keys.push(k);
    });
    return { specM, keys };
}

/**
 * toggle — toggle (or explicitly add/remove) membership in one set for a row
 * or list of rows. Defaults to `gesture: 'commit'` for `ui.sets()` and `chart.control()`.
 *
 * Event payload: `{ set: setKey | undefined, setIndex?: number, action?: 'toggle' | 'add' | 'remove', members?: number[] }`
 */
export function toggle(options: SetsToggleEditOptions = {}): Edit {
    const { defaults = {}, ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'sets.toggle'), 'sets.toggle', ['direct'], 'it toggles set membership on the named node(s)', true),
        'sets.toggle', COMMIT_GESTURES, 'it expects a commit payload naming { set } (or setIndex)'
    );
    const setsTable = rest.table || 'sets';
    return makeEdit({
        table: 'sets',
        ...rest,
        type: 'sets.toggle',
        gesture: 'commit',
        pick: 'direct',
        describeParameters: (ctx: any) => {
            const found = setKeysFor(ctx, setsTable, ctx.index);
            if (!found) return [];
            return [
                { name: 'set', channel: null, field: found.specM.set, type: 'categorical', domain: found.keys, required: true },
                { name: 'action', channel: null, field: 'action', type: 'categorical', domain: ['toggle', 'add', 'remove'], required: false },
            ];
        },
        apply: (ctx: EditContext) => {
            const c = ctx as any;
            const specM = membershipOf(c.schemaSpec, c.table);
            if (!specM) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const setKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.set;
            const setIdx = resolveNodeIndex(nodeRows, specM, setKeyArg, payload.setIndex);
            if (setIdx < 0) {
                if (!ctx.preview) {
                    warn(
                        'invalid-value', `sets.toggle:set:${String(setKeyArg ?? payload.setIndex)}`,
                        'edit.sets.toggle() needs a target set via { set } (key) or { setIndex }, ' +
                        `got ${JSON.stringify(val !== undefined ? val : { set: payload.set, setIndex: payload.setIndex })}. Nothing was changed.`
                    );
                }
                return undefined;
            }
            const setKey = nodeRows[setIdx][specM.key];
            if (setKey == null) return undefined;

            const memberIndices = Array.isArray(payload.members) && payload.members.length
                ? payload.members
                : (ctx.index != null ? [ctx.index] : []);
            if (!memberIndices.length) return undefined;

            const action = payload.action === 'add' || payload.action === 'remove' ? payload.action : 'toggle';
            if (payload.action !== undefined && !['toggle', 'add', 'remove'].includes(payload.action) && !ctx.preview) {
                warn(
                    'invalid-value', `sets.toggle:action:${String(payload.action)}`,
                    `edit.sets.toggle({ action }) is "toggle", "add" or "remove", got ${JSON.stringify(payload.action)}. Using "toggle".`
                );
            }
            const graph = setsOf(c.schemaSpec, c.tables, c.table);
            let next = ctx.data;
            let changed = false;

            for (const mIdx of memberIndices) {
                if (mIdx < 0 || mIdx >= nodeRows.length || !nodeRows[mIdx] || mIdx === setIdx) continue;
                const memberId = nodeRows[mIdx][specM.key];
                if (memberId == null) continue;
                const curKeys = graph.setsOf(mIdx).map((idx) => nodeRows[idx] && nodeRows[idx][specM.key]).filter((k) => k != null);
                const has = curKeys.includes(setKey);
                // In it already, through a set inside it: another row would say nothing new.
                if (!has && graph.ancestorsOf(mIdx).includes(setIdx)) continue;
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
 * @param c the edit context
 */
function membershipNamed(c: any, type: string, named: any): SetsSpec | null {
    const { table, why } = tableNamed(c.schemaSpec, named);
    if (table) return membershipOf(c.schemaSpec, table);
    warn(
        'unknown-table', `edit:table:${type}:${named}`,
        `edit ${type}({ table: "${named}" }): ${why.replace(/\.$/, '')}. It changes nothing.`
    );
    return null;
}

/**
 * Every other table with rows that name node `from`, with those rows naming `to`
 * in its place. A links table drops a row the change makes a self-loop, a
 * repeat, a second parent or a cycle, where the table forbids one.
 * @param nodeRows the node rows after the change
 */
function repointed(
    c: { schemaSpec: SchemaSpec, tables: Record<string, Datum[]> },
    specM: SetsSpec, nodeRows: Datum[], from: unknown, to: unknown,
): Record<string, Datum[]> {
    const out: Record<string, Datum[]> = {};
    for (const edge of refEdgesOf(c.schemaSpec)) {
        if (edge.table === specM.table || edge.target.table !== specM.nodes || edge.target.field !== specM.key) continue;
        const rows = out[edge.table] || (edge.table === specM.nodes ? nodeRows : c.tables[edge.table]) || [];
        if (rows.some((r: Datum) => r && r[edge.field] === from)) {
            out[edge.table] = rows.map((r: Datum) => (r && r[edge.field] === from ? { ...r, [edge.field]: to } : r));
        }
    }
    for (const [name, rows] of Object.entries(out)) {
        if (name === specM.nodes) continue;
        const kept = new Set(c.tables[name]);
        // The rows left alone come first, so a clash is named on the changed one.
        const moved = rows.filter((r) => !kept.has(r));
        const ordered = [...rows.filter((r) => kept.has(r)), ...moved];
        const view = { ...c.tables, [specM.nodes]: nodeRows, [name]: ordered };
        const bad = new Set([...linkProblems(c.schemaSpec, view, name), ...treeProblems(c.schemaSpec, view, name)]
            .map((p) => ordered[p.row]).filter((r) => !kept.has(r)));
        if (bad.size) out[name] = rows.filter((r) => !bad.has(r));
    }
    return out;
}

/**
 * union — merge another set into the targeted set: every member of the other set
 * joins this set (deduplicated), links to the other set move to this one, and the
 * other set node is removed, in one commit.
 *
 * Event payload: `{ with: otherSetKey | undefined, withIndex?: number }`
 */
export function union(options: SetsUnionEditOptions = {}): Edit {
    const { table: setsTable = 'sets', ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'sets.union'), 'sets.union', ['direct'], 'it merges another set into the named set', true),
        'sets.union', COMMIT_GESTURES, 'it expects a commit payload naming { with } (or withIndex)'
    );
    const merge = makeEdit({
        ...rest,
        type: 'sets.union',
        gesture: 'commit',
        pick: 'direct',
        describeParameters: (ctx: any) => {
            const found = setKeysFor(ctx, setsTable, ctx.index);
            return found
                ? [{ name: 'with', channel: null, field: found.specM.set, type: 'categorical', domain: found.keys, required: true }]
                : [];
        },
        apply: (ctx: EditContext) => {
            const c = ctx as any;
            const specM = membershipNamed(c, 'sets.union', setsTable);
            if (!specM || ctx.index == null) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            if (ctx.index < 0 || ctx.index >= nodeRows.length) return undefined;
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const otherKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.with;
            const otherIdx = resolveNodeIndex(nodeRows, specM, otherKeyArg, payload.withIndex);
            if (otherIdx < 0 || otherIdx === ctx.index) {
                if (otherIdx < 0 && !ctx.preview) {
                    warn(
                        'invalid-value', `sets.union:with:${String(otherKeyArg ?? payload.withIndex)}`,
                        'edit.sets.union() needs another set via { with } (key) or { withIndex }, ' +
                        `got ${JSON.stringify(val !== undefined ? val : { with: payload.with, withIndex: payload.withIndex })}. Nothing was merged.`
                    );
                }
                return undefined;
            }

            const keepKey = nodeRows[ctx.index][specM.key];
            const dropKey = nodeRows[otherIdx][specM.key];
            if (keepKey == null || dropKey == null) return undefined;

            const memRows = (c.tables || {})[specM.table] || [];
            const seen: Set<string> = new Set();
            const nextMem: any[] = [];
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
            const nextNodes = nodeRows.filter((_: any, i: number) => i !== otherIdx);
            // A moved member that a set inside this one holds is in it already.
            const kept = new Set(memRows);
            const graph = setsOf(c.schemaSpec, { ...c.tables, [specM.nodes]: nextNodes, [specM.table]: nextMem }, specM.table);
            const told = nextMem.filter((r) => {
                if (kept.has(r)) return true;
                const s = graph.indexOf(r[specM.set]);
                return !graph.setsOf(graph.indexOf(r[specM.member])).some((k) => k !== s && graph.ancestorsOf(k).includes(s));
            });
            const { [specM.nodes]: relinked, ...others } = repointed(c, specM, nextNodes, dropKey, keepKey);
            return { rows: relinked || nextNodes, tables: { [specM.table]: told, ...others } };
        },
    });
    // What sat inside the merged set moves to this one, so nothing goes with it.
    return { ...merge, children: 'keep' };
}

/**
 * A new set node that holds `picked`, as an edit's result: the node, placed at the
 * middle of its members unless `values` say where, and a membership row for each.
 */
function mintSet(
    ctx: { pointer?: unknown },
    c: { schemaSpec: SchemaSpec, tables: Record<string, Datum[]> },
    specM: SetsSpec, picked: number[], values: Record<string, unknown>,
) {
    const nodeRows = c.tables[specM.nodes] || [];
    // Seed the new set node near the centroid of its members (in data coords if x/y exist).
    const seed = { ...values };
    const nodeSchema = fieldsOf(c.schemaSpec, specM.nodes);
    for (const coord of ['x', 'y']) {
        if (seed[coord] === undefined && nodeSchema[coord] && nodeSchema[coord].type === 'quantitative') {
            const vals = picked.map((idx) => nodeRows[idx] && nodeRows[idx][coord]).filter((v) => typeof v === 'number');
            if (vals.length) seed[coord] = vals.reduce((a, b) => a + b, 0) / vals.length;
        }
    }
    const newNode = mintDatum({
        data: nodeRows, schema: nodeSchema, channels: [], pointer: ctx.pointer,
    } as any, { seed: Object.keys(seed).length ? seed : { [specM.key]: undefined }, label: 'Set' });
    if (!newNode || newNode[specM.key] == null) return undefined;

    const newKey = newNode[specM.key];
    const memRows = c.tables[specM.table] || [];
    const memSchema = fieldsOf(c.schemaSpec, specM.table);
    const addedMem = [];
    for (const mIdx of picked) {
        const mKey = nodeRows[mIdx] && nodeRows[mIdx][specM.key];
        if (mKey == null) continue;
        const row = mintDatum({
            data: memRows, schema: memSchema, channels: [], pointer: ctx.pointer,
        } as any, { seed: { [specM.set]: newKey, [specM.member]: mKey } });
        if (row) addedMem.push(row);
    }
    if (!addedMem.length) return undefined;
    return {
        rows: [...nodeRows, newNode],
        tables: { [specM.table]: [...memRows, ...addedMem] },
    };
}

/**
 * The factory behind `intersect` and `difference`: mint a set node that holds the
 * items of this one that `take` keeps, told whether the other set holds each. A set
 * inside this one goes in whole when every item in it is kept. No members, no set.
 */
function makeSetsExtract(
    type: 'sets.intersect' | 'sets.difference',
    why: string,
    take: (shared: boolean) => boolean,
    options: SetsIntersectEditOptions,
): Edit {
    const { defaults = {}, table: setsTable = 'sets', ...rest } = acceptGesture(
        acceptPick(editOptions(options, type), type, ['direct'], why, true),
        type, COMMIT_GESTURES, 'it expects a commit payload naming { with } (or withIndex)'
    );
    return makeEdit({
        ...rest,
        type,
        gesture: 'commit',
        pick: 'direct',
        describeParameters: (ctx: any) => {
            const found = setKeysFor(ctx, setsTable, ctx.index);
            return found
                ? [{ name: 'with', channel: null, field: found.specM.set, type: 'categorical', domain: found.keys, required: true }]
                : [];
        },
        apply: (ctx: EditContext) => {
            const c = ctx as any;
            const specM = membershipNamed(c, type, setsTable);
            if (!specM || ctx.index == null) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            if (ctx.index < 0 || ctx.index >= nodeRows.length) return undefined;
            const ev = ctx.event || {};
            const val = ctx.value;
            const payload = val && typeof val === 'object' ? val : ev;
            const otherKeyArg = typeof val === 'string' || typeof val === 'number' ? val : payload.with;
            const otherIdx = resolveNodeIndex(nodeRows, specM, otherKeyArg, payload.withIndex);
            if (otherIdx < 0 || otherIdx === ctx.index) {
                if (otherIdx < 0 && !ctx.preview) {
                    warn(
                        'invalid-value', `${type}:with:${String(otherKeyArg ?? payload.withIndex)}`,
                        `edit.${type}() needs another set via { with } (key) or { withIndex }, ` +
                        `got ${JSON.stringify(val !== undefined ? val : { with: payload.with, withIndex: payload.withIndex })}. Nothing was extracted.`
                    );
                }
                return undefined;
            }

            const graph = setsOf(c.schemaSpec, c.tables, specM.table);
            // Compared by what they hold through the sets inside them, or a set and one
            // inside it would seem to share nothing.
            const theirs = new Set(graph.itemsOf(otherIdx));
            if (!graph.itemsOf(ctx.index).some((i) => theirs.has(i))) return undefined;
            const keeps = (i: number) => (graph.hasMembers(i) ? graph.itemsOf(i) : [i]).every((d) => take(theirs.has(d)));
            const picked = graph.outermost(graph.descendantsOf(ctx.index).filter((i) => i !== otherIdx && keeps(i)));
            if (!picked.length) return undefined;

            return mintSet(ctx, c, specM, picked, { ...defaults, ...(payload.defaults || {}) });
        },
    });
}

/**
 * intersect — extract the members shared by this set and another set into a
 * newly minted set node (with memberships) in one commit. Returns no-op if the
 * two sets share no members.
 *
 * Event payload: `{ with: otherSetKey | undefined, withIndex?: number, defaults?: Record<string, any> }`
 */
export function intersect(options: SetsIntersectEditOptions = {}): Edit {
    return makeSetsExtract('sets.intersect', 'it extracts the intersection of two sets',
        (shared) => shared, options);
}

/**
 * difference — extract the members of this set that are not in another set into
 * a newly minted set node, in one commit. Both sets stay as they are. Returns
 * no-op if the two share no members (nothing to leave out) or the other set
 * holds them all.
 *
 * Event payload: as `intersect`.
 */
export function difference(options: SetsDifferenceEditOptions = {}): Edit {
    return makeSetsExtract('sets.difference', 'it extracts what one set holds and another does not',
        (shared) => !shared, options);
}

/**
 * group — put the named node(s) in a newly minted set node, in one commit. Each
 * keeps the sets it is in. A node inside another named one goes in with it.
 *
 * Event payload: `{ members?: number[], defaults?: Record<string, any> }`; without
 * `members`, the node the edit runs on.
 */
export function group(options: SetsGroupEditOptions = {}): Edit {
    const { defaults = {}, table: setsTable = 'sets', ...rest } = acceptGesture(
        acceptPick(editOptions(options, 'sets.group'), 'sets.group', ['direct'], 'it puts the named node(s) in a new set', true),
        'sets.group', COMMIT_GESTURES, 'it expects a commit payload naming { members }'
    );
    return makeEdit({
        ...rest,
        type: 'sets.group',
        gesture: 'commit',
        pick: 'direct',
        apply: (ctx: EditContext) => {
            const c = ctx as any;
            const specM = membershipNamed(c, 'sets.group', setsTable);
            if (!specM) return undefined;
            const nodeRows = (c.tables || {})[specM.nodes] || [];
            const payload = ctx.value && typeof ctx.value === 'object' ? ctx.value : (ctx.event || {});
            const named: unknown[] = Array.isArray(payload.members) && payload.members.length
                ? payload.members
                : (ctx.index != null ? [ctx.index] : []);
            const members = [...new Set(named)].filter((i): i is number =>
                typeof i === 'number' && !!nodeRows[i] && nodeRows[i][specM.key] != null);
            if (members.length < named.length && !ctx.preview) {
                warn(
                    'invalid-value', `sets.group:members:${JSON.stringify(named)}`,
                    `edit.sets.group() takes { members } as row indices of "${specM.nodes}", each once, got ${JSON.stringify(named)}. Leaving out the others.`
                );
            }
            if (!members.length) return undefined;
            const graph = setsOf(c.schemaSpec, c.tables, specM.table);
            return mintSet(ctx, c, specM, graph.outermost(members), { ...defaults, ...(payload.defaults || {}) });
        },
    });
}
