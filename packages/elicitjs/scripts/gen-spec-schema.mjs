#!/usr/bin/env node
// gen-spec-schema.mjs — write spec.schema.json, the JSON Schema (draft 2020-12) of
// the JSON specs `compile(spec)` accepts.
//
// Nothing is listed by hand. It reads what `compile` and the factories read:
//   1. the live namespaces (`authoring.NAMESPACES`)    — every keyword
//   2. src/vocabulary.js (`*_OPTIONS`, `SPEC_*`)        — each keyword's options, where
//                                                         a descriptor sits, function options
//   3. core/guards.js (`DATASET_KEYS`, `CHART_KEYS`)    — the spec's closed key set
//   4. each edit's driver (`Driver.options`)            — the knobs a driver reads
//   5. src/index.d.ts + src/types.d.ts, through tsc    — what type each option holds
//
// A descriptor lists exactly the options its factory reads and rejects the rest
// (`additionalProperties: false`): the library warns about those, and a strict
// validator or a constrained decoder should catch them first.
//
//   node scripts/gen-spec-schema.mjs           write spec.schema.json
//   node scripts/gen-spec-schema.mjs --check   fail when it is stale
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'spec.schema.json');

/** Build the schema. */
export async function specSchema() {
    const E = await import('../src/index.js');
    const V = await import('../src/vocabulary.js');
    const { ownersOf, signatureOf, nestedOwners } = await import('../src/json/compile.js');
    const { keywordTables } = await import('../src/json/keywords.js');
    const { DATASET_KEYS, CHART_KEYS } = await import('../src/core/guards.js');
    const { driverFor } = await import('../src/edit/drivers/index.js');
    E.setWarnings(false);
    const N = E.authoring.NAMESPACES;
    // Sorted: module namespace key order is not the same under every loader.
    const K = Object.fromEntries(Object.entries(keywordTables(N))
        .map(([ns, m]) => [ns, new Map([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))]));

    // ── The TypeScript side: option types ────────────────────────────────────
    const indexDts = path.join(ROOT, 'src/index.d.ts');
    const program = ts.createProgram([indexDts], {
        strict: true, noEmit: true, skipLibCheck: true,
        target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
    });
    const checker = program.getTypeChecker();
    const sf = program.getSourceFile(indexDts);
    const moduleSymbol = checker.getSymbolAtLocation(sf);
    const exported = new Map(checker.getExportsOfModule(moduleSymbol).map((s) => [s.name, s]));
    const typeOf = (sym) => checker.getTypeOfSymbol(sym);

    /** A factory parameter's type: `edit.line.draw`'s `options` -> DrawOptions. */
    function paramType(ns, dotted, name = 'options') {
        const sym = exported.get(ns);
        if (!sym) return null;
        let t = typeOf(sym);
        for (const part of dotted.split('.')) {
            const p = t.getProperty(part);
            if (!p) return null;
            t = typeOf(p);
        }
        const sig = t.getCallSignatures()[0];
        if (!sig) return null;
        const param = sig.getParameters().find((p) => p.name === name);
        return param ? checker.getNonNullableType(typeOf(param)) : null;
    }
    const optionsType = (ns, dotted) => paramType(ns, dotted);
    const memberType = (type, key) => {
        if (!type) return null;
        const p = checker.getPropertyOfType(type, key);
        return p ? typeOf(p) : null;
    };

    const defs = {};
    const F = ts.TypeFlags;
    const isFunctionType = (t) => t.getCallSignatures().length > 0 && checker.getPropertiesOfType(t).length === 0;
    const named = (t) => {
        const s = t.aliasSymbol || t.symbol;
        if (!s || s.name.startsWith('__')) return null;
        if (t.aliasTypeArguments && t.aliasTypeArguments.length) return null;
        if (t.typeArguments && t.typeArguments.length && !t.aliasSymbol) return null;
        return s.name;
    };

    /**
     * A TypeScript type as JSON Schema. Functions have no JSON form, so a function
     * type converts to null (dropped from a union). `descriptor` maps the types a
     * slot holds (Mark, Edit, …) to the slot's schema.
     */
    function conv(t, descriptor = null, depth = 0) {
        if (depth > 12) return {};
        if (t.flags & (F.Any | F.Unknown)) return {};
        if (t.flags & (F.Undefined | F.Void | F.Never)) return null;
        if (t.flags & F.Null) return { type: 'null' };
        if (t.flags & F.StringLiteral) return { const: t.value };
        if (t.flags & F.NumberLiteral) return { const: t.value };
        if (t.flags & F.BooleanLiteral) return { const: t.intrinsicName === 'true' };
        if (t.flags & (F.String | F.TemplateLiteral)) return { type: 'string' };
        if (t.flags & F.Number) return { type: 'number' };
        if (t.flags & F.Boolean) return { type: 'boolean' };
        // `string & {}` (a literal union left open) is any string.
        if (t.isIntersection() && t.types.some((m) => m.flags & F.String)) return { type: 'string' };
        if (t.isUnion()) {
            // `string & {}` widens a literal union to any string.
            return union(t.types.map((m) => conv(m, descriptor, depth + 1)));
        }
        const name = named(t);
        if (descriptor && name && descriptor[name] !== undefined) return descriptor[name];
        if (name === 'Date') return { type: 'string' };
        if (name === 'Function' || name === 'RegExp') return null;
        if (t.aliasSymbol && t.aliasSymbol.name === 'DeepPartial') return { type: 'object' };
        if (t.isIntersection() && t.types.some((m) => m.aliasSymbol && m.aliasSymbol.name === 'DeepPartial')) return { type: 'object' };
        if (checker.isArrayType(t) || checker.isTupleType(t)) {
            const args = checker.getTypeArguments(t);
            if (checker.isTupleType(t)) {
                const items = union(args.map((a) => conv(a, descriptor, depth + 1)));
                return { type: 'array', items: items || {}, minItems: t.target.minLength, maxItems: args.length };
            }
            const items = conv(args[0], descriptor, depth + 1);
            return { type: 'array', items: items === null ? false : items };
        }
        if (!(t.flags & F.Object) && !t.isIntersection()) return {};
        if (isFunctionType(t)) return null;
        const props = checker.getPropertiesOfType(t);
        const index = checker.getIndexInfoOfType(t, ts.IndexKind.String);
        const plain = props.filter((p) => !(p.flags & ts.SymbolFlags.Method));
        if (props.length && !plain.length && !index) return null; // an object of methods: a runtime object
        const build = () => {
            const out = { type: 'object' };
            const properties = {};
            const required = [];
            for (const p of plain) {
                const s = conv(typeOf(p), descriptor, depth + 1);
                if (s === null) continue;
                properties[p.name] = s;
                if (!(p.flags & ts.SymbolFlags.Optional)) required.push(p.name);
            }
            if (Object.keys(properties).length) out.properties = properties;
            if (required.length) out.required = required;
            if (index) {
                const s = conv(index.type, descriptor, depth + 1);
                if (s !== null && !isEmpty(s)) out.additionalProperties = s;
            }
            return out;
        };
        if (!name) return build();
        if (!(name in defs)) {
            defs[name] = {}; // a placeholder, for recursive types
            defs[name] = build();
        }
        return { $ref: `#/$defs/${name}` };
    }

    // ── Shared pieces ────────────────────────────────────────────────────────
    defs.fn = { type: 'object', properties: { fn: { type: 'string', description: 'A function registered with registerFunction, or passed to compile.' } }, required: ['fn'], additionalProperties: false };
    defs.expr = { type: 'object', properties: { expr: { type: 'string', description: 'An expression over the function\'s parameters.' } }, required: ['expr'], additionalProperties: false };
    /** What a function option takes in JSON: a registered name, or also an expression. */
    const fnRef = (signature) => (signature === 'fn'
        ? { $ref: '#/$defs/fn' }
        : { anyOf: [{ $ref: '#/$defs/fn' }, { $ref: '#/$defs/expr' }] });
    const withFn = (schema, signature) => (signature ? union([schema, fnRef(signature)]) : schema);

    // The slot each descriptor-holding key fills: `marks` -> mark or element descriptors.
    const kinds = { plot: 'mark', elements: 'element', guides: 'guide', looks: 'look', layout: 'layout', constraints: 'constraint', edit: 'edit', widgets: 'widget', format: 'format', when: 'when' };
    /** @type {Record<string, string[]>} descriptor $def names by namespace */
    const descriptors = {};
    const slotRef = (key) => ({ $ref: `#/$defs/slot.${key}` });
    // The types each slot's TypeScript declaration names.
    const SLOT_TYPES = { Mark: 'marks', ChartElement: 'elements', Guide: 'guides', Look: 'looks', LayoutSpec: 'layout', Edit: 'edit', Constraint: 'constraints', ConstraintSpec: 'constraints', ConstraintFn: 'constraints' };
    const slotDescriptor = {
        ...Object.fromEntries(Object.entries(SLOT_TYPES).map(([t, key]) => [t, slotRef(key)])),
        ChannelSpec: { $ref: '#/$defs/channel' },
        Channels: { $ref: '#/$defs/channels' },
    };

    /** One option's schema: a slot, a channel map, or its declared type. */
    function optionSchema(key, tsType, owners) {
        if (key === 'channels' && owners.includes('mark')) return { $ref: '#/$defs/channels' };
        if (Object.hasOwn(V.SPEC_SLOTS, key) && owners.length) {
            if (key === 'format' || key === 'tickFormat' || key === 'when') return slotRef(key);
            if (key === 'edit') return slotRef('edit');
            const declared = tsType ? conv(tsType, slotDescriptor) : null;
            return declared && !isEmpty(declared) ? declared : union([slotRef(key), { type: 'array', items: slotRef(key) }]);
        }
        const nested = nestedOwners(owners, key);
        let schema = tsType ? conv(tsType, slotDescriptor) : {};
        if (nested && schema) schema = inlineEach(schema, nested);
        return withFn(schema === null ? null : schema, signatureOf(owners, key));
    }
    /** A nested option object (`tip`, `outline`, `contains`, `grid`) whose members take functions. */
    function inlineWithFns(ref, owners) {
        const def = ref.$ref ? defs[ref.$ref.split('/').pop()] : ref;
        if (!def || !def.properties) return ref;
        const properties = {};
        for (const [k, s] of Object.entries(def.properties)) {
            // `grid` inside an axis is read as a grid, `format` as a slot.
            if (Object.hasOwn(V.SPEC_SLOTS, k)) properties[k] = optionSchema(k, null, owners);
            else properties[k] = withFn(nestedOwners(owners, k) ? inlineEach(s, nestedOwners(owners, k)) : s, signatureOf(owners, k));
        }
        return { ...def, properties };
    }
    /** inlineWithFns over each object in a union. */
    function inlineEach(schema, owners) {
        if (schema.anyOf) return { anyOf: schema.anyOf.map((m) => inlineEach(m, owners)) };
        return schema.$ref || schema.properties ? inlineWithFns(schema, owners) : schema;
    }

    /** A descriptor: `{ type, ...options }`, closed when the factory warns on the rest. */
    function descriptor(ns, keywords, allowed, tsOptions, owners, positional = []) {
        const properties = { type: keywords.length === 1 ? { const: keywords[0] } : { enum: keywords } };
        for (const key of positional) {
            const sig = signatureOf(owners, key);
            const declared = paramType(ns === 'when' ? 'edit' : ns, ns === 'when' ? `when.${keywords[0]}` : keywords[0], key);
            properties[key] = sig ? (key === 'fn' ? { type: 'string' } : fnRef(sig))
                : ns === 'format' && key === 'inner' ? union([{ type: 'string' }, slotRef('format')])
                    : (declared ? conv(declared) : null) || {};
            if (key === 'fn' && sig && sig !== 'fn') properties.expr = { type: 'string' };
        }
        for (const key of allowed || []) {
            if (key === 'type' || key in properties) continue;
            const s = optionSchema(key, memberType(tsOptions, key), owners);
            if (s !== null) properties[key] = s;
        }
        const out = { type: 'object', properties, required: ['type'] };
        if (allowed) out.additionalProperties = false;
        return out;
    }
    const uniq = (...lists) => [...new Set(lists.flat().filter(Boolean))];
    const fnKeys = (owners) => uniq(...owners.map((o) => Object.keys(V.SPEC_FUNCTIONS[o] || {}).filter((k) => k !== '*')));
    const add = (ns, name, schema) => {
        const id = `${kinds[ns]}.${name}`;
        defs[id] = schema;
        (descriptors[ns] ||= []).push(id);
    };

    // ── Marks: one descriptor per bare mark, its variants as `type` values ────
    const markGroups = new Map();
    for (const k of K.plot.keys()) {
        const base = V.baseMark(k) || k;
        markGroups.set(base, [...(markGroups.get(base) || []), k]);
    }
    for (const [base, keywords] of markGroups) {
        const owners = ownersOf('plot', keywords[0]);
        const own = V.MARK_OPTIONS[base];
        const allowed = own ? uniq(V.MARK_UNIVERSAL_OPTIONS, V.MARK_SHORTHANDS, own) : null;
        add('plot', base, descriptor('plot', keywords, allowed, optionsType('plot', keywords[0]), owners));
    }
    // ── Elements ─────────────────────────────────────────────────────────────
    const elementGroups = new Map();
    for (const k of K.elements.keys()) {
        const base = V.baseElement(k) || k;
        // `legendColor` reads the legend's options but has its own type.
        const key = optionsType('elements', k) === optionsType('elements', base) ? base : k;
        elementGroups.set(key, [...(elementGroups.get(key) || []), k]);
    }
    for (const [group, keywords] of elementGroups) {
        const base = V.baseElement(keywords[0]) || keywords[0];
        const own = V.ELEMENT_OPTIONS[base];
        add('elements', group, descriptor('elements', keywords, own ? uniq(V.ELEMENT_UNIVERSAL_OPTIONS, own) : null, optionsType('elements', keywords[0]), ownersOf('elements', keywords[0])));
    }
    // ── Edits: the vocabulary plus what the edit's driver reads ──────────────
    for (const k of K.edit.keys()) {
        const own = V.EDIT_OPTIONS[k];
        let driverOptions = [];
        try {
            const made = K.edit.get(k)(...(k === 'custom' ? [() => undefined] : []));
            const edits = Array.isArray(made) ? made : [made];
            driverOptions = uniq(...edits.map((e) => { const d = driverFor(e); return d && d.options ? d.options : []; }));
        } catch { /* a factory that needs arguments: no driver knobs */ }
        const allowed = own && k !== 'custom' ? uniq(V.EDIT_UNIVERSAL_OPTIONS, own, driverOptions) : null;
        const owners = ownersOf('edit', k);
        add('edit', k, descriptor('edit', [k], allowed, optionsType('edit', k), owners, V.SPEC_POSITIONAL[`edit.${k}`]));
    }
    // ── Constraints, guides, layouts, looks, widgets ─────────────────────────
    const simple = [
        ['constraints', V.CONSTRAINT_UNIVERSAL_OPTIONS, V.CONSTRAINT_OPTIONS],
        ['guides', V.GUIDE_UNIVERSAL_OPTIONS, V.GUIDE_OPTIONS],
        ['layout', V.LAYOUT_UNIVERSAL_OPTIONS, V.LAYOUT_OPTIONS],
        ['looks', V.LOOK_UNIVERSAL_OPTIONS, V.LOOK_OPTIONS],
        ['widgets', V.WIDGET_UNIVERSAL_OPTIONS, V.WIDGET_OPTIONS],
    ];
    for (const [ns, universal, table] of simple) {
        for (const k of K[ns].keys()) {
            const owners = ownersOf(ns, k);
            const positional = V.SPEC_POSITIONAL[`${ns}.${k}`] || [];
            const allowed = table[k] ? uniq(universal, table[k], fnKeys(owners.filter((o) => o.includes('.')))) : null;
            add(ns, k, descriptor(ns, [k], allowed, optionsType(ns, k), owners, positional));
        }
    }
    // ── Formatters and `when` predicates: positional arguments only ───────────
    for (const k of K.format.keys()) add('format', k, descriptor('format', [k], [], null, [], V.SPEC_POSITIONAL[`format.${k}`] || []));
    const bareWhen = [];
    for (const k of K.when.keys()) {
        const positional = V.SPEC_POSITIONAL[`when.${k}`];
        if (positional) add('when', k, descriptor('when', [k], [], null, [], positional));
        else bareWhen.push(k);
    }

    // ── Slots ────────────────────────────────────────────────────────────────
    const anyOfRefs = (ids) => ({ anyOf: ids.map((id) => ({ $ref: `#/$defs/${id}` })) });
    for (const [key, slot] of Object.entries(V.SPEC_SLOTS)) {
        const ids = slot.ns.flatMap((ns) => descriptors[ns] || []);
        const parts = [anyOfRefs(ids)];
        if (key === 'when') parts.unshift({ enum: bareWhen });
        if (key === 'format' || key === 'tickFormat') parts.unshift({ type: 'string', description: 'A d3-format or d3-time-format specifier.' });
        if (slot.fn) parts.push(fnRef(slot.fn));
        defs[`slot.${key}`] = parts.length === 1 ? parts[0] : { anyOf: parts.flatMap((p) => (p.anyOf && !p.description ? p.anyOf : [p])) };
    }

    // ── Channels ─────────────────────────────────────────────────────────────
    const channelSpecType = resolveType('ChannelSpec');
    const channelProps = {};
    for (const p of checker.getPropertiesOfType(channelSpecType)) {
        const key = p.name;
        if (key === 'fn' || key === 'expr') { channelProps[key] = { type: 'string' }; continue; }
        if (key === 'edit') { channelProps.edit = slotRef('edit'); continue; }
        if (V.SPEC_OPAQUE.includes(key)) { channelProps[key] = {}; continue; }
        let s = conv(typeOf(p), slotDescriptor);
        if (key === 'legend' && s) s = union((s.anyOf || [s]).map((m) => (m.$ref ? inlineWithFns(m, ['legend']) : m)));
        s = withFn(s, signatureOf(['channel'], key));
        if (s !== null) channelProps[key] = s;
    }
    defs.channel = { type: 'object', properties: channelProps, additionalProperties: false };
    const channelNames = checker.getPropertiesOfType(resolveType('Channels')).map((p) => p.name);
    // The fold channel: a channel plus its own keys (`FoldChannelSpec`).
    const foldProps = { ...channelProps };
    for (const p of checker.getPropertiesOfType(resolveType('FoldChannelSpec'))) {
        if (p.name in foldProps) continue;
        const s = conv(typeOf(p), slotDescriptor);
        if (s !== null) foldProps[p.name] = s;
    }
    defs.foldChannel = { type: 'object', properties: foldProps, additionalProperties: false };
    defs.channels = {
        type: 'object',
        properties: Object.fromEntries(channelNames.map((n) => [n, { $ref: n === 'fold' ? '#/$defs/foldChannel' : '#/$defs/channel' }])),
        additionalProperties: { $ref: '#/$defs/channel' },
    };

    // ── The spec ─────────────────────────────────────────────────────────────
    const elicitSpec = resolveType('ElicitSpec');
    const properties = {};
    for (const key of uniq(DATASET_KEYS, CHART_KEYS)) {
        const t = memberType(elicitSpec, key);
        if (V.SPEC_OPAQUE.includes(key)) { properties[key] = t ? (conv(t) ?? {}) : {}; continue; }
        if (key === 'renderer') { properties.renderer = { enum: Object.keys(N.renderers).sort() }; continue; }
        if (key === 'axes' && t) { properties.axes = inlineAxes(conv(t, slotDescriptor)); continue; }
        if (key === 'legends') { properties.legends = { anyOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: { anyOf: [{ type: 'boolean' }, elementOptions('legend')] } }] }; continue; }
        if (key === 'scales') { properties.scales = { type: 'object', additionalProperties: withFn(conv(resolveType('ScaleSpec')) || {}, signatureOf(['scales'], '*')) }; continue; }
        const s = Object.hasOwn(V.SPEC_SLOTS, key) ? optionSchema(key, t, ['spec']) : withFn(t ? conv(t, slotDescriptor) : {}, signatureOf(['spec'], key));
        if (s !== null) properties[key] = s;
    }
    properties.widget = anyOfRefs(descriptors.widgets);

    function resolveType(name) {
        const sym = exported.get(name);
        if (sym && sym.flags & ts.SymbolFlags.Alias) return checker.getDeclaredTypeOfSymbol(checker.getAliasedSymbol(sym));
        return sym ? checker.getDeclaredTypeOfSymbol(sym) : null;
    }
    /** An element's options without its `type` (`axes: { x: … }`, `legends: { fill: … }`):
     *  the element descriptor they desugar into. */
    function elementOptions(base) {
        const id = `elementOptions.${base}`;
        if (!defs[id]) {
            const d = defs[`element.${base}`];
            const { type: _, ...properties } = d.properties;
            defs[id] = { type: 'object', properties, additionalProperties: d.additionalProperties };
        }
        return { $ref: `#/$defs/${id}` };
    }
    /** `axes: { x, y, count }` take axis options. */
    function inlineAxes(s) {
        if (!s || !s.anyOf) return s;
        const axis = (v) => union((v.anyOf || [v]).map((x) => (x.$ref || x.properties ? elementOptions('axis') : x)));
        return { anyOf: s.anyOf.map((m) => (m.properties ? { ...m, properties: Object.fromEntries(Object.entries(m.properties).map(([k, v]) => [k, (k === 'x' || k === 'y' || k === 'count') ? axis(v) : v])) } : m)) };
    }

    const schema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://elicitjs.github.io/spec.schema.json',
        title: 'Elicit.js JSON spec',
        description: 'A spec for compile(spec): a factory call ns.keyword(options) is { "type": "keyword", ...options }. Generated from the library by scripts/gen-spec-schema.mjs.',
        type: 'object',
        properties,
        additionalProperties: false,
        $defs: defs,
    };
    hoist(schema);
    schema.$defs = sortKeys(schema.$defs);
    return prune(schema);
}

