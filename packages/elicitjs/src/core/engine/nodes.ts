import { rawChannel } from '../../plot/mark.ts';
import { portRule } from '../../plot/port.ts';
import { boxBounds } from '../../plot/linkRouter.ts';
import { linkSides } from '../../plot/linkEnds.ts';
import { linksIn, soleLinks, linksProblem } from '../schema.ts';
import { keyIndexOf } from '../relations.ts';
import { treeOf, nestingOf } from '../hierarchy.ts';
import { setsOf, membershipOf } from '../sets.ts';
import { settleLayout, layoutIO, paddingOf, fitAxesOf, scopeTakes, DEFAULT_GAP } from '../fit.ts';
import { placeNetwork } from '../graph/index.ts';
import { warn } from '../dev.ts';
import { measureBlock } from '../measure.ts';
import { markLabel } from '../guards.ts';
import { createFold } from './fold.ts';
import { allSessions } from '../../edit/drivers/index.ts';
import type { Constraint, Datum, LayoutSpec, LinksSpec, NodeBoxRule, SchemaSpec } from '../../types.ts';
import type { FitAxes, Sides } from '../fit.ts';
import type { FoldRule } from './fold.ts';
import type { ChartState } from './state.ts';
import type { Feature, Interaction } from './types.ts';

/**
 * The node table's rules (`nodeBox`, `ports`, `contains`) and spatial layout
 * settling (`spec.layout` + `mark.contains`) across tables, networks and
 * hierarchies. Links, ports and network/nest edits all share these rules.
 */
