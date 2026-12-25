import { UI_OPTIONS } from '../vocabulary.ts';
import { rowsIn } from './bind.ts';
import { hoverGroup } from './hover.ts';
import { nearestView } from './place.ts';
import { warnUnknownUiOptions, warnUnknownNested, UI_NESTED } from './guard.ts';
import type { Chart, Datum, EditInfo, Point, SceneView, SetsUiOptions, UiPart } from '../types.ts';

/** Why a set is listed but can't be chosen. */
const REFUSED = 'The rules of this chart refuse this change';

/** Resolve the sets table and its key/end columns from the chart's canonical structure. */
function setsSchemaOf(
    chart: Chart,
    tableOpt: string | undefined,
): { nodes: string, sets: string, setCol: string, memberCol: string, keyCol: string } | null {
    const st = chart.getStructure();
    if (st.structure !== 'network') return null;
    const candidates = st.links.filter((l) => l.sets);
    const hit = tableOpt != null
        ? candidates.find((l) => l.table === tableOpt)
        : (candidates.length === 1 ? candidates[0] : null);
    if (!hit || !hit.source.key) return null;
    return {
        nodes: hit.source.table,
        sets: hit.table,
        setCol: hit.source.field,
        memberCol: hit.target.field,
        keyCol: hit.source.key,
    };
}

/**
 * Find the best label for row `i` using the chart's `text` scale field, falling
 * back to the node's key. Never hard-codes a column name.
 */
function labelOf(chart: Chart, row: Datum, keyCol: string): string {
    if (!row) return '';
    const textScale = chart.scale('text');
    const field = textScale && textScale.field;
    const v = field && row[field] != null && row[field] !== '' ? row[field] : row[keyCol];
    return v != null ? String(v) : '';
}

/** Find a named edit matching `type` (or an explicit `override` name). */
function editByType(chart: Chart, type: string, override: string | undefined, table?: string): EditInfo | null {
    const all = chart.edits();
    if (override != null) {
        return all.find((e) => e.name === override) || null;
    }
    return all.find((e) => e.type === type && e.name != null && (!table || e.table === table)) || null;
}

/**
 * Sets UI preset: laid over a sets chart via `ui.attach(chart, [ui.sets()])`.
 * - Hovering/selecting an item shows membership toggle chips for every set.
 * - Hovering/selecting a set shows Union, Intersect, Difference and Dissolve controls.
 * - Selecting 2+ items shows a batch bar: Add and Remove menus, and a new set of them.
 * A set a rule would refuse is listed, disabled (`control().accepts()`).
 *
 * Drives only named edits declared on the spec via `chart.control()`.
 */
