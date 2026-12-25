// validate.ts — collect-all static validator for ElicitJS JSON specs.
//
// Walks the entire JSON spec without throwing on the first error, reporting
// every structural, keyword, option, expression, schema, catalog and design
// issue in one pass. Zero DOM required.

import {
    MARK_OPTIONS, MARK_UNIVERSAL_OPTIONS, MARK_SHORTHANDS,
    ELEMENT_OPTIONS, ELEMENT_UNIVERSAL_OPTIONS,
    GUIDE_OPTIONS, GUIDE_UNIVERSAL_OPTIONS,
    EDIT_OPTIONS, EDIT_UNIVERSAL_OPTIONS,
    CONSTRAINT_OPTIONS, CONSTRAINT_UNIVERSAL_OPTIONS,
    LAYOUT_OPTIONS, LAYOUT_UNIVERSAL_OPTIONS,
    LOOK_OPTIONS, LOOK_UNIVERSAL_OPTIONS,
    WIDGET_OPTIONS, WIDGET_UNIVERSAL_OPTIONS,
    SPEC_SLOTS, SPEC_FUNCTIONS, SPEC_POSITIONAL, SPEC_OPAQUE,
    baseMark, baseElement,
} from '../vocabulary.ts';
import { DATASET_KEYS, CHART_KEYS } from '../core/guards.ts';
import { normalizeSchema, normalizeData, isRefType, refTargetOf, linksIn } from '../core/schema.ts';
import { keyProblems, refProblems, linkProblems, referencedNodeTables } from '../core/relations.ts';
import { treeProblems } from '../core/hierarchy.ts';
import { setsProblems } from '../core/sets.ts';
import { optionTypes, takesValue, typesInWords, shownValue } from '../core/optionValues.ts';
import { NAMESPACES } from '../json/index.ts';
import { keywordTables } from '../json/keywords.ts';
import { isPlain, own, ownersOf, signatureOf, nestedOwners, KEYED_OWNERS } from '../json/compile.ts';
import { compileExpr } from '../json/expr.ts';
import { lookupFunction } from '../json/functions.ts';
import { closestKeywords } from '../json/fuzzy.ts';
import { drivers } from '../edit/drivers/index.ts';
import { auditSpec, CARD_WIDTH } from './audit.ts';
import type { KeywordTables } from '../json/keywords.ts';

export type ValidationIssue = {
  code: string,
  path: string,
  message: string,
  hint?: string,
  suggestions?: string[],
};

export type ValidationResult = {
  valid: boolean,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
  notes: ValidationIssue[],
};

export type ValidateOptions = {
  functions?: Record<string, Function>,
  card?: boolean,
  maxWidth?: number,
  catalog?: { allow: Record<string, Set<string>> },
};

let cachedTables: KeywordTables | null = null;
function getTables() {
    return cachedTables || (cachedTables = keywordTables(NAMESPACES));
}

let cachedDriverOptions: Set<string> | null = null;
function getDriverOptions() {
    if (!cachedDriverOptions) {
        cachedDriverOptions = new Set();
        for (const d of drivers) {
            for (const o of d.options || []) cachedDriverOptions.add(o);
        }
    }
    return cachedDriverOptions;
}

const TOP_KEYS = new Set([...DATASET_KEYS, ...CHART_KEYS, 'widget', 'charts']);
const DATASET_KEY_SET = new Set(DATASET_KEYS);
const CHART_KEY_SET = new Set(CHART_KEYS);

const CHANNEL_KEYS = new Set([
    'field', 'value', 'datum', 'fn', 'expr', 'type', 'scale', 'frame', 'edit', 'legend',
    'fit', 'position', 'repeat',
]);
const FOLD_CHANNEL_KEYS = new Set([...CHANNEL_KEYS, 'room', 'drop']);

/** Namespace -> catalog allow bucket name. */
const CATALOG_BUCKET: Record<string, string> = {
    plot: 'marks',
    elements: 'elements',
    edit: 'edits',
    constraints: 'constraints',
    guides: 'guides',
    layout: 'layouts',
    looks: 'looks',
    widgets: 'widgets',
};

function isRef(v: any): v is { fn?: string, expr?: string } {
    if (!isPlain(v)) return false;
    const keys = Object.keys(v);
    return keys.length === 1 && (keys[0] === 'fn' || keys[0] === 'expr') && typeof v[keys[0]] === 'string';
}

