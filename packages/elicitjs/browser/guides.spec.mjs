// Guides, constraints and effects: an eased fade sampled over real frames.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
// guides.remaining and the shape constraints under a drag are unit tests
// (test/guide-remaining.test.js, test/constraint-drag.test.js).
import { test, check, open, centreOf } from './kit.mjs';

test('Eased effects (/effects)', async ({ page }) => {
    // A mute fades by default (`effects.motion`). Only a real browser runs the
    // motion clock, so sample a row's opacity each frame while the pointer moves.
    await open('/effects', '#motion .chart svg rect.mark');
    const chartN = (n) => `#motion .chart > div:nth-child(${n})`;
    // The opacity of row `index` among `sel`, once a frame for `ms`.
    const sampleOpacity = (sel, index, ms) => page.evaluate(async ([sel, index, ms]) => {
        const out = [];
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
            await new Promise((r) => requestAnimationFrame(r));
            const el = [...document.querySelectorAll(sel)].find((e) => e.__data__ && e.__data__.index === index && !e.__data__.hit);
            out.push(el && el.style.opacity !== '' ? Number(el.style.opacity) : 1);
        }
        return out;
    }, [sel, index, ms]);
    const between = (xs, lo, hi) => xs.some((o) => o > lo + 0.02 && o < hi - 0.02);
    const show = (xs) => xs.map((o) => o.toFixed(2)).join(' ');
    // Hover a bar in chart 1; sample another row's dot in the linked chart 2,
    // on the way in and on the way out.
    const bar = page.locator(`${chartN(1)} svg rect.mark`).first();
    const at = await centreOf(bar);
    const other = ((await bar.evaluate((e) => e.__data__.index)) + 1) % 6;
    const dots = `${chartN(2)} svg circle.mark`;
    let sampling = sampleOpacity(dots, other, 600);
    await page.mouse.move(at.x, at.y);
    const enter = await sampling;
    sampling = sampleOpacity(dots, other, 600);
    await page.mouse.move(at.x, at.y + 400);
    const leave = await sampling;
    check('fade: a linked hover fades the other chart\'s rows in steps', between(enter, 0.2, 1), show(enter));
    check('fade: and arrives at the mute', Math.abs(enter[enter.length - 1] - 0.2) < 0.02, show(enter.slice(-1)));
    check('fade: leaving fades them back in steps', between(leave, 0.2, 1), show(leave));
    check('fade: and arrives at full opacity', leave[leave.length - 1] === 1, show(leave.slice(-1)));
});
