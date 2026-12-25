// schema.ts — the owner of the elicited dataset's schema: every column's measurement
// type, and optionally its domain and creation default. Nothing else defines it.
// It normalizes the author's spelling (normalizeSchema, normalizeData), mints
// creation defaults (schemaDefaults) and checks the seed rows once per Elicit() /
// setData() (validateTables). Scales are resolved in core/resolve.ts.
//
// `structure` names the tables' roles (`table` -> `data`; `network` -> `nodes` and
// one or more `links` tables); a table with no role is plain data. A links table
// names its two ends by column type (`source`/`target`, or `parent`/`child` in a
// tree) and states its facts (`directed`, `multi`, `selfLoops`, `tree`/`nesting`).
// Sugars: (1) a bare field map is a single-table schema, (2) a bare table entry
// named after a role takes it, (3) a bare-array `data` is the primary table.
// See .claude/rules/data-and-schema.md.

import { warn } from './dev.ts';
import { inferMeasureType, inferDomainFromValues, isDiscreteMeasure, domainDirection } from './encoding.ts';
import { nestingOf, treeProblems } from './hierarchy.ts';
import { membershipOf, setsProblems } from './sets.ts';
import { keyIndexOf, keyProblems, linkProblems } from './relations.ts';
import type { Datum, FieldSchema, LinksSpec, MeasureType, SchemaSpec, TableSchema } from '../types.ts';

// Rows scanned when validating. A violation is a property of the dataset, so a
// bounded scan finds it.
const SAMPLE_ROWS = 200;

// ── Structures ──────────────────────────────────────────────────────────────
// A structure is a role list plus its primary role; a new structure is a row here.
// A role in `many` may be filled by several tables (a network's links).
// Names describe the data, never the visual (`network`, not `graph`).
const STRUCTURES: Record<string, { roles: string[], primary: string, many?: string[] }> = {
    table: { roles: ['data'], primary: 'data' },
    network: { roles: ['nodes', 'links'], primary: 'nodes', many: ['links'] },
};

/**
 * The column types that say which end of a link a column is. Each is a `ref`
 * with that meaning: `source`/`target` on any links table, `parent`/`child` on a
 * tree, where the parent is the source and the child the target.
 */
const END_TYPES = ['source', 'target', 'parent', 'child', 'set', 'member'];
const MEASURES = new Set(['quantitative', 'categorical', 'ordinal', 'temporal', 'boolean', 'ref', ...END_TYPES]);

/**
 * Expand field shorthand before resolving references or normalising domains.
 * The rows never decide what a shorthand means.
 */
function expandFields(name: string, fields: Record<string, any>) {
    let out = fields;
    for (const [key, value] of Object.entries(fields)) {
        if (typeof value !== 'string' && !Array.isArray(value)) continue;
        if (out === fields) out = { ...fields };
        if (typeof value === 'string' && MEASURES.has(value)) out[key] = { type: value };
        else if (Array.isArray(value) && value.length === 2 && value.every(v => v === null || typeof v === 'number')) {
            out[key] = { type: 'quantitative', domain: value };
        } else if (Array.isArray(value) && value.length && value.every(v => typeof v === 'string')) {
            out[key] = { type: 'categorical', domain: value };
        } else {
            throw new Error(`[elicit] schema field "${name}.${key}" needs a measurement type, a numeric pair, ` +
                'a non-empty list of strings or an explicit { type, domain } object.');
        }
    }
    return out;
}

/** Does this type name a row of another table: `ref`, or one of the END_TYPES? */
export function isRefType(type: any): boolean {
    return type === 'ref' || END_TYPES.includes(type);
}

/** The structure assumed when a schema declares none — one table, named `data`. */
const DEFAULT_STRUCTURE = 'table';

/**
 * The one name reserved inside a table entry's bare-map sugar. `role` is not
 * reserved: measurement names never double as table roles.
 */
const RESERVED_FIELD = 'fields';

/**
 * Does this value look like a FieldSchema rather than a map of them? Used only to
 * turn the one genuinely undecidable table entry into an error instead of a silent
 * misread — see normalizeTable.
 */
function looksLikeFieldSchema(v: any): boolean {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    // A column called `key` or `domain` can also use field shorthand.
    const values = Object.values<any>(v);
    if (typeof v.type !== 'string' && values.every(x => MEASURES.has(x) || (x && typeof x === 'object'))) return false;
    return typeof v.type === 'string'
        || 'domain' in v || 'default' in v || 'key' in v || 'open' in v;
}

/**
 * What a links table says about its pairs:
 *
 *   directed   source→target is a direction (defaults to false)
 *   multi      one pair may be joined by more than one link (defaults to false)
 *   selfLoops  a link may join a node to itself (defaults to false)
 *   acyclic    directed acyclic graph (no cycles; implies directed: true, selfLoops: false)
 *   tree       one parent per child and no cycles; `nesting` is its second spelling
 *   sets       overlapping set memberships (acyclic DAG, many sets per member)
 *
 * Facts about the data, read here so the network edits and dataset invariants cannot disagree.
 */
const LINK_FACTS = ['directed', 'multi', 'selfLoops', 'acyclic', 'tree', 'nesting', 'sets'];

/**
 * What a fact brings with it, and why. Stating the opposite of an implied fact
 * throws; a new fact that implies others is a row here.
 */
const FACT_IMPLIES: Record<string, { fact: string, value: boolean, why: string }[]> = {
    acyclic: [
        { fact: 'directed', value: true, why: 'cycles follow directed edges' },
        { fact: 'selfLoops', value: false, why: 'a self-loop is a cycle of length 1' },
    ],
    tree: [
        { fact: 'directed', value: true, why: 'it runs from each parent to its child' },
        { fact: 'acyclic', value: true, why: 'a tree has no cycles' },
        { fact: 'multi', value: false, why: 'a child has one parent' },
        { fact: 'selfLoops', value: false, why: 'nothing is its own parent' },
    ],
    sets: [
        { fact: 'directed', value: true, why: 'it runs from each set to its member' },
        { fact: 'acyclic', value: true, why: 'a set cannot contain one of its own containing sets' },
        { fact: 'multi', value: false, why: 'a member belongs to a set at most once' },
        { fact: 'selfLoops', value: false, why: 'a set cannot contain itself' },
    ],
};

/**
 * A table's facts as the engine reads them: what it states plus what that
 * implies. Throws when a stated fact contradicts an implied one.
 * @param name the table's name
 */
function resolveFacts(
    name: string,
    stated: Record<string, boolean>,
): { directed?: boolean, multi?: boolean, selfLoops?: boolean, acyclic?: boolean, tree?: boolean, sets?: boolean } {
    if (typeof stated.tree === 'boolean' && typeof stated.nesting === 'boolean' && stated.tree !== stated.nesting) {
        throw new Error(
            `[elicit] table "${name}" declares tree: ${stated.tree} and nesting: ${stated.nesting}. ` +
            `They are two names for one fact: state it once.`
        );
    }
    const isTree = !!(stated.tree || stated.nesting);
    const isSets = !!stated.sets;
    const isAcyclic = !!stated.acyclic;
    if (isTree && isSets) {
        throw new Error(
            `[elicit] table "${name}" declares both a tree and \`sets: true\`. ` +
            `Pick one: a tree allows one parent per child; sets allow many.`
        );
    }
    const word = stated.nesting ? 'nesting' : (isSets ? 'sets' : (isTree ? 'tree' : 'acyclic'));
    const out: Record<string, boolean> = {};
    for (const fact of ['directed', 'multi', 'selfLoops', 'acyclic']) {
        if (typeof stated[fact] === 'boolean') out[fact] = stated[fact];
    }
    const rules = isTree ? FACT_IMPLIES.tree : (isSets ? FACT_IMPLIES.sets : (isAcyclic ? FACT_IMPLIES.acyclic : null));
    if (rules) {
        if (isTree) out.tree = true;
        if (isSets) out.sets = true;
        if (isAcyclic) out.acyclic = true;
        for (const rule of rules) {
            if (out[rule.fact] !== undefined && out[rule.fact] !== rule.value) {
                throw new Error(
                    `[elicit] table "${name}" declares ${word}: true and ${rule.fact}: ${out[rule.fact]}. ` +
                    `A ${word} table is ${rule.fact}: ${rule.value} (${rule.why}). Drop \`${rule.fact}\`.`
                );
            }
            out[rule.fact] = rule.value;
        }
    }
    return out;
}

