// Touch: the gestures of the gate, driven by a finger on a phone-sized page.
// Drags are raw touch events sent through the DevTools protocol (Playwright's
// `touchscreen` can only tap), so the browser decides, as on a phone, whether a press
// is a gesture or a page scroll. Part of the browser gate: see browser/kit.mjs and
// CONTRIBUTING.md.
import { test, check, open, settled, boxCentre, rowsOf } from './kit.mjs';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

/** @param {import('playwright').Page} page */
function finger(page) {
    const cdp = page.context().newCDPSession(page);
    /** @param {string} type @param {{ x: number, y: number }[]} pts */
    const touch = async (type, pts) => (await cdp).send('Input.dispatchTouchEvent', {
        type, touchPoints: pts.map(({ x, y }) => ({ x, y, radiusX: 4, radiusY: 4, force: 1, id: 0 })),
    });
    return {
        touch,
        // Press, move in steps a frame apart (the browser reads the first moves to tell
        // a gesture from a scroll), lift.
        drag: async (from, to, steps = 12) => {
            await touch('touchStart', [from]);
            for (let k = 1; k <= steps; k++) {
                await touch('touchMove', [{ x: from.x + (to.x - from.x) * k / steps, y: from.y + (to.y - from.y) * k / steps }]);
                await page.waitForTimeout(16);
            }
            await touch('touchEnd', []);
            await settled();
        },
        tap: async (at) => {
            await touch('touchStart', [at]);
            await page.waitForTimeout(40);
            await touch('touchEnd', []);
            await page.waitForTimeout(400); // past the double-tap window
        },
    };
}

/**
 * How far the page and every box that holds the chart have scrolled. Only the chart's
 * own ancestors: the docs' section strip scrolls itself after the page moves.
 * @param {import('playwright').Page} page @param {string} sel the chart
 */
const scrollOf = (page, sel) => page.locator(sel).first().evaluate((el) => {
    let s = window.scrollY;
    for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) s += e.scrollLeft + e.scrollTop;
    return s;
});

/** @param {import('playwright').Page} page @param {string} sel */
async function bring(page, sel) {
    await page.locator(sel).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await settled();
}

test('touch: a finger drags a bar and shows its tip', async ({ page }) => {
    const f = finger(page);
    await open('/guides/tooltips', '#tips svg rect.mark');
    await bring(page, '#tips svg');

    const bar = await boxCentre(page.locator('#tips svg rect.mark').nth(1));
    const before = (await rowsOf('tips'))[1].rain;
    const y0 = await scrollOf(page, '#tips svg');
    await f.drag({ x: bar.x, y: bar.b.y + 2 }, { x: bar.x, y: bar.b.y + 40 });
    const after = (await rowsOf('tips'))[1].rain;
    check('touch: dragging a bar edits it', after < before, `${before} -> ${after}`);
    check('touch: dragging a bar does not scroll the page', (await scrollOf(page, '#tips svg')) === y0, `${y0} -> ${await scrollOf(page, '#tips svg')}`);

    const other = await boxCentre(page.locator('#tips svg rect.mark').nth(2));
    const tipLines = () => page.locator('#tips .chart').first().locator('svg .guide-front-layer text').count();
    await f.touch('touchStart', [{ x: other.x, y: other.y }]);
    await page.waitForTimeout(150);
    check('touch: pressing a bar shows its tip', (await tipLines()) > 0, `lines=${await tipLines()}`);
    await f.touch('touchEnd', []);
    await page.waitForTimeout(250);
    check('touch: lifting the finger hides the tip', (await tipLines()) === 0, `lines=${await tipLines()}`);
});

