// @ts-check
// dev.js — the one switch for developer diagnostics and the one dedup store.
// Every diagnostic goes through `warn(code, key, message, info)`. Warnings are on by
// default; `enabled` is runtime state, not a foldable constant, so call sites survive
// bundling. `setWarnings(false)` or a production `process.env.NODE_ENV` turns them off.

/** @typedef {import('../index').WarningCode} WarningCode */
/** @typedef {import('../index').WarningRecord} WarningRecord */

/**
 * Every warning code, with what it means and what to do. `WarningCode` in
 * index.d.ts lists the same codes; the docs' table and
 * `skills/elicit/references/warnings.md` are written from this list.
 * @type {Record<WarningCode, { means: string, fix: string }>}
 */
export const WARNINGS = {
    'unknown-option': { means: 'A key nothing reads; ignored.', fix: 'Fix the spelling or remove it.' },
    'invalid-value': { means: 'A value the option does not take.', fix: 'Use a listed value.' },
    'ignored-option': { means: 'A valid option that does nothing here.', fix: 'Remove it.' },
    'missing-option': { means: 'A required option is missing.', fix: 'Add it.' },
    'ignored-channel': { means: 'A channel this mark does not draw.', fix: 'Remove it, or rename it.' },
    'implicit-channel': { means: 'A column read with no channel naming it.', fix: 'Name it in `channels`.' },
    'channel-form': { means: 'A channel in a form it cannot take.', fix: 'Use `field`, `value` or `datum`.' },
    'no-schema': { means: 'Data with no schema.', fix: 'Declare `schema`.' },
    'undeclared-data': { means: 'A data column or table the schema lacks.', fix: 'Declare it.' },
    'unknown-column': { means: 'A column the table does not declare.', fix: 'Name a declared one.' },
    'unknown-table': { means: 'A table the schema does not declare.', fix: 'Name a declared one.' },
    'schema-incomplete': { means: 'A field or table lacks a type, domain, default or key.', fix: 'Add it.' },
    'type-mismatch': { means: 'A value contradicts its field\'s type.', fix: 'Fix the value or type.' },
    'out-of-domain': { means: 'A value outside its field\'s domain.', fix: 'Widen the domain.' },
    'seed-rows': { means: 'Seeded rows break a rule; kept.', fix: 'Fix the data or rule.' },
    'scale-mismatch': { means: 'A scale kind the feature cannot use.', fix: 'Declare the field\'s type.' },
    'structure-mismatch': { means: 'Needs a links table, or one declared a tree.', fix: 'Declare the table in `schema.tables`.' },
    'degraded-drawing': { means: 'Draws, but not as asked.', fix: 'Change what the message names.' },
    'edit-never-fires': { means: 'An edit that can never write.', fix: 'Move it where it can act.' },
    'edit-conflict': { means: 'Two edits or marks compete.', fix: 'Keep one, or split with `when`.' },
    'write-refused': { means: 'A write was refused; nothing changed.', fix: 'Loosen the rule or domain.' },
    'unknown-name': { means: 'No edit, event, theme, renderer or `expr` context has this name.', fix: 'Use a listed name.' },
    'bad-call': { means: 'A chart or `ui` call it cannot act on.', fix: 'Call it as shown.' },
    'renderer-unsupported': { means: 'The renderer cannot draw this.', fix: 'Switch renderer.' },
    'load-failed': { means: 'An image or WebGL did not load.', fix: 'Check the URL or CORS.' },
    'function-threw': { means: 'A spec function threw.', fix: 'Fix the function.' },
    'authoring': { means: 'A custom feature breaks its contract.', fix: 'See /authoring.' },
};

/**
 * Warnings default on; only an explicit production NODE_ENV turns them off.
 * @returns {boolean}
 */
function detect() {
    try {
        // `process.env.NODE_ENV` must stay spelled literally: bundlers replace this exact text.
        // @ts-ignore `process` is Node/bundler-only; guarded by typeof, and we do not want @types/node in the lib's type space.
        const env = typeof process !== 'undefined' && process.env && process.env.NODE_ENV;
        if (env) return env !== 'production';
    } catch {
        // A hardened or sandboxed realm can throw on global access — warn anyway.
    }
    return true;
}

let enabled = detect();
let epoch = 0;

/** Keys already warned about. Shared across every guard so one key means one line. */
const seen = new Set();

/** @type {Set<(w: WarningRecord) => (boolean | void)>} */
const listeners = new Set();

/** The spec path of what is being built now (a compiled descriptor, a mark's build). */
let scope = /** @type {string | undefined} */ (undefined);