/**
 * The keys a table wrapper may carry beside its columns. `role` is what the
 * structure means by the table; the LINK_FACTS are what a pair of its `ref` columns
 * means (see normalizeTable).
 */
const WRAPPER_KEYS = ['role', 'fields', ...LINK_FACTS];

/**
 * Is this a table entry in wrapper form (`{ role?, directed?, fields }`) rather than
 * the bare field-map sugar? A type name in `role` describes a column. A range or
 * type in `fields` is a reserved column name, never a map of columns.
 */
function isTableWrapper(entry: any): boolean {
    if (!entry || typeof entry !== 'object') return false;
    if (typeof entry.fields === 'string' || Array.isArray(entry.fields)) return false;
    if (typeof entry.role === 'string' && !MEASURES.has(entry.role)) return true;
    if (!entry.fields || typeof entry.fields !== 'object') return false;
    return Object.keys(entry).every((k) => WRAPPER_KEYS.includes(k));
}

/**
 * The single field flagged `key: true` in a table, or null. A key is what a `ref`
 * points at by default, and what a gesture mints a new identity into.
 * More than one is an error.
 * @param name the table name, for the error message
 */
export function keyFieldOf(fields: Record<string, any> | undefined, name?: string): string | null {
    if (!fields) return null;
    const keys = Object.keys(fields).filter((f) => fields[f] && fields[f].key === true);
    if (keys.length > 1) {
        throw new Error(
            `[elicit] ${name ? `table "${name}"` : 'a table'} declares more than one \`key: true\` field ` +
            `(${keys.map((k) => `"${k}"`).join(', ')}). A table has at most one key — ` +
            `it is the identity a \`ref\` points at.`
        );
    }
    return keys.length ? keys[0] : null;
}

/**
 * The LINK_FACTS an entry states, each only when it is a boolean — an absent fact
 * stays absent, so "not stated" never reads as `false`.
 */
function linkFactsOf(entry: any): Record<string, boolean> {
    const out: Record<string, boolean> = {};
    for (const fact of LINK_FACTS) {
        if (typeof entry[fact] === 'boolean') out[fact] = entry[fact];
    }
    return out;
}

/**
 * Bring a table entry to `{ role, fields, key, stated, …facts }`. `role` is the one
 * the entry states, or null; `normalizeSchema` settles it.
 *
 * `directed` lives on the table and is tri-state: `true` (arrows, reciprocal pairs
 * apart, `reverse` meaningful), `false` (A→B and B→A are one edge), `undefined`
 * (no opinion; must behave as before the flag existed). `multi` and `selfLoops`
 * say whether a gesture may add a parallel link or a loop; both default to no.
 * Existing rows still draw; only an explicit `false` reports them
 * (`validateTables`). `tree` (or `nesting`) brings the other three with it.
 *
 * @param name the table's name (its data key)
 */
function normalizeTable(name: string, entry: any): TableSchema {
    if (!entry || typeof entry !== 'object') {
        throw new Error(
            `[elicit] schema.tables.${name} must be a field map, or ` +
            `{ role, fields }. Got ${entry === null ? 'null' : typeof entry}.`
        );
    }
    if (isTableWrapper(entry)) {
        // Undecidable: a lone `fields` whose value is itself a FieldSchema (a
        // wrapper, or a column named `fields`). Report it rather than guess.
        if (typeof entry.role !== 'string' && looksLikeFieldSchema(entry.fields)) {
            throw new Error(
                `[elicit] table "${name}" is ambiguous: \`fields\` is its only key and its ` +
                `value looks like a single FieldSchema, so this reads equally as the long ` +
                `form or as a one-column table whose column is called "fields". Say which: ` +
                `${name}: { fields: { fields: … } } for the column, or add \`role\` for the ` +
                `long form.`
            );
        }
        const fields = booleanDomains(name, continuousDomains(name, expandFields(name, entry.fields || {})));
        const stated = linkFactsOf(entry);
        return {
            name,
            role: typeof entry.role === 'string' ? entry.role : null,
            fields,
            key: keyFieldOf(fields, name),
            stated,
            ...resolveFacts(name, stated),
        };
    }
    // Bare field-map sugar: the role is the table's own name. A boolean under a
    // LINK_FACTS name is the table's fact (a FieldSchema is an object), not a column.
    const facts = linkFactsOf(entry);
    if (Object.keys(facts).length) {
        warn(
            'invalid-value', `schema:${name}:fact-as-column`,
            `table "${name}" states ${Object.keys(facts).map((k) => `\`${k}\``).join(', ')} beside its ` +
            `columns. Read as the table's fact; the long form keeps the two apart: ` +
            `${name}: { ${Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(', ')}, fields: { … } }.`
        );
        const columns: Record<string, any> = {};
        for (const k of Object.keys(entry)) if (!(k in facts)) columns[k] = entry[k];
        entry = columns;
    }
    if (Object.prototype.hasOwnProperty.call(entry, RESERVED_FIELD)) {
        throw new Error(
            `[elicit] table "${name}" declares a column named "${RESERVED_FIELD}", which is ` +
            `reserved in this short form — it is how a table entry says "here are my ` +
            `columns". Use the long form to keep the column: ` +
            `${name}: { fields: { ${RESERVED_FIELD}: … } }.`
        );
    }
    const fields = booleanDomains(name, continuousDomains(name, expandFields(name, entry)));
    return { name, role: null, fields, key: keyFieldOf(fields, name), stated: facts, ...resolveFacts(name, facts) };
}

/** The one domain a boolean field has. */
const BOOLEAN_DOMAIN = [false, true];

/**
 * Give every boolean field its domain, [false, true]. A declared one is kept only
 * when it is those two values in some order; anything else, or `open`, warns and
 * is replaced. Returns `fields` itself when nothing changes.
 * @param name the table's name
 */
function booleanDomains(name: string, fields: Record<string, any>): Record<string, any> {
    let out = fields;
    for (const [f, spec] of Object.entries(fields)) {
        if (!spec || typeof spec !== 'object' || spec.type !== 'boolean') continue;
        const d = spec.domain;
        const fits = Array.isArray(d) && d.length === 2 && d.includes(false) && d.includes(true);
        if (fits && !spec.open) continue;
        if (d !== undefined && !fits) {
            warn('invalid-value', `schema:${name}:${f}:boolean-domain`,
                `schema field "${f}" is boolean, so its domain is [false, true]; ` +
                `${JSON.stringify(d)} is ignored.`);
        }
        if (spec.open) {
            warn('ignored-option', `schema:${name}:${f}:boolean-open`,
                `schema field "${f}" is boolean, so its domain is always [false, true]; \`open\` is ignored.`);
        }
        if (out === fields) out = { ...fields };
        const { open, ...rest } = spec;
        out[f] = { ...rest, domain: fits ? d : BOOLEAN_DOMAIN.slice() };
    }
    return out;
}

/**
 * Bring any schema spelling to the canonical `SchemaSpec`, so no other module
 * re-sniffs how it was written. Applies the three sugars and validates the role
 * binding (every role filled once, no unknown roles, no duplicates). These throw:
 * without a role binding there is no dataset.
 *
 * @param schema the author's `spec.schema`
 */
