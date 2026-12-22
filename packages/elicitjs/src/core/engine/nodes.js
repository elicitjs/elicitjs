// @ts-check
import { rawChannel } from '../../plot/mark.js';
import { portRule } from '../../plot/port.js';
import { boxBounds } from '../../plot/linkRouter.js';
import { linksIn, soleLinks, linksProblem } from '../schema.js';
import { treeOf, nestingOf } from '../hierarchy.js';
import { setsOf, membershipOf } from '../sets.js';
import { settleLayout, paddingOf, fitAxesOf, scopeTakes, DEFAULT_GAP } from '../fit.js';
import { warn } from '../dev.js';
import { measureBlock } from '../measure.js';
import { markLabel } from '../guards.js';
import { createFold } from './fold.js';
import { allSessions } from '../../edit/drivers/index.js';

/**
 * The node table's rules (`nodeBox`, `ports`, `contains`) and spatial layout
 * settling (`spec.layout` + `mark.contains`) across tables, networks and
 * hierarchies. Links, ports and network/nest edits all share these rules.
 *
 * @param {import('./state.js').ChartState} chart
 * @param {{
 *   features: any[],
 *   schemaSpec: import('../../types').SchemaSpec,
 *   ui: any,
 *   specLayout: import('../../types').LayoutSpec[],
 *   markContains: { feature: any, where: ((row: any, i: number, rows: any[]) => boolean) | null, padding: any, fit: boolean | 'x' | 'y' }[],
 *   constraintsIn: (table: string) => import('../../types').Constraint[],
 *   checkRows: (table: string, rows: any[], context?: any) => any[] | null,
 *   nodesTableName: string | null,
 *   hierarchyNodes: string | null,
 *   setsNodes?: string | null,
 *   isLockedIn: (name: string) => ((d: any, i: number) => boolean) | null,
 *   settleTurn: (stroking: boolean) => { space: boolean } | null,
 *   foldRule: import('./fold.js').FoldRule | null,
 * }} deps
 */
