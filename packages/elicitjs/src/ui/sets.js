// @ts-check
import { UI_OPTIONS } from '../vocabulary.js';
import { rowsIn } from './bind.js';
import { hoverGroup } from './hover.js';
import { nearestView } from './place.js';
import { warnUnknownUiOptions, warnUnknownNested, UI_NESTED } from './guard.js';

/** A table entry's columns in either spelling. @param {any} entry */
const columnsOf = (entry) => (entry && entry.fields) || entry || {};

/**
 * Resolve the sets table and its key/end columns from the chart's public schema.
 * @param {import('../types').Chart} chart
 * @param {string | undefined} tableOpt
 * @returns {{ nodes: string, sets: string, setCol: string, memberCol: string, keyCol: string } | null}
 */
function setsSchemaOf(chart, tableOpt) {
    const schema = /** @type {any} */ (chart.getSchema());
    if (!schema || schema.structure !== 'network' || !schema.tables) return null;
    const tables = schema.tables;
    const candidates = Object.entries(tables).filter(([, t]) => t && typeof t === 'object' && t.sets === true);
    const hit = tableOpt != null
        ? candidates.find(([n]) => n === tableOpt)
        : (candidates.length === 1 ? candidates[0] : null);
    if (!hit) return null;
    const [setsTable, setsEntry] = hit;
    const fields = columnsOf(setsEntry);
    const setCol = Object.keys(fields).find((f) => fields[f] && (fields[f].type === 'set' || fields[f].type === 'source'));
    const memberCol = Object.keys(fields).find((f) => fields[f] && (fields[f].type === 'member' || fields[f].type === 'target'));
    if (!setCol || !memberCol) return null;

    const nodesEntry = Object.entries(tables).find(([n, t]) => (t && t.role === 'nodes') || n === 'nodes');
    if (!nodesEntry) return null;
    const [nodesTable, nTable] = nodesEntry;
    const nFields = columnsOf(nTable);
    const keyCol = Object.keys(nFields).find((f) => nFields[f] && nFields[f].key === true);
    if (!keyCol) return null;
    return { nodes: nodesTable, sets: setsTable, setCol, memberCol, keyCol };
}

/**
 * Find the best label for row `i` using the chart's `text` scale field, falling
 * back to the node's key. Never hard-codes a column name.
 * @param {import('../types').Chart} chart
 * @param {any} row
 * @param {string} keyCol
 * @returns {string}
 */
function labelOf(chart, row, keyCol) {
    if (!row) return '';
    const textScale = chart.scale('text');
    const field = textScale && textScale.field;
    const v = field && row[field] != null && row[field] !== '' ? row[field] : row[keyCol];
    return v != null ? String(v) : '';
}

/**
 * Find a named edit matching `type` (or an explicit `override` name).
 * @param {import('../types').Chart} chart
 * @param {string} type
 * @param {string | undefined} override
 * @param {string} [table]
 * @returns {import('../types').EditInfo | null}
 */
function editByType(chart, type, override, table) {
    const all = chart.edits();
    if (override != null) {
        return all.find((e) => e.name === override) || null;
    }
    return all.find((e) => e.type === type && e.name != null && (!table || e.table === table)) || null;
}

/**
 * Sets UI preset: laid over a sets chart via `ui.attach(chart, [ui.sets()])`.
 * - Hovering/selecting an item shows membership toggle chips for every set.
 * - Hovering/selecting a set shows Union, Intersect and Dissolve controls.
 * - Selecting 2+ items shows a batch Add/Remove set menu bar.
 *
 * Drives only named edits declared on the spec via `chart.control()`.
 * @param {import('../types').SetsUiOptions} [options]
 * @returns {import('../types').UiPart}
 */