export function normalizeSchema(schema: any): SchemaSpec {
    const declared = schema && typeof schema === 'object' ? schema : {};
    // A column called `structure` may itself use a measurement name.
    const isCanonical = typeof declared.structure === 'string' && !MEASURES.has(declared.structure);
    const structure = isCanonical ? declared.structure : DEFAULT_STRUCTURE;

    const def = STRUCTURES[structure];
    if (!def) {
        throw new Error(
            structure === 'hierarchy'
                ? `[elicit] schema structure "hierarchy" is gone. A hierarchy is a network whose links ` +
                  `table is a tree: structure: "network", tables: { nodes: { … }, nesting: { nesting: true, ` +
                  `fields: { parent: { type: "parent" }, child: { type: "child" } } } }.`
                : `[elicit] unknown schema structure "${structure}". Known structures: ` +
                  `${Object.keys(STRUCTURES).map((s) => `"${s}"`).join(', ')}.`
        );
    }

    // Context rows belong to the elicited table (`spec.context`), not a table of
    // their own; the table form is reported precisely.
    const entries = isCanonical && declared.tables && typeof declared.tables === 'object'
        ? Object.entries<any>(declared.tables) : Object.entries<any>(declared);
    for (const [name, entry] of entries) {
        if (entry && typeof entry === 'object' && entry.context === true) {
            throw new Error(
                `[elicit] schema entry "${name}" is \`{ context: true, … }\`. Context is not a ` +
                `table: put the reference rows in the elicited table and mark them with ` +
                `\`context\` on the spec — \`context: true\` (every seeded row) or a ` +
                `predicate, \`context: d => d.year <= 2020\`.`
            );
        }
    }

    let rawTables: Record<string, any>;
    if (!isCanonical) {
        // Sugar 1 — the bare field map is the primary table of a single-table chart.
        rawTables = { [def.primary]: declared };
    } else if (declared.tables && typeof declared.tables === 'object') {
        rawTables = declared.tables;
    } else if (declared.fields && typeof declared.fields === 'object') {
        // A near-miss worth naming precisely: `fields` at the top level looks right
        // but skips the table that owns them, so nothing can be named or referenced.
        throw new Error(
            `[elicit] schema declares \`fields\` at the top level. Columns belong to a ` +
            `named TABLE: schema: { structure: "${structure}", tables: { ` +
            `${def.primary}: { … } } }.`
        );
    } else {
        throw new Error(
            `[elicit] schema declares structure "${structure}" but no \`tables\`. ` +
            `A structure is a set of named tables: tables: { ` +
            `${def.roles.map((r) => `${r}: { … }`).join(', ')} }.`
        );
    }

    const many = def.many || [];
    const tables: Record<string, TableSchema> = {};
    const byRole: Record<string, string> = {};
    const filled: Set<string> = new Set();
    for (const [name, entry] of Object.entries(rawTables)) {
        const table = normalizeTable(name, entry);
        const facts = Object.keys((table as any).stated);
        const ends = Object.keys(table.fields).filter((f) => table.fields[f] && END_TYPES.includes(table.fields[f].type));
        // What makes it a links table without saying so: a fact, or a column that is an end.
        const linkish = facts.length
            ? `declares \`${facts[0]}\``
            : ends.length ? `has a column of type "${table.fields[ends[0]].type}" ("${ends[0]}")` : null;
        // The role it states, else the one it is named after, else `links` when a
        // fact or an end says so. A table with none is plain data.
        let role = table.role;
        if (role == null) role = def.roles.includes(name) ? name : (linkish ? 'links' : null);
        if (role === 'nesting') {
            throw new Error(
                `[elicit] table "${name}" claims role "nesting", which is gone. A nesting is a links ` +
                `table that says so: ${name}: { nesting: true, fields: { parent: { type: "parent" }, ` +
                `child: { type: "child" } } }.`
            );
        }
        if (role != null && !def.roles.includes(role)) {
            throw new Error(
                role === 'links'
                    ? `[elicit] table "${name}" ${linkish || 'claims role "links"'}, which makes it a links table, ` +
                      `but structure "${structure}" has none. Declare structure: "network", with a nodes table for the links to join.`
                    : `[elicit] table "${name}" claims role "${role}", which structure ` +
                      `"${structure}" does not define. Its roles are ` +
                      `${def.roles.map((r) => `"${r}"`).join(', ')}.`
            );
        }
        if (linkish && role !== 'links') {
            throw new Error(
                `[elicit] table "${name}" fills the "${role}" role but ${linkish}, which only a links ` +
                `table does. Move it to a links table, or drop it.`
            );
        }
        if (role != null && !many.includes(role)) {
            if (byRole[role]) {
                throw new Error(
                    `[elicit] tables "${byRole[role]}" and "${name}" both claim role ` +
                    `"${role}". That role is filled by exactly one table.`
                );
            }
            byRole[role] = name;
        }
        if (role != null) filled.add(role);
        table.role = role;
        tables[name] = table;
    }

    const nonLinkTables = Object.keys(tables).filter((n) => tables[n].role !== 'links');
    // Under `structure: 'network'`, explicit entity tables (e.g. bipartite `evidence` + `claims`)
    // may omit `role: 'nodes'` as long as there is at least one non-links table and every link
    // end declares an explicit `to`.
    const explicitBipartite = structure === 'network' && !filled.has('nodes') && nonLinkTables.length > 0
        && Object.values(tables).filter((t) => t.role === 'links').every((t) => {
            const endFields = Object.values(t.fields).filter((f) => f && END_TYPES.includes(f.type));
            return endFields.length >= 2 && endFields.every((f) => typeof f.to === 'string' && f.to.length > 0);
        });
    const missing = def.roles.filter((r) => !filled.has(r) && !(r === 'nodes' && explicitBipartite));
    if (missing.length) {
        throw new Error(
            `[elicit] structure "${structure}" needs a table for ` +
            `${missing.map((r) => `"${r}"`).join(', ')}, but the schema declares none. ` +
            `The schema is the contract of the elicited dataset, and a table built ` +
            `entirely by gesture has no rows to infer one from — declare it, even empty.`
        );
    }

    const primary = byRole[def.primary] || nonLinkTables[0];
    const spec: SchemaSpec = { structure, tables, byRole, primary, links: [] };
    validateRefDeclarations(spec);
    spec.links = resolveLinks(spec);
    return spec;
}

const VALID_ON_DELETE = ['cascade', 'restrict', 'setNull'];

/**
 * Validate explicit `to`, `onDelete`, and stray `domain` on ref/end fields once
 * every table is normalized. Throws on an explicit `to` that names a missing table,
 * a missing column, or a table without a `key: true` column.
 */
function validateRefDeclarations(spec: SchemaSpec): void {
    for (const [name, table] of Object.entries(spec.tables)) {
        for (const [field, fs] of Object.entries(table.fields)) {
            if (!fs || typeof fs !== 'object') continue;
            const ref = isRefType(fs.type);
            if (!ref) {
                if (fs.onDelete !== undefined) {
                    warn(
                        'ignored-option', `schema:${name}:${field}:onDelete:nonref`,
                        `schema.${name}.${field} declares \`onDelete\`, which only applies to \`ref\` or link end columns. Ignoring it.`
                    );
                }
                continue;
            }
            if (fs.domain !== undefined) {
                warn(
                    'ignored-option', `schema:${name}:${field}:ref-domain`,
                    `schema.${name}.${field} is a \`${fs.type}\` column, so its domain is derived from the column it references; declared \`domain\` is ignored.`
                );
            }
            if (fs.onDelete !== undefined && !VALID_ON_DELETE.includes(fs.onDelete)) {
                warn(
                    'invalid-value', `schema:${name}:${field}:onDelete`,
                    `schema.${name}.${field} declares onDelete: ${JSON.stringify(fs.onDelete)}. Use "cascade", "restrict" or "setNull". Using "cascade".`
                );
            }
            if (fs.to !== undefined) {
                if (typeof fs.to !== 'string' || !fs.to.trim()) {
                    throw new Error(
                        `[elicit] schema.${name}.${field} declares \`to: ${JSON.stringify(fs.to)}\`, which must be a table name, column name, or "table.column".`
                    );
                }
                const target = refTargetOf(spec, fs);
                if (!target) {
                    const to = fs.to;
                    if (to.includes('.')) {
                        const dot = to.indexOf('.');
                        const tName = to.slice(0, dot);
                        const cName = to.slice(dot + 1);
                        if (!Object.hasOwn(spec.tables, tName)) {
                            throw new Error(
                                `[elicit] schema.${name}.${field} references table "${tName}" (to: "${to}"), which the schema does not declare. ` +
                                `Declared tables: ${Object.keys(spec.tables).map((n) => `"${n}"`).join(', ')}.`
                            );
                        }
                        throw new Error(
                            `[elicit] schema.${name}.${field} references "${to}", but table "${tName}" declares no column "${cName}". ` +
                            `Declared columns: ${Object.keys(spec.tables[tName].fields).map((c) => `"${c}"`).join(', ')}.`
                        );
                    }
                    if (Object.hasOwn(spec.tables, to)) {
                        throw new Error(
                            `[elicit] schema.${name}.${field} references table "${to}" (to: "${to}"), but table "${to}" has no \`key: true\` column. ` +
                            `Mark a column with \`key: true\`, or name a column explicitly with \`to: "${to}.<column>"\`.`
                        );
                    }
                    throw new Error(
                        `[elicit] schema.${name}.${field} declares \`to: "${to}"\`, which matches no declared table or column. ` +
                        `Declared tables: ${Object.keys(spec.tables).map((n) => `"${n}"`).join(', ')}.`
                    );
                }
            }
        }
    }
}