export function createNodes(chart, deps) {
    const {
        features, schemaSpec, ui, specLayout, markContains, constraintsIn, checkRows,
        nodesTableName, hierarchyNodes, setsNodes = null, isLockedIn, foldRule,
    } = deps;

    // Room round a link's label, each side, in px.
    const LABEL_ROOM = 4;

    const finiteBox = (/** @type {any} */ b) => !!b && [b.cx, b.cy, b.hw, b.hh].every(Number.isFinite);

    // The mark hosting the ports also decides the box, since the ports sit on it.
    // With `where`, several marks may host ports over different rows: each row
    // takes the first host that draws it.
    const portFeatures = features.filter((f) => f && f.portHost && f.table === nodesTableName);
    /** Does feature `f` draw row `i`? A mark with no `where` draws every row. */
    const takes = (/** @type {any} */ f, /** @type {any} */ row, /** @type {number} */ i, /** @type {any[]} */ rows) =>
        !f.takesRow || f.takesRow(row, i, rows);
    const warnPortHosts = (/** @type {any[]} */ hosts) => warn(
        'edit-conflict', 'ports:hosts',
        `${hosts.length} marks draw ports over the same rows of the "${nodesTableName}" table; only the ` +
        `first (${markLabel(hosts[0])}) decides where links may meet a node. ` +
        'Put `ports` on one mark, or give each its own rows with `where`.'
    );
    // Two hosts with no `where` overlap on every row; any other overlap is found per row.
    if (portFeatures.filter((p) => !p.portHost.takesRow).length > 1) warnPortHosts(portFeatures.map((p) => p.portHost));
    const portHosts = portFeatures.map((p) => p.portHost);

    /**
     * Every shape mark over `table` declaring `nodeBox`, ports hosts first. A
     * label's box (`labelBox`) is used only when no shape takes the row; it is in
     * the list only when a shape there has `where`.
     * @param {string | null} table
     * @returns {any[]}
     */
    const hostsFor = (table) => {
        if (!table) return [];
        const boxed = features.filter((f) => f && f.views !== 'scale' && !f.portHost
            && f.table === table && typeof f.nodeBox === 'function');
        if (!boxed.length) return [];
        const ported = table === nodesTableName ? portHosts.filter((f) => boxed.includes(f)) : [];
        const first = ported.length ? ported : [boxed.find((f) => !f.labelBox) || boxed[0]];
        const shapes = [...first, ...boxed.filter((f) => !first.includes(f) && !f.labelBox)];
        const perRow = shapes.some((f) => f.takesRow);
        return perRow ? [...shapes, ...boxed.filter((f) => !shapes.includes(f))] : shapes;
    };

    const boxHosts = hostsFor(nodesTableName);
    const boxHost = boxHosts[0] || null;

    /** @type {import('../../types').NodeBoxRule | null} */
    let boxRuleMemo = null;
    /** @type {any[]} */
    let boxRuleKey = [];
    /**
     * The box rule for the current scales and plot size, memoized so readers can
     * cache by its identity. A row's box is the first finite one; a row no host
     * draws a finite box for keeps the first box a host that takes it gave.
     * @returns {import('../../types').NodeBoxRule | null}
     */
    const nodeBoxRule = () => {
        if (!boxHost) return null;
        const key = [chart.scales, chart.innerWidth, chart.innerHeight];
        if (!boxRuleMemo || key.some((k, i) => k !== boxRuleKey[i])) {
            const s = chart.scales;
            const w = chart.innerWidth;
            const h = chart.innerHeight;
            boxRuleMemo = (row, i, rows) => {
                let first = null;
                for (let k = 0; k < boxHosts.length; k++) {
                    const box = boxHosts[k].nodeBox(row, i, rows, s, w, h);
                    if (finiteBox(box)) return box;
                    if (first == null && box) first = box;
                }
                return first;
            };
            boxRuleKey = key;
        }
        return boxRuleMemo;
    };

    // port.js reads the `ports` channel; the engine only picks the host of a row.
    const portRules = new Map(portFeatures.map((p) => [p, portRule(p, schemaSpec)]));
    /** @type {((row: any, i: number, rows: any[]) => Record<string, string> | null) | null} */
    const nodePortsRule = portFeatures.length
        ? (row, i, rows) => {
            const hosting = portFeatures.filter((p) => takes(p.portHost, row, i, rows));
            if (!hosting.length) return null;
            if (hosting.length > 1) warnPortHosts(hosting.map((p) => p.portHost));
            return /** @type {any} */ (portRules.get(hosting[0]))(row, i, rows);
        }
        : null;

    // ── Bucket `spec.layout` descriptors by target table ────────────────────
    const defaultLayoutTable = hierarchyNodes || schemaSpec.primary;
    /**
     * The links table a scoped layout works from: the one its `table` names, else
     * the only one that fits what it needs (`needs`: any links table, or a tree).
     * Null, with a warning, when there is none or several.
     * @param {import('../../types').LayoutSpec} l
     * @returns {import('../../types').LinksSpec | null}
     */
    const linksFor = (l) => {
        const need = /** @type {'links' | 'tree' | 'sets'} */ (l.needs === 'tree' ? 'tree' : (l.needs === 'sets' ? 'sets' : 'links'));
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
    /** @type {Map<string, import('../../types').LayoutSpec[]>} */
    const layoutsByTable = new Map();
    /** @param {string} t @param {import('../../types').LayoutSpec} l */
    const addLayout = (t, l) => {
        const list = layoutsByTable.get(t) || [];
        list.push(l);
        layoutsByTable.set(t, list);
    };
    for (const l of specLayout || []) {
        if (!l || typeof l !== 'object' || typeof l.type !== 'string') continue;
        // A scoped layout (`layout.network.*`, `layout.hierarchy.*`) places the
        // nodes its links table joins.
        if (l.needs) {
            const links = linksFor(l);
            if (links) addLayout(links.nodes, { ...l, links: links.table });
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
        .map((c) => /** @type {(row: any, i: number, rows: any[]) => boolean} */ (/** @type {any} */ (c).holds));
    const setsContained = !!setsNodes && (layoutsByTable.get(setsNodes) || []).some((l) => l.pass === 'setsContain');
    /**
     * Which rows may act as set containers (`constraints.sets({ set })`). Null when unrestricted.
     * @type {((row: any, i: number, rows: any[]) => boolean) | null}
     */
    const setsContainsRule = setsNodes && setsConstraintHolders.length
        ? (row, i, rows) => setsConstraintHolders.every((fn) => !!fn(row, i, rows))
        : null;

    // ── Container eligibility (hierarchy only) ──────────────────────────────
    const nesting = nestingOf(schemaSpec);
    const nestingConstraints = nesting ? constraintsIn(nesting.table) : [];
    // A nesting constraint that limits which nodes may hold others declares `holds`.
    const constraintParents = nestingConstraints
        .filter((c) => c && typeof c === 'object' && typeof c.holds === 'function')
        .map((c) => /** @type {(row: any, i: number, rows: any[]) => boolean} */ (/** @type {any} */ (c).holds));

    /** Does `mark.contains` entry `m` accept row `i` (it must box the row and pass `where`)? */
    const markContainsMatches = (/** @type {typeof markContains[0]} */ m, /** @type {any} */ row, /** @type {number} */ i, /** @type {any[]} */ rows) => {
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
     * @type {((row: any, i: number, rows: any[]) => boolean) | null}
     */
    const containsRule = hierarchyNodes && (constraintParents.length || markContains.length)
        ? (row, i, rows) => {
            if (constraintParents.length && !constraintParents.every((fn) => !!fn(row, i, rows))) return false;
            if (markContains.length && !markContains.some((m) => markContainsMatches(m, row, i, rows))) return false;
            return true;
        }
        : null;

    /**
     * Chart-side nesting gate for `mark.contains` sugar (mirrors `constraints.contain`
     * for marks that declared `contains`, without mutating a shared dataset).
     * @type {((nestRows: any[], nodeRows: any[]) => boolean) | null}
     */
    const markContainsGate = hierarchyNodes && markContains.length && nesting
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
     * @param {import('../../types').LayoutSpec} l
     * @param {Record<string, any[]>} tables
     * @param {any[]} nodeRows
     * @param {((i: number) => boolean) | null} [takes]
     * @returns {[number, number, number][]}
     */
    const linkEdges = (l, tables, nodeRows, takes = null) => {
        const links = linksIn(schemaSpec, l.links);
        const key = links ? links.key : null;
        if (!links || !key || !links.source || !links.target) return [];
        const { source, target } = links;
        /** @type {Map<any, number>} */
        const at = new Map();
        nodeRows.forEach((row, i) => { if (row && !at.has(row[key])) at.set(row[key], i); });
        const tree = takes && contained && nesting && nesting.nodes === links.nodes
            ? treeOf(schemaSpec, { ...tables, [links.nodes]: nodeRows })
            : null;
        /** @param {number | undefined} i */
        const lift = (i) => {
            if (i === undefined || !takes) return i;
            /** @type {number | null} */
            let k = i;
            while (k !== null && !takes(k)) k = tree ? tree.parentOf(k) : null;
            return k === null ? undefined : k;
        };
        /** @type {[number, number, number][]} */
        const out = [];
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
     * @param {import('../../types').LayoutSpec} l
     * @param {number} li the link's row
     * @param {Record<string, any[]>} tables
     * @returns {{ w: number, h: number } | null}
     */
    const linkLabel = (l, li, tables) => {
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
    /** @type {Map<string, any>} */
    const tableConfigs = new Map();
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
        /** @type {Map<string, any[]>} */
        const glyphParts = new Map();
        for (const f of features) {
            if (!f || !f.glyph || f.views === 'scale' || f.table !== table || typeof f.nodeBox !== 'function') continue;
            if (!glyphParts.has(f.glyph)) glyphParts.set(f.glyph, []);
            /** @type {any[]} */ (glyphParts.get(f.glyph)).push(f);
        }
        /** @type {((row: any, i: number, rows: any[]) => any) | null} */
        const extentRule = glyphParts.size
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
            .map((l) => ({ fn: /** @type {any} */ (l.apply), where: l.options && typeof l.options.where === 'function' ? l.options.where : null }));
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
         * @type {((row: any, i: number, rows: any[]) => { padding: import('../fit.js').Sides, fit: import('../fit.js').FitAxes } | null) | null}
         */
        const containOf = isHierarchy
            ? (row, i, rows) => {
                let matched = false;
                let padding;
                /** @type {boolean | 'x' | 'y'} */
                let fit = false;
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
         * @type {((parentIndex: number | null, rows: any[]) => { arrange: string, gap: number, columns: number | null, keep: 'angle' | 'distance', where: ((d: any, i: number, rows: any[]) => boolean) | null, stretch: boolean } | null) | null}
         */
        const arrangeOf = arrangeLayouts.length
            ? (parentIndex, rows) => {
                let hit = null;
                for (const l of arrangeLayouts) {
                    if (!scopeTakes(l, parentIndex, rows, isHierarchy)) continue;
                    const opt = l.options || {};
                    hit = {
                        arrange: /** @type {string} */ (l.arrange),
                        gap: typeof opt.gap === 'number' ? opt.gap : DEFAULT_GAP,
                        columns: typeof opt.columns === 'number' && opt.columns >= 1 ? Math.floor(opt.columns) : null,
                        keep: /** @type {'angle' | 'distance'} */ (opt.keep === 'angle' ? 'angle' : 'distance'),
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
         * @type {((row: any, i: number, rows: any[], parentIndex: number | null) => number | null) | null}
         */
        const dodgeRule = dodgeLayouts.length
            ? (row, i, rows, parentIndex) => {
                /** @type {number | null} */
                let gap = null;
                for (const l of dodgeLayouts) {
                    if (!scopeTakes(l, parentIndex, rows, isHierarchy)) continue;
                    const opt = l.options || {};
                    if (typeof opt.where === 'function' && !opt.where(row, i, rows)) continue;
                    gap = typeof opt.gap === 'number' ? opt.gap : DEFAULT_GAP;
                }
                return gap;
            }
            : null;

        /** @type {((row: any, i: number, rows: any[]) => { padding: import('../fit.js').Sides, fit: import('../fit.js').FitAxes } | null) | null} */
        const setsContainOf = isSets
            ? (row, i, rows) => {
                let matched = false;
                let padding;
                /** @type {boolean | 'x' | 'y'} */
                let fit = true;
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
                }
                : null,
            // A network or sets layout places nodes by their links/memberships, so a write there re-settles it.
            follows: [...new Set([
                ...graphLayouts.filter((l) => l.pass === 'network' && l.links).map((l) => /** @type {string} */ (l.links)),
                ...setsFollows,
            ])],
        });
    }

    const layoutTables = [...tableConfigs.keys()];
    const hasLayout = layoutTables.length > 0;

    // A `fold` channel on the hierarchy's node mark (engine/fold.js).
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
    /** @param {Record<string, any[]>} tables @returns {Set<any>} */
    const holdersOf = (tables) => {
        const out = new Set();
        if (nesting && tables) for (const r of tables[nesting.table] || []) if (r && r[nesting.parent] != null) out.add(r[nesting.parent]);
        if (setsSpec && tables) for (const r of tables[setsSpec.table] || []) if (r && r[setsSpec.set] != null) out.add(r[setsSpec.set]);
        return out;
    };
    /** @type {Set<any>} */
    let holders = holdersOf(chart.tables);
    /** @param {Record<string, any[]>} tables @param {string} [forTable] @returns {Set<number> | null} */
    const emptiedIn = (tables, forTable) => {
        if (!holders.size) return null;
        const specX = forTable && setsSpec && setsSpec.nodes === forTable ? setsSpec : nesting;
        if (!specX) return null;
        const now = holdersOf(tables);
        /** @type {Set<number>} */
        const out = new Set();
        (tables[specX.nodes] || []).forEach((row, i) => {
            if (row && holders.has(row[specX.key]) && !now.has(row[specX.key])) out.add(i);
        });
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
     * @param {string} table @param {any[]} was the rows before settling @param {any[]} rows
     * @returns {any[]}
     */
    const keepConstraints = (table, was, rows) => {
        if (rows === was || !constraintsIn(table).length) return rows;
        // The columns the layout wrote, so a rule with no `field` of its own covers them.
        /** @type {Set<string>} */
        const fields = new Set();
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
     * @param {Record<string, any[]>} from
     * @param {any[] | null} before @param {Set<number> | null} frozen
     * @param {{ since?: any[] | null, anchors?: number[] | null, preview?: boolean, draft?: boolean, keepSize?: Set<number> | null, yields?: Set<number> | null } | null} [dodge]
     *   `draft`: the inline editor's draft. Spaced as a commit, but the graph layouts wait for the commit.
     * @param {string | null} [table]
     * @returns {any[]}
     */
    const settledNodes = (from, before, frozen, dodge = null, table = hierarchyNodes || layoutTables[0] || null) => {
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
        const ownBox = (/** @type {any} */ row, /** @type {number} */ i, /** @type {any[]} */ rows) => {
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
            holds: cfg.isHierarchy ? containsRule : (cfg.isSets ? setsContainsRule : null),
            extents: cfg.extentRule,
            graph: dodge && dodge.draft ? null : cfg.graph,
            spaceBox: folds ? fold.spaceBox(ownBox, opened) : null,
            setsContained: cfg.isSets,
            setsContainOf: cfg.setsContainOf,
            setsArrange: cfg.setsArrangeLayouts && cfg.setsArrangeLayouts.length ? cfg.setsArrangeLayouts : null,
            setsTable: setsSpec ? setsSpec.table : null,
        }));
    };

    /**
     * Settle one layout table (or every layout table when `table` is omitted) after
     * something changed it. A no-op when no layout applies.
     * @param {any[] | null} [before]
     * @param {Set<number> | null} [frozen]
     * @param {{ since?: any[] | null, anchors?: number[] | null, preview?: boolean, keepSize?: Set<number> | null, yields?: Set<number> | null } | null} [dodge]
     * @param {string | null} [table]
     * @returns {void}
     */
    const settleNodes = (before = null, frozen = heldStill(), dodge = null, table = null) => {
        if (!hasLayout) return;
        const targets = table ? (tableConfigs.has(table) ? [table] : []) : layoutTables;
        for (const t of targets) {
            chart.tables[t] = settledNodes(chart.tables, before, frozen, dodge, t);
        }
        holders = holdersOf(chart.tables);
    };

    /**
     * Settle outside a commit (a render, or the chart's first settle), only when
     * this chart owns the layout or outside data waits (core/dataset.js `layout`).
     * @returns {boolean} whether any table's rows changed
     */
    const settleOwn = () => {
        if (!hasLayout) return false;
        const turn = deps.settleTurn(chart.stroking);
        if (!turn) { holders = holdersOf(chart.tables); return false; }
        let moved = false;
        for (const t of layoutTables) {
            const was = chart.tables[t];
            chart.tables[t] = settledNodes(chart.tables, null, heldStill(), turn.space ? {} : null, t);
            if (chart.tables[t] !== was) moved = true;
        }
        holders = holdersOf(chart.tables);
        return moved;
    };

    /**
     * The node rows a nest or sets drag is carrying, or null.
     * @returns {number[] | null}
     */
    const inFlight = () => {
        if (!hierarchyNodes && !setsNodes) return null;
        /** @type {number[] | null} */
        let out = null;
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
     * @returns {Set<number> | null}
     */
    const heldStill = () => {
        const flying = inFlight();
        if (!flying) return null;
        /** @type {Set<number>} */
        const out = new Set();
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

    /** @param {string} table @returns {any[]} */
    const boxHostsOf = (table) => (tableConfigs.get(table) ? tableConfigs.get(table).hosts : []);

    /**
     * The layout table a write to `table` settles: the table itself, or the one
     * whose layout follows it (a network's nodes follow its links). Null for none.
     * @param {string} table
     * @returns {string | null}
     */
    const layoutTableFor = (table) => {
        if (tableConfigs.has(table)) return table;
        for (const [t, cfg] of tableConfigs) if (cfg.follows.includes(table)) return t;
        return null;
    };

    /**
     * Which axes are fitted for `row` in `table` (used by compute.js for the size lock).
     * @param {string} table @param {any} row @param {number} i @param {any[]} rows
     * @returns {import('../fit.js').FitAxes}
     */
    const fitAxesAt = (table, row, i, rows) => {
        const cfg = tableConfigs.get(table);
        const cSpec = cfg && cfg.containOf ? cfg.containOf(row, i, rows)
            : (cfg && cfg.setsContainOf ? cfg.setsContainOf(row, i, rows) : null);
        return cSpec ? cSpec.fit : { x: false, y: false };
    };

    return {
        hasLayout, layoutTables, layoutTableFor, boxHosts, boxHostsOf, fitAxesAt,
        nodeBoxRule, nodePortsRule, containsRule, markContainsGate, contained,
        setsContainsRule, setsContained,
        settleNodes, settleOwn, settledNodes, inFlight, heldStill, fold,
    };
}
