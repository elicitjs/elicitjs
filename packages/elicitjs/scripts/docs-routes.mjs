// docs-routes.mjs — the documented routes the browser gates visit, and how to tell
// when one has finished building. Shared by `check:warnings` and `verify:browser`.

export const routes = [
    '/', '/intro', '/start', '/start/agents', '/agents', '/agents/sdk', '/agents/sdk/validation', '/agents/sdk/readback', '/agents/co-authoring/actions', '/agents/co-authoring/json-render', '/agents/co-authoring/a2ui', '/agents/co-authoring/openui', '/agents/mcp/examples', '/agents/mcp/configuration', '/agents/mcp/build-tools', '/agents/co-authoring', '/agents/mcp', '/agents/mcp/setup', '/agents/mcp/chat', '/agents/mcp/updates', '/agents/mcp/export', '/agents/mcp/build', '/agents/mcp/tools', '/api', '/concepts', '/concepts/contracts', '/sizing', '/mobile', '/renderers', '/authoring',
    '/json',
    '/marks/bar', '/marks/rect', '/marks/area', '/marks/tick', '/marks/point',
    '/marks/ellipse', '/marks/curve',
    '/marks/symbol', '/marks/face', '/marks/text', '/marks/line', '/marks/composite',
    '/marks/dotstack', '/marks/waffle', '/marks/needle',
    '/marks/axis-radial', '/marks/arc', '/marks/geo', '/marks/geo/points', '/marks/geo/shapes',
    '/marks/network', '/marks/network/types', '/marks/network/drawing', '/marks/network/links', '/marks/network/ports',
    '/marks/network/editing', '/marks/network/layouts', '/marks/network/ui',
    '/marks/hierarchy', '/marks/hierarchy/containers', '/marks/hierarchy/arrange',
    '/marks/hierarchy/editing', '/marks/hierarchy/fold', '/marks/hierarchy/ui',
    '/marks/sets', '/marks/sets/containers', '/marks/sets/arrange',
    '/marks/sets/editing', '/marks/sets/ui',
    '/marks/trend', '/marks/axes', '/marks/legend', '/marks/sticker', '/marks/shape', '/marks/track', '/marks/image',
    '/editing', '/editing/gestures', '/editing/sweep', '/editing/selection',
    '/editing/handles', '/editing/legend',
    '/editing/existence', '/editing/probe', '/editing/axis',
    '/editing/external-controls',
    '/ui',
    '/editing/history', '/widgets', '/widgets/diagrams', '/scales', '/schema', '/structure', '/diagrams', '/dataset', '/constraints', '/layout',
    '/effects', '/guides', '/guides/edit', '/guides/rules', '/guides/tooltips', '/guides/annotate', '/theming', '/theming/themes', '/looks', '/playground',
    '/case-studies/glyphs',
    '/case-studies/du-bois-wrapped', '/case-studies/du-bois-spiral',
];

/**
 * The same route with every example built from its JSON spec: the docs' examples
 * are written in JavaScript, recorded as JSON and compiled back (see
 * apps/docs/components/ExampleLive.tsx).
 * @param {string} route
 */
export const asJson = (route) => `${route}?spec=json`;

// Charts on a page that are not example cards, which `pageReady` waits for by selector.
const OWN_CHARTS = { '/': '.landing-feature[data-ready] svg', '/intro': '.walk-chart svg', '/playground': '.sp-chart svg, .sp-chart canvas' };

/**
 * Wait until a docs page has hydrated and every example on it has finished its
 * build: each card carries `data-ready` (ExampleLive), and with `json` it was
 * built from JSON. Then two frames, for what the first render scheduled. A page
 * with no cards waits for hydration only. Throws, naming the route, on timeout.
 * @param {import('playwright').Page} page
 * @param {string} route
 * @param {{ json?: boolean, timeout?: number }} [options]
 */
export async function pageReady(page, route, { json = false, timeout = 30000 } = {}) {
    const own = OWN_CHARTS[route.split(/[?#]/)[0]];
    try {
        await page.waitForFunction(({ json, own }) => {
            // Set by the docs' ThemeProvider once it has hydrated.
            if (!document.documentElement.hasAttribute('data-hydrated')) return false;
            if (own && !document.querySelector(own)) return false;
            return [...document.querySelectorAll('.card[data-spec]')]
                .every((c) => c.hasAttribute('data-ready') && (!json || c.getAttribute('data-spec') === 'json'));
        }, { json, own }, { timeout, polling: 'raf' });
    } catch (e) {
        const left = await page.evaluate(() => [...document.querySelectorAll('.card[data-spec]:not([data-ready])')]
            .map((c) => c.querySelector('h3')?.textContent || '?')).catch(() => []);
        throw new Error(`${route}: the page never finished building` +
            (left.length ? ` (not ready: ${left.join(', ')})` : '') + ` — ${String(e?.message || e).split('\n')[0]}`);
    }
    await settled(page);
}

/** Two animation frames in the page: what a gesture or a build scheduled has drawn. */
export const settled = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