/**
 * Turn developer warnings on or off. Exported from the package root so an
 * embedder can silence the library without a bundler flag. Clears the dedup
 * store, so re-enabling reports a still-broken spec again.
 * @param {boolean} on
 * @returns {void}
 */
export function setWarnings(on) {
    enabled = !!on;
    epoch += 1;
    seen.clear();
}

/**
 * Get each warning as a record. The listener runs before the console line; return
 * `false` to keep the line out of the console. Listeners run only while warnings
 * are on. Returns a function that removes the listener.
 * @param {(warning: WarningRecord) => (boolean | void)} listener
 * @returns {() => void}
 */
export function onWarning(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/**
 * True when diagnostics are live. Prefer `warn()`; use this only to skip work
 * that is expensive to compute purely for a message.
 * @returns {boolean}
 */
export function warningsEnabled() {
    return enabled;
}

/**
 * Increments whenever `setWarnings` toggles diagnostics, so one-time per-feature
 * static guards re-run if warnings are turned back on in tests.
 * @returns {number}
 */
export function warningsEpoch() {
    return epoch;
}

/**
 * Join spec path parts: `marks[0]` + `channels.y` -> `marks[0].channels.y`.
 * @param {...(string | undefined)} parts
 * @returns {string | undefined}
 */
export function joinPath(...parts) {
    const kept = /** @type {string[]} */ (parts.filter((p) => p != null && p !== ''));
    if (!kept.length) return undefined;
    return kept.reduce((a, b) => (b.startsWith('[') ? a + b : `${a}.${b}`));
}

/**
 * Run `fn` with `path` as the spec location of what it builds, so a warning made
 * inside it carries that path.
 * @template T
 * @param {string | undefined} path
 * @param {() => T} fn
 * @returns {T}
 */
export function warnScope(path, fn) {
    const outer = scope;
    scope = path;
    try {
        return fn();
    } finally {
        scope = outer;
    }
}

/**
 * Warn once per `key`. The `[elicit] code:` prefix is added here — call sites pass the
 * message only. `info.path` is a path from the spec root; `info.at` is one inside the
 * current `warnScope`. `info.hint` replaces the code's own fix.
 * @param {WarningCode} code
 * @param {string} key dedup key; include the mark/feature so two bad marks both report
 * @param {string} message
 * @param {{ path?: string, at?: string, hint?: string }} [info]
 * @returns {void}
 */
export function warn(code, key, message, info = {}) {
    if (!enabled || seen.has(key)) return;
    seen.add(key);
    const path = info.path != null ? info.path : (scope != null ? joinPath(scope, info.at) : undefined);
    const known = WARNINGS[code];
    /** @type {WarningRecord} */
    const record = { code, message, hint: info.hint || (known ? known.fix : ''), key };
    if (path) record.path = path;
    let print = true;
    for (const listener of [...listeners]) {
        try {
            if (listener(record) === false) print = false;
        } catch {
            // A listener's bug must not break the chart.
        }
    }
    if (print) console.warn(`[elicit] ${code}: ${message}`);
}

/**
 * Warn on each key of `options` a factory does not read. A key with an entry in
 * `mistaken` gets that fix as its message; any other gets the list of options.
 * Without `known` only the mistaken keys warn.
 * @param {any} options
 * @param {object} about
 * @param {string} about.call  the call as the author writes it: `guides.rule`
 * @param {string} about.id  the start of the warning's key: `guideopt:rule`
 * @param {Iterable<string> | null} about.known  every option the factory reads
 * @param {string} about.what  what the factory makes: `guide`
 * @param {string} [about.subject]  what the list of options is called; `call` when unset
 * @param {Record<string, string>} [about.mistaken]  fixes for common wrong names
 * @returns {void}
 */
export function warnUnknownKeys(options, { call, id, known, what, subject = call, mistaken }) {
    if (!enabled || !options || typeof options !== 'object') return;
    const set = known ? new Set(known) : null;
    for (const key of Object.keys(options)) {
        if (set && set.has(key)) continue;
        const fix = mistaken && Object.hasOwn(mistaken, key) ? mistaken[key] : undefined;
        if (fix) {
            warn('unknown-option', `${id}:${key}`, `${call}({ ${key}: … }): ${fix}`, { at: key, hint: fix });
        } else if (set) {
            warn(
                'unknown-option', `${id}:${key}`,
                `${call}({ ${key}: … }) is not an option this ${what} reads, so it is ignored. ` +
                `${subject} options are: ${[...set].sort().join(', ')}.`, { at: key },
            );
        }
    }
}