test('touch: a scrub and a tap on the plane (probe)', async ({ page }) => {
    const f = finger(page);
    await open('/editing/probe', '#preview .chart svg circle');
    await bring(page, '#preview .chart svg');

    const v = async () => (await rowsOf('preview'))[0].v;
    const svg = await page.locator('#preview .chart svg').first().boundingBox();
    const knob = await boxCentre(page.locator('#preview .chart svg circle').first());
    const before = await v();
    const y0 = await scrollOf(page, '#preview .chart svg');
    await f.drag({ x: svg.x + svg.width * 0.3, y: knob.y }, { x: svg.x + svg.width * 0.75, y: knob.y + 12 });
    const after = await v();
    check('touch: a scrub on the plane commits on lift', after > before + 5, `${before} -> ${after}`);
    check('touch: the scrub does not scroll the page', (await scrollOf(page, '#preview .chart svg')) === y0, `${y0} -> ${await scrollOf(page, '#preview .chart svg')}`);
    const ghosts = await page.locator('#preview .chart').first().locator('svg [data-ghost]').count();
    check('touch: no ghost remains after lift', ghosts === 0, `ghosts=${ghosts}`);

    const atTap = await v();
    await f.tap({ x: svg.x + svg.width * 0.2, y: knob.y });
    check('touch: a tap on the plane commits', (await v()) < atTap - 5, `${atTap} -> ${await v()}`);
});

test('touch: a sweep along a band edge', async ({ page }) => {
    const f = finger(page);
    await open('/editing/sweep', '#band svg path.mark-line');
    await bring(page, '#band svg');

    const before = await rowsOf('band');
    const tops = page.locator('#band svg circle[data-channel="y2"]');
    const a = await boxCentre(tops.nth(1));
    const b = await boxCentre(tops.nth(4));
    const y0 = await scrollOf(page, '#band svg');
    await f.drag({ x: a.x, y: a.y }, { x: b.x, y: a.y - 30 }, 16);
    const after = await rowsOf('band');
    const moved = after.filter((d, i) => Math.abs(d.hi - before[i].hi) > 0.5).length;
    check('touch: sweeping the top edge repaints several highs', moved >= 2, `${moved} highs moved`);
    check('touch: the sweep does not scroll the page', (await scrollOf(page, '#band svg')) === y0, `${y0} -> ${await scrollOf(page, '#band svg')}`);
});

test('touch: a finger takes a small mark it lands beside', async ({ page }) => {
    const f = finger(page);
    await open('/marks/point', '#editing .chart svg circle.mark');
    await bring(page, '#editing .chart svg');

    const dot = await boxCentre(page.locator('#editing .chart svg circle.mark').nth(1));
    const r = dot.b.width / 2;
    const before = await rowsOf('editing');
    // 9px outside the dot's edge: a miss for a mouse, inside a finger's reach.
    const from = { x: dot.x + r + 9, y: dot.y };
    await f.drag(from, { x: from.x + 40, y: from.y + 30 });
    const after = await rowsOf('editing');
    check('touch: a press just beside a small point grabs it',
        after[1].x > before[1].x + 3 && after[1].y < before[1].y - 3, `${JSON.stringify(before[1])} -> ${JSON.stringify(after[1])}`);
    check('touch: only that point moves', after[0].x === before[0].x && after[2].x === before[2].x);
    const hits = await page.locator('#editing .chart svg circle.mark-hit').count();
    check('touch: each point has a touch target', hits === 3, `targets=${hits}`);
});

// A chart must not trap the page: a swipe over a chart with no plane edit scrolls.
test('touch: a swipe over empty chart space scrolls the page', async ({ page }) => {
    const f = finger(page);
    await open('/guides/tooltips', '#tips svg rect.mark');
    await bring(page, '#tips svg');

    const svg = await page.locator('#tips svg').first().boundingBox();
    const y0 = await scrollOf(page, '#tips svg');
    // Above the bars, where nothing is editable.
    await f.drag({ x: svg.x + svg.width / 2, y: svg.y + 8 }, { x: svg.x + svg.width / 2, y: svg.y - 150 }, 10);
    await page.waitForTimeout(400); // the scroll runs on after the finger lifts
    check('touch: a swipe over empty chart space scrolls the page', (await scrollOf(page, '#tips svg')) > y0 + 20, `${y0} -> ${await scrollOf(page, '#tips svg')}`);
});
