// Stacks and arcs: cut, edge, merge and the keyboard on a boundary.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, at, near, drag } from './kit.mjs';

test('Arc: the `value` magnitude channel + boundary drag', async ({ page }) => {
    // The magnitude channel is `value` (not `angle` — that means rotation
    // everywhere else), and the mark takes `edits: [...]` like every other mark.
    // Both are load-bearing renames: if either failed to land, the pie draws
    // with no slices or the handles never appear, so assert the geometry.
    await open('/marks/arc', '#edit svg path');

    const arcSvg = page.locator('#edit svg').first();
    const sliceCount = await arcSvg.locator('path').count();
    check('arc: theta channel drives slices', sliceCount >= 3, `${sliceCount} slice paths`);
    const handleCount = await arcSvg.locator('circle').count();
    check('arc: edits:[edit.stack.edge()] emits boundary handles', handleCount >= 2, `${handleCount} handles`);

    const sharesOf = (s) => page.$eval(`${s} .data-body`, (el) =>
        [...el.textContent.matchAll(/share:\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])));
    const before = await sharesOf('#edit');
    const sumBefore = before.reduce((a, b) => a + b, 0);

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
    const sumAfter = after.reduce((a, b) => a + b, 0);
    check('arc: dragging a boundary changes the shares',
        JSON.stringify(before) !== JSON.stringify(after), `${before} -> ${after}`);
    check('arc: the pair-shift holds the total fixed',
        Math.abs(sumAfter - sumBefore) < 0.01, `${sumBefore} -> ${sumAfter}`);
});