/**
 * Every links table, resolved once: its two ends, the table(s) and key(s) they
 * name, and its facts. The ends are the columns typed `source` and `target`, or,
 * in a tree, `parent` and `child` (the parent is the source), or in sets,
 * `set` and `member`. Column order and column names mean nothing.
 */
function resolveLinks(spec: SchemaSpec): LinksSpec[] {
    const out: LinksSpec[] = [];
    for (const [name, table] of Object.entries(spec.tables)) {
        if (table.role !== 'links') continue;
        const fields = table.fields;
        const typed = (type: string) => Object.keys(fields).filter((f) => fields[f] && fields[f].type === type);
        const tree = !!table.tree;
        const sets = !!table.sets;
        const family = typed('parent').length || typed('child').length;
        const setEnds = typed('set').length || typed('member').length;
        const plainEnds = typed('source').length || typed('target').length;
        if (family && !tree) {
            throw new Error(
                `[elicit] table "${name}" has a column of type "parent" or "child", which only a tree ` +
                `has. Say it is one: ${name}: { nesting: true, fields: { … } } (or tree: true). ` +
                `For a plain link, use the types "source" and "target".`
            );
        }
        if (setEnds && !sets) {
            throw new Error(
                `[elicit] table "${name}" has a column of type "set" or "member", which only a sets table ` +
                `has. Say it is one: ${name}: { sets: true, fields: { … } }. ` +
                `For a plain link, use the types "source" and "target".`
            );
        }
        const pairsUsed = (family ? 1 : 0) + (setEnds ? 1 : 0) + (plainEnds ? 1 : 0);
        if (pairsUsed > 1) {
            throw new Error(
                `[elicit] table "${name}" mixes end column types ("source"/"target", "parent"/"child", "set"/"member"). ` +
                `Name its two ends with one pair.`
            );
        }
        const [from, to] = family ? ['parent', 'child'] : (setEnds ? ['set', 'member'] : ['source', 'target']);
        const sources = typed(from), targets = typed(to);
        if (sources.length !== 1 || targets.length !== 1) {
            const refs = typed('ref');
            const alt = tree && !family ? ' (or "parent" and "child")' : (sets && !setEnds ? ' (or "set" and "member")' : '');
            throw new Error(
                `[elicit] table "${name}" is a links table, so it needs one column of type "${from}" and ` +
                `one of type "${to}"${alt}. It has ` +
                `${sources.length} and ${targets.length}.` +
                (refs.length >= 2
                    ? ` \`type: "ref"\` no longer names an end: give ${refs.slice(0, 2).map((f) => `"${f}"`).join(' and ')} those types.`
                    : '')
            );
        }
        const a = refTargetOf(spec, fields[sources[0]]);
        const b = refTargetOf(spec, fields[targets[0]]);
        const defaultNodes = spec.byRole.nodes || spec.primary;
        const sourceEnd = {
            field: sources[0],
            table: a ? a.table : defaultNodes,
            key: a ? a.field : (spec.tables[defaultNodes]?.key ?? null),
        };
        const targetEnd = {
            field: targets[0],
            table: b ? b.table : defaultNodes,
            key: b ? b.field : (spec.tables[defaultNodes]?.key ?? null),
        };
        const sameTarget = sourceEnd.table === targetEnd.table && sourceEnd.key === targetEnd.key;
        if ((tree || sets) && !sameTarget) {
            throw new Error(
                `[elicit] table "${name}" is a ${tree ? 'tree' : 'sets'} table joining "${sourceEnd.table}.${sourceEnd.key}" to "${targetEnd.table}.${targetEnd.key}". ` +
                `Both ends of a ${tree ? 'tree' : 'sets'} table must reference rows of one table by one key.`
            );
        }
        out.push({
            table: name,
            source: sources[0],
            target: targets[0],
            sourceEnd,
            targetEnd,
            nodes: sameTarget ? sourceEnd.table : null,
            key: sameTarget ? sourceEnd.key : null,
            tree,
            sets,
            acyclic: !!table.acyclic,
            directed: !!table.directed,
            multi: !!table.multi,
            selfLoops: !!table.selfLoops,
        });
    }
    // One tree for now: containment, fold and nest all read "the tree".
    const trees = out.filter((l) => l.tree);
    if (trees.length > 1) {
        throw new Error(
            `[elicit] the schema declares ${trees.length} tree tables (${trees.map((l) => `"${l.table}"`).join(', ')}). ` +
            'A dataset holds one tree for now. Keep `tree` (or `nesting`) on one of them; the others can stay plain links tables.'
        );
    }
    const setsTables = out.filter((l) => l.sets);
    if (setsTables.length > 1) {
        throw new Error(
            `[elicit] the schema declares ${setsTables.length} sets tables (${setsTables.map((l) => `"${l.table}"`).join(', ')}). ` +
            'A dataset holds one sets table for now. Keep `sets: true` on one of them; the others can stay plain links tables.'
        );
    }
    return out;
}

/**
 * Every links table of this schema, a nesting table among them. The one reader:
 * nothing else works out which columns are a link's ends.
 */
function linksOf(spec: SchemaSpec): LinksSpec[] {
    return (spec && spec.links) || [];
}

/** The links table called `table`, or null when it is not one. */
export function linksIn(spec: SchemaSpec, table: string | null | undefined): LinksSpec | null {
    return linksOf(spec).find((l) => l.table === table) || null;
}

/**
 * The links table a feature means when it names none: the only one that fits its
 * need. With several (or none) `table` is null, and the caller says so.
 * @param need any links table, a tree, or a sets table
 */
export function soleLinks(
    spec: SchemaSpec,
    need: 'links' | 'tree' | 'sets' = 'links',
): { table: string | null, candidates: string[] } {
    const candidates = linksOf(spec)
        .filter((l) => (need === 'tree' ? l.tree : (need === 'sets' ? l.sets : true)))
        .map((l) => l.table);
    return { table: candidates.length === 1 ? candidates[0] : null, candidates };
}

/** Why `soleLinks` found no table, as the end of a warning. */
export function linksProblem(need: 'links' | 'tree' | 'sets', candidates: string[]): string {
    const kind = need === 'tree'
        ? 'tree table (a links table with `tree: true` or `nesting: true`)'
        : (need === 'sets' ? 'sets table (a links table with `sets: true`)' : 'links table');
    return candidates.length
        ? `the schema declares ${candidates.length} that fit (${candidates.map((n) => `"${n}"`).join(', ')}). Name one with \`table\`.`
        : `the schema declares no ${kind}.`;
}

/** The words that name the only links table of a kind. */
const LINK_KINDS: Record<string, 'links' | 'tree' | 'sets'> = { links: 'links', tree: 'tree', nesting: 'tree', sets: 'sets' };

/**
 * The table a `table` option means, as an edit, a constraint or a layout gives
 * it: a table's name, a role, or a kind of links table (`links`; `tree` or
 * `nesting`) when the schema declares exactly one of that kind.
 * @returns `why` ends a warning when it names none
 */
export function tableNamed(spec: SchemaSpec, named: any): { table: string | undefined, why: string } {
    if (named == null) return { table: undefined, why: '' };
    if (spec.tables[named]) return { table: named, why: '' };
    if (spec.byRole[named]) return { table: spec.byRole[named], why: '' };
    const need = LINK_KINDS[named];
    if (need) {
        const found = soleLinks(spec, need);
        return {
            table: found.table || undefined,
            why: `"${named}" stands for the only ${need === 'tree' ? 'tree' : (need === 'sets' ? 'sets' : 'links')} table, but ${linksProblem(need, found.candidates)}`,
        };
    }
    return {
        table: undefined,
        why: `"${named}" names no table or role of this schema (tables: ` +
            `${Object.keys(spec.tables).map((n) => `"${n}"`).join(', ')}; ` +
            `roles: ${Object.keys(spec.byRole).map((n) => `"${n}"`).join(', ')}).`,
    };
}

/** The links table a reader means: the one it names, else the only one. */
function linksNamed(spec: SchemaSpec, table?: string | null): LinksSpec | null {
    return linksIn(spec, table != null ? table : soleLinks(spec).table);
}

/**
 * Is this links table directed? Defaults to `false` on any links table that does
 * not declare `directed: true` (or a fact that implies it). Returns `undefined`
 * only when no links table matches.
 * @param table a links table's name; the only links table when omitted
 */
