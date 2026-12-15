// Guides, constraints and effects: an eased fade sampled over real frames.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
// guides.remaining and the shape constraints under a drag are unit tests
// (test/guide-remaining.test.js, test/constraint-drag.test.js).
import { test, check, open, centreOf, mouseDrag, settled } from './kit.mjs';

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

test('Annotations beside the plot (/guides/annotate)', async ({ page }) => {
    // guides.annotate: where the annotations are laid out, the fade over real frames, and
    // until-used after a real drag.
    await open('/guides/annotate', '#show .chart svg rect.mark');
    const chart = '#show .chart > div';
    const card = page.locator(chart).first();
    await card.scrollIntoViewIfNeeded();
    const textBox = (re) => card.evaluate((el, re) => {
        const t = [...el.querySelectorAll('svg text')].find((n) => new RegExp(re).test(n.textContent));
        if (!t) return null;
        const b = t.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, opacity: Number(t.getAttribute('opacity') ?? 1) };
    }, re);
    const svg = await card.evaluate((el) => { const b = el.querySelector('svg').getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
    const bar = card.locator('svg rect.mark').nth(3);
    const barBox = await bar.boundingBox();
    const right = await textBox('Drag 2025');
    const top = await textBox('Last year');
    check('annotation: the right annotation sits past the bars', right && right.left > barBox.x + barBox.width, JSON.stringify(right));
    check('annotation: and inside the drawing', right && right.right <= svg.right + 1 && right.top >= svg.top - 1, JSON.stringify({ right, svg }));
    check('annotation: the top annotation is inside the drawing', top && top.top >= svg.top - 1, JSON.stringify({ top, svg }));

    // -- It steps aside while the pointer is on a bar, in steps, and comes back.
    const samples = (ms) => card.evaluate(async (el, ms) => {
        const out = [];
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
            await new Promise((r) => requestAnimationFrame(r));
            const t = [...el.querySelectorAll('svg text')].find((n) => /Last year/.test(n.textContent));
            out.push(t ? Number(t.getAttribute('opacity') ?? 1) : 0);
        }
        return out;
    }, ms);
    const at = await centreOf(card.locator('svg rect.mark').nth(0));
    let sampling = samples(500);
    await page.mouse.move(at.x, at.y);
    const away = await sampling;
    check('annotation: it fades in steps while the pointer is on a bar', away.some((o) => o > 0.05 && o < 0.95), away.map((o) => o.toFixed(2)).join(' '));
    check('annotation: and is gone', away[away.length - 1] === 0, String(away[away.length - 1]));
    sampling = samples(500);
    await page.mouse.move(svg.left + 4, svg.bottom - 4);
    const back = await sampling;
    check('annotation: it comes back when the pointer moves off', back[back.length - 1] === 1, back.map((o) => o.toFixed(2)).join(' '));

    // -- until-used: dragging 2025 removes the right annotation; the top annotation stays.
    const from = await centreOf(bar);
    await mouseDrag(from.x, from.y - barBox.height / 2 + 4, from.x, from.y - barBox.height / 2 - 40);
    await page.mouse.move(svg.left + 4, svg.bottom - 4);
    await page.waitForTimeout(400);
    await settled();
    check('annotation: until-used goes once the bar is dragged', !(await textBox('Drag 2025')));
    check('annotation: the other annotation stays', !!(await textBox('Last year')));
});
