// @ts-check
// repair.js — deterministic spec normalizer for agent-generated JSON specs.
//
// Never mutates its input. In default mode (`lossy: false`), only applies
// unambiguous structural repairs (singular root keys, bare objects in array
// slots, misplaced `constraints`/`domain`, string edit/widget shorthands,
// canonical case fixes, and Vega-Lite/D3 `color`/`r` aliases).
// With `lossy: true`, also repairs numeric seed/width violations.

import {
    MARK_OPTIONS, MARK_UNIVERSAL_OPTIONS, MARK_SHORTHANDS,
    EDIT_OPTIONS, CONSTRAINT_OPTIONS, GUIDE_OPTIONS, ELEMENT_OPTIONS,
    LAYOUT_OPTIONS, LOOK_OPTIONS, WIDGET_OPTIONS,
    SPEC_SLOTS, SPEC_OPAQUE, baseMark, baseElement,
} from '../vocabulary.js';
import { NAMESPACES } from '../json/index.js';
import { keywordTables } from '../json/keywords.js';
import { normalizeSchema } from '../core/schema.js';
import { CARD_WIDTH } from './audit.js';

/**
 * @typedef {{ path: string, action: string, message: string, lossy: boolean }} SpecRepair
 * @typedef {{ lossy?: boolean, maxWidth?: number }} RepairOptions
 * @typedef {{ spec: any, repairs: SpecRepair[], unfixed: string[] }} RepairResult
 */

/** @type {import('../json/keywords.js').KeywordTables | null} */
let cachedTables = null;
function getTables() {
    return cachedTables || (cachedTables = keywordTables(NAMESPACES));
}

/** @param {any} v @returns {v is Record<string, any>} */
function isPlain(v) {
    if (v == null || typeof v !== 'object' || Array.isArray(v)) return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
}

/** @param {any} v */
function deepClone(v) {
    try {
        return structuredClone(v);
    } catch {
        return JSON.parse(JSON.stringify(v));
    }
}

/** Case-insensitive exact keyword lookup in `spaces`.
 *  @param {string} raw @param {string[]} spaces @returns {string | null} */
function canonicalKeyword(raw, spaces) {
    const tables = getTables();
    for (const s of spaces) {
        if (tables[s] && tables[s].has(raw)) return raw;
    }
    const lower = raw.toLowerCase();
    for (const s of spaces) {
        const tbl = tables[s];
        if (!tbl) continue;
        for (const key of tbl.keys()) {
            if (key.toLowerCase() === lower) return key;
        }
    }
    return null;
}

/** Known singular → plural root key slips. @type {Record<string, string>} */
const ROOT_PLURAL = {
    mark: 'marks',
    constraint: 'constraints',
    guide: 'guides',
    element: 'elements',
    look: 'looks',
};

/** Top-level array slots that accept a list of descriptors. */
const ROOT_ARRAY_SLOTS = ['marks', 'constraints', 'guides', 'elements', 'looks', 'layout'];

/**
 * Hoist a misplaced `domain` from a channel into `spec.schema[field]`.
 * @param {Record<string, any>} spec
 * @param {string} field
 * @param {any} domain
 * @returns {boolean} true if hoisted cleanly without conflicting with an existing domain
 */
function hoistDomain(spec, field, domain) {
    if (!Array.isArray(domain) || !domain.length) return false;
    if (!spec.schema) spec.schema = {};
    if (!isPlain(spec.schema)) return false;

    // Multi-table schema: only hoist when there is a single obvious primary table.
    let target = spec.schema;
    if (spec.schema.structure && isPlain(spec.schema.tables)) {
        const tableNames = Object.keys(spec.schema.tables);
        if (tableNames.length !== 1) return false;
        const entry = spec.schema.tables[tableNames[0]];
        target = isPlain(entry) && isPlain(entry.fields) ? entry.fields : entry;
        if (!isPlain(target)) return false;
    }

    const existing = target[field];
    if (existing === undefined) {
        const isNumPair = domain.length === 2 && domain.every((v) => v === null || typeof v === 'number');
        const isStrings = domain.every((v) => typeof v === 'string');
        if (isNumPair || isStrings) {
            target[field] = domain;
        } else {
            target[field] = { type: 'categorical', domain };
        }
        return true;
    }
    if (typeof existing === 'string') {
        target[field] = { type: existing, domain };
        return true;
    }
    if (isPlain(existing) && existing.domain === undefined) {
        existing.domain = domain;
        return true;
    }
    return false;
}