export function isDirected(spec: SchemaSpec, table?: string | null): boolean | undefined {
    const links = linksNamed(spec, table);
    return links ? links.directed : undefined;
}

/**
 * What a links table allows: parallel links (`multi`), self-loops (`selfLoops`),
 * and whether cycles are forbidden (`acyclic`). Read here, once, so edits and
 * dataset invariants cannot disagree.
 * @param table a links table's name; the only links table when omitted
 */
export function linkRulesOf(spec: SchemaSpec, table?: string | null): { multi: boolean, selfLoops: boolean, acyclic: boolean } {
    const links = linksNamed(spec, table);
    return {
        multi: !!(links && links.multi),
        selfLoops: !!(links && links.selfLoops),
        acyclic: !!(links && links.acyclic),
    };
}

/** A table's field map; an unknown or missing name reads the primary table. */
export function fieldsOf(spec: SchemaSpec, table?: string | null): Record<string, FieldSchema> {
    return (spec.tables[(table as string)] || spec.tables[spec.primary]).fields;
}

/**
 * Is this dataset in the short form (one table named `data` under the default
 * structure)? Decides whether getSchema()/getData() return bare or keyed by table.
 */
export function isBareForm(spec: SchemaSpec): boolean {
    const def = STRUCTURES[spec.structure];
    const names = Object.keys(spec.tables);
    return spec.structure === DEFAULT_STRUCTURE && names.length === 1 && names[0] === def.primary;
}

/**
 * The canonical form back in the author's spelling (the inverse of sugar 1), so
 * `getSchema()` on a single-table dataset returns the bare field map.
 */
export function denormalizeSchema(spec: SchemaSpec): any {
    if (isBareForm(spec)) return spec.tables[spec.primary].fields;
    const tables: Record<string, any> = {};
    for (const [name, t] of Object.entries(spec.tables)) {
        // The facts as the author stated them (`nesting` stays `nesting`).
        const stated = (t as any).stated || {};
        // A role the entry need not say: none, its own name, or `links`, which
        // its end columns already say.
        const implied = t.role == null || t.role === name || t.role === 'links';
        tables[name] = implied && !Object.keys(stated).length
            ? t.fields
            : { ...(implied ? {} : { role: t.role }), ...stated, fields: t.fields };
    }
    return { structure: spec.structure, tables };
}

/**
 * Where a `ref` field points: the table and column holding the identities it names.
 *
 *   omitted      -> the nodes-role table (or the primary), at its `key: true` field
 *   'claims'     -> that table, at its `key: true` field
 *   'id'         -> the nodes-role/primary table, at the named column
 *   'links.id'   -> another table, at the named column (verified to exist)
 *
 * @param field the `ref` field's schema
 * @returns null when it cannot be resolved
 */
export function refTargetOf(spec: SchemaSpec, field: FieldSchema): { table: string, field: string } | null {
    const to = field && typeof field.to === 'string' ? field.to : null;
    const defaultTable = spec.byRole.nodes || spec.primary;

    if (to && to.includes('.')) {
        const dot = to.indexOf('.');
        const table = to.slice(0, dot);
        const column = to.slice(dot + 1);
        const t = Object.hasOwn(spec.tables, table) ? spec.tables[table] : null;
        return t && Object.hasOwn(t.fields, column) ? { table, field: column } : null;
    }
    if (to) {
        if (Object.hasOwn(spec.tables, to)) {
            const target = spec.tables[to];
            if (target.key) return { table: to, field: target.key };
            const def = spec.tables[defaultTable];
            if (def && Object.hasOwn(def.fields, to)) return { table: defaultTable, field: to };
            return null;
        }
        const def = spec.tables[defaultTable];
        return def && Object.hasOwn(def.fields, to) ? { table: defaultTable, field: to } : null;
    }
    const table = spec.tables[defaultTable];
    if (!table) return null;
    return table.key ? { table: defaultTable, field: table.key } : null;
}

/**
 * The identities a `ref` may name: the target column's declared domain, widened by
 * the values actually present. Widened because a key is normally `open` — a gesture
 * mints new ones — so the declared list is a starting set, not a ceiling.
 */
export function refDomain(spec: SchemaSpec, field: FieldSchema, tables: Record<string, Datum[]>): any[] {
    const target = refTargetOf(spec, field);
    if (!target) return [];
    const declared = spec.tables[target.table].fields[target.field];
    const out = [...((declared && declared.domain) || [])];
    const seen = new Set(out);
    for (const row of (tables && tables[target.table]) || []) {
        const v = row ? row[target.field] : undefined;
        if (v !== undefined && v !== null && !seen.has(v)) {
            seen.add(v);
            out.push(v);
        }
    }
    return out;
}

const refEdgesCache: WeakMap<SchemaSpec, { table: string, field: string, target: { table: string, field: string } }[]> = new WeakMap();

/**
 * Drop every row whose `ref` names an identity that no longer exists (deleting a
 * node removes its links). Enforced by the engine because `type: 'ref'` declares
 * the rule, and it spans tables, which a constraint cannot. Repeats until a chain
 * of references settles.
 * @param tables mutated in place
 * @returns whether anything was dropped
 */
export function enforceRefs(spec: SchemaSpec, tables: Record<string, Datum[]>): boolean {
    let refs = refEdgesCache.get(spec);
    if (!refs) {
        refs = [];
        for (const [name, table] of Object.entries(spec.tables)) {
            for (const [field, fieldSpec] of Object.entries(table.fields)) {
                if (!fieldSpec || !isRefType(fieldSpec.type)) continue;
                const target = refTargetOf(spec, fieldSpec);
                if (target) refs.push({ table: name, field, target });
            }
        }
        refEdgesCache.set(spec, refs);
    }
    if (!refs.length) return false;

    let dropped = false;
    // Bounded by the number of ref edges: each pass either removes rows or stops,
    // and a cascade can only be as deep as the reference graph.
    for (let pass = 0; pass <= refs.length; pass++) {
        let passDropped = false;
        for (const ref of refs) {
            const rows = tables[ref.table];
            if (!rows || !rows.length) continue;
            const known = new Set();
            for (const row of tables[ref.target.table] || []) {
                const v = row ? row[ref.target.field] : undefined;
                if (v !== undefined && v !== null) known.add(v);
            }
            // A ref that is not yet set (null) is a half-built row, not a dangling one.
            const kept = rows.filter((row) => {
                const v = row ? row[ref.field] : undefined;
                return v === undefined || v === null || known.has(v);
            });
            if (kept.length !== rows.length) {
                tables[ref.table] = kept;
                passDropped = true;
                dropped = true;
            }
        }
        if (!passDropped) break;
    }
    return dropped;
}

/**
 * Bring `spec.data` to one rows array per table, keyed by table name. A bare array
 * is the primary table (sugar 3); an omitted table seeds `[]`.
 */
export function normalizeData(data: any, spec: SchemaSpec): Record<string, Datum[]> {
    const tables: Record<string, Datum[]> = {};
    for (const name of Object.keys(spec.tables)) tables[name] = [];

    if (data == null) return tables;

    if (Array.isArray(data)) {
        tables[spec.primary] = data;
        return tables;
    }

    if (typeof data !== 'object') {
        throw new Error(
            `[elicit] data must be an array of rows, or an object keyed by table name ` +
            `(${Object.keys(spec.tables).map((n) => `"${n}"`).join(', ')}). Got ${typeof data}.`
        );
    }

    for (const [name, rows] of Object.entries(data)) {
        if (!tables[name]) {
            warn(
                'undeclared-data', `data:table:${name}`,
                `data has a table "${name}" that the schema does not declare. The schema is ` +
                `the contract of the elicited dataset, so every table belongs in it; these ` +
                `rows are ignored. Declared tables: ` +
                `${Object.keys(spec.tables).map((n) => `"${n}"`).join(', ')}.`, { path: `data.${name}` }
            );
            continue;
        }
        if (!Array.isArray(rows)) {
            throw new Error(
                `[elicit] data.${name} must be an array of rows. Got ` +
                `${rows === null ? 'null' : typeof rows}.`
            );
        }
        tables[name] = rows;
    }
    return tables;
}

/**
 * The starting values a minted datum gets from the dataset schema: every declared
 * field, set to its explicit `default` when given, else `null` (present but unset,
 * to be set later by an edit; a boolean's is false). Returns {} when no schema is
 * declared.
 */