/** A name that says what a small schema holds (`number|fn|expr`), or null. */
function shapeName(s) {
    const part = (x) => (x.$ref ? x.$ref.split('/').pop()
        : x.type && Object.keys(x).length === 1 ? x.type
            : x.type === 'array' && x.items && Object.keys(x).length === 2 ? `${part(x.items) || '?'}[]` : null);
    const parts = s.anyOf ? s.anyOf.map(part) : [part(s)];
    return parts.every(Boolean) ? parts.join('|') : null;
}

/**
 * An option value repeated across descriptors (a mark's `fill`, an edit's `when`)
 * is written once in `$defs` as `option.<key>` and referenced, which keeps every
 * descriptor's key list explicit without repeating the value schemas.
 */
function hoist(schema) {
    const owners = Object.entries(schema.$defs).filter(([name, d]) => /^[a-z]+\./.test(name) && d.properties);
    const seen = new Map();
    for (const [, d] of owners) {
        for (const [key, v] of Object.entries(d.properties)) {
            const text = JSON.stringify(v);
            if (key === 'type' || text.length < 40) continue;
            const entry = seen.get(text) || { key, count: 0 };
            entry.count++;
            seen.set(text, entry);
        }
    }
    const names = new Map();
    const taken = new Set(Object.keys(schema.$defs));
    for (const [text, { key, count }] of seen) {
        if (count < 2) continue;
        let name = shapeName(JSON.parse(text)) || `option.${key}`;
        for (let i = 2; taken.has(name); i++) name = `option.${key}.${i}`;
        taken.add(name);
        names.set(text, name);
        schema.$defs[name] = JSON.parse(text);
    }
    for (const [, d] of owners) {
        for (const [key, v] of Object.entries(d.properties)) {
            const name = names.get(JSON.stringify(v));
            if (name && key !== 'type') d.properties[key] = { $ref: `#/$defs/${name}` };
        }
    }
}

