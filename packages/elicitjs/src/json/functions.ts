// functions.ts: the functions a JSON spec names. A spec holds no code, so a
// function option is written `{ "fn": "<name>" }` and resolved here.

/** The app-wide registry. A `functions` map passed to `compile()` wins over it. */
const registry: Map<string, Function> = new Map();

/**
 * Register a function under the name a JSON spec refers to it by.
 * Registering a name again replaces it.
 */
export function registerFunction(name: string, fn: Function): void {
    if (typeof name !== 'string' || !name) {
        throw new Error('[elicit] registerFunction(name, fn): `name` must be a non-empty string.');
    }
    if (typeof fn !== 'function') {
        throw new Error(`[elicit] registerFunction("${name}", fn): \`fn\` must be a function.`);
    }
    registry.set(name, fn);
}

/** The function a name refers to: the per-compile map first, then the registry. */
export function lookupFunction(name: string, local: Record<string, Function> | undefined): Function | undefined {
    if (local && Object.prototype.hasOwnProperty.call(local, name)) return local[name];
    return registry.get(name);
}

/** Every registered name and its function. */
export function registeredFunctions(): [string, Function][] {
    return [...registry];
}
