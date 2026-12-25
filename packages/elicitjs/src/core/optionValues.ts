// optionValues.ts: warn about an option whose value is not of its declared type.
//
// `OPTION_TYPES` (src/optionTypes.ts) is generated from the interfaces in types.ts, so a
// plain JavaScript author hears what a TypeScript author reads in the editor. The check
// reports only what is certainly wrong:
//   - undefined and null are unset;
//   - a number passes where text goes, since it prints the same;
//   - a list is checked for being a list, and a pair for its two items, not deeper;
//   - an option typed `any` is not in the table.
// It changes nothing: the factory still gets the value it was given.
import { warn, warningsEnabled } from './dev.ts';
import { OPTION_TYPES } from '../optionTypes.ts';
import { MARK_SHORTHANDS } from '../vocabulary.ts';

/** `'a' | number | [number, number]` as its parts. A tuple holds no ` | `. */
const partsOf = (types: string): string[] => types.split(' | ');

/** The types the option `key` of `space.name` takes (a spec key has no `name`), or undefined when it takes anything. */
export function optionTypes(space: string, name: string, key: string): string | undefined {
    const own = OPTION_TYPES[`${space}.${name}`];
    if (own && Object.hasOwn(own, key)) return own[key] || undefined;
    const shared = OPTION_TYPES[space];
    return (shared && Object.hasOwn(shared, key) && shared[key]) || undefined;
}

function fits(part: string, v: any): boolean {
    switch (part) {
        case 'number': return typeof v === 'number';
        case 'string': return typeof v === 'string' || typeof v === 'number';
        case 'boolean': return typeof v === 'boolean';
        case 'true': return v === true;
        case 'false': return v === false;
        case 'function': return typeof v === 'function';
        case 'array': return Array.isArray(v);
        case 'object': return typeof v === 'object' && !Array.isArray(v);
        case 'Date': return v instanceof Date;
    }
    if (part[0] === "'") return v === part.slice(1, -1);
    if (part[0] === '[') {
        const items = part.slice(1, -1).split(', ');
        return Array.isArray(v) && v.length === items.length
            && items.every((item, i) => item === 'any' || v[i] == null || fits(item, v[i]));
    }
    return v === Number(part);
}

/** Whether `value` is of one of the declared `types`. Unset values are. */
export function takesValue(types: string, value: unknown): boolean {
    return value == null || partsOf(types).some((part) => fits(part, value));
}

const WORDS: Record<string, string> = {
    number: 'a number', string: 'a string', boolean: 'true or false', true: 'true', false: 'false',
    function: 'a function', array: 'an array', object: 'an object', Date: 'a Date',
};

/** The declared `types` in words: `a number or a function`, `"x" or "y"`. */
export function typesInWords(types: string): string {
    const words = partsOf(types).map((p) => WORDS[p] || (p[0] === "'" ? `"${p.slice(1, -1)}"`
        : p[0] === '[' ? `a list of ${p.split(', ').length}${p.includes('number') ? ' numbers' : ''}` : p));
    const at = words.indexOf(WORDS.boolean);
    if (at >= 0 && words.length > 1) {
        words.splice(at, 1);
        words.push('true', 'false');
    }
    return words.length > 1 ? `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}` : words[0];
}

