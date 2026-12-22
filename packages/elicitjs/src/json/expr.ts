// expr.ts: the expression language of a JSON spec, the declarative twin of `fn`.
//
//   "fill": { "expr": "datum.share > 50 ? '#EE7B5E' : '#50AEB7'" }
//
// A JavaScript-expression subset: literals, the option's variables, property
// access, arithmetic, comparison, logic, a ternary, array and object literals, and
// calls to the built-ins below. It is parsed to a tree and compiled to closures;
// nothing is evaluated as code, and only own properties are read.

import * as d3 from 'd3';
import { warn } from '../core/dev.ts';

const toDate = (v: any): Date => (v instanceof Date ? v : new Date(v));

/** A row's value as a number, or NaN. */
const numberAt = (row: any, field: string) => {
    const v = row == null ? undefined : row[field];
    if (v instanceof Date) return v.getTime();
    return typeof v === 'number' ? v : NaN;
};

/** The finite values of a column. */
const column = (rows: any, field: string): number[] => (Array.isArray(rows) ? rows : [])
    .map((row) => numberAt(row, field)).filter((v) => Number.isFinite(v));

const numberFormats: Map<string, (v: any) => string> = new Map();
const timeFormats: Map<string, (v: Date) => string> = new Map();

/** The functions an expression may call. Row aggregates take the rows and a field name. */
const EXPR_FUNCTIONS: Record<string, (...args: any[]) => any> = {
    abs: Math.abs,
    min: Math.min,
    max: Math.max,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    sqrt: Math.sqrt,
    pow: Math.pow,
    clamp: (v, lo, hi) => Math.min(Math.max(v, lo), hi),
    /** A number through a d3-format specifier. */
    format: (v, specifier = '') => {
        let fmt = numberFormats.get(specifier);
        if (!fmt) numberFormats.set(specifier, (fmt = d3.format(specifier)));
        return v == null ? '' : fmt(v);
    },
    /** A date through a d3-time-format specifier. */
    timeFormat: (v, specifier = '%Y-%m-%d') => {
        let fmt = timeFormats.get(specifier);
        if (!fmt) timeFormats.set(specifier, (fmt = d3.timeFormat(specifier)));
        return v == null ? '' : fmt(toDate(v));
    },
    year: (v) => toDate(v).getFullYear(),
    /** 0 is January, as in JavaScript. */
    month: (v) => toDate(v).getMonth(),
    day: (v) => toDate(v).getDate(),
    length: (v) => (v == null ? 0 : v.length),
    slice: (v, start, end) => (v == null ? v : v.slice(start, end)),
    includes: (v, item) => (v == null ? false : v.includes(item)),
    lower: (v) => String(v).toLowerCase(),
    upper: (v) => String(v).toUpperCase(),
    string: (v) => (v == null ? '' : String(v)),
    number: (v) => Number(v),
    sum: (rows, field) => d3.sum(column(rows, field)),
    mean: (rows, field) => d3.mean(column(rows, field)),
    median: (rows, field) => d3.median(column(rows, field)),
    minOf: (rows, field) => d3.min(column(rows, field)),
    maxOf: (rows, field) => d3.max(column(rows, field)),
    extent: (rows, field) => d3.extent(column(rows, field)),
    count: (rows) => (Array.isArray(rows) ? rows.length : 0),
    distinct: (rows, field) => [...new Set((Array.isArray(rows) ? rows : []).map((row) => (row == null ? undefined : row[field])))],
};

/** Names that are values, not variables. */
const CONSTANTS: Record<string, any> = { true: true, false: false, null: null, undefined, NaN, Infinity };

/** Own keys only: `constructor` and `toString` are not constants. */
const isConstant = (name: string) => Object.prototype.hasOwnProperty.call(CONSTANTS, name);

/** Property names an expression may never read. */
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

/** Binary operators by precedence, lowest first. */
const BINARY = [['??'], ['||'], ['&&'], ['==', '!=', '===', '!=='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];
const PRECEDENCE = new Map(BINARY.flatMap((ops, level) => ops.map((op) => ([op, level + 1] as [string, number]))));
const PUNCTUATION = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '??', '(', ')', '[', ']', '{', '}', ',', '.', ':', '?', '<', '>', '+', '-', '*', '/', '%', '!'];

export type Token = { kind: 'number' | 'string' | 'name' | 'op' | 'end', value: any, at: number };

export type Node = { type: string, [key: string]: any };