export function schemaDefaults(schema: Record<string, FieldSchema> | undefined): Record<string, any> {
    const out: Record<string, any> = {};
    if (!schema) return out;
    for (const [field, spec] of Object.entries(schema)) {
        if (spec && spec.default !== undefined) out[field] = spec.default;
        else out[field] = spec && spec.type === 'boolean' ? false : null;
    }
    return out;
}

/**
 * Best-effort measure type for a domain a caller left undeclared but an axis edit
 * just wrote (a numeric range, or a discrete value list). Only used to synthesize a
 * missing schema entry — a declared field keeps its own type.
 */
export function inferMeasureOfDomain(domain: any[]): MeasureType {
    const vals = domain || [];
    if (vals.some((v) => v instanceof Date)) return 'temporal';
    if (vals.every((v) => typeof v === 'number')) return 'quantitative';
    if (vals.length && vals.every((v) => typeof v === 'boolean')) return 'boolean';
    return 'categorical';
}

/** Every column name present across a bounded sample of rows. */
function columnsOf(data: Datum[]): string[] {
    const cols: Set<string> = new Set();
    for (const row of data.slice(0, SAMPLE_ROWS)) {
        if (row && typeof row === 'object') for (const k of Object.keys(row)) cols.add(k);
    }
    return [...cols];
}

/** The non-null values of one column, from a bounded sample. */
function valuesOf(data: Datum[], field: string): any[] {
    const out = [];
    for (const row of data.slice(0, SAMPLE_ROWS)) {
        const v = row ? row[field] : undefined;
        if (v !== undefined && v !== null) out.push(v);
    }
    return out;
}

/**
 * Derive a schema from rows, only for the paste-ready "data but no schema" warning;
 * never a runtime substitute for a declared schema.
 */
function inferSchema(data: Datum[]): Record<string, FieldSchema> {
    const out: Record<string, FieldSchema> = {};
    if (!Array.isArray(data) || !data.length) return out;
    for (const field of columnsOf(data)) {
        const values = valuesOf(data, field);
        const type = inferMeasureType(values);
        if (type === 'boolean') { out[field] = { type }; continue; }
        const discrete = isDiscreteMeasure(type);
        out[field] = {
            type,
            domain: inferDomainFromValues(discrete ? 'band' : 'linear', values),
            // A discrete domain read off the seed is a guess, so mark it open; a
            // continuous [min, max] stays closed.
            ...(discrete ? { open: true } : {})
        };
    }
    return out;
}

/** Render an inferred schema as source an author can paste into their spec. */
function schemaSource(schema: Record<string, FieldSchema>): string {
    const body = Object.entries(schema)
        .map(([f, s]) => `  ${JSON.stringify(f)}: { type: ${JSON.stringify(s.type)}`
            + `${s.domain ? `, domain: ${JSON.stringify(s.domain)}` : ''}${s.open ? ', open: true' : ''} }`)
        .join(',\n');
    return `schema: {\n${body}\n}`;
}

/**
 * Does a value contradict a declared measure type? Lenient: a temporal field may
 * hold an epoch number or an ISO string. Continuous measures and booleans are
 * checked; any value can be a category key (a geo mark declares GeoJSON categorical), so a
 * discrete field is constrained by its domain instead.
 */
function contradictsType(value: any, type: MeasureType): boolean {
    if (type === 'quantitative') {
        // NaN is how a data file spells "missing" — it breaks a line like null.
        if (typeof value === 'number' && Number.isNaN(value)) return false;
        return typeof value !== 'number' || !Number.isFinite(value);
    }
    if (type === 'temporal') {
        if (value instanceof Date) return Number.isNaN(value.getTime());
        if (typeof value === 'number') return !Number.isFinite(value);
        if (typeof value === 'string') return Number.isNaN(new Date(value).getTime());
        return true;
    }
    if (type === 'boolean') return typeof value !== 'boolean';
    return false;
}

/**
 * Bring a value a gesture produced (a typed string, a snapped number) into the form
 * the field's measure stores: a number for quantitative (empty string -> null), a
 * Date for temporal, true/false for boolean ("true" and "false" read as them),
 * anything for the other discrete types. `undefined` for a value the measure
 * cannot hold, so the caller refuses the write. The one coercion site.
 * @returns the stored form, or `undefined` to refuse
 */
export function coerceToType(value: any, field: FieldSchema | undefined): any {
    const type = field && field.type;
    if (type === 'quantitative') {
        if (value == null) return null;
        if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
        if (typeof value === 'string') {
            if (value.trim() === '') return null;
            const n = Number(value);
            return Number.isFinite(n) ? n : undefined;
        }
        if (value instanceof Date) return value.getTime();
        return undefined;
    }
    if (type === 'temporal') {
        if (value == null) return null;
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
        if (typeof value === 'number' || typeof value === 'string') {
            if (typeof value === 'string' && value.trim() === '') return null;
            const d = new Date(value);
            return Number.isNaN(d.getTime()) ? undefined : d;
        }
        return undefined;
    }
    if (type === 'boolean') {
        if (value == null || value === '') return null;
        if (typeof value === 'boolean') return value;
        if (value === 'true') return true;
        if (value === 'false') return false;
        return undefined;
    }
    return value;
}

/**
 * Store every temporal column as Dates: a seeded ISO string or epoch number goes
 * through `coerceToType`, so the column holds one type. A value it cannot read is
 * left for `validateDataset` to report. Rows are changed in place (they are the
 * dataset's own clones), which keeps context rows' identity.
 */
export function coerceTables(spec: SchemaSpec, tables: Record<string, Datum[]>): void {
    for (const [name, table] of Object.entries(spec.tables)) {
        const temporal = Object.keys(table.fields).filter((f) => table.fields[f] && table.fields[f].type === 'temporal');
        if (!temporal.length) continue;
        for (const row of tables[name] || []) {
            if (!row || typeof row !== 'object') continue;
            for (const f of temporal) {
                const v = row[f];
                if (v == null || v instanceof Date) continue;
                const d = coerceToType(v, table.fields[f]);
                if (d instanceof Date) row[f] = d;
            }
        }
    }
}

/**
 * The limit on a quantitative or temporal field's values: the hull of its domain
 * as declared and its domain now. A zoom narrows the domain now and leaves the
 * limit; a domain grown past the declared one grows it. Undefined (no limit) when
 * the field was declared with no domain. Any other field, or one with no declared
 * entry: its domain now. An open end (an infinity) stays open; the result runs
 * the way the domain now runs.
 * @param field the field now
 * @param declared the field as declared
 */
export function valueDomain(field: FieldSchema | undefined, declared: FieldSchema | undefined): any[] | undefined {
    const now = field && field.domain;
    if (!field || (field.type !== 'quantitative' && field.type !== 'temporal') || !declared) return now;
    const was = declared.domain;
    if (!Array.isArray(was) || was.length < 2) return undefined;
    if (!Array.isArray(now) || now.length < 2 || now === was) return now || was;
    return hullOf([was, now], field.type === 'temporal', now);
}

/**
 * The smallest interval holding every domain, running the way `like` runs. An
 * infinite end stays a number; a finite end of a temporal hull is a Date.
 * Returns `like` itself when it already is the hull.
 */
export function hullOf(domains: any[][], temporal: boolean, like: any[]): any[] {
    const num = (v: any) => (v instanceof Date ? v.getTime() : Number(v));
    const all = domains.flatMap((d) => d.map(num)).filter((n) => !Number.isNaN(n));
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const ends = like.map(num);
    if (Math.min(...ends) === lo && Math.max(...ends) === hi) return like;
    const out = domainDirection(like) === -1 ? [hi, lo] : [lo, hi];
    return temporal ? out.map((n) => (Number.isFinite(n) ? new Date(n) : n)) : out;
}

/**
 * The field with its domain replaced by the limit on its values (`valueDomain`),
 * for a write's domain check (`fitToDomain`).
 * @param field the field now
 * @param declared the field as declared
 */
export function valueField(
    field: FieldSchema | undefined,
    declared: FieldSchema | undefined,
): FieldSchema | undefined {
    if (!field) return field;
    const limit = valueDomain(field, declared);
    if (limit === field.domain) return field;
    if (limit === undefined) {
        const { domain: _drawn, ...rest } = field;
        return rest;
    }
    return { ...field, domain: limit };
}