/** A value as the message shows it, cut short. */
export function shownValue(v: any): string {
    if (typeof v === 'function') return 'a function';
    let text: string | undefined;
    try { text = JSON.stringify(v); } catch { /* a cycle */ }
    text ??= String(v);
    return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

/** Which values of an option its factory reports itself: all of them, or those the test picks. */
type Reported = true | ((value: any) => boolean);

const all = (...keys: string[]): Record<string, Reported> => Object.fromEntries(keys.map((k) => [k, true]));
const notANumber = (v: any): boolean => !Number.isFinite(Number(v));
/** `edits` drops what is not an edit, and says so. A lone edit, not in a list, is ours. */
const notAnEdit = (v: any): boolean => v !== false && (typeof v === 'function' || typeof v?.apply !== 'function');

/**
 * Values a factory reports itself, with what it does instead. The check here leaves them
 * to it, so no value warns twice. An entry named for a namespace holds for all its
 * factories. `test/option-values.test.js` holds the list to what the factories do.
 */
const REPORTED_BY_FACTORY: Record<string, Record<string, Reported>> = {
    plot: { where: true, edits: notAnEdit },
    'plot.composite': { where: () => false },
    'plot.face': { where: () => false },
    'plot.link': { gap: (v) => !(Number(v) >= 0) },
    'plot.node': all('shape'),
    'plot.point': all('shape'),
    'plot.sticker': { where: () => false },
    'plot.track': all('join', 'path'),
    'plot.trend': all('grip'),
    'plot.trendBand': all('grip', 'render', 'distribution'),
    'plot.waffle': all('shape', 'unit'),
    // An element drops what is not an edit without a word; a function passes for one there.
    elements: { ticks: Array.isArray, edit: (v) => typeof v === 'function', edits: (v) => typeof v === 'function' },
    'elements.axis': all('grid'),
    'elements.axisRadial': all('edit', 'edits', 'field', 'table'),
    'elements.grid': { edit: () => false, edits: () => false },
    'guides.annotate': { ...all('line', 'show', 'side', 'width'), at: (v) => typeof v !== 'object' },
    'guides.image': { ...all('position', 'repeat'), fit: (v) => v !== true },
    'guides.options': all('control'),
    edit: all('gesture'),
    'edit.axis.scale': all('mode'),
    'edit.brushRect': all('edgeInset', 'resize'),
    'edit.brushSelect': all('shape'),
    'edit.brushSpan': all('edgeInset'),
    'edit.custom': { gesture: () => false },
    'edit.duplicate': all('mode'),
    'edit.editText': all('overflow'),
    'edit.geo.brush': all('edgeInset', 'resize'),
    'edit.geo.createRect': all('edgeInset', 'height', 'width'),
    'edit.geo.draw': all('into', 'minDist'),
    'edit.geo.move': all('mode'),
    'edit.line.anchor': all('into'),
    'edit.line.draw': all('along', 'into', 'minDist', 'value'),
    'edit.line.newSeries': all('along', 'value'),
    'edit.line.sweep': all('mode'),
    'edit.move': all('mode'),
    'edit.remove': all('children'),
    'edit.rotate': all('pivot'),
    'edit.scale.categories': all('mode'),
    'edit.slide': all('axis', 'extent', 'increase', 'mode'),
    'edit.view.pan': all('channels', 'limit'),
    'edit.view.zoom': { ...all('channels', 'limit', 'max', 'min', 'minSpan', 'mode'), factor: (v) => !(Number(v) > 0) },
    'constraints.clamp': all('max', 'min'),
    'constraints.contain': all('child', 'maxChildren', 'maxDepth', 'parent'),
    'constraints.count': all('strategy'),
    'constraints.maintainSum': { strategy: true, field: Array.isArray },
    'constraints.monotonic': { direction: true, field: Array.isArray },
    'constraints.ordering': all('strategy'),
    'constraints.sets': all('disjoint', 'maxDepth', 'maxMembers', 'maxSets', 'member', 'minMembers', 'minSets', 'set', 'subset'),
    'constraints.snap': { step: (v) => !(v > 0) },
    'constraints.spacing': { min: (v) => !(v >= 0), field: Array.isArray },
    'constraints.unique': all('max', 'strategy'),
    layout: all('gap', 'where', 'in', 'place', 'direction', 'rankGap', 'fit', 'padding', 'stretch'),
    'layout.grid': all('columns'),
    'layout.network.force': all('length'),
    'layout.network.readable': all('prefer'),
    'layout.pack': all('keep'),
    'layout.sets.arrange': all('margin'),
    'layout.tidy': all('snap'),
    looks: { scope: true, seed: notANumber },
    'looks.cartoon': { ink: true, levels: notANumber, outline: notANumber },
    'looks.halftone': { angle: notANumber, size: notANumber },
    'looks.rough': { fill: true, roughness: notANumber },
    'looks.sketch': { amount: notANumber, grain: notANumber },
    'ui.actions': all('placement'),
    spec: { ...all('clip', 'context', 'lock', 'looks', 'view'), motion: (v) => typeof v !== 'object' && v !== true },
};

function reportedByFactory(space: string, name: string, key: string, value: unknown): boolean {
    const by = REPORTED_BY_FACTORY[`${space}.${name}`]?.[key] ?? REPORTED_BY_FACTORY[space]?.[key];
    return by === true || (!!by && by(value));
}

/** `size: { field: 'v' }`: a channel written as an option. */
const isEncoding = (space: string, key: string, value: any): boolean => space === 'plot'
    && MARK_SHORTHANDS.includes(key) && typeof value === 'object' && ('field' in value || 'value' in value || 'fn' in value);

let quiet = 0;

/**
 * Run `build` with no value checks. A factory made of others (a widget, `sticker`) checks
 * its options, then hands them on: without this each part would report them again.
 */
export function withValuesChecked<T>(build: () => T): T {
    quiet += 1;
    try {
        return build();
    } finally {
        quiet -= 1;
    }
}

/** The options a widget reported, by the spec it returned: `Elicit` reads the same ones. */
const reportedOn: WeakMap<object, string[]> = new WeakMap();

/** Keep `Elicit` from reporting again what the widget that made `spec` did. */
export function markReported(spec: object, keys: string[]): void {
    if (keys.length) reportedOn.set(spec, keys);
}

/** Warn `invalid-value` when an option's value is not of its declared type. Returns whether it is not. */
export function warnOptionValue(
    { space, name, key, value, call, at = key }: {
        /** the namespace in OPTION_TYPES: `plot`, `guides`, `spec` */
        space: string, name: string, key: string, value: unknown,
        /** the call as the author writes it: `guides.rule` */
        call: string,
        /** the value's place, when it is not the option itself: `channels.size.value` */
        at?: string,
    },
): boolean {
    if (value == null || quiet || !warningsEnabled()) return false;
    const types = optionTypes(space, name, key);
    if (!types || takesValue(types, value)) return false;
    if (reportedByFactory(space, name, key, value)) return false;
    const takes = typesInWords(types);
    warn('invalid-value', `value:${call}:${at}:${shownValue(value)}`,
        `${call}({ ${at} }) takes ${takes}, got ${shownValue(value)}.`,
        { ...(space === 'spec' ? { path: at } : { at }), hint: isEncoding(space, key, value)
            ? `Write the encoding in \`channels\`: channels: { ${key}: ${shownValue(value)} }.` : `Use ${takes}.` });
    return true;
}

/** `warnOptionValue` over the `known` keys of an options object. Returns the keys it reported. */
export function warnOptionValues(space: string, name: string, options: any, known: Iterable<string>, call: string): string[] {
    if (!options || typeof options !== 'object' || quiet || !warningsEnabled()) return [];
    const set = new Set(known);
    const before = reportedOn.get(options) || [];
    return Object.keys(options).filter((key) => set.has(key) && !before.includes(key)
        && warnOptionValue({ space, name, key, value: options[key], call }));
}
