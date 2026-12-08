// Guides, constraints and effects.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, centreOf, at, drag } from './kit.mjs';

test('Eased effects and neighbour nodes (/effects)', async ({ page }) => {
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

    // -- neighbours: a factor lights the factors across its links
    await page.locator('#neighbours .chart').scrollIntoViewIfNeeded();
    const rate = await page.evaluateHandle(() => [...document.querySelectorAll('#neighbours .chart svg circle.mark')]
        .find((e) => e.__data__ && e.__data__.index === 0 && !e.__data__.hit));
    const rb = await rate.asElement().boundingBox();
    await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2);
    await page.waitForTimeout(400);
    const muted = await page.$$eval('#neighbours .chart svg circle.mark', (els) => [...new Set(els
        .filter((e) => e.__data__ && e.__data__.index != null && !e.__data__.hit && e.style.opacity !== '' && Number(e.style.opacity) < 1)
        .map((e) => e.__data__.index))].sort());
    // Interest rates (0) links to New supply (2) and House prices (4).
    check('neighbours: hovering a factor keeps the factors across its links lit', JSON.stringify(muted) === '[1,3]', JSON.stringify(muted));
    await page.mouse.move(rb.x + rb.width / 2, rb.y + 600);
});

test('guides.remaining (/guides)', async ({ page }) => {
    // A GUIDE views chart STATE: it is derived from the rows, re-derives every
    // render, and writes nothing. This is the one check that proves all three —
    // the count has to MOVE when a bar does (derived, live), while the dataset
    // shows the drag landed on the bar and nowhere else (read-only).
    //
    // It also pins the "read the target from the constraint" behaviour: the
    // example passes no `total`, so a wrong reading would render no guide at all.
    await open('/guides', '#remaining .chart svg rect.mark');
    const remText = () => page.$$eval('#remaining .chart svg text',
        (ts) => ts.map((t) => t.textContent || '').find((t) => /left$/.test(t)) || '');
    const remData = () => page.$eval('#remaining .chart > div', (el) => el.__chart.getData());

    const remBefore = await remText();
    check('remaining: the guide draws, so the target came off the maintainSum constraint',
        /^\d+(\.\d+)? points? left$/.test(remBefore), `text ${JSON.stringify(remBefore)}`);

    const remSumBefore = (await remData()).reduce((t, d) => t + d.y, 0);
    const remBar0 = await centreOf(page.locator('#remaining .chart svg rect.mark').first());
    // Drag the first bar DOWN — its value falls, so more of the budget is free.
    await mouseDrag(remBar0.x, remBar0.y, remBar0.x, remBar0.y + 50);
    const remAfter = await remText();
    const remRowsAfter = await remData();
    const remSumAfter = remRowsAfter.reduce((t, d) => t + d.y, 0);

    const remNumOf = (/** @type {string} */ t) => parseFloat(t);
    check('remaining: dragging a bar down raises the count left',
        remNumOf(remAfter) > remNumOf(remBefore) + 0.5,
        `${JSON.stringify(remBefore)} -> ${JSON.stringify(remAfter)}`);
    check('remaining: the count equals the budget minus what is placed',
        Math.abs(remNumOf(remAfter) - (100 - remSumAfter)) < 0.51,
        `left ${remNumOf(remAfter)}, placed ${remSumAfter.toFixed(2)}`);
    check('remaining: the guide wrote nothing — only the dragged bar changed',
        remSumAfter < remSumBefore - 0.5 && remRowsAfter.every((d) => !('remaining' in d)),
        `sum ${remSumBefore.toFixed(2)} -> ${remSumAfter.toFixed(2)}`);
});

