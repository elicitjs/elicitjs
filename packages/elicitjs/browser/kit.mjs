// What every spec file of the browser gate shares: `test`, `check`, `open` and the
// gesture helpers. The helpers act on the running test's page. A worker runs one test
// at a time, so one module-level `page` is enough.
import { test as base, expect } from 'playwright/test';
import { pageReady, settled as settledIn } from '../scripts/docs-routes.mjs';

// The docs server. `scripts/verify-browser.mjs` sets these from `--base` and `--json`.
export const BASE = (process.env.ELICIT_BASE || 'http://localhost:3111').replace(/\/$/, '');
// `--json` runs every check on charts built from JSON: each example is recorded as a
// JSON spec and compiled back (`?spec=json`, see ExampleLive in the docs). A check
// that passes without the flag and fails with it is a gap in the JSON grammar.
export const JSON_SPECS = process.env.ELICIT_SPEC === 'json';
/** @param {string} route */
const specRoute = (route) => {
    if (!JSON_SPECS) return route;
    const [pathAndQuery, hash] = route.split('#');
    return `${pathAndQuery}${pathAndQuery.includes('?') ? '&' : '?'}spec=json${hash ? `#${hash}` : ''}`;
};

// The head of the default categorical palette (encoding.js's DEFAULT_PALETTE, and
// theme.palette). Used only to tell one kind of circle from another: a node dot takes
// the first palette colour, a link's endpoint handle is themed differently.
export const PALETTE_HEAD = '#50aeb7';

/** The running test's page. @type {import('playwright').Page} */
let page;
/** Page errors, console errors and failed requests of the running test. @type {string[]} */
export const errors = [];
let checks = 0;

/** Collect a page's errors into `errors`. @param {import('playwright').Page} p */
function watch(p) {
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => {
        if (m.type() !== 'error') return;
        // "Failed to load resource" carries no URL, so the `response` listener judges those.
        if (m.text().startsWith('Failed to load resource')) return;
        errors.push(`[${p.url().replace(BASE, '')}] ${m.text()}`);
    });
    // A failed request, with its URL. Next's own dev chunks race during on-demand
    // route compilation, so they are left out; an example's missing image or data
    // file still fails the test.
    p.on('response', (r) => {
        if (r.status() < 400) return;
        const url = r.url();
        if (url.includes('/_next/')) return;
        errors.push(`[${p.url().replace(BASE, '')}] ${r.status()} ${url}`);
    });
}

export const test = base.extend({
    // Every test takes `page`, so this runs for every test.
    page: async ({ page: p }, use, testInfo) => {
        page = p;
        errors.length = 0;
        checks = 0;
        p.setDefaultTimeout(30000);
        watch(p);
        await use(p);
        // The reporter adds these up (browser/checks-reporter.mjs).
        testInfo.annotations.push({ type: 'checks', description: String(checks) });
        expect.soft(errors.slice(0, 3), 'no page or console errors').toEqual([]);
    },
});

/**
 * One assertion. A failed check fails the test, and the test runs on to its end, so
 * one run reports every broken check.
 * @param {string} name @param {unknown} cond @param {string} [detail]
 */
export function check(name, cond, detail = '') {
    checks += 1;
    expect.soft(!!cond, detail ? `${name} — ${detail}` : name).toBe(true);
}

/**
 * Open a docs route and wait for its charts. Next dev compiles a route on its first
 * request, so a cold route can be slow: a generous budget and one retry.
 * @param {string} route @param {string} [waitFor] a selector that must be attached
 */
export async function open(route, waitFor) {
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            // 'load', not 'networkidle': Next's HMR websocket keeps the connection open.
            await page.goto(BASE + specRoute(route), { waitUntil: 'load', timeout: 60000 });
            if (waitFor) await page.waitForSelector(waitFor, { timeout: 60000, state: 'attached' });
            await pageReady(page, route, { json: JSON_SPECS });
            return;
        } catch (e) {
            if (attempt === 2) throw e;
            await page.waitForTimeout(1500);
        }
    }
}