function tokenize(source: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    while (i < source.length) {
        const ch = source[i];
        if (/\s/.test(ch)) { i += 1; continue; }
        const number = /^(?:\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/.exec(source.slice(i));
        if (number) {
            tokens.push({ kind: 'number', value: Number(number[0]), at: i });
            i += number[0].length;
            continue;
        }
        if (ch === '"' || ch === "'") {
            let text = '';
            let j = i + 1;
            for (; j < source.length && source[j] !== ch; j++) {
                if (source[j] === '\\' && j + 1 < source.length) {
                    j += 1;
                    text += ({ n: '\n', t: '\t' })[source[j]] ?? source[j];
                } else {
                    text += source[j];
                }
            }
            if (j >= source.length) throw new SyntaxError(`unterminated string at ${i}`);
            tokens.push({ kind: 'string', value: text, at: i });
            i = j + 1;
            continue;
        }
        const name = /^[A-Za-z_$][\w$]*/.exec(source.slice(i));
        if (name) {
            tokens.push({ kind: 'name', value: name[0], at: i });
            i += name[0].length;
            continue;
        }
        const op = PUNCTUATION.find((p) => source.startsWith(p, i));
        if (!op) throw new SyntaxError(`unexpected "${ch}" at ${i}`);
        tokens.push({ kind: 'op', value: op, at: i });
        i += op.length;
    }
    tokens.push({ kind: 'end', value: null, at: source.length });
    return tokens;
}

/** Parse an expression to a tree. */
export function parseExpr(source: string): Node {
    const tokens = tokenize(source);
    let pos = 0;
    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const isOp = (op: string) => peek().kind === 'op' && peek().value === op;
    const expect = (op: string) => {
        if (!isOp(op)) throw new SyntaxError(`expected "${op}" at ${peek().at}`);
        next();
    };

    function ternary(): Node {
        const test = binary(1);
        if (!isOp('?')) return test;
        next();
        const yes = ternary();
        expect(':');
        return { type: 'ternary', test, yes, no: ternary() };
    }

    function binary(level: number): Node {
        let left = unary();
        for (;;) {
            const t = peek();
            const prec = t.kind === 'op' ? PRECEDENCE.get(t.value) : undefined;
            if (!prec || prec < level) return left;
            next();
            left = { type: 'binary', op: t.value, left, right: binary(prec + 1) };
        }
    }

    function unary(): Node {
        const t = peek();
        if (t.kind === 'op' && (t.value === '-' || t.value === '+' || t.value === '!')) {
            next();
            return { type: 'unary', op: t.value, arg: unary() };
        }
        return postfix();
    }

    function postfix(): Node {
        let node = primary();
        for (;;) {
            if (isOp('.')) {
                next();
                const t = next();
                if (t.kind !== 'name') throw new SyntaxError(`expected a property name at ${t.at}`);
                node = { type: 'member', object: node, key: { type: 'literal', value: t.value } };
            } else if (isOp('[')) {
                next();
                const key = ternary();
                expect(']');
                node = { type: 'member', object: node, key };
            } else if (isOp('(')) {
                if (node.type !== 'name') throw new SyntaxError(`only the built-in functions can be called (at ${peek().at})`);
                next();
                node = { type: 'call', name: node.name, args: list(')') };
            } else {
                return node;
            }
        }
    }

    /** Comma-separated expressions up to `close`. */
    function list(close: string): Node[] {
        const items: Node[] = [];
        while (!isOp(close)) {
            items.push(ternary());
            if (!isOp(close)) expect(',');
        }
        next();
        return items;
    }

    function primary(): Node {
        const t = next();
        if (t.kind === 'number' || t.kind === 'string') return { type: 'literal', value: t.value };
        if (t.kind === 'name') return { type: 'name', name: t.value };
        if (t.kind === 'op' && t.value === '(') {
            const inner = ternary();
            expect(')');
            return inner;
        }
        if (t.kind === 'op' && t.value === '[') return { type: 'array', items: list(']') };
        if (t.kind === 'op' && t.value === '{') {
            const entries: { key: string, value: Node }[] = [];
            while (!isOp('}')) {
                const k = next();
                if (k.kind !== 'name' && k.kind !== 'string' && k.kind !== 'number') {
                    throw new SyntaxError(`expected a property name at ${k.at}`);
                }
                expect(':');
                entries.push({ key: String(k.value), value: ternary() });
                if (!isOp('}')) expect(',');
            }
            next();
            return { type: 'object', entries };
        }
        throw new SyntaxError(t.kind === 'end' ? 'unexpected end of expression' : `unexpected "${t.value}" at ${t.at}`);
    }

    const tree = ternary();
    if (peek().kind !== 'end') throw new SyntaxError(`unexpected "${peek().value}" at ${peek().at}`);
    return tree;
}

/** Read one own property. Inherited ones (methods, the prototype chain) are not readable. */
function read(object: any, key: any): any {
    if (object == null) return undefined;
    if (FORBIDDEN.has(String(key))) throw new Error(`[elicit] expr: "${key}" cannot be read.`);
    return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
}

const OPERATORS: Record<string, (a: any, b: any) => any> = {
    '==': (a, b) => a === b,
    '===': (a, b) => a === b,
    '!=': (a, b) => a !== b,
    '!==': (a, b) => a !== b,
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '%': (a, b) => a % b,
};

/**
 * Compile an expression to a function.
 * @param params the function's parameter names, which are the
 *   expression's variables; `'ctx'` for one context object whose keys are the variables
 */
export function compileExpr(source: string, params: string[] | string): (...args: any[]) => any {
    const tree = parseExpr(source);
    const names = Array.isArray(params) ? params : null;

    function build(node: Node): (args: any[]) => any {
        switch (node.type) {
            case 'literal': {
                const { value } = node;
                return () => value;
            }
            case 'name': {
                const { name } = node;
                if (isConstant(name)) {
                    const value = CONSTANTS[name];
                    return () => value;
                }
                if (!names) {
                    if (FORBIDDEN.has(name)) throw new SyntaxError(`"${name}" cannot be read.`);
                    // A name the context does not have is a typo, not a missing value:
                    // a key that is there but undefined reads quietly.
                    return (args) => {
                        const ctx = args[0];
                        if (ctx != null && typeof ctx === 'object' && !Object.prototype.hasOwnProperty.call(ctx, name)) {
                            warn('unknown-name', `expr:${source}:${name}`,
                                `expr ${JSON.stringify(source)} reads "${name}", which this option's context does not have. Its names are: ${Object.keys(ctx).join(', ')}.`);
                            return undefined;
                        }
                        return read(ctx, name);
                    };
                }
                const index = names.indexOf(name);
                if (index < 0) {
                    throw new SyntaxError(`unknown variable "${name}". This option's variables are: ${names.join(', ')}.`);
                }
                return (args) => args[index];
            }
            case 'member': {
                const object = build(node.object);
                if (node.key.type === 'literal' && FORBIDDEN.has(String(node.key.value))) {
                    throw new SyntaxError(`"${node.key.value}" cannot be read.`);
                }
                const key = build(node.key);
                return (args) => read(object(args), key(args));
            }
            case 'call': {
                const fn = Object.prototype.hasOwnProperty.call(EXPR_FUNCTIONS, node.name) ? EXPR_FUNCTIONS[node.name] : null;
                if (!fn) {
                    throw new SyntaxError(`unknown function "${node.name}". The functions are: ${Object.keys(EXPR_FUNCTIONS).join(', ')}.`);
                }
                const items = node.args.map(build);
                return (args) => fn(...items.map((item: (args: any[]) => any) => item(args)));
            }
            case 'unary': {
                const arg = build(node.arg);
                if (node.op === '!') return (args) => !arg(args);
                if (node.op === '-') return (args) => -arg(args);
                return (args) => +arg(args);
            }
            case 'binary': {
                const left = build(node.left);
                const right = build(node.right);
                if (node.op === '&&') return (args) => left(args) && right(args);
                if (node.op === '||') return (args) => left(args) || right(args);
                if (node.op === '??') return (args) => left(args) ?? right(args);
                const op = OPERATORS[node.op];
                return (args) => op(left(args), right(args));
            }
            case 'ternary': {
                const test = build(node.test);
                const yes = build(node.yes);
                const no = build(node.no);
                return (args) => (test(args) ? yes(args) : no(args));
            }
            case 'array': {
                const items = node.items.map(build);
                return (args) => items.map((item: (args: any[]) => any) => item(args));
            }
            case 'object': {
                const entries = node.entries.map((e: { key: string, value: Node }) => {
                    if (FORBIDDEN.has(e.key)) throw new SyntaxError(`"${e.key}" cannot be a key.`);
                    return [e.key, build(e.value)] as [string, (args: any[]) => any];
                });
                return (args) => Object.fromEntries(entries.map(([k, v]: [string, (args: any[]) => any]) => [k, v(args)]));
            }
            default:
                throw new SyntaxError(`unknown node "${node.type}"`);
        }
    }

    const run = build(tree);
    return (...args) => run(args);
}

// ── From a JavaScript arrow to an expression ────────────────────────────────

/** @param parent the enclosing operator's precedence */
function print(node: Node, parent: number = 0): string {
    switch (node.type) {
        case 'literal':
            return typeof node.value === 'string' ? `'${node.value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'` : String(node.value);
        case 'name':
            return node.name;
        case 'member':
            return node.key.type === 'literal' && /^[A-Za-z_$][\w$]*$/.test(String(node.key.value))
                ? `${print(node.object, 99)}.${node.key.value}`
                : `${print(node.object, 99)}[${print(node.key)}]`;
        case 'call':
            return `${node.name}(${node.args.map((a: Node) => print(a)).join(', ')})`;
        case 'unary': {
            const text = `${node.op}${print(node.arg, 98)}`;
            // `(-a).b` keeps its parentheses: `-a.b` is `-(a.b)`.
            return parent > 98 ? `(${text})` : text;
        }
        case 'binary': {
            const prec = PRECEDENCE.get(node.op) as number;
            const text = `${print(node.left, prec)} ${node.op === '===' ? '==' : node.op === '!==' ? '!=' : node.op} ${print(node.right, prec + 1)}`;
            return prec < parent ? `(${text})` : text;
        }
        case 'ternary': {
            const text = `${print(node.test, 1)} ? ${print(node.yes)} : ${print(node.no)}`;
            return parent > 0 ? `(${text})` : text;
        }
        case 'array':
            return `[${node.items.map((a: Node) => print(a)).join(', ')}]`;
        case 'object':
            return `{ ${node.entries.map((e: { key: string, value: Node }) =>
                `${/^[A-Za-z_$][\w$]*$/.test(e.key) ? e.key : `'${e.key}'`}: ${print(e.value)}`).join(', ')} }`;
        default:
            throw new SyntaxError(`unknown node "${node.type}"`);
    }
}

/**
 * The `expr` that says what an arrow function says, or null when it has none: a
 * block body, a call, a template, a variable from outside, or a loose `==`.
 * @param params the option's signature (see `compileExpr`)
 */
export function liftExpr(fn: Function, params: string[] | string): string | null {
    const source = Function.prototype.toString.call(fn).trim();
    const arrow = /^(?:\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*([\s\S]+)$/.exec(source);
    if (!arrow) return null;
    const body = arrow[3].trim();
    if (body.startsWith('{')) return null;

    /** the arrow's own names -> the option's variables */
    const rename: Map<string, string> = new Map();
    const declared = (arrow[1] ?? arrow[2]).trim();
    if (Array.isArray(params)) {
        const own = declared ? declared.split(',').map((p) => p.trim()) : [];
        if (own.length > params.length || own.some((p) => !/^[A-Za-z_$][\w$]*$/.test(p))) return null;
        own.forEach((p, i) => rename.set(p, params[i]));
    } else if (declared) {
        // One context object: only `({ a, b }) => …` reads its keys by name.
        const keys = /^\{([^{}]*)\}$/.exec(declared);
        if (!keys) return null;
        const own = keys[1].split(',').map((p) => p.trim()).filter(Boolean);
        if (own.some((p) => !/^[A-Za-z_$][\w$]*$/.test(p))) return null;
        own.forEach((p) => rename.set(p, p));
    }

    let tree;
    try {
        tree = parseExpr(body);
    } catch {
        return null;
    }
    let liftable = true;
    const visit = (node: Node) => {
        if (node.type === 'call') liftable = false;
        // In JavaScript `==` coerces; here it does not.
        if (node.type === 'binary' && (node.op === '==' || node.op === '!=')) liftable = false;
        if (node.type === 'name' && !isConstant(node.name)) {
            const to = rename.get(node.name);
            if (to === undefined) liftable = false;
            else node.name = to;
        }
        const children = node.type === 'object'
            ? node.entries.map((e: { value: Node }) => e.value)
            : Object.values(node).flat().filter((v) => v && typeof v === 'object' && typeof v.type === 'string');
        children.forEach(visit);
    };
    visit(tree);
    return liftable ? print(tree) : null;
}
