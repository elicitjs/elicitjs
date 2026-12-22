// keywords.ts: keyword -> factory, read off the live namespaces. A factory is a
// keyword the moment it is exported; nothing is listed by hand.
import type { Namespaces } from './index.ts';

export type { Namespaces };

export type KeywordTables = Record<string, Map<string, Function>>;

/** A namespace's functions by name. */
function flat(ns: Record<string, any>): Map<string, Function> {
    const out: Map<string, Function> = new Map();
    for (const [name, member] of Object.entries(ns || {})) {
        if (typeof member === 'function') out.set(name, member);
    }
    return out;
}

/**
 * A namespace with scoped families: universal members by bare name, scoped ones
 * by dotted path (`edit.line.draw` -> `line.draw`, `layout.network.tree` ->
 * `network.tree`). `edit.when` holds predicates, not edits.
 */
function scoped(ns: Record<string, any>): Map<string, Function> {
    const out = flat(ns);
    for (const [family, members] of Object.entries(ns || {})) {
        if (family === 'when' || !members || typeof members !== 'object') continue;
        for (const [name, member] of Object.entries(members)) {
            if (typeof member === 'function') out.set(`${family}.${name}`, member);
        }
    }
    return out;
}

/** Every keyword table, keyed by namespace. */
export function keywordTables(ns: Namespaces): KeywordTables {
    return {
        plot: flat(ns.plot),
        elements: flat(ns.elements),
        guides: flat(ns.guides),
        looks: flat(ns.looks),
        layout: scoped(ns.layout),
        constraints: flat(ns.constraints),
        widgets: flat(ns.widgets),
        edit: scoped(ns.edit),
        when: flat(ns.edit && ns.edit.when),
        format: flat(ns.format),
    };
}