// Gesture and reading helpers.
// Two frames: what the last gesture or write scheduled has drawn.
export const settled = () => settledIn(page);
// Read the y-values out of the getData panel (bars: [20,45,30,60]).
export const ysOf = (sel) => page.$eval(`${sel} .data-body`, (el) => {
    const out = [];
    const re = /y:\s*(-?\d+(?:\.\d+)?)/g; let m;
    while ((m = re.exec(el.textContent)) !== null) out.push(Number(m[1]));
    return out;
});

// A drag in steps (older than dragPath below, and still used by many sections).
export const mouseDrag = async (fromX, fromY, toX, toY, steps = 20) => {
    await page.mouse.move(fromX, fromY);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
        await page.mouse.move(fromX + (toX - fromX) * i / steps, fromY + (toY - fromY) * i / steps);
    }
    await page.mouse.up();
    await settled();
};

export const centreOf = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

export const rowsOf = (id) => page.$eval(`#${id} .chart > div`, (el) => el.__chart.getData());

// Aim in DATA space: scroll the plot in, then map a value pair to page px.
export const frameOf = async (id, { m, w, h, xd, yd }) => {
    await page.locator(`#${id} .chart svg`).scrollIntoViewIfNeeded();
    await settled();
    const box = await page.$eval(`#${id} .chart svg`, (svg) => {
        const r = svg.getBoundingClientRect();
        return { left: r.left, top: r.top };
    });
    const iw = w - m.left - m.right, ih = h - m.top - m.bottom;
    return (xv, yv) => ({
        x: box.left + m.left + (xv - xd[0]) / (xd[1] - xd[0]) * iw,
        y: box.top + m.top + (1 - (yv - yd[0]) / (yd[1] - yd[0])) * ih
    });
};

export const dragPath = async (from, to, steps = 24) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
        await page.mouse.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
    }
    await page.mouse.up();
    await settled();
};

export const nwData = (id) => page.$eval(`#${id} .chart > div`, (el) => el.__chart.getData());

// Midpoint of every link body that is drawn and grabbable.
export const nwBodies = (id) => page.evaluate((sec) => {
    const ps = [...document.querySelectorAll(`#${sec} .chart svg path`)].filter((p) => {
        const s = p.getAttribute('stroke');
        return s && s !== 'none' && s !== 'transparent'
            && getComputedStyle(p).pointerEvents !== 'none';
    });
    return ps.map((p) => {
        const at = p.getPointAtLength(p.getTotalLength() / 2);
        const q = new DOMPoint(at.x, at.y).matrixTransform(p.getScreenCTM());
        return { x: q.x, y: q.y };
    });
}, id);

export const dragPage = async (x0, y0, x1, y1, steps = 10) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x1, y1, { steps });
    await page.mouse.up();
    await settled();
};

export const boxCentre = async (loc) => {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
};

export const chartOf = (id) => `#${id} .chart > div`;

export const data = (id) => page.$eval(chartOf(id), (e) => e.__chart.getData());

// A point of the chart on the page: the centre of the first piece a query names.
export const at = (id, query, pick = 'center') => page.$eval(chartOf(id), (e, [q, pick]) => {
    const c = e.__chart;
    const v = c.scene(q).find((s) => s.center && (pick !== 'line' || (s.type === 'path' && !s.channel)));
    const p = c.toClient(v.center);
    return { x: p.x, y: p.y };
}, [query, pick]);

export const buttons = (id) => page.$$eval(`#${id} .elicit-ui-group:not([hidden]) .elicit-ui-button`, (bs) => bs.map((b) => {
    const r = b.getBoundingClientRect();
    return { label: b.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2 };
}));

export const menuRows = (id) => page.$$eval(`#${id} .elicit-ui-menu [role^=menuitem]`, (rs) => rs.map((r) => r.textContent));

// The [elicit] warnings logged while `fn` runs.
export const warningsDuring = async (fn) => {
    const seen = [];
    const listen = (m) => { if (m.text().includes('[elicit]')) seen.push(m.text()); };
    page.on('console', listen);
    try { await fn(); } finally { page.off('console', listen); }
    return seen;
};

export const near = async (p, from = { dx: -24, dy: -18 }) => {
    await page.mouse.move(p.x + from.dx, p.y + from.dy);
    await page.mouse.move(p.x, p.y, { steps: 4 });
    await settled();
};

export const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await settled();
};