/** Known allowed option keys for a factory descriptor, or null when open (e.g. `custom`). */
function allowedOptionsFor(space: string, type: string): Set<string> | null {
    if (type === 'custom') return null;
    if (space === 'plot') {
        const b = baseMark(type);
        if (!b || !MARK_OPTIONS[b]) return null;
        return new Set([...MARK_UNIVERSAL_OPTIONS, ...MARK_SHORTHANDS, ...MARK_OPTIONS[b]]);
    }
    if (space === 'elements') {
        const b = baseElement(type);
        if (!b || !ELEMENT_OPTIONS[b]) return null;
        return new Set([...ELEMENT_UNIVERSAL_OPTIONS, ...ELEMENT_OPTIONS[b]]);
    }
    if (space === 'guides') {
        if (!GUIDE_OPTIONS[type]) return null;
        return new Set([...GUIDE_UNIVERSAL_OPTIONS, ...GUIDE_OPTIONS[type]]);
    }
    if (space === 'edit') {
        if (!EDIT_OPTIONS[type]) return null;
        return new Set([...EDIT_UNIVERSAL_OPTIONS, ...EDIT_OPTIONS[type], ...getDriverOptions()]);
    }
    if (space === 'constraints') {
        if (!CONSTRAINT_OPTIONS[type]) return null;
        return new Set([...CONSTRAINT_UNIVERSAL_OPTIONS, ...CONSTRAINT_OPTIONS[type]]);
    }
    if (space === 'layout') {
        if (!LAYOUT_OPTIONS[type]) return null;
        return new Set([...LAYOUT_UNIVERSAL_OPTIONS, ...LAYOUT_OPTIONS[type]]);
    }
    if (space === 'looks') {
        if (!LOOK_OPTIONS[type]) return null;
        return new Set([...LOOK_UNIVERSAL_OPTIONS, ...LOOK_OPTIONS[type]]);
    }
    if (space === 'widgets') {
        if (!WIDGET_OPTIONS[type]) return null;
        return new Set([...WIDGET_UNIVERSAL_OPTIONS, ...WIDGET_OPTIONS[type]]);
    }
    return null;
}

