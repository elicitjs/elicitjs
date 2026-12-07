// @ts-check
import { warn } from '../core/dev.js';

/**
 * Warn about an option a part does not read.
 * @param {string} part
 * @param {any} options
 * @param {string[]} allowed
 */
export function warnUnknownUiOptions(part, options, allowed) {
    if (!options || typeof options !== 'object') return;
    for (const key of Object.keys(options)) {
        if (allowed.includes(key)) continue;
        warn('unknown-option', `ui:option:${part}:${key}`, `ui.${part}: unknown option "${key}". Options: ${allowed.join(', ')}.`);
    }
}

/**
 * Run an author's function inside the layer. One that throws is reported and
 * skipped, so it cannot stop the parts or the render listeners around it.
 * @template T
 * @param {string} who  what ran, for the warning: `part 2 ("boom")`, `a ctx.place anchor`
 * @param {() => T} fn
 * @returns {T | undefined}
 */
export function guarded(who, fn) {
    try {
        return fn();
    } catch (err) {
        warn('function-threw', `ui:threw:${who}`, `ui: ${who} threw: ${err instanceof Error ? err.message : err}; it is skipped and the chart still draws.`,
            { hint: 'Fix the function. The other parts are not affected.' });
        return undefined;
    }
}
