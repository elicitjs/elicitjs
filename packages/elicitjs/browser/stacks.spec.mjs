// Stacks and arcs: cut, edge, merge and the keyboard on a boundary. What each edit
// writes is in test/stack.test.js; these drive one of each gesture with the real pointer.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled } from './kit.mjs';

test('Arc: the `value` magnitude channel + boundary drag', async ({ page }) => {
    // The magnitude channel is `value` (not `angle` — that means rotation
    // everywhere else), and the mark takes `edits: [...]` like every other mark.
    await open('/marks/arc', '#edit svg path');

    const arcSvg = page.locator('#edit svg').first();
    const sharesOf = (s) => page.$eval(`${s} .data-body`, (el) =>
        [...el.textContent.matchAll(/share:\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])));
    const before = await sharesOf('#edit');

    // Drag the first boundary handle AROUND the ring. Two things this has to get
    // right: scroll the chart into view first (the arc sits far down the page, and
    // raw viewport coordinates would land on nothing), and move along the ring
    // rather than straight — the edit reads the pointer's ANGLE about the pivot,
    // so a radial drag is a no-op by design.
    const handle = arcSvg.locator('circle').first();
    await handle.scrollIntoViewIfNeeded();
    const box = await handle.boundingBox();
    const svgBox = await arcSvg.boundingBox();
    const pivot = { x: svgBox.x + svgBox.width / 2, y: svgBox.y + svgBox.height / 2 };
    const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const spin = (deg) => {
        const a = (deg * Math.PI) / 180;
        const dx = start.x - pivot.x, dy = start.y - pivot.y;
        return {
            x: pivot.x + dx * Math.cos(a) - dy * Math.sin(a),
            y: pivot.y + dx * Math.sin(a) + dy * Math.cos(a)
        };
    };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
        const p = spin((18 * i) / 12);
        await page.mouse.move(p.x, p.y);
    }
    await page.mouse.up();
    await settled();
    const after = await sharesOf('#edit');
    check('arc: dragging a boundary changes the shares',
        JSON.stringify(before) !== JSON.stringify(after), `${before} -> ${after}`);
});

test('Slicing a stack: cut and merge', async ({ page }) => {
    // A click has to land INSIDE a segment and divide it there, and a dblclick has
    // to reach a boundary handle: the only node-level dblclick in the library.
    await open('/marks/bar', '#slice svg rect.mark');

    const sliceEl = '#slice .chart > div';
    const barStack = () => page.$eval(sliceEl, (e) => e.__chart.getData());
    const sliceSvg = page.locator('#slice svg').first();

    await page.locator('#slice svg rect.mark').first().scrollIntoViewIfNeeded();
    await settled();
    const stackSeed = await barStack();

    // Cut the first band's segment in half.
    const b = await page.locator('#slice svg rect.mark').nth(0).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.5);
    await settled();
    const cut1 = await barStack();
    check('stack cut: a click inside a segment mints exactly one row',
        cut1.length === stackSeed.length + 1, `${stackSeed.length} -> ${cut1.length}`);

    // Merge: the inverse of a cut.
    const preMerge = await barStack();
    const stk_mBox = await sliceSvg.locator('circle').first().boundingBox();
    await page.mouse.dblclick(stk_mBox.x + stk_mBox.width / 2, stk_mBox.y + stk_mBox.height / 2);
    await settled();
    const postMerge = await barStack();
    check('stack merge: a dblclick on a boundary drops exactly one row',
        postMerge.length === preMerge.length - 1, `${preMerge.length} -> ${postMerge.length}`);
});

test('Arrow keys on a stack boundary', async ({ page }) => {
    // A key step goes to the node the edit grabs, as a press does. On a stack
    // that is the boundary handle, so a step on the SECOND boundary moves the
    // pair it separates and keeps the total.
    await open('/marks/bar', '#slice svg rect.mark');
    const sliceEl = '#slice .chart > div';
    const rows = () => page.$eval(sliceEl, (e) => e.__chart.getData());
    const band = (rs) => rs.filter((r) => r.year === '2023');
    const sum = (rs) => band(rs).reduce((a, r) => a + Number(r.pct), 0);
    const svg = page.locator('#slice svg').first();
    await svg.scrollIntoViewIfNeeded();
    await settled();
    // Two cuts give three segments in the first band, so two boundaries.
    for (let k = 0; k < 2; k++) {
        const b = await svg.locator('rect.mark').first().boundingBox();
        await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.5);
        await settled();
    }
    const handles = svg.locator('circle');
    // The first boundary's step is in test/edit-picks.test.js.
    const which = 1;
    const before = await rows();
    await handles.nth(which).focus();
    await page.keyboard.press('ArrowUp');
    await settled();
    const after = await rows();
    const changed = after.filter((r, i) => Number(r.pct) !== Number(before[i].pct));
    check(`keys: a step on boundary ${which + 1} moves exactly its two rows`,
        changed.length === 2, `${changed.length} rows changed`);
    check(`keys: a step on boundary ${which + 1} keeps the total`,
        Math.abs(sum(after) - sum(before)) < 1e-6, `${sum(before)} -> ${sum(after)}`);
    check(`keys: a step on boundary ${which + 1} leaves no segment at zero`,
        band(after).every((r) => Number(r.pct) > 0), JSON.stringify(band(after).map((r) => r.pct)));
});