/** Validate an ElicitJS JSON spec in a single non-throwing pass. */
export function validateSpec(json: any, options: ValidateOptions = {}): ValidationResult {
    const errors: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];
    const notes: ValidationIssue[] = [];

    const functions = options.functions;
    const catalogAllow = options.catalog && options.catalog.allow ? options.catalog.allow : null;
    const tables = getTables();

    const push = (
        list: ValidationIssue[],
        code: string,
        path: string,
        message: string,
        extra: { hint?: string, suggestions?: string[] } = {},
    ) => {
        const item: ValidationIssue = { code, path, message };
        if (extra.hint) item.hint = extra.hint;
        if (extra.suggestions && extra.suggestions.length) item.suggestions = extra.suggestions;
        list.push(item);
    };

    if (!isPlain(json)) {
        push(errors, 'invalid-spec', 'spec', 'A spec must be a plain JSON object.');
        return { valid: false, errors, warnings, notes };
    }

    function checkRef(
        ref: { fn?: string, expr?: string },
        signature: string[] | string | undefined,
        path: string,
    ) {
        if (!signature) {
            push(errors, 'invalid-function', path, 'This option takes no function, so `fn` and `expr` are not allowed here.');
            return;
        }
        if (typeof ref.fn === 'string') {
            const fn = lookupFunction(ref.fn, functions);
            if (typeof fn !== 'function') {
                push(errors, 'unknown-function', path, `No function is registered as "${ref.fn}".`, {
                    hint: `Register it with registerFunction("${ref.fn}", fn) or pass { functions: { ${ref.fn} } } to compile().`,
                });
            }
            return;
        }
        if (signature === 'fn') {
            push(errors, 'invalid-expr', path, 'This option takes a registered function ({ "fn": "<name>" }), not an `expr`.');
            return;
        }
        try {
            compileExpr(String(ref.expr), signature as string[] | string);
        } catch (err) {
            push(errors, 'invalid-expr', path, `Invalid expression ${JSON.stringify(ref.expr)}: ${err instanceof Error ? err.message : String(err)}`);
        }
    }

    /**
     * Warn when a value is not of the option's declared type, as the factories do. A slot
     * holds descriptors and a `{ fn }` / `{ expr }` a function: each has its own check.
     * @param name the factory's own name (`bar`, not `barX`); a key of the spec has none
     * @param call the option's owner, as the message names it
     * @param owners the owners whose signatures say whether the option takes a function
     */
    function checkValue(space: string, name: string, key: string, value: any, call: string, path: string, owners: string[], shownKey: string = key) {
        if (isRef(value) && !SPEC_OPAQUE.includes(key)) return;
        const types = optionTypes(space, name, key);
        // A lone descriptor where a list goes is well formed, so only this check sees it.
        if (own(SPEC_SLOTS, key) && !(space !== 'spec' && types === 'array' && isPlain(value))) return;
        if (!types || takesValue(types, value)) return;
        // JSON has no Date, and writes a function as an expression.
        const parts = types.split(' | ').filter((t) => t !== 'Date' && (t !== 'function' || signatureOf(owners, key)));
        const takes = typesInWords(parts.join(' | ') || types).replace('a function', '{ "expr": "…" }');
        push(warnings, 'invalid-value', path, `${call} takes ${takes} for "${shownKey}", got ${shownValue(value)}.`, { hint: `Use ${takes}.` });
    }

    function checkSlot(value: any, key: string, path: string) {
        const def = own(SPEC_SLOTS, key);
        if (!def) return;
        if (Array.isArray(value)) {
            value.forEach((v, i) => checkSlot(v, key, `${path}[${i}]`));
            return;
        }
        if (value == null || value === false) return;
        if (isRef(value)) {
            checkRef(value, def.fn, path);
            return;
        }
        const ns = def.ns[0];
        if (typeof value === 'string') {
            if (ns === 'format') return;
            if (ns === 'when') {
                if (!tables.when.has(value)) {
                    const known = [...tables.when.keys()].sort();
                    const near = closestKeywords(value, known);
                    push(errors, 'unknown-keyword', path, `Unknown predicate "${value}".`, {
                        suggestions: near.length ? near : known.slice(0, 6),
                    });
                    return;
                }
                const pos = SPEC_POSITIONAL[`when.${value}`];
                if (pos) {
                    push(errors, 'missing-option', path, `"${value}" takes ${pos.join(', ')}: write { "type": "${value}", … }.`);
                }
                return;
            }
            const known = def.ns.flatMap((s) => [...(tables[s] ? tables[s].keys() : [])]).sort();
            const near = closestKeywords(value, known);
            push(errors, 'invalid-descriptor', path, `Expected { "type": … }, got the string "${value}".`, {
                hint: near.includes(value) ? `Write { "type": "${value}" }.` : undefined,
                suggestions: near,
            });
            return;
        }
        if (value === true || typeof value === 'number' || typeof value === 'bigint') {
            push(errors, 'invalid-descriptor', path, `Expected { "type": … } naming a ${def.ns.join(' or ')} keyword, got ${value}.`);
            return;
        }
        if (!isPlain(value)) return;
        checkDescriptor(value, def.ns, path);
    }

    function checkDescriptor(value: Record<string, any>, spaces: string[], path: string) {
        const { type, ...rest } = value;
        if (typeof type !== 'string') {
            push(errors, 'missing-type', path, `A descriptor needs a "type" naming a ${spaces.join(' or ')} keyword.`);
            return;
        }
        const space = spaces.find((s) => tables[s] && tables[s].has(type));
        if (!space) {
            const known = spaces.flatMap((s) => [...(tables[s] ? tables[s].keys() : [])]).sort();
            const near = closestKeywords(type, known);
            push(errors, 'unknown-keyword', `${path}.type`, `Unknown ${spaces.join(' / ')} keyword "${type}".`, {
                hint: near.length ? `Did you mean: ${near.join(', ')}?` : undefined,
                suggestions: near,
            });
            // Still inspect nested channels / edits / parts on an unknown mark so all mistakes report in one pass.
            if (spaces.includes('plot')) {
                if (isPlain(rest.channels)) checkChannelMap(rest.channels, `${path}.channels`, '');
                if (rest.edits !== undefined) checkSlot(rest.edits, 'edits', `${path}.edits`);
                if (rest.parts !== undefined) checkSlot(rest.parts, 'parts', `${path}.parts`);
            }
            return;
        }

        // Catalog restriction check.
        const bucket = CATALOG_BUCKET[space];
        if (catalogAllow && bucket && catalogAllow[bucket] && !catalogAllow[bucket].has(type)) {
            const allowed = [...catalogAllow[bucket]].sort();
            const near = closestKeywords(type, allowed);
            push(errors, 'disallowed-by-catalog', `${path}.type`, `"${type}" is not enabled in this catalog's ${bucket}.`, {
                hint: allowed.length ? `Allowed ${bucket}: ${allowed.slice(0, 10).join(', ')}${allowed.length > 10 ? ', …' : ''}.` : `No ${bucket} are enabled in this catalog.`,
                suggestions: near,
            });
        }

        const owners = ownersOf(space, type);
        const positional = SPEC_POSITIONAL[`${space}.${type}`];

        if (space === 'when' || space === 'format') {
            if (!positional) {
                push(errors, 'invalid-descriptor', path, `"${type}" takes no arguments: write "${type}" as a string.`);
                return;
            }
            const extra = Object.keys(rest).filter((k) => !positional.includes(k));
            if (extra.length) {
                push(errors, 'unknown-option', path, `${space}.${type} takes ${positional.join(', ')}, not ${extra.join(', ')}.`);
            }
            for (const p of positional) {
                if (space === 'format' && isPlain(rest[p])) checkSlot(rest[p], 'format', `${path}.${p}`);
            }
            return;
        }

        // Validate positional arguments (especially `fn`/`expr` on custom factories).
        const restCopy = { ...rest };
        for (const p of positional || []) {
            if (p === 'fn') {
                if (typeof restCopy.fn === 'string' && restCopy.expr === undefined) {
                    checkRef({ fn: restCopy.fn }, signatureOf(owners, 'fn'), `${path}.fn`);
                } else if (typeof restCopy.expr === 'string' && restCopy.fn === undefined) {
                    checkRef({ expr: restCopy.expr }, signatureOf(owners, 'fn'), `${path}.expr`);
                } else if (typeof restCopy.fn !== 'function') {
                    push(errors, 'missing-option', path, `${space}.${type} needs "fn": "<registered name>" or "expr": "<expression>".`);
                }
                delete restCopy.fn;
                delete restCopy.expr;
            } else {
                delete restCopy[p];
            }
        }

        // Validate allowed options for this keyword.
        const allowed = allowedOptionsFor(space, type);
        if (allowed) {
            const knownList = [...allowed].sort();
            for (const key of Object.keys(restCopy)) {
                if (key === '__proto__') {
                    push(errors, 'invalid-option', path, '"__proto__" is not an option.');
                    continue;
                }
                if (allowed.has(key)) continue;
                const near = closestKeywords(key, knownList);
                let hint = near.length ? `Did you mean: ${near.join(', ')}?` : undefined;
                if (space === 'plot' && key === 'constraints') {
                    hint = 'Move `constraints` to the top-level spec; marks do not hold constraints.';
                } else if (space === 'plot' && key === 'color') {
                    hint = 'Use `fill` or `stroke` instead of `color`.';
                } else if (space === 'plot' && key === 'r') {
                    hint = 'Use `size` (radius in px) instead of `r`.';
                }
                push(warnings, 'unknown-option', `${path}.${key}`, `${space}.${type} does not read option "${key}".`, {
                    hint,
                    suggestions: near,
                });
            }
        }

        const name = space === 'plot' ? baseMark(type) : space === 'elements' ? baseElement(type) : type;
        if (allowed && name) {
            for (const [key, value] of Object.entries(restCopy)) {
                if (allowed.has(key)) checkValue(space, name, key, value, `${space}.${type}`, `${path}.${key}`, owners);
            }
        }

        checkOptions(restCopy, owners, path, space === 'plot' ? name || '' : '');
    }

    /** @param mark the mark these are the options of, for its channels */
    function checkOptions(obj: Record<string, any>, owners: string[], path: string, mark: string = '') {
        for (const [key, value] of Object.entries(obj)) {
            if (key === '__proto__') {
                push(errors, 'invalid-option', path, '"__proto__" is not an option.');
                continue;
            }
            checkOption(key, value, owners, path ? `${path}.${key}` : key, mark);
        }
    }

    function checkOption(key: string, value: any, owners: string[], path: string, mark: string = '') {
        if (SPEC_OPAQUE.includes(key)) return;
        if (key === 'channels' && owners.includes('mark') && isPlain(value)) {
            checkChannelMap(value, path, mark);
            return;
        }
        if (own(SPEC_SLOTS, key) && owners.length) {
            checkSlot(value, key, path);
            return;
        }
        if (isRef(value)) {
            checkRef(value, signatureOf(owners, key), path);
            return;
        }
        if (Array.isArray(value)) {
            value.forEach((v, i) => checkOption(String(i), v, [], `${path}[${i}]`));
            return;
        }
        if (isPlain(value)) {
            checkOptions(value, nestedOwners(owners, key) || [], path);
        }
    }

    /** The options of an axis or legend written under `axes`, `legends` or a channel's `legend`. */
    function checkElementValues(obj: Record<string, any>, element: string, path: string) {
        for (const [key, value] of Object.entries(obj)) checkValue('elements', element, key, value, `The ${element}`, `${path}.${key}`, [element]);
    }

    function checkChannelMap(channels: Record<string, any>, path: string, mark: string) {
        for (const [ch, cspec] of Object.entries(channels)) {
            const chPath = `${path}.${ch}`;
            if (ch === 'color') {
                push(warnings, 'ignored-channel', chPath, 'Channel "color" is not an ElicitJS channel; use "fill" or "stroke".', {
                    suggestions: ['fill', 'stroke'],
                });
            } else if (ch === 'r') {
                push(warnings, 'ignored-channel', chPath, 'Channel "r" is not an ElicitJS channel; use "size".', {
                    suggestions: ['size'],
                });
            }
            if (!isPlain(cspec)) continue;
            if ('domain' in cspec) {
                push(warnings, 'unknown-option', `${chPath}.domain`, `Channel "${ch}" does not take "domain".`, {
                    hint: typeof cspec.field === 'string'
                        ? `Move "domain" onto spec.schema.${cspec.field}.`
                        : 'Move "domain" onto the field in spec.schema.',
                });
            }
            const validKeys = ch === 'fold' ? FOLD_CHANNEL_KEYS : CHANNEL_KEYS;
            for (const k of Object.keys(cspec)) {
                if (k === 'domain' || validKeys.has(k)) continue;
                const near = closestKeywords(k, validKeys);
                push(warnings, 'unknown-option', `${chPath}.${k}`, `Channel "${ch}" does not read "${k}".`, {
                    suggestions: near,
                });
            }
            if (cspec.fn !== undefined && cspec.expr !== undefined) {
                push(errors, 'invalid-channel', chPath, 'A channel takes `fn` or `expr`, not both.');
            }
            if (typeof cspec.fn === 'string') {
                checkRef({ fn: cspec.fn }, signatureOf(['channel'], 'fn'), `${chPath}.fn`);
            }
            if (typeof cspec.expr === 'string') {
                checkRef({ expr: cspec.expr }, signatureOf(['channel'], 'fn'), `${chPath}.expr`);
            } else if (cspec.expr !== undefined) {
                push(errors, 'invalid-expr', `${chPath}.expr`, 'An expression must be a string.');
            }
            if (cspec.edit !== undefined) {
                if (Array.isArray(cspec.edit)) {
                    push(errors, 'invalid-channel', `${chPath}.edit`, 'A channel carries one edit. Put a list of edits in the mark\'s `edits`.');
                } else {
                    checkSlot(cspec.edit, 'edit', `${chPath}.edit`);
                }
            }
            // A constant in a style channel is what the shorthand would hold.
            if (mark && MARK_SHORTHANDS.includes(ch)) checkValue('plot', mark, ch, cspec.value, `Channel "${ch}"`, `${chPath}.value`, [], 'value');
            if (isPlain(cspec.legend)) {
                checkElementValues(cspec.legend, 'legend', `${chPath}.legend`);
                checkOptions(cspec.legend, ['legend'], `${chPath}.legend`);
            }
            if (isRef(cspec.scale)) checkRef(cspec.scale, signatureOf(['channel'], 'scale'), `${chPath}.scale`);
        }
    }

    /** Validate one key/value belonging to a chart spec (root or `charts[i]`). */
    function checkChartKey(key: string, value: any, path: string) {
        if (key === 'id') {
            if (value !== undefined && (typeof value !== 'string' || !value.trim())) {
                push(errors, 'invalid-option', path, '"id" must be a non-empty string.');
            }
            return;
        }
        if (key === 'renderer' && typeof value === 'string') {
            if (!own(NAMESPACES.renderers, value)) {
                const renderers = Object.keys(NAMESPACES.renderers);
                push(errors, 'unknown-keyword', path, `Unknown renderer "${value}".`, {
                    hint: `Renderers are: ${renderers.join(', ')}.`,
                    suggestions: renderers,
                });
            }
            return;
        }
        checkValue('spec', '', key, value, 'A chart spec', path, ['spec']);
        if (SPEC_OPAQUE.includes(key) || key === 'projection') return;
        if (own(SPEC_SLOTS, key)) {
            if (key !== 'format' && key !== 'tickFormat' && key !== 'when' && key !== 'edit' && !Array.isArray(value) && value != null) {
                push(errors, 'invalid-slot', path, `"${key}" must be an array of descriptors.`, {
                    hint: `Wrap it in an array: "${key}": [ ... ].`,
                });
            }
            checkSlot(value, key, path);
            return;
        }
        if (isRef(value)) {
            checkRef(value, signatureOf(['spec'], key), path);
            return;
        }
        const keyedOwner = own(KEYED_OWNERS, key);
        if (keyedOwner && isPlain(value)) {
            for (const [k, v] of Object.entries(value)) {
                if (!isPlain(v)) continue;
                checkElementValues(v, keyedOwner, `${path}.${k}`);
                checkOptions(v, [keyedOwner], `${path}.${k}`);
            }
            return;
        }
        if (key === 'view' && isPlain(value)) {
            for (const [k, v] of Object.entries(value)) {
                if (own(SPEC_SLOTS, k)) checkSlot(v, k, `${path}.${k}`);
            }
            return;
        }
        if (key === 'scales' && isPlain(value)) {
            for (const [k, v] of Object.entries(value)) {
                if (isRef(v)) checkRef(v, signatureOf(['scales'], k), `${path}.${k}`);
            }
            return;
        }
        checkOption(key, value, [], path);
    }

    // 1. Walk top-level keys.
    let parsedSchema: ReturnType<typeof normalizeSchema> | null = null;
    const topKnown = [...TOP_KEYS].sort();
    const chartKnown = [...CHART_KEY_SET].sort();
    for (const [key, value] of Object.entries(json)) {
        if (key === '__proto__') {
            push(errors, 'invalid-option', 'spec', '"__proto__" is not a spec key.');
            continue;
        }
        if (!TOP_KEYS.has(key)) {
            const near = closestKeywords(key, topKnown);
            push(warnings, 'unknown-option', key, `Top-level key "${key}" is not read by ElicitJS.`, {
                hint: near.length ? `Did you mean: ${near.join(', ')}?` : undefined,
                suggestions: near,
            });
            continue;
        }
        if (key === 'widget') {
            if (!isPlain(value)) {
                push(errors, 'invalid-descriptor', 'widget', 'Expected { "type": "<widget>", … }.');
            } else {
                checkDescriptor(value, ['widgets'], 'widget');
            }
            continue;
        }
        if (key === 'charts') {
            if (!Array.isArray(value)) {
                push(errors, 'invalid-option', 'charts', '"charts" must be an array of chart specs.');
                continue;
            }
            if (value.length === 0) {
                push(warnings, 'empty-charts', 'charts', '"charts" is empty; add at least one chart spec.');
                continue;
            }
            const seenIds: Set<string> = new Set();
            value.forEach((entry, i) => {
                const cPath = `charts[${i}]`;
                if (!isPlain(entry)) {
                    push(errors, 'invalid-option', cPath, 'Each entry in "charts" must be a chart spec object.');
                    return;
                }
                const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `chart-${i}`;
                if (seenIds.has(id)) {
                    push(warnings, 'duplicate-chart-id', `${cPath}.id`, `Duplicate chart id "${id}". Each chart should have a unique id for mounting from Elicit.charts(spec).charts.`);
                }
                seenIds.add(id);
                for (const [ck, cv] of Object.entries(entry)) {
                    const fp = `${cPath}.${ck}`;
                    if (ck === '__proto__') {
                        push(errors, 'invalid-option', cPath, '"__proto__" is not a spec key.');
                        continue;
                    }
                    if (!CHART_KEY_SET.has(ck)) {
                        if (DATASET_KEY_SET.has(ck) || ck === 'charts') {
                            push(errors, 'misplaced-dataset-key', fp, `"${ck}" belongs at the root spec, not inside ${cPath}.`, {
                                hint: `Move "${ck}" to the top level of the spec so every chart shares it.`,
                            });
                        } else if (ck === 'widget') {
                            push(errors, 'invalid-option', fp, '"widget" expands a full dataset+chart spec and cannot be placed inside "charts".');
                        } else {
                            const near = closestKeywords(ck, chartKnown);
                            push(warnings, 'unknown-option', fp, `Unknown chart key "${ck}" in ${cPath}.`, {
                                hint: near.length ? `Did you mean: ${near.join(', ')}?` : undefined,
                                suggestions: near,
                            });
                        }
                        continue;
                    }
                    checkChartKey(ck, cv, fp);
                }
            });
            continue;
        }
        if (key === 'schema') {
            if (value != null) {
                try {
                    parsedSchema = normalizeSchema(value);
                } catch (err) {
                    push(errors, 'invalid-schema', 'schema', err instanceof Error ? err.message : String(err));
                }
            }
            continue;
        }
        checkChartKey(key, value, key);
    }

    if (Array.isArray(json.charts) && (json.widget !== undefined || json.marks !== undefined)) {
        push(errors, 'conflicting-spec', 'charts', '"charts" cannot be combined with top-level "marks" or "widget". Put each chart inside "charts" and keep only dataset keys at the root.');
    }

    // 2. Check missing schema when data & marks exist without a widget.
    if (!json.widget && json.data != null && !json.schema) {
        const hasRows = Array.isArray(json.data) ? json.data.length > 0 : isPlain(json.data) && Object.values(json.data).some((v) => Array.isArray(v) && v.length > 0);
        if (hasRows) {
            push(warnings, 'no-schema', 'schema', 'Spec has `data` with no `schema`. Declare each field type and domain in `schema`.');
        }
    }

    // 2b. Static relational & network checks over the normalized schema and seed data.
    if (parsedSchema) {
        const refTables = referencedNodeTables(parsedSchema);
        for (const [tName, tSchema] of Object.entries(parsedSchema.tables)) {
            for (const [fName, fSpec] of Object.entries(tSchema.fields)) {
                if (!fSpec || !isRefType(fSpec.type)) continue;
                if (!refTargetOf(parsedSchema, fSpec)) {
                    push(warnings, 'schema-incomplete', `schema.tables.${tName}.${fName}`,
                        `schema.${tName}.${fName} is a \`${fSpec.type}\` column, but its target table has no \`key: true\` column.`);
                }
            }
        }
        // Check mark/layout table bindings against the schema.
        const checkChartTables = (chartObj: Record<string, any>, prefix: string) => {
            const marksList = Array.isArray(chartObj.marks) ? chartObj.marks : [];
            marksList.forEach((m: any, i: number) => {
                if (!isPlain(m)) return;
                const mp = `${prefix}marks[${i}]`;
                if (typeof m.table === 'string' && !Object.hasOwn(parsedSchema!.tables, m.table)) {
                    push(warnings, 'unknown-table', `${mp}.table`,
                        `Mark references unknown table "${m.table}". Declared tables: ${Object.keys(parsedSchema!.tables).join(', ')}.`);
                } else if (m.type === 'link' && typeof m.table === 'string' && !linksIn(parsedSchema!, m.table)) {
                    push(warnings, 'structure-mismatch', `${mp}.table`,
                        `plot.link({ table: "${m.table}" }): "${m.table}" is not a links table.`);
                }
                if (isPlain(m.channels) && m.channels.ports !== undefined) {
                    const markTable = typeof m.table === 'string' ? m.table : parsedSchema!.primary;
                    if (Object.hasOwn(parsedSchema!.tables, markTable) && !refTables.has(markTable)) {
                        push(warnings, 'structure-mismatch', `${mp}.channels.ports`,
                            `channels.ports sits on table "${markTable}", which no links table references.`);
                    }
                }
            });
            const layoutsList = Array.isArray(chartObj.layout) ? chartObj.layout : [];
            layoutsList.forEach((l: any, i: number) => {
                if (!isPlain(l) || typeof l.table !== 'string') return;
                const lp = `${prefix}layout[${i}]`;
                const t = String(l.type || '');
                if (t.startsWith('network.') || t.startsWith('hierarchy.') || t.startsWith('sets.')) {
                    if (!linksIn(parsedSchema!, l.table)) {
                        push(warnings, 'unknown-table', `${lp}.table`,
                            `layout.${t}({ table: "${l.table}" }): "${l.table}" is not a links table.`);
                    }
                } else if (!Object.hasOwn(parsedSchema!.tables, l.table) && !parsedSchema!.byRole[l.table]) {
                    push(warnings, 'unknown-table', `${lp}.table`,
                        `layout.${t}({ table: "${l.table}" }): unknown table or role "${l.table}".`);
                }
            });
        };
        if (Array.isArray(json.charts)) {
            json.charts.forEach((c: any, i: number) => { if (isPlain(c)) checkChartTables(c, `charts[${i}].`); });
        } else {
            checkChartTables(json, '');
        }
        // Check seeded rows for duplicate/null keys, dangling refs, and explicit link-fact violations.
        if (json.data != null) {
            try {
                const seedTables = normalizeData(json.data, parsedSchema);
                for (const tName of Object.keys(parsedSchema.tables)) {
                    const kp = keyProblems(parsedSchema, seedTables, tName)[0];
                    if (kp) {
                        push(warnings, 'seed-rows', `data.${tName}`,
                            kp.kind === 'null'
                                ? `data.${tName}[${kp.row}] has a null key value.`
                                : `data.${tName}[${kp.row}] duplicates key value ${JSON.stringify(kp.value)}.`);
                    }
                    const rp = refProblems(parsedSchema, seedTables, tName)[0];
                    if (rp) {
                        push(warnings, 'seed-rows', `data.${tName}`,
                            `data.${tName}[${rp.row}].${rp.field} = ${JSON.stringify(rp.value)} matches no row in "${rp.target.table}".`);
                    }
                    const links = linksIn(parsedSchema, tName);
                    if (links && links.tree) {
                        const tp = treeProblems(parsedSchema, seedTables, tName)[0];
                        if (tp) push(warnings, 'seed-rows', `data.${tName}`, `data.${tName}[${tp.row}] violates tree constraint (${tp.kind}).`);
                    } else if (links && links.sets) {
                        const sp = setsProblems(parsedSchema, seedTables, tName)[0];
                        if (sp) push(warnings, 'seed-rows', `data.${tName}`, `data.${tName}[${sp.row}] violates sets constraint (${sp.kind}).`);
                    } else if (links) {
                        const tEntry = parsedSchema.tables[tName];
                        if (tEntry.multi === false || tEntry.selfLoops === false || links.acyclic) {
                            const lp = linkProblems(parsedSchema, seedTables, tName).find((p) =>
                                (p.kind === 'self-loop' && tEntry.selfLoops === false)
                                || (p.kind === 'duplicate' && tEntry.multi === false)
                                || (p.kind === 'cycle' && links.acyclic));
                            if (lp) push(warnings, 'seed-rows', `data.${tName}`, `data.${tName}[${lp.row}] violates links table rule (${lp.kind}).`);
                        }
                    }
                }
            } catch {
                // Invalid data shape is reported elsewhere.
            }
        }
    }

    // 3. Static elicitation design audit (seeds vs constraints/domains, empty choice lists, width, title/caption).
    const audit = auditSpec({
        json,
        card: !!options.card,
        maxWidth: options.maxWidth ?? CARD_WIDTH,
    });
    for (const msg of audit.fix) {
        push(errors, 'design-check', 'spec', msg);
    }
    for (const msg of audit.notes) {
        push(notes, 'design-note', 'spec', msg);
    }

    return {
        valid: errors.length === 0 && warnings.length === 0,
        errors,
        warnings,
        notes,
    };
}
