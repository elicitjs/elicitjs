// option-types.mjs — what each factory's options take, read from the declared API.
// gen-source writes the result to src/optionTypes.ts.
import ts from 'typescript';
import { readDeclarations } from './declarations.mjs';
import { baseMark, baseElement } from '../src/vocabulary.ts';

const F = ts.TypeFlags;
const SPACES = ['plot', 'elements', 'guides', 'edit', 'constraints', 'layout', 'looks', 'widgets', 'ui'];
/** The parameter that holds a factory's options. */
const OPTIONS_PARAMS = ['options', 'labels'];

/** A type as the parts `core/optionValues.ts` reads, or null when it takes anything. */
function partsOf(checker, type) {
    const out = new Set();
    /** @returns {boolean} false when the type takes anything */
    const visit = (t) => {
        if (t.flags & (F.Any | F.Unknown)) return false;
        if (t.flags & (F.Undefined | F.Void | F.Never | F.Null)) return true;
        if (t.flags & F.BooleanLiteral) { out.add(t.intrinsicName); return true; }
        if (t.isStringLiteral()) {
            if (/ \| |'/.test(t.value)) throw new Error(`option-types: cannot write the literal ${t.value}`);
            out.add(`'${t.value}'`);
            return true;
        }
        if (t.isNumberLiteral()) { out.add(String(t.value)); return true; }
        if (t.flags & (F.String | F.TemplateLiteral)) { out.add('string'); return true; }
        if (t.flags & F.Number) { out.add('number'); return true; }
        if (t.isUnion()) return t.types.every(visit);
        // `string & {}` is a literal union left open.
        if (t.isIntersection() && t.types.some((m) => m.flags & F.String)) { out.add('string'); return true; }
        if (checker.isTupleType(t)) {
            if (t.target.hasRestElement || t.target.minLength !== checker.getTypeArguments(t).length) { out.add('array'); return true; }
            const items = checker.getTypeArguments(t).map((a) => partsOf(checker, a));
            out.add(`[${items.map((i) => (i && i.length === 1 && /^(number|string)$/.test(i[0]) ? i[0] : 'any')).join(', ')}]`);
            return true;
        }
        if (checker.isArrayType(t)) { out.add('array'); return true; }
        const name = (t.aliasSymbol || t.symbol)?.name;
        if (name === 'Date') { out.add('Date'); return true; }
        if (name === 'Function' || t.getCallSignatures().length) { out.add('function'); return true; }
        if (t.flags & F.Object || t.isIntersection()) { out.add('object'); return true; }
        throw new Error(`option-types: no check for the type ${checker.typeToString(t)}`);
    };
    if (!visit(type)) return null;
    if (out.has('true') && out.has('false')) { out.delete('true'); out.delete('false'); out.add('boolean'); }
    if (out.has('string')) for (const p of out) if (p[0] === "'") out.delete(p);
    return [...out];
}

export function optionTypes() {
    const { checker, exported } = readDeclarations();
    const typeOf = (s) => checker.getTypeOfSymbol(s);

    /** Plain types, then the listed values in declared order: the checker sorts a union its own way. */
    const ordered = (parts, symbol) => {
        const seen = new Map();
        const visitNode = (node, depth = 0) => {
            if (!node || depth > 6) return;
            if (ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)) {
                const k = `'${node.literal.text}'`;
                if (!seen.has(k)) seen.set(k, seen.size);
                return;
            }
            if (ts.isTypeReferenceNode(node)) {
                let s = checker.getSymbolAtLocation(node.typeName);
                if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
                for (const d of s?.declarations || []) if (ts.isTypeAliasDeclaration(d)) visitNode(d.type, depth + 1);
                return;
            }
            if (ts.isUnionTypeNode(node) || ts.isParenthesizedTypeNode(node)) ts.forEachChild(node, (n) => visitNode(n, depth));
        };
        for (const d of symbol.declarations || []) visitNode(d.type);
        const plain = ['number', 'string', 'Date', 'array', 'object', 'function', 'boolean', 'true', 'false'];
        const rank = (p) => (plain.includes(p) ? plain.indexOf(p) - 100 : p[0] !== "'" ? -1 : seen.has(p) ? seen.get(p) : 1e6);
        return [...parts].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
    };

    /** An options type's properties: name -> parts, null when it takes anything. */
    function membersOf(type) {
        const out = new Map();
        const whole = checker.getNonNullableType(type);
        for (const t of whole.isUnion() ? whole.types : [whole]) {
            if (t.flags & F.StringLike || checker.isArrayType(t) || !(t.flags & F.Object || t.isIntersection())) continue;
            for (const p of checker.getPropertiesOfType(t)) {
                const parts = partsOf(checker, typeOf(p));
                out.set(p.name, parts && ordered(parts, p).join(' | '));
            }
        }
        return out;
    }

    /** @type {Record<string, Record<string, string>>} */
    const table = {};
    for (const space of SPACES) {
        /** @type {Map<string, Map<string, string | null>>} */
        const members = new Map();
        const variants = [];
        const walk = (type, path) => {
            for (const p of checker.getPropertiesOfType(type)) {
                const t = typeOf(p);
                const name = [...path, p.name].join('.');
                const params = t.getCallSignatures().flatMap((s) => s.getParameters());
                if (t.getCallSignatures().length) {
                    const param = params.find((q) => OPTIONS_PARAMS.includes(q.name));
                    if (!param) continue;
                    const base = space === 'plot' ? baseMark(name) : space === 'elements' ? baseElement(name) : name;
                    if (base && base !== name) variants.push([name, base, membersOf(typeOf(param))]);
                    else members.set(name, membersOf(typeOf(param)));
                } else if (t.flags & F.Object && !checker.isArrayType(t)) walk(t, [...path, p.name]);
            }
        };
        walk(typeOf(exported.get(space)), []);
        // A variant (`barX`) is checked as its base (`bar`), so the base takes all it does.
        for (const [name, base, own] of variants) {
            if (!members.has(base)) { members.set(base, own); continue; }
            for (const [key, types] of own) {
                const wide = members.get(base).get(key);
                if (wide === null || wide === types) continue;
                const covers = wide !== undefined && types !== null
                    && types.split(' | ').every((p) => wide.split(' | ').some((w) => w === p || (w === 'string' && p[0] === "'")));
                if (!covers) throw new Error(`option-types: ${space}.${name}({ ${key} }) takes ${types}, but ${space}.${base} takes ${wide}`);
            }
        }
        // What most of the factories agree on is written once, for the space.
        const shared = {};
        const counts = new Map();
        for (const own of members.values()) {
            for (const [key, types] of own) {
                const by = counts.get(key) || counts.set(key, new Map()).get(key);
                by.set(types, (by.get(types) || 0) + 1);
            }
        }
        for (const [key, by] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
            const [types, n] = [...by].sort((a, b) => b[1] - a[1])[0];
            if (types !== null && n > members.size / 2) shared[key] = types;
        }
        if (Object.keys(shared).length) table[space] = shared;
        for (const [name, own] of [...members].sort(([a], [b]) => (a < b ? -1 : 1))) {
            const rest = {};
            for (const [key, types] of [...own].sort(([a], [b]) => (a < b ? -1 : 1))) {
                // '' takes anything where the shared entry does not.
                if ((types ?? '') !== (shared[key] ?? '')) rest[key] = types ?? '';
            }
            if (Object.keys(rest).length) table[`${space}.${name}`] = rest;
        }
    }
    let spec = exported.get('ElicitSpec');
    if (spec.flags & ts.SymbolFlags.Alias) spec = checker.getAliasedSymbol(spec);
    table.spec = Object.fromEntries([...membersOf(checker.getDeclaredTypeOfSymbol(spec))]
        .filter(([, types]) => types).sort(([a], [b]) => (a < b ? -1 : 1)));
    return table;
}
