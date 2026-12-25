import { addressedEdit, resolveChannels } from '../../edit/route.ts';
import { sameRows, isMultiTableResult } from '../../edit/shared.ts';
import { editSessionOf } from '../../edit/drivers/index.ts';
import { inferMeasureOfDomain, fieldsOf } from '../schema.ts';
import { axisOf } from '../encoding.ts';
import { treeOf, nestingOf, keptChildren } from '../hierarchy.ts';
import { setsOf, membershipOf } from '../sets.ts';
import { fitChannelsOf } from '../fit.ts';
import { containerAt, nestedRows } from '../../edit/hierarchy.ts';
import { containersAt, setMembershipRows } from '../../edit/sets.ts';
import { warn } from '../dev.ts';
import type {
    Actor, Constraint, Datum, DomainEditResult, Edit, EditResult, FeatureNode, GestureEvent,
    NodeBoxRule, ProjectionContext, ScaleMap, SchemaSpec, Session,
} from '../../types.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

/**
 * Runs an edit from gesture to commit. `editContext` builds apply()'s ctx,
 * `computeEdit` runs apply and the data invariants, `runEdit` / `commitDomainEdit`
 * commit, `previewEdit` parks the proposal as a ghost, and `reachableKeys` /
 * `portAvailable` / `stepFires` are trial commits.
 */