/**
 * Fit a value a write produced to its field's declared domain. A closed discrete
 * domain refuses a value outside it; a declared continuous domain clamps it, as a
 * pointer edit does; an `open` domain (or none) takes it. `null` ("unset") always
 * fits. `value` is already in the field's stored form (`coerceToType`).
 */
export function fitToDomain(value: any, field: FieldSchema | undefined): { ok: boolean, value: any } {
    const domain = field && field.domain;
    if (value == null || !field || field.open || !Array.isArray(domain) || !domain.length) return { ok: true, value };
    const type = field.type;
    if (type === 'quantitative' || type === 'temporal') {
        if (domain.length < 2) return { ok: true, value };
        const n = value instanceof Date ? value.getTime() : Number(value);
        const bounds = domain.map((d) => (d instanceof Date ? d.getTime() : Number(d)));
        const lo = Math.min(...bounds);
        const hi = Math.max(...bounds);
        // An infinite end is open: only the other end clamps.
        if (!Number.isFinite(n) || Number.isNaN(lo) || Number.isNaN(hi)) return { ok: true, value };
        const c = Math.min(hi, Math.max(lo, n));
        if (c === n) return { ok: true, value };
        return { ok: true, value: value instanceof Date ? new Date(c) : c };
    }
    if (isDiscreteMeasure(type)) {
        return domain.includes(value) ? { ok: true, value } : { ok: false, value };
    }
    return { ok: true, value };
}

/**
 * A domain in its stored form. On a quantitative or temporal [min, max], `null`
 * means no limit on that side and is stored as -Infinity / Infinity (JSON has
 * no Infinity). JSON has no dates either, so a temporal domain's ISO strings are
 * read as Dates. A string that is not a date is left as it is, for the caller to
 * report. Returns `domain` itself when nothing changes.
 */
export function readDomain(domain: any, type: MeasureType | undefined): any {
    if (!Array.isArray(domain) || (type !== 'quantitative' && type !== 'temporal')) return domain;
    const open = domain.length === 2 && domain.includes(null);
    if (!open && !(type === 'temporal' && domain.some((d) => typeof d === 'string'))) return domain;
    return domain.map((d, i) => {
        if (d === null && open) return i === 0 ? -Infinity : Infinity;
        if (typeof d !== 'string' || type !== 'temporal') return d;
        const date = new Date(d);
        return Number.isNaN(date.getTime()) ? d : date;
    });
}

/**
 * Read every quantitative and temporal field's domain (`readDomain`). A temporal
 * domain with a string that is not a date warns and is dropped. Returns `fields`
 * itself when nothing changes.
 * @param name the table's name
 */
function continuousDomains(name: string, fields: Record<string, any>): Record<string, any> {
    let out = fields;
    for (const [f, spec] of Object.entries(fields)) {
        if (!spec || typeof spec !== 'object') continue;
        const d = readDomain(spec.domain, spec.type);
        if (d === spec.domain) continue;
        if (out === fields) out = { ...fields };
        if (spec.type === 'temporal' && d.some((v: any) => typeof v === 'string')) {
            warn('invalid-value', `schema:${name}:${f}:temporal-domain`,
                `schema field "${f}" is temporal, but its domain ${JSON.stringify(spec.domain)} ` +
                `holds a string that is not a date, so the domain is ignored.`,
                { hint: 'Write each end as an ISO date, such as "2020-01-01".' });
            const { domain: _bad, ...rest } = spec;
            out[f] = rest;
        } else {
            out[f] = { ...spec, domain: d };
        }
    }
    return out;
}

/**
 * What is wrong with a domain for a field's type, or null when it fits: a
 * continuous field takes [min, max] (numbers, or Dates / numbers for temporal);
 * a discrete one takes a list of values.
 */
export function domainProblem(domain: any, field: FieldSchema | undefined): string | null {
    if (!Array.isArray(domain)) return 'a domain is an array';
    const type = field && field.type;
    if (type === 'quantitative') {
        if (domain.length !== 2 || !domain.every((d) => typeof d === 'number' && !Number.isNaN(d))) {
            return 'a quantitative field takes [min, max], two numbers (null for no limit)';
        }
    } else if (type === 'temporal') {
        const ok = (d: unknown) => (d instanceof Date && !Number.isNaN(d.getTime()))
            || (typeof d === 'number' && !Number.isNaN(d));
        if (domain.length !== 2 || !domain.every(ok)) return 'a temporal field takes [start, end], two Dates (null for no limit)';
    } else if (type === 'boolean') {
        if (domain.length !== 2 || !domain.includes(false) || !domain.includes(true)) return 'a boolean field\'s domain is [false, true]';
    } else if (type === 'categorical' || type === 'ordinal') {
        if (new Set(domain).size !== domain.length) return `a ${type} field takes a list of distinct values`;
    }
    return null;
}

/**
 * Is a value outside a declared domain? A continuous domain is [min, max]; a
 * discrete one is the allowed value list.
 */
function outsideDomain(value: any, type: MeasureType, domain: any[]): boolean {
    if (!Array.isArray(domain) || !domain.length) return false;
    if (type === 'quantitative' || type === 'temporal') {
        if (domain.length < 2) return false;
        const n = value instanceof Date ? value.getTime() : Number(value);
        if (!Number.isFinite(n)) return false;      // a type violation, reported separately
        const bounds = domain.map((d) => (d instanceof Date ? d.getTime() : Number(d)));
        const lo = Math.min(...bounds);
        const hi = Math.max(...bounds);
        if (Number.isNaN(lo) || Number.isNaN(hi)) return false;
        return n < lo || n > hi;
    }
    return !domain.includes(value);
}

/**
 * Compare a seed dataset against its schema and report every disagreement through
 * `warn`. Never throws or mutates; a chart with a bad seed still renders.
 *   schema:missing        data with no schema
 *   schema:extra:<col>    a column the schema doesn't declare (a minted row lacks it)
 *   schema:notype:<f>     a FieldSchema with a domain but no `type`
 *   schema:type:<f>       a value contradicting the declared measure type
 *   schema:domain:<f>     a value outside the declared domain; skipped for `open` fields
 *
 * @param label how this dataset is named in a message ('data' | 'setData()')
 * @param seedSchema declared schema (for value limits under a zoom)
 */
export function validateDataset(
    schema: Record<string, FieldSchema> | undefined,
    data: Datum[],
    label: string = 'data',
    seedSchema: Record<string, FieldSchema> | undefined = undefined,
): void {
    if (!Array.isArray(data) || !data.length) return;
    const declared = schema || {};
    const fields = Object.keys(declared);

    if (!fields.length) {
        warn(
            'no-schema', 'schema:missing',
            `${label} was given but the spec declares no schema. The schema is the contract ` +
            `of the elicited dataset — it owns each field's measurement type and domain, and ` +
            `is what a created row is minted from. Inferring both from the data for now; ` +
            `declare it:\n${schemaSource(inferSchema(data))}`, { path: 'schema' }
        );
        return;
    }

    for (const col of columnsOf(data)) {
        if (declared[col]) continue;
        warn(
            'undeclared-data', `schema:extra:${col}`,
            `${label} has a column "${col}" that the schema does not declare. The schema is ` +
            `the contract of the elicited dataset, so every column belongs in it — an ` +
            `undeclared one gets no domain, no type and no creation default, so a row made ` +
            `by an edit will be missing it. Declare it: schema: { ${JSON.stringify(col)}: ` +
            `{ type: ${JSON.stringify(inferMeasureType(valuesOf(data, col)))} } }.`
        );
    }

    for (const [field, spec] of Object.entries(declared)) {
        if (!spec) continue;
        const values = valuesOf(data, field);

        if (!spec.type) {
            if (spec.domain) {
                warn(
                    'schema-incomplete', `schema:notype:${field}`,
                    `schema.${field} declares a domain but no \`type\`. A field's measurement ` +
                    `type is required — without it the type is inferred from the data and can ` +
                    `disagree with the domain you declared. Add ` +
                    `type: ${JSON.stringify(inferMeasureOfDomain(spec.domain))}.`
                );
            }
            continue;
        }

        const bad = values.find((v) => contradictsType(v, spec.type));
        if (bad !== undefined) {
            warn(
                'type-mismatch', `schema:type:${field}`,
                `${label} has a value in "${field}" (${JSON.stringify(bad)}) that contradicts its ` +
                `declared type "${spec.type}". The schema owns the data type; either fix the ` +
                `value or declare the type the data actually has.`
            );
            continue;   // a type mismatch makes the domain check meaningless
        }

        const limited = seedSchema ? valueField(spec, seedSchema[field]) : spec;
        const domain = limited && limited.domain;
        // An open domain is a starting set, not a ceiling, so a value outside it is fine.
        if (!domain || spec.open) continue;
        const out = values.find((v) => outsideDomain(v, spec.type, domain));
        if (out !== undefined) {
            warn(
                'out-of-domain', `schema:domain:${field}`,
                `${label} has a value in "${field}" (${JSON.stringify(out)}) outside its declared ` +
                `domain ${JSON.stringify(domain)}. The domain is what the axis spans, so ` +
                `that row draws clipped or off-plot. Widen the domain or fix the data.`
            );
        }
    }
}