/**
 * Normalize a single descriptor (mark, edit, constraint, guide, etc.) in place on a cloned spec.
 * @param {any} node
 * @param {string[]} spaces
 * @param {string} path
 * @param {Record<string, any>} rootSpec
 * @param {SpecRepair[]} repairs
 */
function repairDescriptor(node, spaces, path, rootSpec, repairs) {
    if (!isPlain(node)) return;

    // Canonicalize keyword casing (e.g. `bary` -> `barY`, `maintainsum` -> `maintainSum`).
    if (typeof node.type === 'string') {
        const canon = canonicalKeyword(node.type, spaces);
        if (canon && canon !== node.type) {
            const old = node.type;
            node.type = canon;
            repairs.push({
                path: `${path}.type`,
                action: 'canonicalize-keyword',
                message: `Renamed keyword "${old}" to "${canon}".`,
                lossy: false,
            });
        }
    }

    const isMark = spaces.includes('plot') && typeof node.type === 'string' && getTables().plot.has(node.type);

    if (isMark) {
        const base = baseMark(node.type);
        const markKnown = new Set([
            ...MARK_UNIVERSAL_OPTIONS,
            ...MARK_SHORTHANDS,
            ...(base && MARK_OPTIONS[base] ? MARK_OPTIONS[base] : []),
        ]);

        // Standard Vega-Lite/D3 alias: `color` -> `fill`, `r` -> `size`.
        if ('color' in node && !('fill' in node) && !markKnown.has('color')) {
            node.fill = node.color;
            delete node.color;
            repairs.push({
                path: `${path}.color`,
                action: 'rename-alias',
                message: 'Renamed mark option "color" to "fill".',
                lossy: false,
            });
        }
        if ('r' in node && !('size' in node) && !markKnown.has('r')) {
            node.size = node.r;
            delete node.r;
            repairs.push({
                path: `${path}.r`,
                action: 'rename-alias',
                message: 'Renamed mark option "r" to "size".',
                lossy: false,
            });
        }

        // Misplaced `constraints` on a mark -> hoist to root `spec.constraints`.
        if ('constraints' in node && node.constraints != null) {
            const moved = Array.isArray(node.constraints) ? node.constraints : [node.constraints];
            delete node.constraints;
            if (!Array.isArray(rootSpec.constraints)) rootSpec.constraints = rootSpec.constraints ? [rootSpec.constraints] : [];
            rootSpec.constraints.push(...moved);
            repairs.push({
                path: `${path}.constraints`,
                action: 'hoist-constraints',
                message: 'Moved mark-level "constraints" to top-level "constraints".',
                lossy: false,
            });
        }

        // Singular `edit` on a mark -> `edits: [edit]`.
        if ('edit' in node && !('edits' in node) && node.edit != null) {
            node.edits = Array.isArray(node.edit) ? node.edit : [node.edit];
            delete node.edit;
            repairs.push({
                path: `${path}.edit`,
                action: 'pluralize-key',
                message: 'Moved mark-level "edit" into "edits" array.',
                lossy: false,
            });
        }

        // Bare object in `edits` or `parts` -> wrap in array.
        for (const arrKey of ['edits', 'parts']) {
            if (isPlain(node[arrKey])) {
                node[arrKey] = [node[arrKey]];
                repairs.push({
                    path: `${path}.${arrKey}`,
                    action: 'wrap-array',
                    message: `Wrapped single object in "${arrKey}" into an array.`,
                    lossy: false,
                });
            }
        }

        // String shorthand inside `edits`: ["move"] -> [{ type: "move" }].
        if (Array.isArray(node.edits)) {
            node.edits = node.edits.map((e, i) => {
                if (typeof e === 'string') {
                    const canon = canonicalKeyword(e, ['edit']);
                    if (canon) {
                        repairs.push({
                            path: `${path}.edits[${i}]`,
                            action: 'expand-shorthand',
                            message: `Expanded edit string "${e}" to { "type": "${canon}" }.`,
                            lossy: false,
                        });
                        return { type: canon };
                    }
                }
                return e;
            });
            node.edits.forEach((/** @type {any} */ e, /** @type {number} */ i) => repairDescriptor(e, ['edit'], `${path}.edits[${i}]`, rootSpec, repairs));
        }

        // Channels normalization.
        if (isPlain(node.channels)) {
            if ('color' in node.channels && !('fill' in node.channels)) {
                node.channels.fill = node.channels.color;
                delete node.channels.color;
                repairs.push({
                    path: `${path}.channels.color`,
                    action: 'rename-alias',
                    message: 'Renamed channel "color" to "fill".',
                    lossy: false,
                });
            }
            if ('r' in node.channels && !('size' in node.channels)) {
                node.channels.size = node.channels.r;
                delete node.channels.r;
                repairs.push({
                    path: `${path}.channels.r`,
                    action: 'rename-alias',
                    message: 'Renamed channel "r" to "size".',
                    lossy: false,
                });
            }

            for (const [ch, cspec] of Object.entries(node.channels)) {
                if (!isPlain(cspec)) continue;
                const chPath = `${path}.channels.${ch}`;

                // Misplaced `domain` on a channel -> hoist into `spec.schema[field]`.
                if ('domain' in cspec && typeof cspec.field === 'string') {
                    if (hoistDomain(rootSpec, cspec.field, cspec.domain)) {
                        delete cspec.domain;
                        repairs.push({
                            path: `${chPath}.domain`,
                            action: 'hoist-domain',
                            message: `Moved channel "${ch}" domain onto schema.${cspec.field}.`,
                            lossy: false,
                        });
                    }
                }

                // String edit shorthand on channel: `edit: "move"` -> `edit: { type: "move" }`.
                if (typeof cspec.edit === 'string') {
                    const canon = canonicalKeyword(cspec.edit, ['edit']);
                    if (canon) {
                        const old = cspec.edit;
                        cspec.edit = { type: canon };
                        repairs.push({
                            path: `${chPath}.edit`,
                            action: 'expand-shorthand',
                            message: `Expanded channel edit string "${old}" to { "type": "${canon}" }.`,
                            lossy: false,
                        });
                    }
                }
                if (isPlain(cspec.edit)) {
                    repairDescriptor(cspec.edit, ['edit'], `${chPath}.edit`, rootSpec, repairs);
                }
            }
        }

        // Recursive composite parts.
        if (Array.isArray(node.parts)) {
            node.parts.forEach((p, i) => repairDescriptor(p, ['plot', 'elements'], `${path}.parts[${i}]`, rootSpec, repairs));
        }
    }

    // Recurse into edit-level `constrain`.
    if (spaces.includes('edit') && 'constrain' in node && node.constrain != null) {
        if (isPlain(node.constrain)) {
            repairDescriptor(node.constrain, ['constraints'], `${path}.constrain`, rootSpec, repairs);
        } else if (Array.isArray(node.constrain)) {
            node.constrain.forEach((c, i) => repairDescriptor(c, ['constraints'], `${path}.constrain[${i}]`, rootSpec, repairs));
        }
    }
}

