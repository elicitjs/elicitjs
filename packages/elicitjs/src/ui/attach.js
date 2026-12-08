// @ts-check
import { warn } from '../core/dev.js';
import { ensureStyles, applyTokens } from './styles.js';
import { createContext } from './context.js';
import { warnUnknownUiOptions, warnUnknownNested, guarded, UI_NESTED } from './guard.js';
import { UI_OPTIONS } from '../vocabulary.js';

/** @param {any} parts @returns {any[]} */
const flatten = (parts) => (Array.isArray(parts) ? parts.flat(Infinity) : [parts]).filter(Boolean);

/**
 * Lay UI over a chart: menus, icons and handles that drive it through external
 * control. Not part of the spec; attach after `Elicit(spec)`.
 *
 * The layer is one element over the chart's drawing. Each part mounts into it
 * and is torn down by `detach()` or by `chart.destroy()`.
 * @param {import('../types').Chart} chart
 * @param {import('../types').UiPart | import('../types').UiPart[] | any[]} parts
 * @param {import('../types').UiAttachOptions} [options]
 * @returns {{ detach: () => void }}
 */
export function attach(chart, parts, options = {}) {
    warnUnknownUiOptions('attach', options, UI_OPTIONS.attach);
    const { motion } = options;
    const fade = fadeOf(motion);
    const list = flatten(parts);
    for (const part of list) {
        if (!part || typeof part.mount !== 'function') {
            warn('bad-call', 'ui:part', 'ui.attach(chart, parts): every part needs a `mount(ctx)` function. Build one with ui.custom(mount).');
        }
    }
    if (!chart || typeof chart.dom !== 'function') {
        warn('bad-call', 'ui:chart', 'ui.attach(chart, parts): `chart` must be a chart, as `Elicit(spec)` returns.');
        return { detach() {} };
    }
    // A destroyed chart draws no more frames and fires no `destroy` to detach on.
    if (chart.destroyed) {
        warn('bad-call', 'ui:attach:destroyed', 'ui.attach(chart, parts): this chart was destroyed, so nothing was attached. Attach to a live chart.');
        return { detach() {} };
    }
    const host = chart.dom();
    const doc = host.ownerDocument;
    const layer = doc.createElement('div');
    layer.className = 'elicit-ui';
    // Fade in and out: the stylesheet transitions every element of a layer
    // marked `data-motion`, over this duration.
    if (fade) {
        layer.setAttribute('data-motion', '');
        layer.style.setProperty('--elicit-ui-motion', `${fade}ms`);
    }

    /** @type {(() => void)[]} */
    let disposers = [];
    /** @type {(() => void) | null} */
    let disposeCtx = null;
    let state = 'waiting'; // -> 'mounted' -> 'detached'

    // The renderer's drawing must be in the container first: it finds its own
    // root by tag, and the layer goes after it.
    const drawn = () => Array.from(host.children).some((el) => /^(svg|canvas)$/i.test(el.tagName));
    const mount = () => {
        if (state !== 'waiting' || !drawn()) return;
        state = 'mounted';
        ensureStyles(doc);
        applyTokens(layer, chart.theme.ui);
        host.appendChild(layer);
        const { ctx, dispose } = createContext(chart, layer);
        disposeCtx = dispose;
        list.forEach((part, i) => {
            if (!part || typeof part.mount !== 'function') return;
            const off = guarded(`part ${i + 1} ("${part.type}")`, () => part.mount(ctx));
            if (typeof off === 'function') disposers.push(off);
        });
    };

    const detach = () => {
        if (state === 'detached') return;
        state = 'detached';
        offRender();
        offDestroy();
        for (const off of disposers.splice(0)) off();
        if (disposeCtx) disposeCtx();
        layer.remove();
    };
    const offRender = chart.on('render', mount);
    const offDestroy = chart.on('destroy', detach);
    mount();
    return { detach };
}

/** How long the layer fades, in ms, or 0. */
const DEFAULT_FADE = 150;

/** @param {any} motion @returns {number} */
function fadeOf(motion) {
    if (motion == null || motion === false) return 0;
    if (motion === true) return DEFAULT_FADE;
    if (typeof motion === 'object') {
        warnUnknownNested('ui.attach motion', 'motion', motion, UI_NESTED.motion);
        const d = motion.duration;
        if (d === undefined) return DEFAULT_FADE;
        if (typeof d === 'number' && d >= 0) return d;
    }
    warn('invalid-value', 'ui:attach:motion', 'ui.attach(chart, parts, { motion }): `motion` is true, false or `{ duration }` in milliseconds.');
    return 0;
}

/**
 * A part of your own: `mount(ctx)` builds it in the layer and may return a
 * function that takes it down. `ctx` is the chart, the layer and its helpers.
 * @param {(ctx: import('../types').UiContext) => (void | (() => void))} mount
 * @returns {import('../types').UiPart}
 */
export function custom(mount) {
    if (typeof mount !== 'function') {
        warn('bad-call', 'ui:custom', 'ui.custom(mount): `mount` must be a function of the layer context.');
        return { type: 'custom', mount: () => {} };
    }
    return { type: 'custom', mount };
}