/**
 * Run the seed checks over every table: `validateDataset` per table, plus refs,
 * link pairs and the tree. A table name enters a message only when there are several.
 * @param label how this dataset is named in a message ('data' | 'setData()')
 * @param seedSpec declared schema, so a narrowed zoom window does not flag valid rows
 */
export function validateTables(
    spec: SchemaSpec,
    tables: Record<string, Datum[]>,
    label: string = 'data',
    seedSpec: SchemaSpec | undefined = undefined,
): void {
    const names = Object.keys(spec.tables);
    for (const name of names) {
        const scoped = names.length > 1 ? `${label}.${name}` : label;
        const seedFields = seedSpec && seedSpec.tables[name] ? seedSpec.tables[name].fields : undefined;
        validateDataset(spec.tables[name].fields, tables[name] || [], scoped, seedFields);
        validateKeys(spec, tables, name, scoped);
        validateRefs(spec, tables, name, scoped);
        const links = linksIn(spec, name);
        // Tree and sets tables have their own checks covering loops, duplicates and cycles.
        if (links && !links.tree && !links.sets) validatePairs(spec, tables, name, scoped);
        if (links && links.tree) validateTree(spec, tables, name, label);
        if (links && links.sets) validateSets(spec, tables, name, label);
    }
}

/**
 * Warn on duplicate or null values in a table's `key: true` column.
 */
function validateKeys(spec: SchemaSpec, tables: Record<string, Datum[]>, name: string, label: string): void {
    const keyCol = spec.tables[name] && spec.tables[name].key;
    if (!keyCol) return;
    for (const p of keyProblems(spec, tables, name)) {
        if (p.kind === 'null') {
            warn(
                'seed-rows', `schema:key:null:${name}`,
                `${label} has a row with no value in key column "${keyCol}". Every row needs a non-null key.`
            );
        } else {
            warn(
                'seed-rows', `schema:key:dup:${name}:${String(p.value)}`,
                `${label} has more than one row with ${keyCol} = ${JSON.stringify(p.value)}. ` +
                `Key values must be unique so references resolve unambiguously.`
            );
        }
    }
}

/**
 * What a sets table's rows must be: no self-containment, no duplicate membership,
 * and no cycles. Seed rows are kept as given; this warns once and writes reject new violations.
 * @param name the sets table
 */
function validateSets(spec: SchemaSpec, tables: Record<string, Datum[]>, name: string, label: string): void {
    if (!membershipOf(spec, name)) {
        warn(
            'schema-incomplete', `schema:sets:${name}`,
            `table "${name}" is a sets table, but the table its ends name has no \`key: true\` column ` +
            `for them to name. Nothing can join a set until then.`
        );
        return;
    }
    const WHY = {
        self: 'cannot belong to itself',
        duplicate: 'already belongs to that set',
        cycle: 'would contain one of its own containing sets',
    };
    for (const p of setsProblems(spec, tables, name)) {
        warn(
            'seed-rows', `schema:sets:${name}:${p.kind}`,
            `${label}.${name} puts ${JSON.stringify(p.member)} in ${JSON.stringify(p.set)}, ` +
            `but ${JSON.stringify(p.member)} ${WHY[p.kind]}. The row is ignored.`
        );
    }
}

/**
 * What a tree table's rows must be: one parent per child, nothing inside itself.
 * Seed rows are kept as given; this warns once and writes reject new violations.
 * @param name the tree table
 */
function validateTree(spec: SchemaSpec, tables: Record<string, Datum[]>, name: string, label: string): void {
    if (!nestingOf(spec, name)) {
        warn(
            'schema-incomplete', `schema:nesting:${name}`,
            `table "${name}" is a tree, but the table its ends name has no \`key: true\` column ` +
            `for them to name. Nothing can be nested until then.`
        );
        return;
    }
    const WHY = {
        'second-parent': 'already has a parent. A node sits inside at most one other',
        self: 'is nested inside itself',
        cycle: 'would sit inside one of its own descendants',
    };
    for (const p of treeProblems(spec, tables, name)) {
        warn(
            'seed-rows', `schema:tree:${name}:${p.kind}`,
            `${label}.${name} nests ${JSON.stringify(p.child)} in ${JSON.stringify(p.parent)}, ` +
            `but ${JSON.stringify(p.child)} ${WHY[p.kind]}. The row is ignored.`
        );
    }
}

/**
 * A links table that declares `multi: false`, `selfLoops: false`, or `acyclic: true`
 * and seeds a violating row contradicts itself. Only explicit `false` on `multi` /
 * `selfLoops`, and `acyclic: true`, are reported on seed rows.
 */
function validatePairs(spec: SchemaSpec, tables: Record<string, Datum[]>, name: string, label: string): void {
    const table = spec.tables[name] as TableSchema;
    const links = linksIn(spec, name);
    if (!links || !links.source || !links.target) return;
    if (table.multi !== false && table.selfLoops !== false && !links.acyclic) return;
    for (const p of linkProblems(spec, tables, name)) {
        if (p.kind === 'self-loop' && table.selfLoops === false) {
            warn(
                'seed-rows', `schema:selfLoops:${name}`,
                `${label} has a link from ${JSON.stringify(p.source)} to itself, but the "${name}" table ` +
                `declares selfLoops: false. Remove the row, or declare selfLoops: true.`
            );
        } else if (p.kind === 'duplicate' && table.multi === false) {
            warn(
                'seed-rows', `schema:multi:${name}`,
                `${label} links ${JSON.stringify(p.source)} and ${JSON.stringify(p.target)} more than once, ` +
                `but the "${name}" table declares multi: false. Remove the duplicate, or ` +
                `declare multi: true.`
            );
        } else if (p.kind === 'cycle' && links.acyclic) {
            warn(
                'seed-rows', `schema:acyclic:${name}`,
                `${label} links ${JSON.stringify(p.source)} to ${JSON.stringify(p.target)}, which closes a cycle, ` +
                `but the "${name}" table declares acyclic: true. Remove the row, or drop acyclic: true.`
            );
        }
    }
}

/**
 * A `ref` naming an identity that does not exist, or whose target cannot be resolved.
 * Checks target resolution even on empty tables; checks live rows (not `refDomain`)
 * so unseeded domain categories are not mistaken for existing rows.
 * @param name the table being checked
 * @param label how it is named in a message
 */
function validateRefs(spec: SchemaSpec, tables: Record<string, Datum[]>, name: string, label: string): void {
    const fields = spec.tables[name].fields;
    const rows = tables[name] || [];

    for (const [field, fieldSpec] of Object.entries(fields)) {
        if (!fieldSpec || !isRefType(fieldSpec.type)) continue;
        const target = refTargetOf(spec, fieldSpec);
        if (!target) {
            warn(
                'schema-incomplete', `schema:ref:${name}:${field}`,
                `schema.${name}.${field} is a \`ref\` but its target cannot be resolved` +
                `${fieldSpec.to ? ` (to: ${JSON.stringify(fieldSpec.to)})` : ''}. A ref points at ` +
                `a table's \`key: true\` column — declare one, or name the column with ` +
                `\`to\`. Nothing references anything until then.`
            );
            continue;
        }
        if (!rows.length) continue;
        const liveKeys = keyIndexOf(tables[target.table], target.field);
        const bad = valuesOf(rows, field).find((v) => !liveKeys.has(v));
        if (bad !== undefined) {
            warn(
                'seed-rows', `schema:dangling:${name}:${field}`,
                `${label} has a value in "${field}" (${JSON.stringify(bad)}) that names no row of ` +
                `"${target.table}" (its ${JSON.stringify(target.field)}). A \`ref\` must name an ` +
                `existing identity — a link to a node that isn't there connects nothing, and ` +
                `draws nothing.`
            );
        }
    }
}