export function sets(options: SetsUiOptions = {}): UiPart {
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
            const differenceEdit = editByType(chart, 'sets.difference', editNames && editNames.difference);
            const groupEdit = editByType(chart, 'sets.group', editNames && editNames.group);
            const removeEdit = editByType(chart, 'remove', editNames && editNames.remove, info.nodes);

            const allEdits = chart.edits();
            // Which mark(s) represent sets vs items, inferred from the spec's edits.
            const setMarks = new Set(allEdits
                .filter((e) => e.type === 'sets.union' || e.type === 'sets.intersect' || e.type === 'sets.difference')
                .map((e) => e.mark));
            const itemMarks = new Set(allEdits
                .filter((e) => e.type === 'sets.assign' || e.type === 'sets.join' || e.type === 'sets.leave' || e.type === 'sets.toggle' || e.type === 'sets.group')
                .map((e) => e.mark));

            /** All node views over the nodes table (bodies only). */
            const bodyViews = () => chart.scene({ table: info.nodes }).filter((v) => v.index != null && v.center && v.channel == null && v.type !== 'text');

            /**
             * The keys `constraints.sets({ set })` lets hold members, read off an edit
             * that takes a set, so an empty set counts. None when every node may.
             */
            const ruledSets = (nodeRows: Datum[]): Set<unknown> => {
                const taker = toggleEdit || unionEdit || intersectEdit || differenceEdit;
                const now = taker && chart.edits({ mark: taker.mark }).find((e) => e.name === taker.name);
                const domain = now && now.parameters[0] && now.parameters[0].domain;
                const keyed = nodeRows.filter((r) => r && r[info.keyCol] != null).length;
                return new Set(domain && domain.length < keyed ? domain : []);
            };

            /** Set row indices currently present in the chart. */
            const setRowIndices = () => {
                const memRows = rowsIn(chart, info.sets);
                const nodeRows = rowsIn(chart, info.nodes);
                const holders = ruledSets(nodeRows);
                for (const r of memRows) if (r && r[info.setCol] != null) holders.add(r[info.setCol]);
                const out: Set<number> = new Set();
                for (const v of bodyViews()) {
                    if (v.index == null) continue;
                    const row = nodeRows[v.index];
                    if (!row) continue;
                    if (setMarks.has(v.mark) || holders.has(row[info.keyCol])) out.add(v.index);
                }
                return [...out].sort((a, b) => a - b);
            };

            /** Is scene view `v` a set container? */
            const isSetView = (v: SceneView) => {
                if (v.index == null) return false;
                if (setMarks.has(v.mark) && !itemMarks.has(v.mark)) return true;
                if (itemMarks.has(v.mark) && !setMarks.has(v.mark)) return false;
                return setRowIndices().includes(v.index);
            };

            /** Set keys that row `memberIdx` currently belongs to. */
            const membershipsOf = (memberIdx: number) => {
                const nodeRows = rowsIn(chart, info.nodes);
                const row = nodeRows[memberIdx];
                if (!row) return new Set();
                const mKey = row[info.keyCol];
                const memRows = rowsIn(chart, info.sets);
                return new Set(memRows.filter((r) => r && r[info.memberCol] === mKey).map((r) => r[info.setCol]));
            };

            /** Keys reached from `key` along the memberships -> the key each was reached from. */
            const walk = (key: unknown, from: string, to: string): Map<unknown, unknown> => {
                const memRows = rowsIn(chart, info.sets).filter(Boolean);
                const seen: Map<unknown, unknown> = new Map();
                const queue = [key];
                while (queue.length) {
                    const at = queue.shift();
                    for (const r of memRows) {
                        if (r[from] !== at || r[to] === key || seen.has(r[to])) continue;
                        seen.set(r[to], at);
                        queue.push(r[to]);
                    }
                }
                return seen;
            };

            /** Every set row `i` is in, itself or through a set inside it -> what puts it there. */
            const setsAround = (i: number) => {
                const row = rowsIn(chart, info.nodes)[i];
                return row ? walk(row[info.keyCol], info.memberCol, info.setCol) : new Map();
            };

            /** Keys of the items in set row `setIdx`, through the sets inside it. */
            const itemsOf = (setIdx: number) => {
                const row = rowsIn(chart, info.nodes)[setIdx];
                const holders = new Set(rowsIn(chart, info.sets).map((r) => r && r[info.setCol]));
                const inside = row ? walk(row[info.keyCol], info.setCol, info.memberCol) : new Map();
                return new Set([...inside.keys()].filter((k) => !holders.has(k)));
            };

            /** The sets an edit would take on row `i` now: the rest break a rule, or change nothing. */
            const takenBy = (name: string, i: number): Set<unknown> => {
                const accepts = chart.control(name, i).accepts();
                return new Set((accepts && accepts.values) || []);
            };

            /** What the pointer is on. Both hover groups ask this, so one of them yields. */
            const underPointer = (point: Point) => chart.hit(point, { reach: Math.min(reach, 6) });

            const disposers: (() => void)[] = [];

            // ── 1. Item hover/select membership chips ────────────────────────
            if (showItems && toggleEdit && toggleEdit.name) {
                const toggleName = toggleEdit.name;
                const gap = chart.theme.ui.gap;
                const group = hoverGroup(ctx, {
                    find(point) {
                        const views = bodyViews().filter((v) => !isSetView(v) && !v.locked);
                        const under = underPointer(point);
                        // Yield to a set under the pointer, so only its own buttons show.
                        if (under && under.table === info.nodes && isSetView(under)) return null;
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
                    build(view, add, onClear) {
                        if (view.index == null) return;
                        const itemIdx = view.index;
                        const bar = doc.createElement('div');
                        bar.className = 'elicit-ui-chips';
                        // One chip per set, kept across renders so a pressed chip keeps its focus.
                        const chips: Map<unknown, HTMLButtonElement> = new Map();
                        const fill = () => {
                            const nodeRows = rowsIn(chart, info.nodes);
                            const current = membershipsOf(itemIdx);
                            const around = setsAround(itemIdx);
                            const taken = takenBy(toggleName, itemIdx);
                            const labels = new Map(nodeRows.map((r) => [r && r[info.keyCol], labelOf(chart, r, info.keyCol)]));
                            const shown: HTMLButtonElement[] = [];
                            for (const sIdx of setRowIndices()) {
                                const sRow = nodeRows[sIdx];
                                if (!sRow || sIdx === itemIdx) continue;
                                const sKey = sRow[info.keyCol];
                                let chip = chips.get(sKey);
                                if (!chip) {
                                    chip = doc.createElement('button');
                                    chip.type = 'button';
                                    chip.className = 'elicit-ui-chip';
                                    chip.addEventListener('click', (e) => {
                                        e.stopPropagation();
                                        if ((e.currentTarget as Element).getAttribute('aria-disabled') === 'true') return;
                                        chart.control(toggleName, itemIdx).set({ set: sKey });
                                    });
                                    chips.set(sKey, chip);
                                }
                                // In it through a set inside it: there is no membership of its own to undo.
                                const through = !current.has(sKey) && around.has(sKey);
                                const active = current.has(sKey) || through;
                                const refused = !taken.has(sKey);
                                chip.toggleAttribute('data-active', active);
                                chip.setAttribute('aria-pressed', String(active));
                                chip.setAttribute('aria-disabled', String(refused));
                                chip.title = through ? `In ${labels.get(sKey)} through ${labels.get(around.get(sKey))}` : (refused ? REFUSED : '');
                                chip.textContent = `${active ? '✓ ' : '+ '}${labelOf(chart, sRow, info.keyCol)}`;
                                shown.push(chip);
                            }
                            if (shown.length !== bar.childElementCount || shown.some((c, i) => bar.children[i] !== c)) bar.replaceChildren(...shown);
                        };
                        fill();
                        if (!bar.childElementCount) return;
                        onClear(chart.on('render', fill));
                        add(bar);
                    },
                });
                disposers.push(group.dispose);
            }

            // ── 2. Set hover/select action bar (Union / Intersect / Difference / Dissolve) ─
            if (showSets && (unionEdit || intersectEdit || differenceEdit || removeEdit)) {
                const gap = chart.theme.ui.gap;
                const group = hoverGroup(ctx, {
                    find(point) {
                        const views = bodyViews();
                        // Yield to an item directly under the pointer so item chips win.
                        const under = underPointer(point);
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
                                    : (view.center as Point);
                                const taken = takenBy(unionName, setIdx);
                                ctx.menu([
                                    { heading: `Union ${labelOf(chart, nodeRows[setIdx], info.keyCol)} ∪` },
                                    ...others.map((oIdx) => ({
                                        label: labelOf(chart, nodeRows[oIdx], info.keyCol),
                                        disabled: !taken.has(nodeRows[oIdx][info.keyCol]),
                                        onSelect: () => chart.control(unionName, setIdx).set({ with: nodeRows[oIdx][info.keyCol] }),
                                    })),
                                ], at);
                            });
                            add(btn);
                        }

                        // Intersect and difference both make a set from some of this one's members.
                        const extract = (edit: EditInfo | null, icon: string, label: string, sign: string, counts: (shared: boolean) => boolean) => {
                            if (!edit || !edit.name || !others.length) return;
                            const name = edit.name;
                            const btn = ctx.button({ icon, label });
                            btn.addEventListener('click', (e) => {
                                e.stopPropagation();
                                const at = view.box
                                    ? { x: view.box.x + view.box.width, y: view.box.y }
                                    : (view.center as Point);
                                const own = [...itemsOf(setIdx)];
                                const taken = takenBy(name, setIdx);
                                ctx.menu([
                                    { heading: `Extract ${labelOf(chart, nodeRows[setIdx], info.keyCol)} ${sign}` },
                                    ...others.map((oIdx) => {
                                        const theirs = itemsOf(oIdx);
                                        const key = nodeRows[oIdx][info.keyCol];
                                        return {
                                            label: `${labelOf(chart, nodeRows[oIdx], info.keyCol)} (${own.filter((k) => counts(theirs.has(k))).length})`,
                                            disabled: !taken.has(key),
                                            onSelect: () => chart.control(name, setIdx).set({ with: key }),
                                        };
                                    }),
                                ], at);
                            });
                            add(btn);
                        };
                        extract(intersectEdit, 'intersect', 'Intersect with…', '∩', (shared) => shared);
                        extract(differenceEdit, 'difference', 'Subtract…', '∖', (shared) => !shared);

                        // Not where a rule would refuse it (`minSets`: a member would be left in no set).
                        const removable = removeEdit && chart.edits({ mark: removeEdit.mark, index: setIdx })
                            .some((e) => e.name === removeEdit.name && e.available);
                        if (removeEdit && removeEdit.name && removable) {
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
            if (showSelection && ((toggleEdit && toggleEdit.name) || (groupEdit && groupEdit.name))) {
                const toggleName = toggleEdit && toggleEdit.name;
                const groupName = groupEdit && groupEdit.name;
                const selBar = doc.createElement('div');
                selBar.className = 'elicit-ui-chips';
                selBar.hidden = true;
                let shown = false;
                const offPlace = ctx.place(
                    selBar,
                    // Placing an element shows it, so an unused bar has nowhere to be.
                    () => {
                        if (!shown) return null;
                        const m = chart.metrics();
                        return { x: m.innerWidth / 2, y: m.innerHeight - 10 };
                    },
                    { at: 'top', offset: 0 }
                );
                let indices: number[] = [];
                // Each item may take the change, but not all of them at once (`maxMembers`).
                const tell = (done: { status: string }) => {
                    note.textContent = done.status === 'rejected' ? REFUSED : '';
                    note.hidden = done.status !== 'rejected';
                };
                /**
                 * Every set, with how many of the picked items it has when it has some, and
                 * disabled where their change would be refused or change nothing.
                 */
                const openSets = (name: string, action: 'add' | 'remove') => {
                    const nodeRows = rowsIn(chart, info.nodes);
                    const picked = indices.map((i) => ({ has: membershipsOf(i), around: setsAround(i), taken: takenBy(name, i) }));
                    const members = indices;
                    const m = chart.metrics();
                    ctx.menu(setRowIndices().map((sIdx) => {
                        const key = nodeRows[sIdx][info.keyCol];
                        const within = picked.filter((p) => p.around.has(key));
                        const change = action === 'remove' ? picked.filter((p) => p.has.has(key)) : picked.filter((p) => !p.around.has(key));
                        const label = labelOf(chart, nodeRows[sIdx], info.keyCol);
                        return {
                            label: within.length ? `${label} (${within.length} of ${picked.length})` : label,
                            disabled: !change.length || !change.every((p) => p.taken.has(key)),
                            onSelect: () => tell(chart.control(name, members[0]).perform({ set: key, action, members })),
                        };
                    }), { x: m.innerWidth / 2, y: m.innerHeight - 36 });
                };
                const chip = (label: string, press: () => void) => {
                    const el = doc.createElement('button');
                    el.type = 'button';
                    el.className = 'elicit-ui-chip';
                    el.textContent = label;
                    el.addEventListener('click', (e) => { e.stopPropagation(); press(); });
                    selBar.append(el);
                    return el;
                };
                const addBtn = toggleName ? chip('', () => openSets(toggleName, 'add')) : null;
                if (toggleName) chip('− Remove from set…', () => openSets(toggleName, 'remove'));
                if (groupName) chip('New set', () => tell(chart.control(groupName, indices[0]).perform({ members: indices })));
                const note = doc.createElement('span');
                note.className = 'elicit-ui-note';
                note.setAttribute('role', 'status');
                note.hidden = true;
                selBar.append(note);
                const updateSel = () => {
                    const picked = bodyViews().filter((v) => !isSetView(v) && !v.locked && v.selected);
                    const now = [...new Set(picked.map((v) => (v.index as number)))];
                    const same = now.length === indices.length && now.every((i, k) => i === indices[k]);
                    const show = now.length >= 2 && (!!groupName || setRowIndices().length > 0);
                    if (same && show === shown) return;
                    indices = now;
                    note.hidden = true;
                    shown = show;
                    if (addBtn) addBtn.textContent = `+ Add ${indices.length} to set…`;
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
