// Legends: a picker click, a rename typed in the inline editor, a ramp handle drag.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
// What a legend draws and writes is in test/legend.test.js and test/legend-edit.test.js.
import { test, check, open, settled } from './kit.mjs';

test('A category picker: a swatch click (#picker)', async ({ page }) => {
    await open('/marks/legend', '#picker .chart svg');
    // Category picker: clicking a swatch sets the field to that category. Swatch
    // DOM order === domain order [A,B,C,D]; nth(2) is "C".
    const groupOf = () => page.$eval('#picker .data-body', (el) => {
        const m = el.textContent.match(/group:\s*"([^"]+)"/);
        return m ? m[1] : null;
    });
    await page.locator('#picker .chart svg').scrollIntoViewIfNeeded();
    const groupBefore = await groupOf();
    const swatches = page.locator('#picker .chart svg rect.mark');
    await swatches.nth(2).click();
    await settled();
    const groupAfter = await groupOf();
    check('legend: clicking a swatch sets the category',
        groupBefore === 'A' && groupAfter === 'C', `${groupBefore} -> ${groupAfter}`);
});

test('domain edits from a legend (#categories)', async ({ page }) => {
    // A real double-click opens the inline editor, and real typing replaces its
    // selected text. Two charts live in this section; the single-table one is first.
    await open('/marks/legend', '#categories .chart svg');
    const catSvg = page.locator('#categories .chart svg').first();
    const catRoot = page.locator('#categories .chart > div').first();
    await catSvg.scrollIntoViewIfNeeded();
    await settled();
    const catGroups = async () =>
        (await catRoot.evaluate((el) => el.__chart.getData())).map((d) => d.group);
    const catSwatches = catSvg.locator('rect.mark');
    // Rename: double-click the "North" swatch -> the editor opens SEEDED with the
    // category (the chip paints no text, so this only works via editValue), type,
    // Enter. Domain and rows must move together.
    await catSwatches.nth(4).dblclick();
    await settled();
    const seeded = await page.$eval('#categories .chart input, #categories .chart textarea',
        (i) => i.value).catch(() => null);
    check('legend: the rename editor opens seeded with the category',
        seeded === 'North', `seeded=${JSON.stringify(seeded)}`);
    // A single-line editor opens SELECTED (double-click-to-rename), so typing
    // replaces rather than appends — no select-all needed.
    await page.keyboard.type('Up');
    await page.keyboard.press('Enter');
    await settled();
    check('legend: renaming a category relabels every row carrying it',
        JSON.stringify(await catGroups()) === '["Up","South","Up","South"]',
        JSON.stringify(await catGroups()));

    // -- A continuous value picker (#value) (continues on the page above)
    // Continuous value picker: dragging the ramp handle DOWN (toward the low end
    // of a vertical ramp) lowers the value, clamped into [0,30]. The handle is
    // the rightmost circle mark (the point sits in the plot, the handle in the
    // band).
    const tempOf = () => page.$eval('#value .data-body', (el) => {
        const m = el.textContent.match(/temp:\s*(-?\d+(?:\.\d+)?)/);
        return m ? Number(m[1]) : null;
    });
    await page.locator('#value .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const handleBox = await page.$$eval('#value .chart svg circle.mark', (cs) => {
        const svg = cs[0].ownerSVGElement.getBoundingClientRect();
        let best = null;
        for (const c of cs) {
            const r = c.getBoundingClientRect();
            const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
            if (!best || cx > best.cx) best = { cx, cy };
        }
        return best ? { cx: best.cx, cy: best.cy, svgTop: svg.top } : null;
    });
    const tempBefore = await tempOf();
    check('legend: ramp renders a draggable handle', handleBox != null, `handle=${JSON.stringify(handleBox)}`);
    if (handleBox) {
        await page.mouse.move(handleBox.cx, handleBox.cy);
        await page.mouse.down();
        for (let k = 1; k <= 12; k++) await page.mouse.move(handleBox.cx, handleBox.cy + k * 5);
        await page.mouse.up();
        await settled();
        const tempAfter = await tempOf();
        check('legend: dragging the ramp handle lowers the value (by-hand invert)',
            tempBefore != null && tempAfter != null && tempAfter < tempBefore - 3 && tempAfter >= 0,
            `temp ${tempBefore} -> ${tempAfter}`);
    }
});
