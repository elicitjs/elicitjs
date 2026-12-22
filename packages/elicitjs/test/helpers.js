// Shared by the unit tests. `test/setup.js` runs `cleanup` after every test.
import { vi } from 'vitest';
import { Elicit, CanvasRenderer, setWarnings } from '../src/index.ts';
import { warningsEnabled } from '../src/core/dev.ts';

// Read before any test can fake it.
const realSetTimeout = globalThis.setTimeout;

/** Let `ms` pass: at once when the test has faked `setTimeout`, otherwise for real. @param {number} ms */
export const wait = (ms) => (globalThis.setTimeout !== realSetTimeout
    ? vi.advanceTimersByTimeAsync(ms)
    : new Promise((r) => setTimeout(r, ms)));

/** Wait one macrotask, so a chart's first frame and any queued draw have run. */
export const tick = () => wait(0);

/** Charts put on the page by `attach` or `mount` in the running test. */
const charts = [];

/**
 * Put a chart on the page. It is destroyed and removed when the test ends.
 * @template {{ dom(): Element, destroy(): void }} T
 * @param {T} chart
 * @returns {T}
 */
export function attach(chart) {
    document.body.appendChild(chart.dom());
    charts.push(chart);
    return chart;
}

/**
 * Make a chart from a spec and put it on the page.
 * @param {any} spec
 */
export function mount(spec) {
    return attach(Elicit(spec));
}

/**
 * Run `fn` with warnings on and return the console lines it made. Turning warnings
 * on empties the list of warnings already given, so a repeated one is seen again.
 * The switch goes back to what it was. Await the result when `fn` is async.
 * @param {() => any} fn
 * @returns {any} `string[]`, or a promise of it when `fn` returns a promise
 */
export function captureWarnings(fn) {
    /** @type {string[]} */
    const lines = [];
    const was = warningsEnabled();
    const warn = console.warn;
    console.warn = (...a) => { lines.push(a.join(' ')); };
    setWarnings(true);
    const done = () => { console.warn = warn; setWarnings(was); };
    let result;
    try { result = fn(); } catch (e) { done(); throw e; }
    if (result && typeof result.then === 'function') {
        return result.then(() => { done(); return lines; }, (e) => { done(); throw e; });
    }
    done();
    return lines;
}

/** Destroy the charts the test put on the page and empty the page. */
export function cleanup() {
    for (const chart of charts.splice(0)) chart.destroy();
    if (typeof document !== 'undefined') document.body.replaceChildren();
}

/**
 * Make a chart on canvas and put it on the page. jsdom has no 2D context, so it draws
 * on a recorder: `painted()` is what the last paint of a canvas called. jsdom lays
 * nothing out either, so a client pixel is a chart pixel, margins included.
 * @param {any} spec
 */
export function mountCanvas(spec) {
    /** @type {Map<any, any[]>} */
    const calls = new Map();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(/** @this {HTMLCanvasElement} */ function () {
        const canvas = this;
        if (!calls.has(canvas)) calls.set(canvas, []);
        const log = /** @type {any[]} */ (calls.get(canvas));
        return /** @type {any} */ (new Proxy({ canvas }, {
            get: (t, k) => {
                if (k in t) return t[k];
                if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
                if (k === 'measureText') return (/** @type {string} */ s) => ({ width: String(s).length * 6 });
                return (/** @type {any[]} */ ...args) => {
                    // A frame starts by clearing the whole canvas.
                    if (k === 'clearRect' && args[2] >= canvas.width && args[3] >= canvas.height) log.length = 0;
                    log.push([k, ...args]);
                };
            },
            set: (t, k, v) => { t[k] = v; return true; },
        }));
    });
    const renderer = new CanvasRenderer();
    /** @type {any} */
    let ctx = null;
    const render = renderer.render.bind(renderer);
    renderer.render = (c) => { ctx = c; render(c); };
    const chart = mount({ ...spec, renderer });
    const canvas = () => /** @type {HTMLCanvasElement} */ (chart.dom().querySelector('canvas'));
    return {
        chart,
        canvas,
        nodes: () => ctx.scene.children,
        /** The keyboard stops, in Tab order. */
        stops: () => /** @type {HTMLElement[]} */ ([...canvas().children]),
        painted: (el = canvas()) => calls.get(el) || [],
        /** Send a pointer or mouse event at a point of the plot. */
        point: (type, x, y, more = {}) => canvas().dispatchEvent(Object.assign(
            new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x + ctx.margins.left, clientY: y + ctx.margins.top, ...more }),
            type.startsWith('pointer') ? { pointerId: 1, pointerType: 'mouse' } : {})),
        restore: () => spy.mockRestore(),
    };
}