export function createCompute(
    chart: ChartState,
    deps: {
  schemaSpec: SchemaSpec,
  seedSchemaSpec: SchemaSpec,
  ui: Interaction,
  featureNodes: Record<string, any[]>,
  hierarchyNodes: string | null,
  setsNodes?: string | null,
  layoutTables: string[],
  layoutTableFor: (table: string) => string | null,
  boxHosts: any[],
  fitAxesAt: (table: string, row: Datum, i: number, rows: Datum[]) => { x: boolean, y: boolean },
  markContainsGate: ((nestRows: Datum[], nodeRows: Datum[]) => boolean) | null,
  contained: boolean,
  setsContained?: boolean,
  tableOf: (feature: Feature) => any[],
  targetTableOf: (feature: Feature, edit: Edit) => string,
  isLockedIn: (name: string, actor?: Actor) => ((d: Datum, i: number) => boolean) | null,
  checkRows: (table: string, rows: Datum[], context?: any, extra?: Constraint[]) => any[] | null,
  checkCommit?: (proposedTables: Record<string, Datum[]>, options?: { actor?: Actor; preview?: boolean; warnOnReject?: boolean; keyRenames?: Array<{ table: string; from: unknown; to: unknown }>; afterCascade?: (table: string, rows: Datum[], draft: Record<string, Datum[]>) => boolean }) => Record<string, Datum[]> | null,
  activeActor?: () => Actor | undefined,
  nodeBoxRule: () => NodeBoxRule | null,
  nodeBoxFor?: (table: string) => NodeBoxRule | null,
  nodePortsRule: ((row: Datum, i: number, rows: Datum[]) => Record<string, string> | null) | null,
  nodePortsFor?: (table: string) => ((row: Datum, i: number, rows: Datum[]) => Record<string, string> | null) | null,
  containsRule: ((row: Datum, i: number, rows: Datum[]) => boolean) | null,
  setsContainsRule?: ((row: Datum, i: number, rows: Datum[]) => boolean) | null,
  channelsDrawing: (name: string) => Record<string, any> | null,
  settleNodes: (before?: Datum[] | null, frozen?: Set<number> | null, dodge?: any, table?: string | null) => void,
  settledNodes: (from: Record<string, any[]>, before: Datum[] | null, frozen: Set<number> | null, dodge?: any, table?: string | null) => any[],
  heldStill: () => Set<number> | null,
  activeEdits: (feature: Feature) => Edit[],
  fold?: ReturnType<typeof import('./fold.ts').createFold>,
  selectionPrimary: () => number | null,
  selectionList?: (table?: string) => number[],
  commitSelectionEdit: (sel: any, table?: string) => boolean,
  recordHistory: () => void,
  notifyChange: () => void,
  applyResize: (size: { width?: number, height?: number }) => void,
},
) {
    const {
        schemaSpec, seedSchemaSpec, ui, featureNodes, hierarchyNodes, setsNodes = null, layoutTableFor, boxHosts,
        fitAxesAt, markContainsGate, contained, setsContained = false,
        tableOf, targetTableOf, isLockedIn, checkRows, checkCommit = (t) => t, activeActor = () => undefined,
        nodeBoxRule, nodeBoxFor, nodePortsRule, nodePortsFor, containsRule, setsContainsRule = null, channelsDrawing,
        settleNodes, settledNodes, heldStill, activeEdits, fold,
        selectionPrimary, selectionList, commitSelectionEdit, recordHistory, notifyChange,
    } = deps;
    const applyResize = deps.applyResize;
    // The tree table whose rows say which node is inside which.
    const nesting = hierarchyNodes ? nestingOf(schemaSpec) : null;
    const nestingTable = nesting ? nesting.table : null;
    const setsSpec = setsNodes ? membershipOf(schemaSpec) : null;
    const setsTable = setsSpec ? setsSpec.table : null;
    /** A box with every part a number. */
    const finiteBox = (b: any) => !!b && [b.cx, b.cy, b.hw, b.hh].every(Number.isFinite);
    /** The node box rule as the fold draws it. */
    const foldedBoxes = (rule: NodeBoxRule | null) => (fold ? fold.boxRule(rule) : rule);

    // The scales an edit on this node inverts through: the global map overlaid with
    // the node's composite frame scales, or null when there is no frame.
    /**
     * @param node the node a direct-pick gesture landed on, if any
     * @param index the datum, for a gesture that carries no node
     */
    const frameScalesFor = (feature: Feature, node: FeatureNode | null | undefined, index?: number | null): ScaleMap | null => {
        let framed = node && node.frame ? node : null;
        if (!framed && index != null && feature) {
            framed = (featureNodes[feature.id] || []).find(
                (n: FeatureNode) => n && n.index === index && n.frame
            ) || null;
        }
        return framed ? { ...chart.scales, ...framed.frame } : null;
    };

    // Builds the ctx an edit's apply() sees. `index` is the touched datum (null
    // for create).
    /**
     * @param preview true for a ghost; an edit may propose a half-made
     *   row (a link with no target) that it must never commit.
     * @param sessionOverride a session to use instead of the feature's own,
     *   for a trial commit.
     * @param nodeGeo shared nodeGeometry cache within a probe
     */
    const editContext = (
        feature: Feature,
        edit: Edit,
        event: GestureEvent,
        index: number | null,
        preview: boolean = false,
        sessionOverride: any = undefined,
        nodeGeo: Map<any, any> | null = null,
    ): { ctx: any, targetTable: string, currentData: Datum[], resolved: any[], derivedOnly: boolean } => {
        // The touched table and the written table differ for a cross-table edit
        // (`connect` sits on a node mark but writes a link row).
        const sourceRows = tableOf(feature);
        const targetTable = targetTableOf(feature, edit);
        const currentData = chart.tables[targetTable] || [];
        const markChannels = feature.channels || {};
        // Invert through the scales that drew the grabbed node (composite frames).
        // A pointer drag reads the scales from its press: an axis drawn from the
        // rows moves as the row does, and would feed back into the value. A domain
        // edit (pan) reads the live ones.
        const held = ui.strokeScales && edit.target !== 'domain' && !event.editName && !event.nudge
            && (event.type === 'drag' || event.type === 'dragend');
        const editScales = frameScalesFor(feature, event.node, index) || (held ? ui.strokeScales! : chart.scales);
        let resolved = resolveChannels(edit.channels, markChannels, editScales, feature);
        let derivedOnly = false;
        // A container's fitted size is derived from its contents, so drop those
        // channels on a row with children. Its position stays editable.
        if (hierarchyNodes && feature.table === hierarchyNodes && index != null && resolved.length
            && treeOf(schemaSpec, chart.tables).hasChildren(index)) {
            const fitAxes = fitAxesAt(hierarchyNodes, sourceRows[index], index, sourceRows);
            // The size is the mark's that draws the container's box: a title, a fold
            // button or a port on it binds none.
            const own = feature.foldHost || feature.portHost || feature;
            const host = [own, ...boxHosts].find((h) => h && !h.labelBox && typeof h.nodeBox === 'function'
                && finiteBox(h.nodeBox(sourceRows[index], index, sourceRows, chart.scales, chart.innerWidth, chart.innerHeight)));
            const derived = host
                ? fitChannelsOf(host.channels || {}, fitAxes).filter((ch) => axisOf(ch) !== 'x' && axisOf(ch) !== 'y')
                : [];
            const free = resolved.filter((ch) => !derived.includes(ch.name));
            derivedOnly = !free.length;
            resolved = free;
        }
        const ctx = {
            // The rows of the written table.
            data: currentData,
            // The touched row, from the mark's own table.
            datum: index != null ? sourceRows[index] : undefined,
            index,
            // Every table, read-only, for cross-table edits.
            tables: chart.tables,
            table: targetTable,
            pointer: { x: event.x, y: event.y },
            node: event.node || null,
            event: event.rawEvent,
            // Wheel travel in pixels.
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            // A non-pixel payload (the text mark's typed string).
            value: event.value,
            channels: resolved,
            scales: editScales,
            markChannels,
            // Null on cartesian charts.
            projection: ((chart.scales as any).projection || null) as ProjectionContext | null,
            // Plot size in px.
            width: chart.innerWidth,
            height: chart.innerHeight,
            // Effective margins (author + legend bands), for grow-mode axis edits.
            margins: chart.effectiveMargins,
            // The written table's schema (mint defaults, field domains).
            schema: fieldsOf(schemaSpec, targetTable),
            // The written table's schema as declared, before any domain edit.
            seedSchema: fieldsOf(seedSchemaSpec, targetTable),
            schemaSpec,
            seedSchemaSpec,
            // Read-only rows of the written table (spec.lock).
            locked: isLockedIn(targetTable),
            xKey: feature.xKey || 'x',
            yKey: feature.yKey || 'y',
            // Series field and scene nodes, to resolve which line a plane gesture means.
            seriesKey: feature.seriesKey || null,
            marks: featureNodes[feature.id] || [],
            // The line's ordering knob and the per-feature driver session.
            connect: feature.connect || null,
            session: sessionOverride !== undefined
                ? sessionOverride
                : editSessionOf(ui, feature.id, edit),
            // A folded node is aimed at by its folded box; a row inside one has none.
            nodeBox: foldedBoxes(nodeBoxRule()),
            nodeBoxFor: (t: string) => {
                const rule = nodeBoxFor ? nodeBoxFor(t) : nodeBoxRule();
                return t === hierarchyNodes ? foldedBoxes(rule) : rule;
            },
            nodePorts: nodePortsRule,
            nodePortsFor: (t: string) => (nodePortsFor ? nodePortsFor(t) : nodePortsRule),
            // Which node rows may hold others (hierarchy and sets).
            contains: containsRule,
            setsContains: setsContainsRule,
            // Channels of the mark drawing the written table, when it is another table.
            targetChannels: targetTable !== feature.table ? channelsDrawing(targetTable) : null,
            // The primary selected index, and every selected index in the written table.
            selection: selectionPrimary(),
            selected: selectionList ? selectionList(targetTable) : [],
            // True when external control (`chart.control`) explicitly named this edit.
            addressed: addressed(edit, event),
            // Active direct grab snapshot (start pointer, start rows, selection at press).
            grab: ui.grab || null,
            // The edit itself, so `when` can read its options.
            edit,
            preview,
            // Shared nodeGeometry cache within a synchronous probe/pass.
            ...(nodeGeo ? { _nodeGeo: nodeGeo } : {}),
        };
        return { ctx, targetTable, currentData, resolved, derivedOnly };
    };

    // Did external control name this edit (`event.editName`)? `when` arbitrates
    // between pointer gestures, so a named edit is not asked.
    const addressed = (edit: Edit, event: GestureEvent) => !!event && addressedEdit(edit, event.editName);

    // Does this edit's structural `accepts` and author `when` accept the gesture?
    // Asked before a plane gesture reaches the drivers, so a declined edit never consumes it.
    const arbitrates = (feature: Feature, edit: Edit, event: GestureEvent): boolean => {
        if ((!edit.accepts && !edit.when) || addressed(edit, event)) return true;
        // A gesture on a mark is asked about that mark's row.
        const index = event && event.node && event.node.index != null ? event.node.index : null;
        const { ctx } = editContext(feature, edit, event, index);
        if (edit.accepts && !edit.accepts(ctx)) return false;
        return !edit.when || !!edit.when(ctx);
    };

    const computeEdit = (
        feature: Feature,
        edit: Edit,
        event: any,
        index: number | null,
        preview: boolean = false,
        sessionOverride: any = undefined,
        nodeGeo: Map<any, any> | null = null,
    ): EditResult | null => {
        const { ctx, targetTable, currentData, resolved, derivedOnly } = editContext(feature, edit, event, index, preview, sessionOverride, nodeGeo);
        // Every column this edit writes is derived from the row's contents.
        if (derivedOnly) return null;
        const markChannels = ctx.markChannels;
        // Structural precondition + author arbitration. A stroke asked once, at its press (`event.latched`).
        if (!addressed(edit, event) && !(event && event.latched)) {
            if (edit.accepts && !edit.accepts(ctx)) return null;
            if (edit.when && !edit.when(ctx)) return null;
        }

        const result = edit.apply(ctx);
        if (result === undefined) return null;

        // The touched datum in the proposed rows, read from the declared cardinality.
        const activeIndexOf = (rows: Datum[]): number | null => (edit.cardinality === 'append' ? rows.length - 1
            : edit.cardinality === 'delete' ? null
                : (index as number | null));

        // Runs a table's invariants (engine/tables.ts `checkRows`), with
        // `edit.constrain` on the written table only.
        /**
         * @param forTable the table these rows belong to (default: the
         *   written table)
         * @returns the repaired rows, or null if rejected
         */
        const runInvariants = (
            rows: Datum[],
            forTable: string = targetTable,
            tablesOverlay: Record<string, any[]> | undefined = undefined,
        ): any[] | null => {
            const own = forTable === targetTable;
            const checked = checkRows(forTable, rows, {
                activeIndex: own ? activeIndexOf(rows) : null,
                field: own && resolved[0] ? resolved[0].field : undefined,
                // Every column the edit writes; `field` is the first of them.
                fields: own && resolved.length ? resolved.map((c) => c.field) : undefined,
                scales: chart.scales, markChannels,
                children: own ? edit.children : undefined,
                preview: ctx.preview,
                tables: tablesOverlay,
                actor: activeActor() || 'person',
            }, own ? edit.constrain : []);
            if (!checked) return null;
            if (markContainsGate && forTable === nestingTable
                && !markContainsGate(checked, chart.tables[(hierarchyNodes as string)] || [])) {
                return null;
            }
            return checked;
        };

        const afterCascade = markContainsGate
            ? (t: string, rows: Datum[], draft: Record<string, Datum[]>) =>
                t !== nestingTable || markContainsGate(rows, draft[hierarchyNodes as string] || [])
            : undefined;
        const commitOptions = {
            actor: activeActor() || 'person',
            preview: ctx.preview,
            warnOnReject: !ctx.preview,
            afterCascade,
        };

        // A domain edit returns { domains, data?, tables?, resize? }. The domains
        // skip the invariants; any coupled row data still runs them and cascades refs.
        if (edit.target === 'domain') {
            if (!(result && typeof result === 'object' && result.domains)) return null;
            const out: any = { ...result };
            const proposedTables: Record<string, Datum[]> = {};
            if (Array.isArray(result.data)) {
                const checked = runInvariants(result.data);
                if (!checked) return null;
                out.data = checked;
                proposedTables[targetTable] = checked;
            }
            // Rows in other tables run their own table's invariants. One rejection
            // rejects the whole edit, so a rename never half-applies.
            if (result.tables) {
                const others: any = {};
                for (const [name, w] of Object.entries(result.tables as any)) {
                    const t = w as any;
                    if (!Array.isArray(t.data)) { others[name] = t; continue; }
                    const checked = runInvariants(t.data, name);
                    if (!checked) return null;
                    others[name] = { ...t, data: checked };
                    proposedTables[name] = checked;
                }
                out.tables = others;
            }
            if (Object.keys(proposedTables).length) {
                const committed = checkCommit(proposedTables, commitOptions);
                if (!committed) return null;
                for (const [name, cRows] of Object.entries(committed)) {
                    if (name === targetTable) out.data = cRows;
                    else {
                        out.tables = out.tables || {};
                        out.tables[name] = { ...(out.tables[name] || {}), data: cRows };
                    }
                }
            }
            return { kind: 'domain', result: out };
        }

        // A selection edit returns a selection descriptor; it skips the invariants and undo.
        if (edit.target === 'selection') {
            return (result && typeof result === 'object' && ('index' in result || Array.isArray(result.indices) || result.clear))
                ? { kind: 'selection', selection: result }
                : null;
        }

        // A composable multi-table edit (e.g. sets.union, sets.intersect, or a custom edit)
        // returns `{ rows, tables }`: every table runs its own invariants against the
        // combined overlay, so one refusal rejects the entire atomic commit.
        if (isMultiTableResult(result)) {
            const rows = runInvariants(result.rows);
            if (!rows) return null;
            const proposedTables: Record<string, Datum[]> = { [targetTable]: rows };
            const overlay = { ...chart.tables, [targetTable]: rows };
            for (const [name, otherRows] of Object.entries(result.tables)) {
                if (!Array.isArray(otherRows)) continue;
                const checked = runInvariants(otherRows, name, overlay);
                if (!checked) return null;
                proposedTables[name] = checked;
                overlay[name] = checked;
            }
            const committed = checkCommit(proposedTables, commitOptions);
            if (!committed) return null;
            const { [targetTable]: finalRows, ...otherTables } = committed;
            return { kind: 'rows', rows: finalRows, ...(Object.keys(otherTables).length ? { tables: otherTables } : {}) };
        }

        // A whole-dataset edit (create appends, remove filters) returns an array; a
        // mark edit returns the new datum, spliced in at `index`. With no row to
        // take it, a datum writes nothing.
        if (!Array.isArray(result) && index == null) return null;
        const newData = Array.isArray(result)
            ? result
            : currentData.map((d, i) => (i === index ? result : d));

        const rows = runInvariants(newData);
        if (!rows) return null;
        const proposedTables: Record<string, Datum[]> = { [targetTable]: rows };
        // A removal that keeps the nodes inside moves them up in the tree table, in
        // this step and under that table's rules: if they refuse, nothing is removed.
        const lifted = edit.children === 'keep' ? keptChildren(schemaSpec, chart.tables, targetTable, rows) : null;
        if (lifted) {
            const tree = runInvariants(lifted.rows, lifted.table);
            if (!tree) return null;
            proposedTables[lifted.table] = tree;
        }
        const committed = checkCommit(proposedTables, commitOptions);
        if (!committed) return null;
        const { [targetTable]: finalRows, ...otherTables } = committed;
        return Object.keys(otherTables).length
            ? { kind: 'rows', rows: finalRows, tables: otherTables }
            : { kind: 'rows', rows: finalRows };
    };

    /**
     * A node row an edit just appended at a point inside set container(s): joins
     * the innermost enclosing sets under the sets table's invariants.
     */
    const joinedSets = (edit: Edit, event: GestureEvent, table: string, rows: Datum[]): any[] | null => {
        if (!setsContained || !setsSpec || table !== setsNodes || edit.cardinality !== 'append') return null;
        if (!event || typeof event.x !== 'number' || typeof event.y !== 'number') return null;
        const nodeBox = foldedBoxes(nodeBoxRule());
        const memberIdx = rows.length - 1;
        const memberId = rows[memberIdx] ? rows[memberIdx][setsSpec.key] : null;
        if (!nodeBox || memberId === undefined || memberId === null) return null;
        const point = { x: event.x, y: event.y };
        const under = containersAt(point, rows, nodeBox, setsContainsRule, new Set([memberIdx]));
        if (!under.length) return null;
        const inner = setsOf(schemaSpec, { ...chart.tables, [table]: rows }, setsSpec.table).innermost(under);
        const setKeys = inner.map((i) => rows[i] && rows[i][setsSpec.key]).filter((k) => k != null);
        if (!setKeys.length) return null;
        const next = setMembershipRows({
            data: chart.tables[setsSpec.table] || [],
            schema: fieldsOf(schemaSpec, setsSpec.table),
            channels: [],
            pointer: point,
        }, setsSpec, memberId, setKeys);
        if (!next) return null;
        return checkRows(setsSpec.table, next, { tables: { ...chart.tables, [table]: rows } });
    };

    // A node row an edit just appended, at a point inside a container: the nesting
    // rows that put it in that container, as `nest` would drop it there (the same
    // landing, the nesting table's rules). Null when the chart draws no containers,
    // the point is over none, or those rules refuse it: the row stays loose.
    /**
     * @param table the table the edit wrote
     * @param rows its rows, the new one last
     */
    const joinedNesting = (edit: Edit, event: GestureEvent, table: string, rows: Datum[]): any[] | null => {
        if (!contained || !nesting || table !== hierarchyNodes || edit.cardinality !== 'append') return null;
        if (!event || typeof event.x !== 'number' || typeof event.y !== 'number') return null;
        const nodeBox = foldedBoxes(nodeBoxRule());
        const child = rows.length - 1;
        const childId = rows[child] ? rows[child][nesting.key] : null;
        if (!nodeBox || childId === undefined || childId === null) return null;
        const point = { x: event.x, y: event.y };
        const into = containerAt(point, rows, nodeBox, treeOf(schemaSpec, chart.tables), containsRule, new Set([child]));
        if (into === null) return null;
        const next = nestedRows({
            data: chart.tables[nesting.table] || [], schema: fieldsOf(schemaSpec, nesting.table), channels: [], pointer: point,
        }, nesting, childId, rows[into][nesting.key]);
        if (!next) return null;
        const checked = checkRows(nesting.table, next, { activeIndex: next.length - 1 });
        if (!checked || (markContainsGate && !markContainsGate(checked, rows))) return null;
        return checked;
    };

    // Commits an edit's proposal and notifies. Returns whether data changed.
    const runEdit = (feature: Feature, edit: Edit, event: GestureEvent, index: number | null): boolean => {
        const proposed = computeEdit(feature, edit, event, index);
        if (!proposed) return false;
        if (event.feedback) event.feedback.accepted = true;
        // The edits that changed the data, for an annotation shown `until-used` (guides.annotate).
        const used = () => {
            if (!ui.used) return;
            const set = ui.used.get(feature.id) || new Set();
            set.add(edit);
            ui.used.set(feature.id, set);
        };
        // A domain edit reshapes the schema (and maybe the dataset / chart size).
        if (proposed.kind === 'domain') {
            const changed = commitDomainEdit(proposed.result, targetTableOf(feature, edit));
            if (changed) used();
            return changed;
        }
        // A selection edit writes ui.selection, not the belief data.
        if (proposed.kind === 'selection') {
            return commitSelectionEdit(proposed.selection, targetTableOf(feature, edit));
        }
        // The table the edit writes, which may not be the one its mark draws.
        const targetTable = targetTableOf(feature, edit);
        // The rows it already holds: accepted, with nothing to undo or announce.
        // Exception: a drag-creator's release (`dragend`) still checks hierarchy
        // container landing (`joinedNesting`) even when the pointer didn't move
        // since the last drag tick.
        const appendDrop = edit.cardinality === 'append' && event && event.type === 'dragend';
        if (sameRows(proposed.rows, chart.tables[targetTable] || []) && !proposed.tables) {
            if (appendDrop) {
                const joined = joinedNesting(edit, event, targetTable, proposed.rows);
                const joinedS = joinedSets(edit, event, targetTable, proposed.rows);
                if ((joined && nestingTable) || (joinedS && setsTable)) {
                    recordHistory();
                    const settleTarget = (joined && nestingTable && (layoutTableFor(nestingTable) || hierarchyNodes))
                        || (joinedS && setsTable && (layoutTableFor(setsTable) || setsNodes))
                        || null;
                    const nodesBefore = settleTarget ? chart.tables[settleTarget] : null;
                    const tablesBefore = { ...chart.tables };
                    if (joined && nestingTable) chart.tables[nestingTable] = joined;
                    if (joinedS && setsTable) chart.tables[setsTable] = joinedS;
                    if (fold && joined) fold.openOnDrop(tablesBefore);
                    if (settleTarget) settleNodes(nodesBefore, heldStill(), { since: nodesBefore }, settleTarget);
                    ui.preview = null;
                    used();
                    notifyChange();
                    return true;
                }
            }
            ui.preview = null;
            return true;
        }
        recordHistory();
        const settleTarget = targetTable === nestingTable ? hierarchyNodes
            : (targetTable === setsTable ? setsNodes : layoutTableFor(targetTable));
        const nodesBefore = settleTarget ? chart.tables[settleTarget] : null;
        const tablesBefore = { ...chart.tables };
        chart.tables[targetTable] = proposed.rows;
        for (const [name, rows] of Object.entries(proposed.tables || {})) chart.tables[name] = rows;
        // A node row made inside a container joins it, in this same step.
        // Skip mid-drag ticks (a drag-creator like `duplicate` joins on release).
        const grew = proposed.rows.length > (tablesBefore[targetTable] || []).length;
        const joined = event && event.type !== 'drag' && (grew || appendDrop)
            ? joinedNesting(edit, event, targetTable, proposed.rows)
            : null;
        if (joined && nestingTable) chart.tables[nestingTable] = joined;
        const joinedS = event && event.type !== 'drag' && (grew || appendDrop)
            ? joinedSets(edit, event, targetTable, proposed.rows)
            : null;
        if (joinedS && setsTable) chart.tables[setsTable] = joinedS;
        // A folded node that took a new child opens (`fold: { drop: 'open' }`).
        if (fold && (targetTable === nestingTable || joined)) fold.openOnDrop(tablesBefore);
        // Settle layout geometry (carry, arrange, dodge, fit, custom).
        if (settleTarget) {
            const yields = chart.strokeRows && chart.strokeTable === settleTarget
                ? chart.strokeRows
                : (index != null && feature.table === settleTarget ? new Set([index]) : null);
            settleNodes(nodesBefore, heldStill(), {
                since: (chart.strokeTable === settleTarget && chart.strokeNodes) || nodesBefore,
                yields,
            }, settleTarget);
        }
        ui.preview = null;
        // Rows may have moved under the selection.
        commitSelectionEdit(null);
        used();
        notifyChange();
        return true;
    };

    // Commits a domain edit: writes each field's schema domain (inferring a type for
    // an undeclared field), replaces any coupled rows, resizes, and notifies.
    /**
     * @param table the table the edit writes; its schema owns the domains,
     *   and its rows are what a coupled data change replaces.
     */
    const commitDomainEdit = (result: DomainEditResult, table: string = schemaSpec.primary): boolean => {
        recordHistory();
        // One write per table: the flat `domains`/`data` are the edit's own table,
        // `result.tables` holds the others a shared scale spans.
        const writes: Record<string, { domains?: any, data?: any }> = { [table]: { domains: result.domains, data: result.data } };
        for (const [name, w] of Object.entries(result.tables || {})) {
            if (!schemaSpec.tables[name]) {
                warn(
                    'unknown-table', `domain:table:${name}`,
                    `a domain edit names table "${name}", which the schema does not declare. ` +
                    `Declared tables: ${Object.keys(schemaSpec.tables).map((n) => `"${n}"`).join(', ')}.`
                );
                continue;
            }
            const prior = writes[name];
            writes[name] = prior
                ? { domains: { ...prior.domains, ...w.domains }, data: w.data ?? prior.data }
                : w;
        }

        let touchedRows = false;
        for (const [name, w] of Object.entries(writes)) {
            const fields = fieldsOf(schemaSpec, name);
            for (const [field, domain] of Object.entries<any>(w.domains || {})) {
                const prev = fields[field];
                fields[field] = { ...(prev || { type: inferMeasureOfDomain(domain) }), domain };
            }
            if (Array.isArray(w.data)) { chart.tables[name] = w.data; touchedRows = true; }
        }
        if (result.resize) applyResize(result.resize);
        ui.preview = null;
        // A category removal deletes rows, which moves the ones after them.
        if (touchedRows) commitSelectionEdit(null);
        notifyChange();
        return true;
    };

    // Computes the same proposal as runEdit but parks it in ui.preview as a ghost.
    // getData/onChange never see it.
    /**
     * @param live drawn in place of the committed rows, not as a ghost:
     *   the inline editor's draft. A layout table's rows are settled as the commit
     *   would settle them, so what surrounds the row follows too; a network layout
     *   waits for the commit, so the nodes don't jump on every keystroke.
     */
    const previewEdit = (
        feature: Feature,
        edit: Edit,
        event: GestureEvent,
        index: number | null,
        live: boolean = false,
    ): boolean => {
        const proposed = computeEdit(feature, edit, event, index, true);
        // Row proposals preview, as do domain edits that carry proposed rows
        // (e.g. `edit.stack.cut({ pick: 'probe' })`). Pure domain edits commit directly.
        const newData = proposed && proposed.kind === 'rows'
            ? proposed.rows
            : (proposed && proposed.kind === 'domain' && Array.isArray(proposed.result.data)
                ? proposed.result.data
                : null);
        if (!newData) return false;
        // Keyed by feature id, but carries its table: the ghost is drawn by every
        // mark over that table (a connect from a node mark is drawn by the link mark).
        // The pointer locates a free end, such as a link with no target yet.
        if (!ui.preview) ui.preview = {};
        const pointer = typeof event.x === 'number' && typeof event.y === 'number'
            ? { x: event.x, y: event.y }
            : undefined;
        const table = targetTableOf(feature, edit);
        // A nesting proposal has no shape of its own, so park the settled node rows
        // it implies instead. It is `live`: drawn in place of the committed rows, not
        // as a ghost, so a container is seen growing to take the node. `dropInto` is
        // the receiving container, for the `target` effect.
        if (hierarchyNodes && table === nestingTable && boxHosts.length) {
            const overlay = { ...chart.tables, [table]: newData };
            const tree = treeOf(schemaSpec, overlay);
            ui.preview[feature.id] = {
                table: hierarchyNodes,
                rows: settledNodes(overlay, null, null, {
                    anchors: index != null ? [index] : null, preview: true,
                    yields: index != null ? new Set([index]) : null,
                }, hierarchyNodes),
                pointer,
                dropInto: index != null ? tree.parentOf(index) : null,
                live: true,
            };
            return true;
        }
        if (setsNodes && table === setsTable && boxHosts.length) {
            const overlay = { ...chart.tables, [table]: newData };
            const sg = setsOf(schemaSpec, overlay);
            ui.preview[feature.id] = {
                table: setsNodes,
                rows: settledNodes(overlay, null, null, {
                    anchors: index != null ? [index] : null, preview: true,
                    yields: index != null ? new Set([index]) : null,
                }, setsNodes),
                pointer,
                dropInto: index != null ? sg.ancestorsOf(index) : [],
                live: true,
            };
            return true;
        }
        if (live) {
            const settles = layoutTableFor(table) === table;
            const before = chart.tables[table];
            ui.preview[feature.id] = {
                table,
                rows: settles
                    ? settledNodes({ ...chart.tables, [table]: newData }, before, heldStill(), {
                        since: before, yields: index != null ? new Set([index]) : null, draft: true,
                    }, table)
                    : newData,
                pointer,
                live: true,
            };
            return true;
        }
        ui.preview[feature.id] = { table, rows: newData, pointer };
        return true;
    };

    // Tries each place in `Edit.targets` as a commit (apply + invariants) without
    // committing, and returns the keys that pass.
    /**
     * @param index the row the drag started on
     * @param node the node it started on
     * @param session run against this session instead of the feature's
     * @param editName the edit an external stroke named, so the trial
     *   skips `when` as the stroke does
     * @param any stop at the first reachable target
     * @param geoCache shared nodeGeometry cache for this probe/pass
     * @returns the keys a release could land on; null when the
     *   edit declares no targets
     */
    const reachableKeys = (
        feature: Feature,
        edit: Edit,
        index: number | null,
        node: FeatureNode | null | undefined,
        session?: Session,
        editName?: string,
        any: boolean = false,
        geoCache: Map<any, any> | null = null,
    ): string[] | null => {
        if (typeof edit.targets !== 'function') return null;
        const table = targetTableOf(feature, edit);
        const geo = geoCache || new Map();
        const probeCtx = {
            scales: chart.scales, schemaSpec, tables: chart.tables, table, data: chart.tables[table] || [],
            nodeBox: foldedBoxes(nodeBoxRule()),
            nodeBoxFor: (t: string) => {
                const rule = nodeBoxFor ? nodeBoxFor(t) : nodeBoxRule();
                return t === hierarchyNodes ? foldedBoxes(rule) : rule;
            },
            nodePorts: nodePortsRule,
            nodePortsFor: (t: string) => (nodePortsFor ? nodePortsFor(t) : nodePortsRule),
            contains: containsRule,
            width: chart.innerWidth, height: chart.innerHeight,
            node: node || null, edit, pointer: { x: 0, y: 0 },
            // The start row and channels, so a rewire knows its other end.
            index, datum: index != null ? tableOf(feature)[index] : undefined,
            markChannels: feature.channels || {},
            _nodeGeo: geo,
        } as any;
        const keys: string[] = [];
        const places = edit.targets(probeCtx);
        // No places to try (no ports).
        if (!places) return null;
        for (const t of places) {
            const trial = computeEdit(feature, edit, { x: t.x, y: t.y, node, editName }, index, false, session, geo);
            if (trial !== null) {
                keys.push(t.key);
                if (any) return keys;
            }
        }
        return keys;
    };

    // Can a link start from this port? Would a step fire? Cached until any table
    // array is replaced.
    const availCache: Map<string, boolean> = new Map();
    const firesCache: Map<any, Map<string, boolean>> = new Map();
    let availSig: any[] = [];
    const freshTables = () => {
        const sig = Object.keys(chart.tables).map((k) => chart.tables[k]);
        if (sig.length !== availSig.length || sig.some((t, i) => t !== availSig[i])) {
            availCache.clear();
            firesCache.clear();
            availSig = sig;
        }
    };

    // Would firing this edit on a row change anything? Asked of a step the UI fires
    // with no value and no pointer travel (`control(name, i).fire()`): a direct
    // click, or a commit that writes no channel. A value edit, a drag and a typed
    // edit are not asked: they need a value or a pointer to say. A trial commit
    // (apply and invariants) as a preview, so the edit says nothing.
    const stepFires = (feature: Feature, edit: Edit, node: FeatureNode): boolean => {
        if (edit.pick !== 'direct' || edit.inline || !node || node.index == null) return true;
        if (!['click', 'dblclick', 'commit'].includes(edit.gesture)) return true;
        if (edit.gesture === 'commit' && resolveChannels(edit.channels, feature.channels || {}, chart.scales, feature).length) return true;
        freshTables();
        let byNode = firesCache.get(edit.apply);
        if (!byNode) { byNode = new Map(); firesCache.set(edit.apply, byNode); }
        const key = `${feature.id}\u0000${edit.name}\u0000${node.index}`;
        const hit = byNode.get(key);
        if (hit !== undefined) return hit;
        const ok = takes(feature, edit, node);
        byNode.set(key, ok);
        return ok;
    };

    // Would this edit, run on a row with this value (`control(name, i).set(value)`),
    // be let through? A trial commit as a preview: nothing is written or said.
    const takes = (feature: Feature, edit: Edit, node: FeatureNode, value?: unknown): boolean => {
        // `when` chooses between pointer gestures, so it is not asked (`latched`).
        const event = { type: edit.gesture, node, value, editName: edit.name, latched: true, x: node.cx || 0, y: node.cy || 0 };
        return computeEdit(feature, edit, event, node.index as number, true) !== null;
    };

    const portAvailable = (feature: Feature, node: any, geoCache: Map<any, any> | null = null): boolean => {
        freshTables();
        const key = `${feature.id}\u0000${node.index}\u0000${node.side}`;
        const hit = availCache.get(key);
        if (hit !== undefined) return hit;
        let ok = false;
        for (const edit of activeEdits(feature)) {
            const session = {
                ...(editSessionOf(ui, feature.id, edit) || {}),
                fromIndex: node.index,
                fromSide: node.side,
                fromPoint: null,
            };
            const keys = reachableKeys(feature, edit, node.index, node, session, undefined, true, geoCache);
            if (keys && keys.length) { ok = true; break; }
        }
        availCache.set(key, ok);
        return ok;
    };

    return {
        frameScalesFor, arbitrates, runEdit,
        commitDomainEdit, previewEdit, reachableKeys, portAvailable, stepFires, takes,
    };
}