/**
 * Apply optional lossy repairs (clamping width, normalizing seeds to meet clamp/domain/maintainSum).
 * @param {Record<string, any>} spec
 * @param {RepairOptions} options
 * @param {SpecRepair[]} repairs
 */
function applyLossyRepairs(spec, options, repairs) {
    const maxWidth = options.maxWidth;
    if (typeof maxWidth === 'number' && typeof spec.width === 'number' && spec.width > maxWidth) {
        const old = spec.width;
        spec.width = maxWidth;
        repairs.push({
            path: 'width',
            action: 'clamp-width',
            message: `Clamped width from ${old} to ${maxWidth}.`,
            lossy: true,
        });
    }
    if (typeof maxWidth === 'number' && Array.isArray(spec.charts)) {
        spec.charts.forEach((c, ci) => {
            if (isPlain(c) && typeof c.width === 'number' && c.width > maxWidth) {
                const old = c.width;
                c.width = maxWidth;
                repairs.push({
                    path: `charts[${ci}].width`,
                    action: 'clamp-width',
                    message: `Clamped width in charts[${ci}] from ${old} to ${maxWidth}.`,
                    lossy: true,
                });
            }
        });
    }

    if (!Array.isArray(spec.data) || !spec.data.length) return;

    // Clamp numeric seeds to schema quantitative domains.
    if (spec.schema && isPlain(spec.schema)) {
        let canonical = null;
        try { canonical = normalizeSchema(spec.schema); } catch { /* ignore */ }
        const fields = canonical && canonical.tables[canonical.primary] && canonical.tables[canonical.primary].fields;
        if (fields) {
            for (const [f, def] of Object.entries(fields)) {
                if (!def || def.type !== 'quantitative' || !Array.isArray(def.domain) || def.domain.length !== 2) continue;
                const [d0, d1] = def.domain;
                const lo = typeof d0 === 'number' && typeof d1 === 'number' ? Math.min(d0, d1) : typeof d0 === 'number' ? d0 : null;
                const hi = typeof d0 === 'number' && typeof d1 === 'number' ? Math.max(d0, d1) : typeof d1 === 'number' ? d1 : null;
                let clamped = 0;
                for (const row of spec.data) {
                    if (!isPlain(row) || typeof row[f] !== 'number' || Number.isNaN(row[f])) continue;
                    const orig = row[f];
                    if (lo !== null && row[f] < lo) row[f] = lo;
                    if (hi !== null && row[f] > hi) row[f] = hi;
                    if (row[f] !== orig) clamped += 1;
                }
                if (clamped > 0) {
                    repairs.push({
                        path: `data.${f}`,
                        action: 'clamp-seeds',
                        message: `Clamped ${clamped} starting "${f}" value${clamped > 1 ? 's' : ''} into schema domain [${d0}, ${d1}].`,
                        lossy: true,
                    });
                }
            }
        }
    }

    // Repair clamp and maintainSum constraints on array data.
    if (!Array.isArray(spec.constraints)) return;
    for (let ci = 0; ci < spec.constraints.length; ci++) {
        const c = spec.constraints[ci];
        if (!isPlain(c)) continue;
        if (c.type === 'clamp') {
            const fields = Array.isArray(c.field) ? c.field : typeof c.field === 'string' ? [c.field] : [];
            const min = typeof c.min === 'number' ? c.min : null;
            const max = typeof c.max === 'number' ? c.max : null;
            for (const f of fields) {
                let clamped = 0;
                for (const row of spec.data) {
                    if (!isPlain(row) || typeof row[f] !== 'number' || Number.isNaN(row[f])) continue;
                    const orig = row[f];
                    if (min !== null && row[f] < min) row[f] = min;
                    if (max !== null && row[f] > max) row[f] = max;
                    if (row[f] !== orig) clamped += 1;
                }
                if (clamped > 0) {
                    repairs.push({
                        path: `constraints[${ci}]`,
                        action: 'clamp-seeds',
                        message: `Clamped ${clamped} starting "${f}" value${clamped > 1 ? 's' : ''} to clamp bounds.`,
                        lossy: true,
                    });
                }
            }
        } else if (c.type === 'maintainSum' && typeof c.total === 'number') {
            const field = typeof c.field === 'string' ? c.field : inferSingleEditableField(spec);
            if (!field) continue;
            const total = c.total;
            const cap = !c.strategy || c.strategy === 'cap';
            const sum = spec.data.reduce((s, r) => s + (isPlain(r) && typeof r[field] === 'number' ? r[field] : 0), 0);
            const eps = 1e-6 * Math.max(1, Math.abs(total));
            const needsFix = cap ? sum > total + eps : Math.abs(sum - total) > eps;
            if (!needsFix) continue;
            const count = spec.data.filter((r) => isPlain(r)).length;
            if (!count) continue;
            if (sum > 0) {
                const factor = total / sum;
                let acc = 0;
                const rows = spec.data.filter((r) => isPlain(r));
                rows.forEach((r, idx) => {
                    if (idx === rows.length - 1) {
                        r[field] = Math.round((total - acc) * 1e6) / 1e6;
                    } else {
                        const v = Math.round(((Number(r[field]) || 0) * factor) * 1e6) / 1e6;
                        r[field] = v;
                        acc += v;
                    }
                });
            } else {
                const each = Math.round((total / count) * 1e6) / 1e6;
                const rows = spec.data.filter((r) => isPlain(r));
                let acc = 0;
                rows.forEach((r, idx) => {
                    if (idx === rows.length - 1) r[field] = Math.round((total - acc) * 1e6) / 1e6;
                    else { r[field] = each; acc += each; }
                });
            }
            repairs.push({
                path: `constraints[${ci}]`,
                action: 'normalize-sum',
                message: `Scaled starting "${field}" values from ${+sum.toFixed(6)} to ${total} to satisfy maintainSum.`,
                lossy: true,
            });
        }
    }
}