export function sets(options = {}) {
    warnUnknownUiOptions('sets', options, UI_OPTIONS.sets);
    const {
        table,
        items: showItems = true,
        sets: showSets = true,
        selection: showSelection = true,
        reach = 20,
        edits: editNames,
    } = options;
    if (editNames) warnUnknownNested('ui.sets edits', 'ui.sets edits', editNames, UI_NESTED.setsEdits);

    return {
        type: 'sets',
        mount(ctx) {
            const { chart, layer } = ctx;
            const doc = layer.ownerDocument;
            const info = setsSchemaOf(chart, table);
            if (!info) return;

            const toggleEdit = editByType(chart, 'sets.toggle', editNames && editNames.toggle);
            const unionEdit = editByType(chart, 'sets.union', editNames && editNames.union);
            const intersectEdit = editByType(chart, 'sets.intersect', editNames && editNames.intersect);
            const removeEdit = editByType(chart, 'remove', editNames && editNames.remove, info.nodes);

            const allEdits = chart.edits();
            // Which mark(s) represent sets vs items, inferred from the spec's edits.
            const setMarks = new Set(allEdits
                .filter((e) => e.type === 'sets.union' || e.type === 'sets.intersect')
                .map((e) => e.mark));
            const itemMarks = new Set(allEdits
                .filter((e) => e.type === 'sets.assign' || e.type === 'sets.join' || e.type === 'sets.leave' || e.type === 'sets.toggle')
                .map((e) => e.mark));

            /** All node views over the nodes table (bodies only). */
            const bodyViews = () => chart.scene({ table: info.nodes }).filter((v) => v.index != null && v.center && v.channel == null && v.type !== 'text');

            /** Set row indices currently present in the chart. */
            const setRowIndices = () => {
                const memRows = rowsIn(chart, info.sets);
                const nodeRows = rowsIn(chart, info.nodes);
                const holders = new Set(memRows.map((r) => r && r[info.setCol]).filter((k) => k != null));
                /** @type {Set<number>} */
                const out = new Set();
                for (const v of bodyViews()) {
                    if (v.index == null) continue;
                    const row = nodeRows[v.index];
                    if (!row) continue;
                    if (setMarks.has(v.mark) || holders.has(row[info.keyCol])) out.add(v.index);
                }
                return [...out].sort((a, b) => a - b);
            };

            /** Is scene view `v` a set container? @param {import('../types').SceneView} v */
            const isSetView = (v) => {
                if (v.index == null) return false;
                if (setMarks.has(v.mark) && !itemMarks.has(v.mark)) return true;
                if (itemMarks.has(v.mark) && !setMarks.has(v.mark)) return false;
                return setRowIndices().includes(v.index);
            };

            /** Set keys that row `memberIdx` currently belongs to. @param {number} memberIdx */
            const membershipsOf = (memberIdx) => {
                const nodeRows = rowsIn(chart, info.nodes);
                const row = nodeRows[memberIdx];
                if (!row) return new Set();
                const mKey = row[info.keyCol];
                const memRows = rowsIn(chart, info.sets);
                return new Set(memRows.filter((r) => r && r[info.memberCol] === mKey).map((r) => r[info.setCol]));
            };

            /** Member keys currently in set row `setIdx`. @param {number} setIdx */
            const membersOf = (setIdx) => {
                const nodeRows = rowsIn(chart, info.nodes);
                const row = nodeRows[setIdx];
                if (!row) return new Set();
                const sKey = row[info.keyCol];
                const memRows = rowsIn(chart, info.sets);
                return new Set(memRows.filter((r) => r && r[info.setCol] === sKey).map((r) => r[info.memberCol]));
            };

            /** @type {(() => void)[]} */
            const disposers = [];

            // ── 1. Item hover/select membership chips ────────────────────────
            if (showItems && toggleEdit && toggleEdit.name) {
                const toggleName = toggleEdit.name;
                const gap = chart.theme.ui.gap;
                const group = hoverGroup(ctx, {
                    find(point) {
                        const views = bodyViews().filter((v) => !isSetView(v) && !v.locked);
                        const under = chart.hit(point, { reach: Math.min(reach, 10) });
                        if (under) {
                            const direct = views.find((v) => v.index === under.index && v.mark === under.mark)
                                || views.find((v) => v.index === under.index);
                            if (direct) return direct;
                        }
                        return nearestView(views, point, reach);
                    },
                    resting() {
                        const picked = bodyViews().filter((v) => !isSetView(v) && !v.locked && v.selected);
                        if (picked.length !== 1) return null;
                        return picked[0];
                    },
                    same: (a, b) => a.index === b.index && a.mark === b.mark,
                    anchor: (v) => bodyViews().find((s) => s.index === v.index && s.mark === v.mark) || null,
                    placement: () => ({ at: 'top', offset: gap + 2 }),
                    build(view, add) {
                        if (view.index == null) return;
                        const itemIdx = view.index;
                        const nodeRows = rowsIn(chart, info.nodes);
                        const setsList = setRowIndices().filter((sIdx) => sIdx !== itemIdx);
                        if (!setsList.length) return;
                        const current = membershipsOf(itemIdx);
                        const bar = doc.createElement('div');
                        bar.className = 'elicit-ui-chips';
                        for (const sIdx of setsList) {
                            const sRow = nodeRows[sIdx];
                            if (!sRow) continue;
                            const sKey = sRow[info.keyCol];
                            const active = current.has(sKey);
                            const chip = doc.createElement('button');
                            chip.type = 'button';
                            chip.className = 'elicit-ui-chip';
                            if (active) chip.setAttribute('data-active', '');
                            chip.setAttribute('aria-pressed', String(active));
                            chip.textContent = `${active ? '✓ ' : '+ '}${labelOf(chart, sRow, info.keyCol)}`;
                            chip.addEventListener('click', (e) => {
                                e.stopPropagation();
                                chart.control(toggleName, itemIdx).set({ set: sKey });
                            });
                            bar.appendChild(chip);
                        }
                        add(bar);
                    },
                });
                disposers.push(group.dispose);
            }

            // ── 2. Set hover/select action bar (Union / Intersect / Dissolve) ─
            if (showSets && (unionEdit || intersectEdit || removeEdit)) {
                const gap = chart.theme.ui.gap;
                const group = hoverGroup(ctx, {
                    find(point) {
                        const views = bodyViews();
                        // Yield to an item directly under the pointer so item chips win.
                        const under = chart.hit(point, { reach: 6 });
                        if (under && under.table === info.nodes && !isSetView(under)) return null;
                        const setViews = views.filter((v) => isSetView(v) && !v.locked);
                        if (under) {
                            const direct = setViews.find((v) => v.index === under.index && v.mark === under.mark)
                                || setViews.find((v) => v.index === under.index);
                            if (direct) return direct;
                        }
                        return nearestView(setViews, point, reach);
                    },
                    resting() {
                        const picked = bodyViews().filter((v) => isSetView(v) && !v.locked && v.selected);
                        if (picked.length !== 1) return null;
                        return picked[0];
                    },
                    same: (a, b) => a.index === b.index && a.mark === b.mark,
                    anchor: (v) => bodyViews().find((s) => s.index === v.index && s.mark === v.mark) || null,
                    placement: () => ({ at: 'top-right', offset: gap }),
                    build(view, add) {
                        if (view.index == null) return;
                        const setIdx = view.index;
                        const nodeRows = rowsIn(chart, info.nodes);
                        const others = setRowIndices().filter((idx) => idx !== setIdx);

                        if (unionEdit && unionEdit.name && others.length) {
                            const unionName = unionEdit.name;
                            const btn = ctx.button({ icon: 'union', label: 'Union with…' });
                            btn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                const at = view.box
                                    ? { x: view.box.x + view.box.width, y: view.box.y }
                                    : /** @type {import('../types').Point} */ (view.center);
                                ctx.menu([
                                    { heading: `Union ${labelOf(chart, nodeRows[setIdx], info.keyCol)} ∪` },
                                    ...others.map((oIdx) => ({
                                        label: labelOf(chart, nodeRows[oIdx], info.keyCol),
                                        onSelect: () => chart.control(unionName, setIdx).set({ with: nodeRows[oIdx][info.keyCol] }),
                                    })),
                                ], at);
                            });
                            add(btn);
                        }

                        if (intersectEdit && intersectEdit.name && others.length) {
                            const intersectName = intersectEdit.name;
                            const ownMembers = membersOf(setIdx);
                            const btn = ctx.button({ icon: 'intersect', label: 'Intersect with…' });
                            btn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                const at = view.box
                                    ? { x: view.box.x + view.box.width, y: view.box.y }
                                    : /** @type {import('../types').Point} */ (view.center);
                                ctx.menu([
                                    { heading: `Extract ${labelOf(chart, nodeRows[setIdx], info.keyCol)} ∩` },
                                    ...others.map((oIdx) => {
                                        const otherMembers = membersOf(oIdx);
                                        let shared = 0;
                                        for (const k of ownMembers) if (otherMembers.has(k)) shared++;
                                        return {
                                            label: `${labelOf(chart, nodeRows[oIdx], info.keyCol)} (${shared})`,
                                            disabled: shared === 0,
                                            onSelect: () => chart.control(intersectName, setIdx).set({ with: nodeRows[oIdx][info.keyCol] }),
                                        };
                                    }),
                                ], at);
                            });
                            add(btn);
                        }

                        if (removeEdit && removeEdit.name) {
                            const removeName = removeEdit.name;
                            const btn = ctx.button({ icon: 'trash', label: 'Dissolve set', tone: 'danger' });
                            btn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                chart.control(removeName, setIdx).fire();
                            });
                            add(btn);
                        }
                    },
                });
                disposers.push(group.dispose);
            }

            // ── 3. Multi-select batch bar (when 2+ items are selected) ───────
            if (showSelection && toggleEdit && toggleEdit.name) {
                const toggleName = toggleEdit.name;
                const selBar = doc.createElement('div');
                selBar.className = 'elicit-ui-chips';
                selBar.hidden = true;
                const offPlace = ctx.place(
                    selBar,
                    () => {
                        const m = chart.metrics();
                        return { x: m.innerWidth / 2, y: m.innerHeight - 10 };
                    },
                    { at: 'top', offset: 0 }
                );
                const updateSel = () => {
                    const picked = bodyViews().filter((v) => !isSetView(v) && !v.locked && v.selected);
                    const indices = [...new Set(picked.map((v) => /** @type {number} */ (v.index)))];
                    const setsList = setRowIndices();
                    if (indices.length < 2 || !setsList.length) {
                        selBar.hidden = true;
                        return;
                    }
                    const nodeRows = rowsIn(chart, info.nodes);
                    selBar.innerHTML = '';
                    const addBtn = doc.createElement('button');
                    addBtn.type = 'button';
                    addBtn.className = 'elicit-ui-chip';
                    addBtn.textContent = `+ Add ${indices.length} to set…`;
                    addBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const m = chart.metrics();
                        ctx.menu(setsList.map((sIdx) => ({
                            label: labelOf(chart, nodeRows[sIdx], info.keyCol),
                            onSelect: () => chart.control(toggleName, indices[0]).set({
                                set: nodeRows[sIdx][info.keyCol], action: 'add', members: indices,
                            }),
                        })), { x: m.innerWidth / 2, y: m.innerHeight - 36 });
                    });
                    const remBtn = doc.createElement('button');
                    remBtn.type = 'button';
                    remBtn.className = 'elicit-ui-chip';
                    remBtn.textContent = `− Remove from set…`;
                    remBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const m = chart.metrics();
                        ctx.menu(setsList.map((sIdx) => ({
                            label: labelOf(chart, nodeRows[sIdx], info.keyCol),
                            onSelect: () => chart.control(toggleName, indices[0]).set({
                                set: nodeRows[sIdx][info.keyCol], action: 'remove', members: indices,
                            }),
                        })), { x: m.innerWidth / 2, y: m.innerHeight - 36 });
                    });
                    selBar.appendChild(addBtn);
                    selBar.appendChild(remBtn);
                    selBar.hidden = false;
                    ctx.refresh();
                };
                const offSel = chart.on('select', updateSel);
                const offRen = chart.on('render', updateSel);
                updateSel();
                disposers.push(() => { offSel(); offRen(); offPlace(); });
            }

            return () => { for (const d of disposers) d(); };
        },
    };
}
