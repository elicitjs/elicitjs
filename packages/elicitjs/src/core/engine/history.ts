import type { Actor, ChangeSource, Datum, SchemaSpec } from '../../types.ts';
import type { ChartHook, DataState } from '../dataset.ts';

/**
 * Undo history as snapshots, one per gesture (dragstart to dragend; a click or
 * typed commit is its own). The first commit in a gesture records the state
 * before it. Snapshots also carry the schema, which axis edits change, each
 * attached chart's own state (its size, which an axis grow changes), and which
 * chart's pixels a hierarchy was settled in (so a restore is not re-settled).
 *
 * The open transaction has an owner: the chart whose gesture opened it, or none
 * for a dataset method. A chart closes only its own, and a commit by another
 * owner records a new step, so events in one chart never merge into or split
 * another chart's gesture.
 *
 * `transaction()` overrides all of that until its closer runs: one entry for
 * everything committed meanwhile. Undo, redo and a reseed close it.
 */

const MAX_HISTORY = 100;

export function createHistory(
    state: DataState,
    deps: {
  schemaSpec: SchemaSpec,
  charts: ChartHook[],
  layout: { owner: ChartHook | null },
  isContextRow: (name: string, d: Datum) => boolean,
  snapshotTouched?: () => any,
  restoreTouched?: (snap: any) => void,
  notifyChange: (info?: { actor?: Actor, source?: ChangeSource }) => void,
  update: () => void,
},
) {
    const { schemaSpec, charts } = deps;
    let past: any[] = [];
    let future: any[] = [];
    let txn: { owner: any, recorded: boolean } | null = null;
    let wheelTimer: any = null;
    // A caller-held transaction (`dataset.transaction()`): every commit until it
    // closes is one undo entry, whoever makes it. `hold` names the open one.
    let hold: { recorded: boolean, actor?: Actor } | null = null;

    // Snapshot every table's schema, plus context membership as row indices
    // (the clone has new row objects, and the context set is keyed by identity).
    const snapshot = (actor: Actor = 'person') => {
        const schemas: Record<string, any> = {};
        for (const name of Object.keys(schemaSpec.tables)) schemas[name] = structuredClone(schemaSpec.tables[name].fields);
        const context: Record<string, number[]> = {};
        for (const name of Object.keys(state.contextRows)) {
            context[name] = [];
            (state.tables[name] || []).forEach((d, i) => { if (deps.isContextRow(name, d)) context[name].push(i); });
        }
        return {
            tables: structuredClone(state.tables), schemas, context,
            touched: deps.snapshotTouched ? deps.snapshotTouched() : null,
            actor,
            charts: new WeakMap(charts.map((c) => [c, c.snapshot()])), owner: deps.layout.owner,
        };
    };

    const restoreSnapshot = (snap: any) => {
        // Undo and redo pop this private snapshot. Its rows can become live
        // directly because no entry in either stack still owns them.
        state.tables = snap.tables;
        for (const [name, idx] of Object.entries(snap.context)) {
            const set: WeakSet<object> = new WeakSet();
            for (const i of (idx as number[])) if (state.tables[name] && state.tables[name][i]) set.add(state.tables[name][i]);
            state.contextRows[name] = set;
        }
        // Replace each schema's contents in place; closures hold the field maps.
        for (const [name, fields] of Object.entries(snap.schemas)) {
            const live = schemaSpec.tables[name] && schemaSpec.tables[name].fields;
            if (!live) continue;
            for (const k of Object.keys(live)) delete live[k];
            Object.assign(live, fields);
        }
        if (deps.restoreTouched && snap.touched !== undefined) deps.restoreTouched(snap.touched);
        // A chart attached after the snapshot has no entry; it restores nothing.
        for (const c of charts) c.restore(snap.charts.get(c));
        deps.layout.owner = snap.owner;
    };

    // Open a transaction for `owner`. The snapshot is taken lazily by
    // recordHistory, so a gesture that never commits clones nothing.
    const beginTxn = (owner: any) => { txn = { owner, recorded: false }; };
    // Close `owner`'s transaction; with no owner (a dataset method), whichever is open.
    const endTxn = (owner?: any) => {
        if (hold) return;
        if (owner === undefined || (txn && txn.owner === owner)) txn = null;
    };

    // Called by every commit path before it mutates state. The first commit in
    // `owner`'s transaction snapshots the state and drops the redo stack.
    const recordHistory = (owner?: any, actor?: Actor) => {
        const who = actor || (hold && hold.actor) || 'person';
        if (hold) {
            if (hold.recorded) return;
            hold.recorded = true;
        } else if (txn && txn.owner === owner && txn.recorded) return;
        past.push(snapshot(who));
        if (past.length > MAX_HISTORY) past.shift();
        future = [];
        txn = { owner, recorded: true };
    };

    // Decide which transaction an incoming event belongs to. A dragstart always
    // opens a fresh one, so a lost dragend can't leak into the next gesture.
    /** @param type the event's type @param owner the chart it reached */
    const gestureTxn = (type: string, owner: any) => {
        if (hold) return;
        // A wheel burst is one transaction, closed by a timer once the wheel goes quiet.
        if (type === 'wheel') {
            if (!txn || txn.owner !== owner || wheelTimer == null) beginTxn(owner);
            if (wheelTimer != null) clearTimeout(wheelTimer);
            wheelTimer = setTimeout(() => { wheelTimer = null; endTxn(owner); }, 350);
        } else if (type === 'dragstart') beginTxn(owner);
        else if (!txn) beginTxn(owner);
    };

    // Hold one transaction open across any number of commits. Returns its closer.
    const transaction = (actor?: Actor) => {
        if (hold) return () => {};
        const mine = { recorded: false, actor };
        hold = mine;
        txn = null;
        return () => { if (hold === mine) { hold = null; txn = null; } };
    };

    // Clear history on a reseed (setData).
    const reset = () => {
        past = [];
        future = [];
        hold = null;
        endTxn();
    };

    // A chart detached: no snapshot may restore it as the layout owner (or keep it alive).
    const forget = (hook: any) => {
        for (const snap of [...past, ...future]) if (snap.owner === hook) snap.owner = null;
    };

    // Undo / redo one gesture. Both return whether they moved and fire `change`.
    const canUndo = () => past.length > 0;
    const canRedo = () => future.length > 0;
    const undo = () => {
        if (!past.length) return false;
        const target = past.pop() as any;
        future.push(snapshot(target.actor || 'person'));
        restoreSnapshot(target);
        hold = null;
        endTxn();
        deps.notifyChange({ actor: target.actor || 'person', source: 'undo' });
        deps.update();
        return true;
    };
    const redo = () => {
        if (!future.length) return false;
        const target = future.pop() as any;
        past.push(snapshot(target.actor || 'person'));
        restoreSnapshot(target);
        hold = null;
        endTxn();
        deps.notifyChange({ actor: target.actor || 'person', source: 'redo' });
        deps.update();
        return true;
    };

    const holding = () => hold != null;
    const activeActor = (): Actor | undefined => (hold ? hold.actor : undefined);

    return { endTxn, recordHistory, gestureTxn, transaction, holding, activeActor, reset, forget, canUndo, canRedo, undo, redo };
}