test('A GRID of donuts: one per band category, scoped edge', async ({ page }) => {
    // Binding x to a categorical field partitions the dataset into one donut per
    // slot (state) — the face model, one level up. The two things that only prove
    // out under real gestures: the grouping actually splits the rows into separate
    // donuts (not one merged pie), and an edge drag stays SCOPED to the donut it
    // grabbed — dragging IL's boundary must leave NC's shares byte-for-byte alone.
    await open('/marks/arc', '#grid svg path');
    const gridSvg = page.locator('#grid svg').first();
    const gridSlices = await gridSvg.locator('path').count();
    check('arc grid: a donut per state (>= 9 slices for 3x3)', gridSlices >= 9, `${gridSlices} slice paths`);
    const gridHandles = await gridSvg.locator('circle').count();
    check('arc grid: each donut carries its own boundary handles', gridHandles >= 6, `${gridHandles} handles`);

    const gridEl = '#grid .chart > div';
    const gridRows = () => page.$eval(gridEl, (e) => e.__chart.getData());
    const sharesFor = (rows, st) => rows.filter((r) => r.state === st).map((r) => Number(r.share));
    const gBefore = await gridRows();

    // The first circle is an IL boundary (IL is drawn first, leftmost). Spin it
    // about IL's centre — approximated as the left third of the SVG, y-centred
    // (y is unbound, so every donut sits on the vertical midline). The pivot only
    // needs to be close enough to make the drag ANGULAR; NC being untouched is
    // guaranteed by the edit reading the handle's stamped `members`, not the pivot.
    const gHandle = gridSvg.locator('circle').first();
    await gHandle.scrollIntoViewIfNeeded();
    const gHandleBox = await gHandle.boundingBox();
    const gsvgBox = await gridSvg.boundingBox();
    const gPivot = { x: gsvgBox.x + gsvgBox.width / 6, y: gsvgBox.y + gsvgBox.height / 2 };
    const gStart = { x: gHandleBox.x + gHandleBox.width / 2, y: gHandleBox.y + gHandleBox.height / 2 };
    const gSpin = (deg) => {
        const a = (deg * Math.PI) / 180;
        const dx = gStart.x - gPivot.x, dy = gStart.y - gPivot.y;
        return { x: gPivot.x + dx * Math.cos(a) - dy * Math.sin(a), y: gPivot.y + dx * Math.sin(a) + dy * Math.cos(a) };
    };
    await page.mouse.move(gStart.x, gStart.y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { const p = gSpin((28 * i) / 12); await page.mouse.move(p.x, p.y); }
    await page.mouse.up();
    await settled();
    const gAfter = await gridRows();

    const ilBefore = sharesFor(gBefore, 'IL'), ilAfter = sharesFor(gAfter, 'IL');
    const ncBefore = sharesFor(gBefore, 'NC'), ncAfter = sharesFor(gAfter, 'NC');
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    check('arc grid: dragging IL rebalances IL', JSON.stringify(ilBefore) !== JSON.stringify(ilAfter), `${ilBefore} -> ${ilAfter}`);
    check('arc grid: IL total held fixed by the pair-shift', Math.abs(sum(ilBefore) - sum(ilAfter)) < 0.01, `${sum(ilBefore)} -> ${sum(ilAfter)}`);
    check('arc grid: NC untouched — edge is scoped per donut', JSON.stringify(ncBefore) === JSON.stringify(ncAfter), `${ncBefore} -> ${ncAfter}`);
});

test('Slicing a stack: cut / edge / merge', async ({ page }) => {
    // The three edit.stack.* gestures, on both marks they serve. What only proves
    // out under real pointer events: a click has to land INSIDE a segment and
    // divide it there, the row it mints has to arrive next to its sibling (a
    // splice, not an append — an appended row would jump to the top of the stack),
    // and each gesture has to hold its group's total to the last decimal. A closed
    // domain also has to run out and REFUSE, which is a no-op — the failure mode
    // being guarded against is a chart that looks fine while minting null rows.
    await open('/marks/bar', '#slice svg rect.mark');

    const sliceEl = '#slice .chart > div';
    const barStack = () => page.$eval(sliceEl, (e) => e.__chart.getData());
    const bandOf = (rows, y) => rows.filter((r) => r.year === y);
    const bandSum = (rows, y) => bandOf(rows, y).reduce((a, r) => a + Number(r.pct), 0);
    const sliceSvg = page.locator('#slice svg').first();

    await page.locator('#slice svg rect.mark').first().scrollIntoViewIfNeeded();
    await settled();
    const stackSeed = await barStack();
    check('stack: seeds one full-height segment per band', stackSeed.length === 2, JSON.stringify(stackSeed.map((r) => r.pct)));
    check('stack: no boundary handles until there is a boundary',
        (await sliceSvg.locator('circle').count()) === 0, 'n=1 -> 0 handles');

    // Cut the first band's segment in half.
    const cutIn = async (nth, frac) => {
        const b = await page.locator('#slice svg rect.mark').nth(nth).boundingBox();
        await page.mouse.click(b.x + b.width / 2, b.y + b.height * frac);
        await settled();
    };
    await cutIn(0, 0.5);
    const cut1 = await barStack();
    check('stack cut: a click inside a segment mints exactly one row',
        cut1.length === stackSeed.length + 1, `${stackSeed.length} -> ${cut1.length}`);
    check('stack cut: the new row lands beside its sibling, not at the end',
        cut1[0].year === '2023' && cut1[1].year === '2023' && cut1[2].year === '2024',
        JSON.stringify(cut1.map((r) => r.year)));
    check('stack cut: the band total is unchanged',
        Math.abs(bandSum(cut1, '2023') - bandSum(stackSeed, '2023')) < 1e-6,
        `${bandSum(stackSeed, '2023')} -> ${bandSum(cut1, '2023')}`);
    check('stack cut: the other band is untouched',
        JSON.stringify(bandOf(cut1, '2024')) === JSON.stringify(bandOf(stackSeed, '2024')), '2024 held');
    check('stack cut: the new row takes a category from the schema domain (not null)',
        cut1[1].asset != null && ['stocks', 'bonds', 'cash', 'gold'].includes(cut1[1].asset),
        `asset=${JSON.stringify(cut1[1].asset)}`);
    check('stack cut: a boundary handle appears for the new division',
        (await sliceSvg.locator('circle').count()) === 1, 'n=2 -> 1 handle');

    // Exhaust the 4-value domain, then confirm the 5th cut is refused.
    for (let k = 0; k < 3; k++) await cutIn(0, 0.5);
    const full = await barStack();
    check('stack cut: each cut takes a distinct category',
        new Set(bandOf(full, '2023').map((r) => r.asset)).size === bandOf(full, '2023').length,
        JSON.stringify(bandOf(full, '2023').map((r) => r.asset)));
    // The `stack` channel orders segments by the schema domain, whatever order the cuts left the rows in.
    const drawnOrder = await page.$eval(sliceEl, (e) => [...e.querySelectorAll('rect.mark')]
        .map((n) => n.__data__).filter((d) => d && d.data && d.data.year === '2023')
        .sort((a, b) => b.y - a.y).map((d) => d.data.asset));
    check('stack: segments follow the stack field\'s domain, bottom to top',
        JSON.stringify(drawnOrder) === JSON.stringify(['stocks', 'bonds', 'cash', 'gold']),
        JSON.stringify(drawnOrder));
    await cutIn(0, 0.5);
    const refused = await barStack();
    check('stack cut: a closed domain refuses once its categories run out',
        refused.length === full.length, `${full.length} rows, still ${refused.length}`);
    check('stack cut: the refusal is a no-op, not a null row',
        refused.every((r) => r.asset != null), 'no null categories');
    check('stack cut: total still exact after four cuts',
        Math.abs(bandSum(refused, '2023') - 100) < 1e-6, `${bandSum(refused, '2023')}`);

    // Drag a boundary: exactly two rows move, the total does not.
    const preDrag = await barStack();
    const bHandle = sliceSvg.locator('circle').first();
    await bHandle.scrollIntoViewIfNeeded();
    const bBox = await bHandle.boundingBox();
    await page.mouse.move(bBox.x + bBox.width / 2, bBox.y + bBox.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(bBox.x + bBox.width / 2, bBox.y + bBox.height / 2 - i * 4);
    await page.mouse.up();
    await settled();
    const postDrag = await barStack();
    const moved = postDrag.filter((r, i) => Number(r.pct) !== Number(preDrag[i].pct));
    check('stack edge: dragging a boundary moves value', moved.length > 0, `${moved.length} rows changed`);
    check('stack edge: exactly two rows change — the pair it separates',
        moved.length === 2, `${moved.length} rows changed`);
    check('stack edge: the band total is held fixed',
        Math.abs(bandSum(postDrag, '2023') - bandSum(preDrag, '2023')) < 1e-6,
        `${bandSum(preDrag, '2023')} -> ${bandSum(postDrag, '2023')}`);
    check('stack edge: the other band is untouched',
        JSON.stringify(bandOf(postDrag, '2024')) === JSON.stringify(bandOf(preDrag, '2024')), '2024 held');

    // Merge: the inverse of a cut, and the only node-level dblclick in the library.
    const preMerge = await barStack();
    const stk_mBox = await sliceSvg.locator('circle').first().boundingBox();
    await page.mouse.dblclick(stk_mBox.x + stk_mBox.width / 2, stk_mBox.y + stk_mBox.height / 2);
    await settled();
    const postMerge = await barStack();
    check('stack merge: a dblclick on a boundary drops exactly one row',
        postMerge.length === preMerge.length - 1, `${preMerge.length} -> ${postMerge.length}`);
    check('stack merge: the band total is held fixed',
        Math.abs(bandSum(postMerge, '2023') - bandSum(preMerge, '2023')) < 1e-6,
        `${bandSum(preMerge, '2023')} -> ${bandSum(postMerge, '2023')}`);

    // Undo has to round-trip a cut, which writes the schema AND the rows.
    await page.$eval(sliceEl, (e) => e.__chart.undo());
    await settled();
    const stk_undone = await barStack();
    check('stack: undo round-trips a merge',
        stk_undone.length === preMerge.length, `${postMerge.length} -> ${stk_undone.length}`);

    // -- An OPEN domain grows instead of running out (continues on the page above)
    // The open-domain chart is the section's SECOND chart (the closed one above it
    // is what the block before this drove).
    const openRows = () => page.$$eval('#slice .chart > div', (els) => els[1].__chart.getData());
    const openSvg = page.locator('#slice svg:not(.lucide)').nth(1);
    await openSvg.scrollIntoViewIfNeeded();
    await settled();
    const oSeed = await openRows();
    for (let k = 0; k < 3; k++) {
        const b = await openSvg.locator('rect.mark').first().boundingBox();
        await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.5);
        await settled();
    }
    const oAfter = await openRows();
    check('stack cut (open): every cut mints a row — the domain never runs out',
        oAfter.length === oSeed.length + 3, `${oSeed.length} -> ${oAfter.length}`);
    check('stack cut (open): each new row gets a distinct minted category',
        new Set(oAfter.map((r) => r.holding)).size === oAfter.length,
        JSON.stringify(oAfter.map((r) => r.holding)));
    check('stack cut (open): the minted names use the `label` option',
        oAfter.filter((r) => String(r.holding).startsWith('Holding ')).length === 3,
        JSON.stringify(oAfter.map((r) => r.holding)));
    check('stack cut (open): the total is held across every cut',
        Math.abs(oAfter.reduce((a, r) => a + Number(r.pct), 0) - 100) < 1e-6,
        `${oAfter.reduce((a, r) => a + Number(r.pct), 0)}`);
});

test('The same three gestures on a PIE', async ({ page }) => {
    // The point of the whole exercise: one edit family, two marks. A pie inverts
    // the pointer through an ANGLE rather than an axis, so a cut has to land by
    // direction from the centre and a merge has to work on a rim handle.
    await open('/marks/arc', '#slice svg path');
    const pieEl = '#slice .chart > div';
    const pieRows = () => page.$eval(pieEl, (e) => e.__chart.getData());
    const pieTotal = (rows) => rows.reduce((a, r) => a + Number(r.share), 0);
    const pieSvg = page.locator('#slice svg').first();
    await pieSvg.scrollIntoViewIfNeeded();
    await settled();
    const pBox = await pieSvg.boundingBox();
    const pc = { x: pBox.x + pBox.width / 2, y: pBox.y + pBox.height / 2 };

    const pSeed = await pieRows();
    check('pie stack: seeds one full circle', pSeed.length === 1, `${pSeed.length} slice`);
    for (let k = 0; k < 4; k++) {
        const ang = ((-60 - k * 25) * Math.PI) / 180;
        await page.mouse.click(pc.x + Math.cos(ang) * 55, pc.y + Math.sin(ang) * 55);
        await page.waitForTimeout(220);
    }
    const pCut = await pieRows();
    check('pie stack cut: a click inside a slice divides it',
        pCut.length === 5, `${pSeed.length} -> ${pCut.length}`);
    check('pie stack cut: categories come from the declared domain',
        new Set(pCut.map((r) => r.category)).size === 5,
        JSON.stringify(pCut.map((r) => r.category)));
    check('pie stack cut: the pie total is held across every cut',
        Math.abs(pieTotal(pCut) - pieTotal(pSeed)) < 1e-6, `${pieTotal(pSeed)} -> ${pieTotal(pCut)}`);
    check('pie stack: n slices give n-1 handles',
        (await pieSvg.locator('circle').count()) === 4, `${await pieSvg.locator('circle').count()} handles`);

    // Merge a pie boundary — the dblclick has to reach a rim handle.
    const preP = await pieRows();
    const pHandle = await pieSvg.locator('circle').first().boundingBox();
    await page.mouse.dblclick(pHandle.x + pHandle.width / 2, pHandle.y + pHandle.height / 2);
    await settled();
    const postP = await pieRows();
    check('pie stack merge: a dblclick on a rim handle drops one slice',
        postP.length === preP.length - 1, `${preP.length} -> ${postP.length}`);
    check('pie stack merge: the total is held fixed',
        Math.abs(pieTotal(postP) - pieTotal(preP)) < 1e-6, `${pieTotal(preP)} -> ${pieTotal(postP)}`);
});

test('Arrow keys on stack boundaries and nearest picks', async ({ page }) => {
    // A key step goes to the node the edit grabs, as a press does. On a stack
    // that is the boundary handle, so a step on the SECOND boundary moves the
    // pair it separates and keeps the total. A nearest-pick edit takes focus too.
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
    check('keys: two boundaries to step', (await handles.count()) === 2, `${await handles.count()} handles`);
    check('keys: a boundary handle takes focus', (await handles.nth(1).getAttribute('tabindex')) === '0');
    for (const which of [0, 1]) {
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
    }

    // -- A nearest pick takes the arrow keys (continues on the page above)
    const charts = '#editing .chart > div';
    const idx = await page.$$eval(charts, (els) => els.findIndex((e) => {
        const d = e.__chart && e.__chart.getData();
        return d && d.length === 4 && d[3].x === 'D' && d[3].y === 60 && d[0].y === 20;
    }));
    check('keys: found the nearest-pick example', idx >= 0, `index ${idx}`);
    if (idx < 0) return;
    const near = page.locator(charts).nth(idx);
    const bar = near.locator('rect.mark').nth(1);
    await bar.scrollIntoViewIfNeeded();
    check('keys: a nearest-pick bar takes focus', (await bar.getAttribute('tabindex')) === '0');
    const nearRows = () => page.$$eval(charts, (els, i) => els[i].__chart.getData(), idx);
    const n0 = await nearRows();
    await bar.focus();
    await page.keyboard.press('ArrowUp');
    await settled();
    const n1 = await nearRows();
    check('keys: ArrowUp moves the focused bar one step',
        Math.abs(n1[1].y - (n0[1].y + 1)) < 0.01, `${n0[1].y} -> ${n1[1].y}`);
    check('keys: the other bars are untouched',
        [0, 2, 3].every((i) => n1[i].y === n0[i].y), JSON.stringify(n1.map((r) => r.y)));
});