/** @param {Record<string, any>} spec @returns {string | null} */
function inferSingleEditableField(spec) {
    /** @type {Set<string>} */
    const fields = new Set();
    const chartList = Array.isArray(spec.charts) ? spec.charts : [spec];
    for (const c of chartList) {
        if (!isPlain(c)) continue;
        const marks = Array.isArray(c.marks) ? c.marks.flat(Infinity) : [];
        for (const m of marks) {
            if (!isPlain(m) || !isPlain(m.channels)) continue;
            for (const ch of Object.values(m.channels)) {
                if (isPlain(ch) && typeof ch.field === 'string' && ch.edit) fields.add(ch.field);
            }
        }
    }
    return fields.size === 1 ? [...fields][0] : null;
}

/**
 * Deterministically normalize common LLM authoring slips in an ElicitJS JSON spec.
 * Never mutates `input`.
 *
 * @param {any} input
 * @param {RepairOptions} [options]
 * @returns {RepairResult}
 */
export function repairSpec(input, options = {}) {
    /** @type {SpecRepair[]} */
    const repairs = [];
    /** @type {string[]} */
    const unfixed = [];

    if (!isPlain(input)) {
        return { spec: input, repairs, unfixed: ['Spec must be a plain JSON object.'] };
    }

    /** @type {Record<string, any>} */
    const spec = deepClone(input);

    // 1. Singular root keys -> plural.
    for (const [singular, plural] of Object.entries(ROOT_PLURAL)) {
        if (singular in spec && !(plural in spec)) {
            spec[plural] = spec[singular];
            delete spec[singular];
            repairs.push({
                path: singular,
                action: 'pluralize-key',
                message: `Renamed top-level "${singular}" to "${plural}".`,
                lossy: false,
            });
        }
    }
    if ('scale' in spec && !('scales' in spec) && isPlain(spec.scale)) {
        spec.scales = spec.scale;
        delete spec.scale;
        repairs.push({
            path: 'scale',
            action: 'pluralize-key',
            message: 'Renamed top-level "scale" to "scales".',
            lossy: false,
        });
    }

    // 2. Widget string shorthand & casing.
    if (typeof spec.widget === 'string') {
        const canon = canonicalKeyword(spec.widget, ['widgets']);
        if (canon) {
            const old = spec.widget;
            spec.widget = { type: canon };
            repairs.push({
                path: 'widget',
                action: 'expand-shorthand',
                message: `Expanded widget string "${old}" to { "type": "${canon}" }.`,
                lossy: false,
            });
        }
    } else if (isPlain(spec.widget) && typeof spec.widget.type === 'string') {
        const canon = canonicalKeyword(spec.widget.type, ['widgets']);
        if (canon && canon !== spec.widget.type) {
            const old = spec.widget.type;
            spec.widget.type = canon;
            repairs.push({
                path: 'widget.type',
                action: 'canonicalize-keyword',
                message: `Renamed widget "${old}" to "${canon}".`,
                lossy: false,
            });
        }
    }

    // 3. Wrap bare descriptor objects in top-level array slots.
    for (const key of ROOT_ARRAY_SLOTS) {
        if (isPlain(spec[key])) {
            spec[key] = [spec[key]];
            repairs.push({
                path: key,
                action: 'wrap-array',
                message: `Wrapped single object in "${key}" into an array.`,
                lossy: false,
            });
        }
    }
    if (isPlain(spec.view) && isPlain(spec.view.edits)) {
        spec.view.edits = [spec.view.edits];
        repairs.push({
            path: 'view.edits',
            action: 'wrap-array',
            message: 'Wrapped single object in "view.edits" into an array.',
            lossy: false,
        });
    }

    // 3b. Repair multi-chart `spec.charts` entries (hoisting misplaced constraints/domains to root).
    if (isPlain(spec.charts)) {
        spec.charts = [spec.charts];
        repairs.push({
            path: 'charts',
            action: 'wrap-array',
            message: 'Wrapped single object in "charts" into an array.',
            lossy: false,
        });
    }
    if (Array.isArray(spec.charts)) {
        const CHART_ARRAY_SLOTS = ['marks', 'guides', 'elements', 'looks', 'layout'];
        const CHART_PLURAL = { mark: 'marks', guide: 'guides', element: 'elements', look: 'looks' };
        spec.charts.forEach((entry, ci) => {
            if (!isPlain(entry)) return;
            const cPath = `charts[${ci}]`;
            for (const [singular, plural] of Object.entries(CHART_PLURAL)) {
                if (singular in entry && !(plural in entry)) {
                    entry[plural] = entry[singular];
                    delete entry[singular];
                    repairs.push({
                        path: `${cPath}.${singular}`,
                        action: 'pluralize-key',
                        message: `Renamed "${singular}" to "${plural}" in ${cPath}.`,
                        lossy: false,
                    });
                }
            }
            if ('scale' in entry && !('scales' in entry) && isPlain(entry.scale)) {
                entry.scales = entry.scale;
                delete entry.scale;
                repairs.push({
                    path: `${cPath}.scale`,
                    action: 'pluralize-key',
                    message: `Renamed "scale" to "scales" in ${cPath}.`,
                    lossy: false,
                });
            }
            if ('constraints' in entry || 'constraint' in entry) {
                const raw = 'constraints' in entry ? entry.constraints : entry.constraint;
                const list = Array.isArray(raw) ? raw : isPlain(raw) ? [raw] : [];
                if (list.length) {
                    if (!Array.isArray(spec.constraints)) spec.constraints = spec.constraints ? [spec.constraints] : [];
                    spec.constraints.push(...list);
                    repairs.push({
                        path: `${cPath}.${'constraints' in entry ? 'constraints' : 'constraint'}`,
                        action: 'hoist-constraints',
                        message: `Hoisted ${list.length} constraint(s) from ${cPath} to root spec.constraints.`,
                        lossy: false,
                    });
                }
                delete entry.constraints;
                delete entry.constraint;
            }
            for (const key of CHART_ARRAY_SLOTS) {
                if (isPlain(entry[key])) {
                    entry[key] = [entry[key]];
                    repairs.push({
                        path: `${cPath}.${key}`,
                        action: 'wrap-array',
                        message: `Wrapped single object in "${cPath}.${key}" into an array.`,
                        lossy: false,
                    });
                }
                const slot = SPEC_SLOTS[key];
                if (!slot || !Array.isArray(entry[key])) continue;
                entry[key].forEach((item, i) => {
                    if (Array.isArray(item)) {
                        item.forEach((sub, j) => repairDescriptor(sub, slot.ns, `${cPath}.${key}[${i}][${j}]`, spec, repairs));
                    } else {
                        repairDescriptor(item, slot.ns, `${cPath}.${key}[${i}]`, spec, repairs);
                    }
                });
            }
            if (isPlain(entry.view) && isPlain(entry.view.edits)) {
                entry.view.edits = [entry.view.edits];
                repairs.push({
                    path: `${cPath}.view.edits`,
                    action: 'wrap-array',
                    message: `Wrapped single object in "${cPath}.view.edits" into an array.`,
                    lossy: false,
                });
            }
            if (isPlain(entry.view) && Array.isArray(entry.view.edits)) {
                entry.view.edits.forEach((e, i) => repairDescriptor(e, ['edit'], `${cPath}.view.edits[${i}]`, spec, repairs));
            }
        });
    }

    // 4. Recurse into top-level slot arrays.
    for (const key of ROOT_ARRAY_SLOTS) {
        const slot = SPEC_SLOTS[key];
        if (!slot || !Array.isArray(spec[key])) continue;
        spec[key].forEach((item, i) => {
            if (Array.isArray(item)) {
                item.forEach((sub, j) => repairDescriptor(sub, slot.ns, `${key}[${i}][${j}]`, spec, repairs));
            } else {
                repairDescriptor(item, slot.ns, `${key}[${i}]`, spec, repairs);
            }
        });
    }
    if (isPlain(spec.view) && Array.isArray(spec.view.edits)) {
        spec.view.edits.forEach((e, i) => repairDescriptor(e, ['edit'], `view.edits[${i}]`, spec, repairs));
    }

    // 5. Optional lossy repairs.
    if (options.lossy) {
        applyLossyRepairs(spec, { maxWidth: options.maxWidth ?? CARD_WIDTH, ...options }, repairs);
    }

    // Keep unused imports referenced for potential future checks without dead code:
    void EDIT_OPTIONS; void CONSTRAINT_OPTIONS; void GUIDE_OPTIONS; void ELEMENT_OPTIONS;
    void LAYOUT_OPTIONS; void LOOK_OPTIONS; void WIDGET_OPTIONS; void SPEC_OPAQUE; void baseElement;

    return { spec, repairs, unfixed };
}