export function createNodes(
    chart: ChartState,
    deps: {
  features: Feature[],
  schemaSpec: SchemaSpec,
  ui: Interaction,
  specLayout: LayoutSpec[],
  markContains: { feature: Feature, where: ((row: Datum, i: number, rows: Datum[]) => boolean) | null, padding: any, fit: boolean | 'x' | 'y' }[],
  constraintsIn: (table: string) => Constraint[],
  checkRows: (table: string, rows: Datum[], context?: any) => any[] | null,
  nodesTableName: string | null,
  hierarchyNodes: string | null,
  setsNodes?: string | null,
  isLockedIn: (name: string) => ((d: Datum, i: number) => boolean) | null,
  settleTurn: (stroking: boolean) => { space: boolean } | null,
  foldRule: FoldRule | null,
},
) {
    const {
        features, schemaSpec, ui, specLayout, markContains, constraintsIn, checkRows,
        nodesTableName, hierarchyNodes, setsNodes = null, isLockedIn, foldRule,
    } = deps;

    // Room round a link's label, each side, in px.
    const LABEL_ROOM = 4;

    const finiteBox = (b: any) => !!b && [b.cx, b.cy, b.hw, b.hh].every(Number.isFinite);

    // Per-table port features: the mark hosting ports on a table also decides its
    // node box, since ports sit on it. Works for homogeneous and bipartite networks.
    const takes = (f: Feature, row: Datum, i: number, rows: Datum[]) =>
        !f.takesRow || f.takesRow(row, i, rows);
    const portFeaturesByTable: Map<string, Feature[]> = new Map();
    for (const f of features) {
        if (!f || !f.portHost || !f.table) continue;
        const list = portFeaturesByTable.get(f.table) || [];
        list.push(f);
        portFeaturesByTable.set(f.table, list);
    }
    const warnPortHosts = (tableName: string, hosts: Feature[]) => warn(
        'edit-conflict', `ports:hosts:${tableName}`,
        `${hosts.length} marks draw ports over the same rows of the "${tableName}" table; only the ` +
        `first (${markLabel(hosts[0])}) decides where links may meet a node. ` +
        'Put `ports` on one mark, or give each its own rows with `where`.'
    );
    for (const [tName, pfs] of portFeaturesByTable) {
        if (pfs.filter((p) => !p.portHost.takesRow).length > 1) {
            warnPortHosts(tName, pfs.map((p) => p.portHost));
        }
    }

    /**
     * Every shape mark over `table` declaring `nodeBox`, ports hosts first. A
     * label's box (`labelBox`) is used only when no shape takes the row; it is in
     * the list only when a shape there has `where`.
     */
    const hostsFor = (table: string | null): Feature[] => {
        if (!table) return [];
        const boxed = features.filter((f) => f && f.views !== 'scale' && !f.portHost
            && f.table === table && typeof f.nodeBox === 'function');
        if (!boxed.length) return [];
        const pHosts = (portFeaturesByTable.get(table) || []).map((p) => p.portHost);
        const ported = pHosts.filter((f) => boxed.includes(f));
        const first = ported.length ? ported : [boxed.find((f) => !f.labelBox) || boxed[0]];
        const shapes = [...first, ...boxed.filter((f) => !first.includes(f) && !f.labelBox)];
        const perRow = shapes.some((f) => f.takesRow);
        return perRow ? [...shapes, ...boxed.filter((f) => !shapes.includes(f))] : shapes;
    };

    const defaultNodesTable = nodesTableName || schemaSpec.primary;
    const hostsByTable: Map<string, Feature[]> = new Map();
    const cachedHostsFor = (table: string | null): Feature[] => {
        if (!table) return [];
        let h = hostsByTable.get(table);
        if (!h) { h = hostsFor(table); hostsByTable.set(table, h); }
        return h;
    };
    const boxHosts = cachedHostsFor(defaultNodesTable);

    const boxRuleMemos: Map<string, { key: unknown[]; rule: NodeBoxRule }> = new Map();
    /**
     * Per-table box rule for the current scales and plot size, memoized so readers
     * can cache by identity. A row's box is the first finite one from marks drawing `table`.
     */
    const nodeBoxFor = (table: string | null): NodeBoxRule | null => {
        if (!table) return null;
        const hosts = cachedHostsFor(table);
        if (!hosts.length) return null;
        const key: unknown[] = [chart.scales, chart.innerWidth, chart.innerHeight];
        const hit = boxRuleMemos.get(table);
        if (hit && !key.some((k, i) => k !== hit.key[i])) return hit.rule;
        const s = chart.scales;
        const w = chart.innerWidth;
        const h = chart.innerHeight;
        const rule: NodeBoxRule = (row, i, rows) => {
            let first = null;
            for (let k = 0; k < hosts.length; k++) {
                const box = hosts[k].nodeBox(row, i, rows, s, w, h);
                if (finiteBox(box)) return box;
                if (first == null && box) first = box;
            }
            return first;
        };
        boxRuleMemos.set(table, { key, rule });
        return rule;
    };
    const nodeBoxRule = (): NodeBoxRule | null => nodeBoxFor(defaultNodesTable);

    // Per-table port rules; port.ts reads the `ports` channel.
    type PortsRuleFn = (row: Datum, i: number, rows: Datum[]) => Record<string, string> | null;
    const portsRuleByTable: Map<string, PortsRuleFn> = new Map();
    for (const [tName, pfs] of portFeaturesByTable) {
        const rules = new Map(pfs.map((p) => [p, portRule(p, schemaSpec)]));
        portsRuleByTable.set(tName, (row, i, rows) => {
            const hosting = pfs.filter((p) => takes(p.portHost, row, i, rows));
            if (!hosting.length) return null;
            if (hosting.length > 1) warnPortHosts(tName, hosting.map((p) => p.portHost));
            const fn = rules.get(hosting[0]);
            return fn ? fn(row, i, rows) : null;
        });
    }
    const nodePortsFor = (table: string | null): PortsRuleFn | null => (table ? portsRuleByTable.get(table) || null : null);
    const nodePortsRule: PortsRuleFn | null = nodePortsFor(defaultNodesTable);

    // ── Bucket `spec.layout` descriptors by target table ────────────────────
    const defaultLayoutTable = hierarchyNodes || schemaSpec.primary;
    /**
     * The links table a scoped layout works from: the one its `table` names, else
     * the only one that fits what it needs (`needs`: any links table, or a tree).
     * Null, with a warning, when there is none or several.
     */
    const linksFor = (l: LayoutSpec): LinksSpec | null => {
        const need = (l.needs === 'tree' ? 'tree' : (l.needs === 'sets' ? 'sets' : 'links')) as 'links' | 'tree' | 'sets';
        const what = need === 'tree'
            ? 'works on a tree'
            : (need === 'sets' ? 'works on sets' : 'places nodes by their links');
        if (l.table != null) {
            // A named table may be looser than the one looked up (`accepts`): the tree
            // layout draws any links table as a tree, containment needs a real one.
            const accepts = l.accepts || need;
            const named = linksIn(schemaSpec, l.table);
            const ok = named && (accepts === 'links' || (accepts === 'tree' ? named.tree : named.sets));
            if (ok) return named;
            warn(
                'unknown-table', `layout:${l.type}:table:${l.table}`,
                `layout.${l.type}({ table: "${l.table}" }) ${what}, but "${l.table}" is not a ` +
                `${accepts === 'tree' ? 'links table declared `tree` (or `nesting`)' : (accepts === 'sets' ? 'links table declared `sets: true`' : 'links table')}. Ignoring it.`
            );
            return null;
        }
        const found = soleLinks(schemaSpec, need);
        if (found.table) return linksIn(schemaSpec, found.table);
        warn(
            'structure-mismatch', `layout:${l.type}:structure`,
            `layout.${l.type}() ${what}, but ${linksProblem(need, found.candidates)}` +
            `${l.accepts === 'links' && need === 'tree' && !found.candidates.length ? ' Or name any links table with `table`.' : ''} Ignoring it.`
        );
        return null;
    };
    const layoutsByTable: Map<string, LayoutSpec[]> = new Map();
    const bipartiteLayouts: Array<{ layout: LayoutSpec; links: LinksSpec }> = [];
    const addLayout = (t: string, l: LayoutSpec) => {
        const list = layoutsByTable.get(t) || [];
        list.push(l);
        layoutsByTable.set(t, list);
    };
    for (const l of specLayout || []) {
        if (!l || typeof l !== 'object' || typeof l.type !== 'string') continue;
        // A scoped layout (`layout.network.*`, `layout.hierarchy.*`) places the
        // nodes its links table joins (homogeneous or bipartite).
        if (l.needs) {
            const links = linksFor(l);
            if (links) {
                if (links.nodes) addLayout(links.nodes, { ...l, links: links.table });
                else if (l.pass === 'network') bipartiteLayouts.push({ layout: { ...l, links: links.table }, links });
            }
            continue;
        }
        let target = defaultLayoutTable;
        if (l.table != null) {
            const resolved = schemaSpec.byRole[l.table] || (schemaSpec.tables[l.table] && l.table);
            if (!resolved) {
                warn(
                    'unknown-table', `layout:table:${l.table}`,
                    `layout.${l.type}({ table: "${l.table}" }): schema declares no table or role "${l.table}". ` +
                    `Declared tables: ${Object.keys(schemaSpec.tables).map((n) => `"${n}"`).join(', ')}. ` +
                    `Falling back to "${defaultLayoutTable}".`
                );
            } else {
                target = resolved;
            }
        }
        addLayout(target, l);
    }

    // ── Set container eligibility ────────────────────────────────────────────
    const setsSpec = membershipOf(schemaSpec);
    const setsConstraints = setsSpec ? constraintsIn(setsSpec.table) : [];
    const setsConstraintHolders = setsConstraints
        .filter((c) => c && typeof c === 'object' && typeof c.holds === 'function')
        .map((c) => ((c as any).holds as (row: Datum, i: number, rows: Datum[]) => boolean));
    const setsContained = !!setsNodes && (layoutsByTable.get(setsNodes) || []).some((l) => l.pass === 'setsContain');
    /** Which rows may act as set containers (`constraints.sets({ set })`). Null when unrestricted. */
    const setsContainsRule: ((row: Datum, i: number, rows: Datum[]) => boolean) | null = setsNodes && setsConstraintHolders.length
        ? (row, i, rows) => setsConstraintHolders.every((fn) => !!fn(row, i, rows))
        : null;

    // ── Container eligibility (hierarchy only) ──────────────────────────────
    const nesting = nestingOf(schemaSpec);
    const nestingConstraints = nesting ? constraintsIn(nesting.table) : [];
    // A nesting constraint that limits which nodes may hold others declares `holds`.
    const constraintParents = nestingConstraints
        .filter((c) => c && typeof c === 'object' && typeof c.holds === 'function')
        .map((c) => ((c as any).holds as (row: Datum, i: number, rows: Datum[]) => boolean));

    /** Does `mark.contains` entry `m` accept row `i` (it must box the row and pass `where`)? */
    const markContainsMatches = (m: typeof markContains[0], row: Datum, i: number, rows: Datum[]) => {
        if (!row) return false;
        const box = m.feature.nodeBox(row, i, rows, chart.scales, chart.innerWidth, chart.innerHeight);
        if (!finiteBox(box) || box.hw <= 0 || box.hh <= 0) return false;
        return !m.where || !!m.where(row, i, rows);
    };

    // A chart draws containment only when it says so: `layout.hierarchy.contain()`
    // or a mark's `contains`. A tree in the dataset alone puts nothing inside anything.
    const contained = !!hierarchyNodes && (markContains.length > 0
        || (layoutsByTable.get(hierarchyNodes) || []).some((l) => l.pass === 'contain'));

    /**
     * Which rows may hold others: `constraints.contain({ parent })` and `mark.contains`.
     * A layout never decides it (`layout.hierarchy.contain({ where })` only picks
     * which containers take its padding and fit). Null when nothing restricts it.
     */
    const containsRule: ((row: Datum, i: number, rows: Datum[]) => boolean) | null = hierarchyNodes && (constraintParents.length || markContains.length)
        ? (row, i, rows) => {
            if (constraintParents.length && !constraintParents.every((fn) => !!fn(row, i, rows))) return false;
            if (markContains.length && !markContains.some((m) => markContainsMatches(m, row, i, rows))) return false;
            return true;
        }
        : null;

    /**
     * Chart-side nesting gate for `mark.contains` sugar (mirrors `constraints.contain`
     * for marks that declared `contains`, without mutating a shared dataset).
     */
    const markContainsGate: ((nestRows: Datum[], nodeRows: Datum[]) => boolean) | null = hierarchyNodes && markContains.length && nesting
        ? (nestRows, nodeRows) => {
            const index = new Map();
            nodeRows.forEach((row, i) => {
                const k = row ? row[nesting.key] : undefined;
                if (k !== undefined && k !== null && !index.has(k)) index.set(k, i);
            });
            for (const r of nestRows) {
                if (!r) continue;
                const pIdx = index.has(r[nesting.parent]) ? index.get(r[nesting.parent]) : -1;
                if (pIdx < 0) continue;
                if (!markContains.some((m) => markContainsMatches(m, nodeRows[pIdx], pIdx, nodeRows))) return false;
            }
            return true;
        }
        : null;

    /**
     * The links a network layout follows, as `[source, target, link row]` by node
     * row index. With `takes` (the rows the layout places), an end nested in a
     * placed row counts as that row: each end goes up the tree to its nearest
     * ancestor the layout places. A link whose ends meet in one row is left out.
     */
    const linkEdges = (
        l: LayoutSpec,
        tables: Record<string, any[]>,
        nodeRows: Datum[],
        takes: ((i: number) => boolean) | null = null,
    ): [number, number, number][] => {
        const links = linksIn(schemaSpec, l.links);
        const key = links ? links.key : null;
        if (!links || !key || !links.source || !links.target) return [];
        const { source, target } = links;
        const at: Map<any, number> = new Map();
        nodeRows.forEach((row, i) => { if (row && !at.has(row[key])) at.set(row[key], i); });
        const tree = takes && contained && nesting && nesting.nodes === links.nodes
            ? treeOf(schemaSpec, { ...tables, [links.nodes]: nodeRows })
            : null;
        const lift = (i: number | undefined) => {
            if (i === undefined || !takes) return i;
            let k: number | null = i;
            while (k !== null && !takes(k)) k = tree ? tree.parentOf(k) : null;
            return k === null ? undefined : k;
        };
        const out: [number, number, number][] = [];
        (tables[links.table] || []).forEach((row, li) => {
            if (!row) return;
            const s0 = at.get(row[source]), t0 = at.get(row[target]);
            const s = lift(s0), t = lift(t0);
            if (s === undefined || t === undefined || (s === t && s0 !== t0)) return;
            out.push([s, t, li]);
        });
        return out;
    };

    /**
     * The size of a link's label, for a layout to leave room for: the text of the
     * first mark drawing the links table that takes the row, measured in its font
     * size, plus a plate's padding. Null when it has none.
     * @param li the link's row
     */
    const linkLabel = (l: LayoutSpec, li: number, tables: Record<string, any[]>): { w: number, h: number } | null => {
        const rows = (l.links && tables[l.links]) || [];
        const row = rows[li];
        if (!row) return null;
        for (const f of features) {
            if (!f || f.tableRole !== 'links' || f.table !== l.links || !f.channels || !f.channels.text) continue;
            if (f.takesRow && !f.takesRow(row, li, rows)) continue;
            const text = rawChannel(f.channels, 'text', row, null, li, rows);
            if (text == null || text === '') continue;
            const fontSize = +rawChannel(f.channels, 'fontSize', row, 12, li, rows) || 12;
            const block = measureBlock(String(text), { fontSize });
            return { w: block.width + 2 * LABEL_ROOM, h: block.height + 2 * LABEL_ROOM };
        }
        return null;
    };

    // ── Per-table layout config (hosts, extents, containOf, arrangeOf, dodges, custom) ──
    const tableConfigs: Map<string, any> = new Map();
    const tableSet = new Set([...layoutsByTable.keys()]);
    if (hierarchyNodes) tableSet.add(hierarchyNodes);
    if (setsNodes) tableSet.add(setsNodes);

    for (const table of tableSet) {
        const hosts = hostsFor(table);
        if (!hosts.length) continue;
        // The table a tree joins, and whether this chart draws that tree as containers.
        const isTree = table === hierarchyNodes;
        const isHierarchy = isTree && contained;
        const isSetsTable = table === setsNodes;
        const isSets = isSetsTable && setsContained;
        const list = layoutsByTable.get(table) || [];

        // A composite takes space as a whole: the union of every part's box over the
        // row (its shape and its label), not just the shape that hosts `nodeBox`.
        const glyphParts: Map<string, any[]> = new Map();
        for (const f of features) {
            if (!f || !f.glyph || f.views === 'scale' || f.table !== table || typeof f.nodeBox !== 'function') continue;
            if (!glyphParts.has(f.glyph)) glyphParts.set(f.glyph, []);
            (glyphParts.get(f.glyph) as any[]).push(f);
        }
        const extentRule: ((row: Datum, i: number, rows: Datum[]) => any) | null = glyphParts.size
            ? (row, i, rows) => {
                const s = chart.baseScales || chart.scales, w = chart.innerWidth, h = chart.innerHeight;
                let host = null, own = null;
                // A turned box takes the upright space around it.
                for (const f of hosts) {
                    const b = f.nodeBox(row, i, rows, s, w, h);
                    if (finiteBox(b)) { host = f; own = boxBounds(b); break; }
                }
                const parts = host && host.glyph ? glyphParts.get(host.glyph) : null;
                if (!parts || !own) return own;
                let x0 = own.cx - own.hw, x1 = own.cx + own.hw, y0 = own.cy - own.hh, y1 = own.cy + own.hh;
                for (const f of parts) {
                    if (f === host) continue;
                    const b = boxBounds(f.nodeBox(row, i, rows, s, w, h));
                    if (!finiteBox(b)) continue;
                    x0 = Math.min(x0, b.cx - b.hw); x1 = Math.max(x1, b.cx + b.hw);
                    y0 = Math.min(y0, b.cy - b.hh); y1 = Math.max(y1, b.cy + b.hh);
                }
                const box = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2 };
                // Still a circle only when every part sits inside the shape.
                const same = Math.abs(box.hw - own.hw) < 0.01 && Math.abs(box.hh - own.hh) < 0.01;
                return { ...box, round: !!own.round && same };
            }
            : null;

        // Each layout joins the pass it declares.
        const containLayouts = list.filter((l) => l.pass === 'contain');
        const setsContainLayouts = list.filter((l) => l.pass === 'setsContain');
        const setsArrangeLayouts = list.filter((l) => l.pass === 'setsArrange');
        const arrangeLayouts = list.filter((l) => l.pass === 'slot');
        const dodgeLayouts = list.filter((l) => l.pass === 'dodge');
        const customLayouts = list.filter((l) => l.pass === 'custom' && typeof l.apply === 'function')
            .map((l) => ({ fn: l.apply as any, where: l.options && typeof l.options.where === 'function' ? l.options.where : null }));
        const graphLayouts = list.filter((l) => l.pass === 'network' || l.pass === 'tidy');

        // A flat table has no containers: `in` that names them picks nothing. One warning for every layout.
        if (!isHierarchy) {
            for (const l of list) {
                const scope = l.options ? l.options.in : undefined;
                if (scope !== 'containers' && typeof scope !== 'function') continue;
                warn(
                    'ignored-option', `layout:${l.type}:in:${table}`,
                    `layout.${l.type}({ in: ${typeof scope === 'function' ? 'fn' : '"containers"'} }) applies to table "${table}", ` +
                    'where this chart draws no containers, so the layout does nothing. ' +
                    'Declare `layout.hierarchy.contain()` over a tree table, or leave `in` unset (or "all") to lay out every row.'
                );
            }
        }

        /**
         * Container geometry (`padding`, `fit`) for row `i` of a hierarchy: merges
         * matching `mark.contains` sugar first, then explicit `layout.hierarchy.contain(...)`
         * rules (later wins). A container none of them names keeps the default walls.
         */
        const containOf: ((row: Datum, i: number, rows: Datum[]) => { padding: Sides, fit: FitAxes } | null) | null = isHierarchy
            ? (row, i, rows) => {
                let matched = false;
                let padding;
                let fit: boolean | 'x' | 'y' = false;
                for (const m of markContains) {
                    if (!markContainsMatches(m, row, i, rows)) continue;
                    matched = true;
                    if (m.padding !== undefined) padding = m.padding;
                    if (m.fit !== undefined) fit = m.fit;
                }
                for (const l of containLayouts) {
                    const opt = l.options || {};
                    if (typeof opt.where === 'function' && !opt.where(row, i, rows)) continue;
                    matched = true;
                    if (opt.padding !== undefined) padding = opt.padding;
                    if (opt.fit !== undefined) fit = opt.fit;
                }
                // A container with no geometry of its own keeps the default walls
                // (10px padding, unfitted), unless it may hold nothing.
                if (!matched && containsRule && !containsRule(row, i, rows)) return null;
                return { padding: paddingOf(padding), fit: fitAxesOf(fit) };
            }
            : null;

        /**
         * Slot arrangement matching `parentIndex` (`null` for top-level roots / flat
         * table rows, `>= 0` for a container's children). Last matching rule wins.
         */
        const arrangeOf: ((parentIndex: number | null, rows: Datum[]) => { arrange: string, gap: number, columns: number | null, keep: 'angle' | 'distance', where: ((d: Datum, i: number, rows: Datum[]) => boolean) | null, stretch: boolean } | null) | null = arrangeLayouts.length
            ? (parentIndex, rows) => {
                let hit = null;
                for (const l of arrangeLayouts) {
                    if (!scopeTakes(l, parentIndex, rows, isHierarchy)) continue;
                    const opt = l.options || {};
                    hit = {
                        arrange: l.arrange as string,
                        gap: typeof opt.gap === 'number' ? opt.gap : DEFAULT_GAP,
                        columns: typeof opt.columns === 'number' && opt.columns >= 1 ? Math.floor(opt.columns) : null,
                        keep: (opt.keep === 'angle' ? 'angle' : 'distance') as 'angle' | 'distance',
                        where: typeof opt.where === 'function' ? opt.where : null,
                        stretch: opt.stretch === true,
                    };
                }
                return hit;
            }
            : null;

        /**
         * Opt-in dodge gap for row `i` in group `parentIndex`. Last matching rule wins;
         * returns null when no `layout.dodge()` matches.
         */
        const dodgeRule: ((row: Datum, i: number, rows: Datum[], parentIndex: number | null) => number | null) | null = dodgeLayouts.length
            ? (row, i, rows, parentIndex) => {
                let gap: number | null = null;
                for (const l of dodgeLayouts) {
                    if (!scopeTakes(l, parentIndex, rows, isHierarchy)) continue;
                    const opt = l.options || {};
                    if (typeof opt.where === 'function' && !opt.where(row, i, rows)) continue;
                    gap = typeof opt.gap === 'number' ? opt.gap : DEFAULT_GAP;
                }
                return gap;
            }
            : null;

        const setsContainOf: ((row: Datum, i: number, rows: Datum[]) => { padding: Sides, fit: FitAxes } | null) | null = isSets
            ? (row, i, rows) => {
                let matched = false;
                let padding;
                let fit: boolean | 'x' | 'y' = true;
                for (const l of setsContainLayouts) {
                    const opt = l.options || {};
                    if (typeof opt.where === 'function' && !opt.where(row, i, rows)) continue;
                    matched = true;
                    if (opt.padding !== undefined) padding = opt.padding;
                    if (opt.fit !== undefined) fit = opt.fit;
                }
                if (!matched && setsContainsRule && !setsContainsRule(row, i, rows)) return null;
                return { padding: paddingOf(padding), fit: fitAxesOf(fit) };
            }
            : null;

        const setsFollows = (isSets || setsArrangeLayouts.length) && setsSpec ? [setsSpec.table] : [];

        tableConfigs.set(table, {
            hosts, extentRule, containOf, arrangeOf, dodgeRule, customLayouts, isHierarchy, isTree,
            isSets, setsContainOf, setsArrangeLayouts,
            graph: graphLayouts.length
                ? {
                    layouts: graphLayouts,
                    edgesOf: graphLayouts.some((l) => l.pass === 'network') ? linkEdges : null,
                    labelOf: linkLabel,
                    directedOf: (l: LayoutSpec) => !!linksIn(schemaSpec, l.links)?.directed,
                }
                : null,
            // A network or sets layout places nodes by their links/memberships, so a write there re-settles it.
            follows: [...new Set([
                ...graphLayouts.filter((l) => l.pass === 'network' && l.links).map((l) => (l.links as string)),
                ...setsFollows,
            ])],
        });
    }

    const layoutTables = [...tableConfigs.keys()];
    const hasLayout = layoutTables.length > 0 || bipartiteLayouts.length > 0;

    // A `fold` channel on the hierarchy's node mark (engine/fold.ts).
    const hierarchyConfig = hierarchyNodes ? tableConfigs.get(hierarchyNodes) : null;
    const fold = createFold(chart, {
        rule: hierarchyConfig ? foldRule : null, schemaSpec, features, ui,
        paddingAt: (row, i, rows) => {
            const c = hierarchyConfig && hierarchyConfig.containOf ? hierarchyConfig.containOf(row, i, rows) : null;
            return c ? c.padding : undefined;
        },
    });

    // The keys of the nodes that held others at the last settle. A container
    // missing from the new tables' holders just lost its last child/member.
    const holdersOf = (tables: Record<string, any[]>): Set<any> => {
        const out = new Set();
        if (nesting && tables) for (const r of tables[nesting.table] || []) if (r && r[nesting.parent] != null) out.add(r[nesting.parent]);
        if (setsSpec && tables) for (const r of tables[setsSpec.table] || []) if (r && r[setsSpec.set] != null) out.add(r[setsSpec.set]);
        return out;
    };
    let holders: Set<any> = holdersOf(chart.tables);
    const emptiedIn = (tables: Record<string, any[]>, forTable?: string): Set<number> | null => {
        if (!holders.size) return null;
        const specs = [
            nesting && (!forTable || nesting.nodes === forTable) ? nesting : null,
            setsSpec && (!forTable || setsSpec.nodes === forTable) ? setsSpec : null,
        ].filter((s): s is NonNullable<typeof s> => s !== null);
        if (!specs.length) return null;
        const now = holdersOf(tables);
        const out: Set<number> = new Set();
        for (const specX of specs) {
            (tables[specX.nodes] || []).forEach((row, i) => {
                if (row && holders.has(row[specX.key]) && !now.has(row[specX.key])) out.add(i);
            });
        }
        return out.size ? out : null;
    };

    // Nothing is pushed apart mid-stroke; the release spaces rows once, around
    // what the stroke moved from where it began.
    chart.stroking = false;
    chart.strokeTable = null;
    chart.strokeNodes = null;
    chart.strokeRow = null;

    /**
     * The rows a layout settled, run through the table's constraints so a `clamp`
     * holds. If a constraint rejects them, the layout's rows stand and one warning says so.
     * @param was the rows before settling
     */
    const keepConstraints = (table: string, was: any[], rows: Datum[]): any[] => {
        if (rows === was || !constraintsIn(table).length) return rows;
        // The columns the layout wrote, so a rule with no `field` of its own covers them.
        const fields: Set<string> = new Set();
        rows.forEach((row, i) => {
            const old = was ? was[i] : undefined;
            if (row === old || !row) return;
            for (const k of Object.keys(row)) if (!old || row[k] !== old[k]) fields.add(k);
        });
        if (!fields.size) return rows;
        const list = [...fields];
        const checked = checkRows(table, rows, { field: list[0], fields: list });
        if (checked) return checked;
        warn(
            'write-refused', `layout:constraints:${table}`,
            `a layout settled rows of "${table}" that the dataset's constraints reject, so the layout's rows ` +
            'are kept as they are. Loosen the constraint, or the layout (its `where`, `gap` or size).'
        );
        return rows;
    };

    /**
     * The settled rows for one table (committed, or a proposal's overlay).
     * @param dodge
     *   `draft`: the inline editor's draft. Spaced as a commit, but the graph layouts wait for the commit.
     */
    const settledNodes = (
        from: Record<string, any[]>,
        before: Datum[] | null,
        frozen: Set<number> | null,
        dodge: { since?: any[] | null, anchors?: number[] | null, preview?: boolean, draft?: boolean, keepSize?: Set<number> | null, yields?: Set<number> | null } | null = null,
        table: string | null = hierarchyNodes || layoutTables[0] || null,
    ): any[] => {
        if (!table) return [];
        const cfg = tableConfigs.get(table);
        if (!cfg) return (from && from[table]) || [];
        const spacing = !!dodge && (!chart.stroking || !!dodge.preview);
        const was = (from && from[table]) || [];
        // A commit that opened a folded node: with `room: 'push'` it holds its
        // place and its neighbours make room; with 'overlap' it is spaced as folded.
        const folds = cfg.isTree && fold.on;
        const opened = folds && foldRule ? fold.openedBy(before, was) : null;
        const pushes = !!(opened && foldRule && foldRule.room === 'push');
        let anchors = dodge ? dodge.anchors : null;
        let yields = dodge ? dodge.yields : null;
        if (pushes && opened) {
            anchors = [...(anchors || []), ...opened];
            if (yields) yields = new Set([...yields].filter((i) => !opened.has(i)));
        }
        const s0 = chart.baseScales || chart.scales;
        const ownBox = (row: Datum, i: number, rows: Datum[]) => {
            if (cfg.extentRule) return cfg.extentRule(row, i, rows);
            for (const host of cfg.hosts) {
                const b = boxBounds(host.nodeBox(row, i, rows, s0, chart.innerWidth, chart.innerHeight));
                if (finiteBox(b)) return b;
            }
            return null;
        };
        return keepConstraints(table, was, settleLayout({
            spec: schemaSpec,
            table,
            contained: cfg.isHierarchy,
            tables: from,
            hosts: cfg.hosts,
            // Settled at the declared size, so a size zoom never moves a row.
            scales: chart.baseScales || chart.scales,
            width: chart.innerWidth,
            height: chart.innerHeight,
            before,
            frozen,
            locked: isLockedIn(table),
            containOf: cfg.containOf,
            arrangeOf: cfg.arrangeOf,
            dodges: spacing ? cfg.dodgeRule : null,
            custom: cfg.customLayouts.length ? cfg.customLayouts : null,
            spacing,
            emptied: (cfg.isHierarchy || cfg.isSets) ? emptiedIn(from, table) : null,
            since: dodge ? dodge.since : null,
            anchors,
            keepSize: dodge ? dodge.keepSize : null,
            yields,
            // A preview is drawn mid-drag: the row in flight passes over containers.
            passing: !!(dodge && dodge.preview),
            holds: cfg.isHierarchy && cfg.isSets && containsRule && setsContainsRule
                ? (row, i, rows) => containsRule(row, i, rows) || setsContainsRule(row, i, rows)
                : (cfg.isHierarchy ? containsRule : (cfg.isSets ? setsContainsRule : null)),
            extents: cfg.extentRule,
            graph: dodge && dodge.draft ? null : cfg.graph,
            spaceBox: folds ? fold.spaceBox(ownBox, opened) : null,
            setsContained: cfg.isSets,
            setsContainOf: cfg.setsContainOf,
            setsArrange: cfg.setsArrangeLayouts && cfg.setsArrangeLayouts.length ? cfg.setsArrangeLayouts : null,
            setsTable: setsSpec ? setsSpec.table : null,
        }));
    };

    const missing = (v: unknown) => v === undefined || v === null || (typeof v === 'number' && Number.isNaN(v));

    /** One table a bipartite layout places: its rows, marks and position columns. */
    type Side = {
        table: string;
        hosts: Feature[];
        x: ReturnType<typeof layoutIO>[number] | null;
        y: ReturnType<typeof layoutIO>[number] | null;
        /** where its rows start in the combined list */
        offset: number;
    };
    const sideOf = (table: string, offset: number): Side => {
        const hosts = cachedHostsFor(table);
        const io = layoutIO(chart.baseScales || chart.scales, hosts);
        const at = (channel: 'x' | 'y') => io.find((c) => !c.extent && c.channel === channel) || null;
        return { table, hosts, x: at('x'), y: at('y'), offset };
    };
    const lacksPlace = (side: Side, row: Datum) =>
        (!!side.x && missing(row[side.x.field])) || (!!side.y && missing(row[side.y.field]));
    /** The row, mid-plot in each column it has no position in, so its mark can size it. */
    const started = (side: Side, row: Datum): Datum => {
        if (!row || !lacksPlace(side, row)) return row;
        const out = { ...row };
        if (side.x && missing(row[side.x.field])) out[side.x.field] = side.x.invert(chart.innerWidth / 2);
        if (side.y && missing(row[side.y.field])) out[side.y.field] = side.y.invert(chart.innerHeight / 2);
        return out;
    };

    /**
     * The rows of the bipartite layouts' tables with no position yet, per table.
     * Read before the table's own layouts run: those may give a nested row a spot.
     */
    const bipartiteUnplaced = (): Map<string, Set<number>> => {
        const out: Map<string, Set<number>> = new Map();
        if (chart.stroking) return out;
        for (const { links } of bipartiteLayouts) {
            for (const table of [links.sourceEnd.table, links.targetEnd.table]) {
                if (out.has(table)) continue;
                const side = sideOf(table, 0);
                const rows = chart.tables[table] || [];
                out.set(table, new Set(rows.flatMap((row, i) => (row && lacksPlace(side, row) ? [i] : []))));
            }
        }
        return out;
    };

    /**
     * Settle the bipartite network layouts (ends in two tables): both tables' boxes
     * go through one `placeNetwork` pass, and each row is written back through its
     * own table's x and y. As in the GRAPH pass of core/fit.ts, `where` picks the
     * rows; without it, a table drawn as containers takes its top-level rows, each
     * moved with what it holds.
     * @param unplaced what `bipartiteUnplaced` read before the tables settled
     * @returns the tables whose rows moved
     */
    const settleBipartite = (unplaced: Map<string, Set<number>>, onlyTable: string | null = null): Set<string> => {
        const moved: Set<string> = new Set();
        if (!bipartiteLayouts.length || chart.stroking) return moved;
        const s0 = chart.baseScales || chart.scales;
        for (const { layout: l, links } of bipartiteLayouts) {
            const sTable = links.sourceEnd.table;
            const tTable = links.targetEnd.table;
            if (onlyTable && onlyTable !== sTable && onlyTable !== tTable && onlyTable !== links.table) continue;
            if (!links.sourceEnd.key || !links.targetEnd.key || !links.source || !links.target) continue;
            const rowsOf = (table: string) => chart.tables[table] || [];
            const source = sideOf(sTable, 0);
            // Two key columns of one table are still one set of rows.
            const target = tTable === sTable ? source : sideOf(tTable, rowsOf(sTable).length);
            const sides = target === source ? [source] : [source, target];
            if (!sides.some((s) => s.hosts.length)) continue;

            const where = l.options && typeof l.options.where === 'function' ? l.options.where : null;
            const treeIn = (side: Side) => (contained && side.table === hierarchyNodes ? treeOf(schemaSpec, chart.tables) : null);
            const takesPart = (side: Side, i: number) => {
                const rows = rowsOf(side.table);
                if (!rows[i]) return false;
                if (where) return !!where(rows[i], i, rows);
                const tree = treeIn(side);
                return !tree || tree.parentOf(i) === null;
            };
            const boxIn = (side: Side, i: number, rows: Datum[]) => {
                for (const h of side.hosts) {
                    const b = boxBounds(h.nodeBox(rows[i], i, rows, s0, chart.innerWidth, chart.innerHeight));
                    if (finiteBox(b)) return { cx: b.cx, cy: b.cy, hw: b.hw, hh: b.hh };
                }
                return null;
            };

            const boxes: ({ cx: number; cy: number; hw: number; hh: number } | null)[] = [];
            const fresh: Set<number> = new Set();
            const locked: Set<number> = new Set();
            for (const side of sides) {
                const rows = rowsOf(side.table).map((row) => started(side, row));
                const isLocked = isLockedIn(side.table);
                const news = unplaced.get(side.table);
                rows.forEach((row, i) => {
                    const box = takesPart(side, i) ? boxIn(side, i, rows) : null;
                    boxes.push(box);
                    if (!box) return;
                    const isNew = !!(news && news.has(i));
                    if (isNew) fresh.add(side.offset + i);
                    if ((!isNew && isLocked && isLocked(row, i)) || (!side.x && !side.y)) locked.add(side.offset + i);
                });
            }

            // A link to a row inside a placed row counts as a link to that row.
            const endAt = (side: Side, key: string, value: unknown) => {
                let i: number | null | undefined = keyIndexOf(rowsOf(side.table), key).get(value);
                const tree = treeIn(side);
                while (i != null && !takesPart(side, i)) i = tree ? tree.parentOf(i) : null;
                return i == null ? null : side.offset + i;
            };
            const edges: [number, number][] = [];
            const labels: Array<{ w: number; h: number } | null> = [];
            rowsOf(links.table).forEach((row, li) => {
                if (!row) return;
                const a = endAt(source, links.sourceEnd.key as string, row[links.source as string]);
                const b = endAt(target, links.targetEnd.key as string, row[links.target as string]);
                if (a === null || b === null || a === b) return;
                edges.push([a, b]);
                labels.push(linkLabel(l, li, chart.tables));
            });

            const placed = placeNetwork(l, {
                boxes, edges, labels, unplaced: fresh, locked, held: new Set(),
                width: chart.innerWidth, height: chart.innerHeight, sides: linkSides,
            });
            if (!placed.size) continue;

            for (const side of sides) {
                if (!side.x && !side.y) continue;
                const rows = rowsOf(side.table);
                const isLocked = isLockedIn(side.table);
                const news = unplaced.get(side.table);
                const tree = treeIn(side);
                const next = rows.slice();
                let changed = false;
                const shift = (i: number, dx: number, dy: number) => {
                    if (isLocked && isLocked(rows[i], i) && !(news && news.has(i))) return;
                    const patch: Record<string, unknown> = {};
                    for (const [io, d] of [[side.x, dx], [side.y, dy]] as const) {
                        if (!io || Math.abs(d) < 0.01) continue;
                        const to = io.invert(io.encode(next[i][io.field]) + d);
                        if (to !== undefined) patch[io.field] = to;
                    }
                    if (!Object.keys(patch).length) return;
                    changed = true;
                    next[i] = { ...next[i], ...patch };
                };
                // Outermost first, so a placed row inside another placed row ends where it was put.
                const mine = rows.map((_, i) => i).filter((i) => placed.has(side.offset + i));
                if (tree) mine.sort((a, b) => tree.depthOf(a) - tree.depthOf(b));
                for (const i of mine) {
                    const p = placed.get(side.offset + i) as { x: number, y: number };
                    const at = started(side, next[i]);
                    if (at !== next[i]) { next[i] = at; changed = true; }
                    const box = boxIn(side, i, next);
                    if (!box) continue;
                    const dx = p.x - box.cx, dy = p.y - box.cy;
                    shift(i, dx, dy);
                    if (tree) for (const j of tree.descendantsOf(i)) shift(j, dx, dy);
                }
                if (!changed) continue;
                chart.tables[side.table] = keepConstraints(side.table, rows, next);
                moved.add(side.table);
            }
        }
        return moved;
    };

    /** The bipartite layouts, then again the layouts of each table they moved. */
    const settleAcross = (
        unplaced: Map<string, Set<number>>,
        frozen: Set<number> | null,
        dodge: { keepSize?: Set<number> | null, preview?: boolean } | null,
        table: string | null = null,
    ): boolean => {
        const moved = settleBipartite(unplaced, table);
        for (const t of moved) if (tableConfigs.has(t)) chart.tables[t] = settledNodes(chart.tables, null, frozen, dodge, t);
        return moved.size > 0;
    };

    /**
     * Settle one layout table (or every layout table when `table` is omitted) after
     * something changed it. A no-op when no layout applies.
     */
    const settleNodes = (
        before: Datum[] | null = null,
        frozen: Set<number> | null = heldStill(),
        dodge: { since?: any[] | null, anchors?: number[] | null, preview?: boolean, keepSize?: Set<number> | null, yields?: Set<number> | null } | null = null,
        table: string | null = null,
    ): void => {
        if (!hasLayout) return;
        const unplaced = bipartiteUnplaced();
        const targets = table ? (tableConfigs.has(table) ? [table] : []) : layoutTables;
        for (const t of targets) {
            chart.tables[t] = settledNodes(chart.tables, before, frozen, dodge, t);
        }
        settleAcross(unplaced, frozen, dodge ? { keepSize: dodge.keepSize, preview: dodge.preview } : null, table);
        holders = holdersOf(chart.tables);
    };

    /**
     * Settle outside a commit (a render, or the chart's first settle), only when
     * this chart owns the layout or outside data waits (core/dataset.ts `layout`).
     * @returns whether any table's rows changed
     */
    const settleOwn = (): boolean => {
        if (!hasLayout) return false;
        const turn = deps.settleTurn(chart.stroking);
        if (!turn) { holders = holdersOf(chart.tables); return false; }
        const unplaced = bipartiteUnplaced();
        let moved = false;
        for (const t of layoutTables) {
            const was = chart.tables[t];
            chart.tables[t] = settledNodes(chart.tables, null, heldStill(), turn.space ? {} : null, t);
            if (chart.tables[t] !== was) moved = true;
        }
        if (settleAcross(unplaced, heldStill(), turn.space ? {} : null)) moved = true;
        holders = holdersOf(chart.tables);
        return moved;
    };

    /** The node rows a nest or sets drag is carrying, or null. */
    const inFlight = (): number[] | null => {
        if (!hierarchyNodes && !setsNodes) return null;
        let out: number[] | null = null;
        for (const s of allSessions(ui)) {
            if (Array.isArray(s.nestRows) && s.nestRows.length) {
                (out || (out = [])).push(...s.nestRows);
            } else if (s.nestFrom != null) {
                (out || (out = [])).push(s.nestFrom);
            }
            if (Array.isArray(s.setsRows) && s.setsRows.length) {
                (out || (out = [])).push(...s.setsRows);
            } else if (s.setsFrom != null) {
                (out || (out = [])).push(s.setsFrom);
            }
        }
        return out;
    };

    /**
     * Every ancestor of a row in flight. They must not re-fit mid-drag, or a
     * container would follow the child being dragged out of it.
     */
    const heldStill = (): Set<number> | null => {
        const flying = inFlight();
        if (!flying) return null;
        const out: Set<number> = new Set();
        if (hierarchyNodes) {
            const tree = treeOf(schemaSpec, chart.tables);
            for (const i of flying) for (const a of tree.ancestorsOf(i)) out.add(a);
        }
        if (setsNodes) {
            const sg = setsOf(schemaSpec, chart.tables);
            for (const i of flying) for (const a of sg.ancestorsOf(i)) out.add(a);
        }
        return out.size ? out : null;
    };

    const boxHostsOf = (table: string): any[] => (tableConfigs.get(table) ? tableConfigs.get(table).hosts : []);

    /**
     * The layout table a write to `table` settles: the table itself, or the one
     * whose layout follows it (a network's nodes follow its links). Null for none.
     */
    const layoutTableFor = (table: string): string | null => {
        if (tableConfigs.has(table)) return table;
        for (const [t, cfg] of tableConfigs) if (cfg.follows.includes(table)) return t;
        for (const { links } of bipartiteLayouts) {
            if (links.table === table || links.sourceEnd.table === table || links.targetEnd.table === table) return table;
        }
        return null;
    };

    /** Which axes are fitted for `row` in `table` (used by compute.ts for the size lock). */
    const fitAxesAt = (table: string, row: Datum, i: number, rows: Datum[]): FitAxes => {
        const cfg = tableConfigs.get(table);
        const hSpec = cfg && cfg.containOf ? cfg.containOf(row, i, rows) : null;
        const sSpec = cfg && cfg.setsContainOf ? cfg.setsContainOf(row, i, rows) : null;
        return {
            x: !!(hSpec && hSpec.fit.x) || !!(sSpec && sSpec.fit.x),
            y: !!(hSpec && hSpec.fit.y) || !!(sSpec && sSpec.fit.y),
        };
    };

    return {
        hasLayout, layoutTables, layoutTableFor, boxHosts, boxHostsOf, fitAxesAt,
        nodeBoxRule, nodeBoxFor, nodePortsRule, nodePortsFor, containsRule, markContainsGate, contained,
        setsContainsRule, setsContained,
        settleNodes, settleOwn, settledNodes, inFlight, heldStill, fold,
    };
}