test('Shape constraints', async ({ page }) => {
    // All three repair by pushing the rows/fields the gesture would have
    // violated, holding the one you actually grabbed. That choice is invisible
    // to types and obvious under a pointer.
    await open('/constraints', '#ordering .chart svg');

    // ordering: drag the low cap of an interval up past the mean and the high cap.
    const ordEl = '#ordering .chart > div';
    const ordBefore = await page.$eval(ordEl, (e) => e.__chart.getData());
    // The caps are the two grabbable ticks; the axis ticks are lines too, and
    // sit lower — they're pointer-events:none, so grabbing one is a silent no-op.
    const caps = await page.locator('#ordering svg line[stroke="#6F8294" i]').all();
    await page.locator('#ordering .chart svg').scrollIntoViewIfNeeded();
    await settled();
    let lowCap = null, maxY = -1;
    for (const c of caps) {
        const b = await c.boundingBox();
        if (b && b.y > maxY) { maxY = b.y; lowCap = b; }
    }
    await page.mouse.move(lowCap.x + lowCap.width / 2, lowCap.y + lowCap.height / 2);
    await page.mouse.down();
    await page.mouse.move(lowCap.x + lowCap.width / 2, lowCap.y - 120, { steps: 8 });
    await page.mouse.up();
    await settled();
    const ordAfter = await page.$eval(ordEl, (e) => e.__chart.getData());
    check('ordering: the grabbed cap moved', ordAfter[0].lo !== ordBefore[0].lo,
        `lo ${ordBefore[0].lo} -> ${ordAfter[0].lo}`);
    check('ordering: lo <= mean <= hi still holds',
        ordAfter[0].lo <= ordAfter[0].mean && ordAfter[0].mean <= ordAfter[0].hi,
        JSON.stringify(ordAfter[0]));
    check('ordering: it repaired by CARRYING the others, not blocking the drag',
        ordAfter[0].mean > ordBefore[0].mean, `mean ${ordBefore[0].mean} -> ${ordAfter[0].mean}`);

    // monotonic: drag a mid point of a CDF up; later points rise to meet it.
    const monoEl = '#monotonic .chart > div';
    const monoBefore = await page.$eval(monoEl, (e) => e.__chart.getData());
    const monoDots = await page.locator('#monotonic svg circle').all();
    await monoDots[0].scrollIntoViewIfNeeded();
    await settled();
    const mBox = await monoDots[2].boundingBox();
    await page.mouse.move(mBox.x + mBox.width / 2, mBox.y + mBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(mBox.x + mBox.width / 2, mBox.y - 90, { steps: 8 });
    await page.mouse.up();
    await settled();
    const monoAfter = await page.$eval(monoEl, (e) => e.__chart.getData());
    check('monotonic: the dragged point rose', monoAfter[2].p > monoBefore[2].p,
        `${monoBefore[2].p} -> ${monoAfter[2].p}`);
    check('monotonic: it carried the neighbours it would have crossed',
        monoAfter[3].p > monoBefore[3].p, `p[3] ${monoBefore[3].p} -> ${monoAfter[3].p}`);
    check('monotonic: the curve never dips',
        monoAfter.every((d, i) => i === 0 || d.p >= monoAfter[i - 1].p - 1e-9),
        monoAfter.map((d) => d.p).join(', '));

    // spacing: shove a threshold into its neighbours; they keep min apart.
    const spEl = '#spacing .chart > div';
    const spTicks = await page.locator('#spacing svg line[stroke="#50AEB7" i]').all();
    await spTicks[0].scrollIntoViewIfNeeded();
    await settled();
    const sBox = await spTicks[0].boundingBox();
    await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(sBox.x + sBox.width / 2 + 160, sBox.y + sBox.height / 2, { steps: 8 });
    await page.mouse.up();
    await settled();
    const spAfter = await page.$eval(spEl, (e) => e.__chart.getData());
    const sorted = spAfter.map((d) => d.at).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((v, i) => v - sorted[i]);
    check('spacing: no two thresholds are closer than min',
        gaps.every((g) => g >= 8 - 1e-9), `gaps ${gaps.map((g) => g.toFixed(2)).join(', ')}`);
});
