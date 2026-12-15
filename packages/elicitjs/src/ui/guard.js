// @ts-check
import { warn, warnUnknownKeys } from '../core/dev.js';

/**
 * Warn about an option a part does not read.
 * @param {string} part
 * @param {any} options
 * @param {string[]} allowed
 */
export function warnUnknownUiOptions(part, options, allowed) {
    warnUnknownKeys(options, { call: `ui.${part}`, id: `ui:option:${part}`, what: 'part', subject: part, known: allowed });
}

/**
 * The keys of the objects a part or a `ctx` helper reads inside its options. Not
 * grammar, so they live here, not in `vocabulary.js`. Free-form data (a menu
 * entry's `values`) is never checked.
 */
export const UI_NESTED = {
    query: ['mark', 'table', 'index', 'channel', 'side'],
    motion: ['duration'],
    actionItem: ['icon', 'label', 'tone', 'edit', 'onClick', 'show'],
    menuEntry: ['edit', 'channel', 'mark', 'values', 'label', 'icon', 'swatch', 'checked', 'tone', 'disabled', 'on', 'onSelect', 'separator', 'heading'],
    menuItem: ['label', 'icon', 'swatch', 'checked', 'disabled', 'tone', 'onSelect', 'separator', 'heading'],
    placement: ['at', 'offset', 'dx', 'dy'],
    button: ['icon', 'label', 'tone', 'onClick'],
    drag: ['start', 'move', 'end', 'cancel', 'click'],
    capture: ['move', 'press', 'cancel'],
    networkMenu: ['channel'],
    networkLinks: ['items'],
    networkEdits: ['connect', 'rewire', 'reverse', 'unlink', 'remove', 'create'],
    setsEdits: ['toggle', 'union', 'intersect', 'remove'],
};

/**
 * Warn about a key an object inside a part's options does not have.
 * @param {string} call  where the object is, as the author writes it: `ui.actions on`
 * @param {string} subject  what the object is: `SceneQuery`
 * @param {any} object
 * @param {string[]} known
 */
export function warnUnknownNested(call, subject, object, known) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return;
    warnUnknownKeys(object, { call, id: `ui:nested:${call}`, what: subject, subject, known });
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
