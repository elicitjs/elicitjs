// Every documented route mounts. A route's examples are eval'd in the page, and
// `.live-error` is how ExampleLive reports a throw, so visiting every route is the
// cheapest broad net over the examples.
import { test, check, open } from './kit.mjs';
import { routes } from '../scripts/docs-routes.mjs';

for (const route of routes) {
    test(`${route}: every example evaluates`, async ({ page }) => {
        await open(route);
        const thrown = await page.locator('.live-error').allTextContents();
        check(`${route}: every example evaluates`, thrown.length === 0, thrown.join(' | '));
    });
}
