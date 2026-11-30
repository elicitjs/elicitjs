// browser.js — render a page in headless Chromium (Playwright) and screenshot it.
//
// Optional: Playwright is an optional dependency, and Chromium must be installed
// (`npx playwright install chromium`). Without it the PNG path reports how to
// get it, and every other tool keeps working.
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIB_DIR } from './config.js';

let browserPromise = null;

async function loadPlaywright() {
    try {
        return await import('playwright');
    } catch {
        // Fall back to the library's own dev copy (it runs verify:browser with it).
        const req = createRequire(path.join(LIB_DIR, 'package.json'));
        return await import(pathToFileURL(req.resolve('playwright')).href);
    }
}

export async function getBrowser() {
    if (!browserPromise) {
        browserPromise = (async () => {
            let pw;
            try {
                pw = await loadPlaywright();
            } catch {
                throw new Error('PNG rendering needs Playwright. Run `npm install` at the repo root (it is an optional dependency of elicitjs-mcp), then `npx playwright install chromium`.');
            }
            try {
                return await pw.chromium.launch({ headless: true });
            } catch (e) {
                throw new Error(`Could not launch Chromium (${String(e.message).split('\n')[0]}). Run \`npx playwright install chromium\`.`);
            }
        })().catch((e) => { browserPromise = null; throw e; });
    }
    return browserPromise;
}

export async function closeBrowser() {
    if (!browserPromise) return;
    try { (await browserPromise).close(); } catch { /* ignore */ }
    browserPromise = null;
}

/**
 * Load `html` (a page from buildPage) and screenshot the chart area.
 * @returns {Promise<{ png: Buffer, warnings: string[], error: string | null, console: string[] }>}
 */
export async function screenshotPage(html, { scale = 2, timeoutMs = 15000, selector = '#chart' } = {}) {
    const browser = await getBrowser();
    const context = await browser.newContext({ deviceScaleFactor: scale, viewport: { width: 1200, height: 900 } });
    const page = await context.newPage();
    const consoleLines = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleLines.push(m.text()); });
    page.on('pageerror', (e) => consoleLines.push(String(e.message)));
    try {
        await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
        await page.waitForFunction(() => window.__elicit && window.__elicit.ready, null, { timeout: timeoutMs });
        const state = await page.evaluate(() => ({ warnings: window.__elicit.warnings, error: window.__elicit.error }));
        const target = state.error ? page.locator('main') : page.locator(selector);
        const png = await target.screenshot({ type: 'png', omitBackground: false });
        return { png, warnings: [...new Set(state.warnings)], error: state.error, console: consoleLines };
    } finally {
        await context.close();
    }
}
