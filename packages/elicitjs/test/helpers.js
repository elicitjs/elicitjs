// Shared by the unit tests. `test/setup.js` runs `cleanup` after every test.
import { vi } from 'vitest';
import { Elicit, setWarnings } from '../src/index.js';
import { warningsEnabled } from '../src/core/dev.js';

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