/** Merge alternatives: drop nulls (functions), collapse literals into one enum. */
function union(list) {
    const kept = list.filter((s) => s !== null && s !== undefined);
    if (!kept.length) return null;
    if (kept.some(isEmpty)) return {};
    const out = [];
    const consts = [];
    for (const s of kept.flatMap((s) => (s.anyOf && Object.keys(s).length === 1 ? s.anyOf : [s]))) {
        if ('const' in s && Object.keys(s).length === 1) consts.push(s.const);
        else if (s.enum && Object.keys(s).length === 1) consts.push(...s.enum);
        else if (!out.some((o) => JSON.stringify(o) === JSON.stringify(s))) out.push(s);
    }
    const types = new Set(out.filter((s) => s.type && Object.keys(s).length === 1).map((s) => s.type));
    let lits = [...new Set(consts)].filter((c) => !types.has(typeof c));
    if (lits.includes(true) && lits.includes(false)) {
        lits = lits.filter((c) => typeof c !== 'boolean');
        if (!types.has('boolean')) out.push({ type: 'boolean' });
    }
    if (lits.length) out.unshift(lits.length === 1 ? { const: lits[0] } : { enum: lits });
    return out.length === 1 ? out[0] : { anyOf: out };
}
function isEmpty(s) {
    return s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === 0;
}
function sortKeys(o) {
    return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
}
/** Drop $defs nothing references. */
function prune(schema) {
    const text = () => JSON.stringify({ ...schema, $defs: undefined });
    let changed = true;
    while (changed) {
        changed = false;
        const all = text() + JSON.stringify(schema.$defs);
        for (const name of Object.keys(schema.$defs)) {
            const ref = `"#/$defs/${name}"`;
            if (!all.includes(ref)) { delete schema.$defs[name]; changed = true; }
        }
    }
    return schema;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const text = JSON.stringify(await specSchema()) + '\n';
    if (process.argv.includes('--check')) {
        const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
        if (now !== text) {
            console.error('gen-spec-schema: spec.schema.json is stale. Run npm run gen:schema -w elicitjs.');
            process.exit(1);
        }
        console.log('gen-spec-schema: spec.schema.json is current.');
    } else {
        fs.writeFileSync(OUT, text);
        console.log(`gen-spec-schema: wrote spec.schema.json (${text.length} bytes, ~${Math.round(text.length / 3.6)} tokens)`);
    }
}
