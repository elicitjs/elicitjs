// The browser gate: Playwright Test over the docs app. Run it through
// `npm run verify:browser` (scripts/verify-browser.mjs), which sets ELICIT_BASE.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const docsRoot = path.resolve(here, '../../../apps/docs');
const PORT = 3111;

export default defineConfig({
    testDir: here,
    testMatch: '*.spec.mjs',
    outputDir: path.join(here, 'test-results'),
    // Every test opens its own route on its own page, so any two can run side by side.
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    // Next dev compiles a route on its first visit, which can take most of a minute.
    timeout: 120000,
    reporter: [['list'], [path.join(here, 'checks-reporter.mjs')]],
    use: { viewport: { width: 1280, height: 1000 } },
    // With no ELICIT_BASE, start a docs dev server for the run.
    webServer: process.env.ELICIT_BASE ? undefined : {
        command: `npx next dev -p ${PORT}`,
        cwd: docsRoot,
        url: `http://localhost:${PORT}/start`,
        timeout: 120000,
        reuseExistingServer: false,
        stdout: 'ignore',
        stderr: 'ignore',
    },
});
