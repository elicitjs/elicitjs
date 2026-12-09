// Marks and scales: waffle, rect, line, area, trend, text, sticker, track and the gallery findings.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, centreOf, rowsOf, frameOf, dragPath, dragPage, boxCentre, chartOf, data, at, buttons, near, drag } from './kit.mjs';

test('Waffle cell-fill consistency', async ({ page }) => {
    const sec = '#shapes-and-click'; // circle cells, unit = 5, edit.waffle.fill
    await open('/marks/waffle', `${sec} svg circle`);

    const readValue = () => page.$eval(`${sec} .data-body`, (el) => {
        const m = el.textContent.match(/value:\s*(-?\d+(?:\.\d+)?)/);
        return m ? Number(m[1]) : null;
    });
    const filledCount = () => page.$$eval(`${sec} svg circle`,
        (cs) => cs.filter((c) => (c.getAttribute('fill') || '').toLowerCase() === '#7db86b').length);

    // Click specific cells (DOM order === cell ordinal) and assert the count is
    // exactly that cell, and the rendered fill matches value / unit. `locator`
    // auto-scrolls the cell into view and clicks its CENTRE — the waffle is far
    // down the page, so a raw viewport-coordinate click would miss it.
    const cells = page.locator(`${sec} svg circle`);
    for (const k of [3, 11, 6]) {
        await cells.nth(k).click();
        await settled();
        const value = await readValue();
        const filled = await filledCount();
        check(`click cell #${k}: value === (k+1)*unit`, value === (k + 1) * 5, `value ${value}, expected ${(k + 1) * 5}`);
        check(`click cell #${k}: filled === value/unit`, filled === value / 5, `filled ${filled}, value/unit ${value / 5}`);
    }

    // A waffle draws one row as a GRID, so the hover outline must ring the whole
    // BLOCK — the effects layer outlines the first node it finds for the datum,
    // which is cell 0, unless the mark states the block (`node.effectShape`).
    await cells.nth(6).hover();
    await settled();
    const hoverOutline = await page.$$eval(`${sec} svg rect.effect`, (rs) => rs.map((r) => ({
        w: +r.getAttribute('width'), h: +r.getAttribute('height'),
    })));
    const cellBox = await page.$eval(`${sec} svg circle`, (c) => +c.getAttribute('r') * 2);
    check('waffle hover: exactly one outline for the hovered block',
        hoverOutline.length === 1, `got ${hoverOutline.length}`);
    check('waffle hover: the outline is the BLOCK, not one cell',
        !!hoverOutline[0] && hoverOutline[0].w > cellBox * 1.5 && hoverOutline[0].h > cellBox * 1.5,
        `outline ${hoverOutline[0] && `${hoverOutline[0].w}×${hoverOutline[0].h}`}, cell ${cellBox}`);
});

test('The COUNT axis (/marks/waffle #count-axis)', async ({ page }) => {
    // A waffle's magnitude is `count`, on an axis of its own. The axis is
    // opt-in, so this section asks for it: assert it DRAWS, that its ticks read
    // in DATA units (not cell ordinals — the two differ whenever unit != 1),
    // and that it is absent where nobody asked.
    await open('/marks/waffle', '#count-axis svg');
    const countTicks = await page.$$eval('#count-axis svg text',
        (ts) => ts.map((t) => t.textContent.trim()).filter((t) => /^\d+$/.test(t)).map(Number));
    check('count axis: it draws when asked for', countTicks.length > 0, `${countTicks.length} numeric ticks`);
    check('count axis: ticks are in DATA units, not cell ordinals',
        Math.max(...countTicks, 0) > 32, `max tick ${Math.max(...countTicks, 0)} (unit=10, domain 0..320)`);
    const noAxisTicks = await page.$$eval('#counts svg text',
        (ts) => ts.map((t) => t.textContent.trim()).filter((t) => /^\d+$/.test(t)).map(Number));
    check('count axis: absent where nobody asked for it',
        Math.max(...noAxisTicks, 0) <= 0, `found ticks ${JSON.stringify(noAxisTicks)}`);
});

test('Orientation: a HORIZONTAL waffle (/marks/waffle #orientation)', async ({ page }) => {
    // Orientation is resolved from the CHANNEL MAP, not from the scales, because
    // the count scale's RANGE is needed before build() runs. When the two
    // disagreed the count scale ran vertically while the block drew
    // horizontally, and every cell landed off the side of the frame — the page
    // still rendered, so only geometry read back from the DOM catches it.
    await open('/marks/waffle', '#orientation svg rect.mark');
    const hCells = await page.$$eval('#orientation svg rect.mark', (rs) => rs.map((r) => ({
        x: +r.getAttribute('x'), y: +r.getAttribute('y'),
        w: +r.getAttribute('width'), h: +r.getAttribute('height'),
        fill: (r.getAttribute('fill') || r.style.fill || '').toLowerCase(),
    })));
    const hRows = new Map();
    for (const c of hCells) {
        const k = Math.round(c.y / 5) * 5;
        if (!hRows.has(k)) hRows.set(k, []);
        hRows.get(k).push(c);
    }
    // Cells cluster into `multiple` rows ACROSS the band per block — the square-cell
    // rule picks that, so it is not 1 and must not be assumed. Every block has the
    // same number of rows (same totalCells, same multiple), so chunking the sorted
    // rows into four equal groups recovers the blocks without a gap threshold.
    const subRows = [...hRows.entries()].sort((a, b) => a[0] - b[0]); // top → bottom
    check('horizontal waffle: 4 blocks of 32 cells, in equal rows across the band',
        hCells.length === 128 && subRows.length % 4 === 0,
        `${hCells.length} cells in ${subRows.length} rows`);
    // Every cell must be inside the frame. The bug drew them from the frame's
    // BOTTOM rightwards, i.e. past the right edge and below the plot.
    const frameBox = await page.$eval('#orientation svg', (svg) => ({
        w: +svg.getAttribute('width') || svg.getBoundingClientRect().width,
        h: +svg.getAttribute('height') || svg.getBoundingClientRect().height,
    }));
    check('horizontal waffle: every cell is inside the frame',
        hCells.every((c) => c.x >= -1 && c.y >= -1 && c.x + c.w <= frameBox.w + 1 && c.y + c.h <= frameBox.h + 1),
        `frame ${frameBox.w}x${frameBox.h}, worst cell ${JSON.stringify(hCells.reduce((a, c) => (c.x + c.w > a.x + a.w ? c : a), hCells[0]))}`);
    const perBlock = subRows.length / 4;
    const hBlocks = [0, 1, 2, 3].map((k) =>
        subRows.slice(k * perBlock, (k + 1) * perBlock).flatMap(([, cs]) => cs));
    // A block runs ALONG x: it spans far more distinct x than y.
    const b0 = hBlocks[0] || [];
    check('horizontal waffle: a block runs along x, not up y',
        new Set(b0.map((c) => Math.round(c.x))).size
        > new Set(b0.map((c) => Math.round(c.y))).size * 3,
        `${new Set(b0.map((c) => Math.round(c.x))).size} x's, ${new Set(b0.map((c) => Math.round(c.y))).size} y's`);
    // unit 10 over a 0..320 domain: values 210/200/310/40 fill 21/20/31/4 cells.
    // The y range runs [height, 0], so the first category sits at the BOTTOM —
    // read the blocks bottom-up to get them in declared domain order.
    const hFilled = hBlocks
        .map((cs) => cs.filter((c) => c.fill === '#50aeb7').length)
        .reverse();
    check('horizontal waffle: filled counts are value/unit per category',
        JSON.stringify(hFilled) === JSON.stringify([21, 20, 31, 4]),
        `got ${JSON.stringify(hFilled)}`);
    // The count axis follows the mark: it is anchored at the BOTTOM here, so its
    // ticks spread across x rather than down y.
    const hAxisTicks = await page.$$eval('#orientation svg text',
        (ts) => ts.filter((t) => /^\d+$/.test(t.textContent.trim()))
            .map((t) => ({ x: +t.getAttribute('x'), y: +t.getAttribute('y') })));
    check('horizontal waffle: the count axis runs along the bottom',
        hAxisTicks.length > 2
        && new Set(hAxisTicks.map((t) => Math.round(t.x))).size > 2
        && new Set(hAxisTicks.map((t) => Math.round(t.y))).size === 1,
        `${hAxisTicks.length} ticks, ${new Set(hAxisTicks.map((t) => Math.round(t.y))).size} distinct y`);

    // A horizontal dotStack: tokens stack RIGHTWARD from the left edge, so a
    // slot's tokens share a y and step in x by the token pitch.
    await open('/marks/dotstack', '#orientation svg circle');
    const tokens = await page.$$eval('#orientation svg circle', (cs) => cs.map((c) => ({
        cx: +c.getAttribute('cx'), cy: +c.getAttribute('cy'), r: +c.getAttribute('r'),
        fill: (c.getAttribute('fill') || c.style.fill || '').toLowerCase(),
    })).filter((c) => c.fill !== 'none'));
    const tokenRows = new Map();
    for (const t of tokens) {
        const k = Math.round(t.cy);
        if (!tokenRows.has(k)) tokenRows.set(k, []);
        tokenRows.get(k).push(t);
    }
    check('horizontal dotStack: 6 tokens over 3 occupied slots',
        tokens.length === 6 && tokenRows.size === 3,
        `${tokens.length} tokens, ${tokenRows.size} rows`);
    const tallest = [...tokenRows.values()].sort((a, b) => b.length - a.length)[0] || [];
    const tallestX = tallest.map((t) => t.cx).sort((a, b) => a - b);
    check('horizontal dotStack: a slot stacks along x at one y',
        tallest.length === 3
        && tallestX[1] - tallestX[0] > tallest[0].r
        && Math.abs((tallestX[2] - tallestX[1]) - (tallestX[1] - tallestX[0])) < 1,
        `x ${tallestX.map((v) => v.toFixed(1)).join(',')}`);
});

test('Rect heatmap + fixed-size boxes (/marks/rect)', async ({ page }) => {
    // A category on both axes must tile the plane (band cells), and padding 0
    // must leave NO gap between cells — the whole point of a heatmap. The
    // width/height mode must draw a fixed-size box, not a band interval or a
    // full-range span. Both are pure geometry, so read the rendered rects.
    await open('/marks/rect', '#heatmap .chart svg rect.mark');

    const rectGeom = (sel) => page.$$eval(sel, (rs) => rs.map((r) => ({
        x: +r.getAttribute('x'), y: +r.getAttribute('y'),
        w: +r.getAttribute('width'), h: +r.getAttribute('height'),
        fill: (r.getAttribute('fill') || r.style.fill || '').toLowerCase(),
    })));

    const heatCells = await rectGeom('#heatmap .chart svg rect.mark');
    check('rect heatmap: one cell per (day, slot) — 4×3 = 12',
        heatCells.length === 12, `got ${heatCells.length}`);

    // padding 0 ⇒ columns touch: the sorted unique left edges step by exactly a
    // cell width, so there is no gap between adjacent cells.
    const w0 = heatCells[0]?.w ?? 0;
    const uniqX = [...new Set(heatCells.map((c) => Math.round(c.x * 10) / 10))].sort((a, b) => a - b);
    const colGaps = uniqX.slice(1).map((x, i) => x - uniqX[i]);
    check('rect heatmap: cells touch (padding 0, no column gap)',
        uniqX.length === 4 && colGaps.every((g) => Math.abs(g - w0) < 0.75),
        `w ${w0.toFixed(1)}, gaps ${colGaps.map((g) => g.toFixed(1)).join(',')}`);

    // A sequential fill ⇒ the cells span a range of colours, not one flat fill.
    check('rect heatmap: fill varies with the value field',
        new Set(heatCells.map((c) => c.fill)).size >= 6,
        `${new Set(heatCells.map((c) => c.fill)).size} distinct fills`);

    const boxes = await rectGeom('#fixed-size .chart svg rect.mark');
    check('rect width/height: fixed 28×28 boxes (not band/span)',
        boxes.length === 4 && boxes.every((b) => Math.abs(b.w - 28) < 0.5 && Math.abs(b.h - 28) < 0.5),
        boxes.map((b) => `${b.w}×${b.h}`).join(' '));


    // move() on x & y moves the whole box: a rightward drag raises the x field.
    const boxData = () => page.$eval('#fixed-size .chart > div', (el) => el.__chart.getData());
    const boxBefore = await boxData();
    const bc = await centreOf(page.locator('#fixed-size .chart svg rect.mark').first());
    await mouseDrag(bc.x, bc.y, bc.x + 60, bc.y);
    const boxAfter = await boxData();
    check('rect width/height: move() moves the box (x rises on a rightward drag)',
        boxAfter[0].x > boxBefore[0].x + 0.3, `x ${boxBefore[0].x} -> ${boxAfter[0].x}`);

    // select() + legendValue(): click a cell to select it, then drag the ramp
    // handle to set THAT cell's value (colour isn't invertible, so the ramp does
    // it by hand). Proves selection targeting and the by-hand invert on a heatmap.
    const cellData = () => page.$eval('#heatmap .chart > div', (el) => el.__chart.getData());
    const cellSel = () => page.$eval('#heatmap .chart > div', (el) => el.__chart.getSelection());
    const cell5 = await centreOf(page.locator('#heatmap .chart svg rect.mark').nth(5));
    await page.mouse.click(cell5.x, cell5.y);
    await settled();
    check('rect heatmap: clicking a cell selects it (select())',
        (await cellSel()) === 5, `sel ${await cellSel()}`);
    // The ramp handle is the only circle.mark in this chart; it appears once a
    // row is selected. Drag it down (vertical ramp) to lower the selected value.
    const rampHandle = await page.$$eval('#heatmap .chart svg circle.mark', (cs) => {
        let best = null;
        for (const c of cs) { const r = c.getBoundingClientRect(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2; if (!best || cx > best.cx) best = { cx, cy }; }
        return best;
    });
    check('rect heatmap: a selection renders the ramp handle', rampHandle != null,
        `handle ${JSON.stringify(rampHandle)}`);
    if (rampHandle) {
        const loadBefore = (await cellData())[5].load;
        await mouseDrag(rampHandle.cx, rampHandle.cy, rampHandle.cx, rampHandle.cy + 55);
        const loadAfter = (await cellData())[5].load;
        check('rect heatmap: dragging the ramp sets the SELECTED cell (legendValue)',
            loadAfter < loadBefore - 2 && loadAfter >= 0, `load ${loadBefore} -> ${loadAfter}`);
    }

    // point heatmap: resize() on the size channel — drag a dot outward from its
    // centre to raise its value (the size scale is invertible).
    await open('/marks/point', '#heatmap .chart svg circle.mark');
    const dotData = () => page.$eval('#heatmap .chart > div', (el) => el.__chart.getData());
    const dotBefore = await dotData();
    const dc = await centreOf(page.locator('#heatmap .chart svg circle.mark').first());
    await mouseDrag(dc.x, dc.y, dc.x + 16, dc.y);
    const dotAfter = await dotData();
    check('point heatmap: resize() raises the dragged dot’s value',
        dotAfter[0].load > dotBefore[0].load + 1, `load ${dotBefore[0].load} -> ${dotAfter[0].load}`);
});

test('effects follow a ROTATED mark (/marks/point #angle)', async ({ page }) => {
    const sqChart = page.locator('#angle .chart').first();
    // An effect overlay is a NEW node built beside the mark, so it only lands on
    // the mark if it copies the mark's transform. It didn't: every outline stayed
    // axis-aligned at the mark's unrotated position, and the more you spun a mark
    // the further its own highlight sat from it. Neither typecheck nor
    // check:warnings can see this — the page renders perfectly, just wrong.
    await open('/marks/point', '#angle .chart svg rect.mark');
    const sqMark = sqChart.locator('svg rect.mark').first();
    await sqMark.scrollIntoViewIfNeeded();
    await settled();
    // Spin it well away from its seeded -20°, so an unrotated outline can't pass
    // by accident.
    const sqC = await centreOf(sqMark);
    await mouseDrag(sqC.x, sqC.y - 40, sqC.x + 46, sqC.y + 24);
    const sqTransform = await sqMark.getAttribute('transform');
    check('rotate: dragging a square spins it (mark carries a rotate transform)',
        !!sqTransform && /rotate\(/.test(sqTransform), `transform=${sqTransform}`);
    await page.mouse.move(sqC.x, sqC.y);
    await settled();
    const sqFx = sqChart.locator('svg .effects-layer rect.effect').first();
    const sqFxCount = await sqChart.locator('svg .effects-layer rect.effect').count();
    check('rotate: hovering the rotated square draws an outline', sqFxCount > 0, `${sqFxCount} nodes`);
    const sqFxTransform = sqFxCount ? await sqFx.getAttribute('transform') : null;
    // Same pivot, same angle — the outline is concentric with the mark, so the two
    // transforms must be string-identical, not merely both present.
    check('rotate: the outline carries the SAME rotation as the mark it outlines',
        sqFxTransform === sqTransform, `mark=${sqTransform} outline=${sqFxTransform}`);

    // -- proximity picking follows a rotated mark (continues on the page above)
    // Direct pick rides the DOM, which honours the transform for free; PROXIMITY
    // pick measures node geometry itself, and that geometry is the mark's upright
    // one. Without bringing the pointer into the mark's frame first, a tick spun
    // onto the horizontal was picked along the vertical it no longer occupies.
    // The example's threshold (12px) is deliberately tighter than the tick's
    // half-length (18px), so a press out along the drawn arm is INSIDE the
    // catchment of the rotated segment and OUTSIDE the catchment of the upright
    // one — the two answers can't be confused for each other.
    const nearChart = page.locator('#angle .chart').nth(2);
    await nearChart.locator('svg line.mark').first().scrollIntoViewIfNeeded();
    await settled();
    const nearData = () => nearChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    // Row 0 is seeded at 90° — drawn horizontal. Its own bbox gives the drawn arm.
    const nearBox = await nearChart.locator('svg line.mark').first().boundingBox();
    check('nearest: the 90° tick is drawn HORIZONTAL (wide, not tall)',
        nearBox.width > nearBox.height, `${Math.round(nearBox.width)}x${Math.round(nearBox.height)}`);
    const armX = nearBox.x + nearBox.width - 3;   // just inside the drawn arm's end
    const armY = nearBox.y + nearBox.height / 2;
    const nearBefore = await nearData();
    await mouseDrag(armX, armY, armX, armY - 30);
    const nearAfter = await nearData();
    check('nearest: a spun tick is picked along the arm it is DRAWN on',
        nearAfter[0].y > nearBefore[0].y + 1,
        `y ${nearBefore[0].y} -> ${nearAfter[0].y}`);
    check('nearest: the press did not grab the OTHER tick instead',
        nearAfter[1].y === nearBefore[1].y,
        `other y ${nearBefore[1].y} -> ${nearAfter[1].y}`);

    // -- a `grabbed` effect exists at all (/marks/point #angle) (continues on the page above)
    // grabbed used to be painted by the renderer straight off d3.drag, reading
    // `filter` and ignoring the rest of the vocabulary — an outline for it was
    // simply undrawable. It is a state in the engine's pass now, so the default
    // (a filter) must appear mid-drag on the mark's own node and clear on release.
    const sqEl = sqChart.locator('svg rect.mark').first();
    const filterOf = () => sqEl.evaluate((el) => el.style.filter || '');
    check('grab: no filter on the mark at rest', (await filterOf()) === '', `filter=${await filterOf()}`);
    const gC = await centreOf(sqEl);
    await page.mouse.move(gC.x, gC.y);
    await page.mouse.down();
    await page.mouse.move(gC.x + 12, gC.y + 8);
    await settled();
    const filterDuring = await filterOf();
    check('grab: the dragged mark carries the grabbed effect', filterDuring !== '', `filter=${filterDuring}`);
    await page.mouse.up();
    await settled();
    const filterAfter = await filterOf();
    check('grab: the effect clears on release', filterAfter === '', `filter=${filterAfter}`);
});

test('Wrapped bars (/case-studies/du-bois)', async ({ page }) => {
    // A track draws each bar along its route, and move() on length walks the
    // point grabbed along it; the end moves as far. Chart pixels are svg pixels (margins are 0).
    // The page itself, not /case-studies/du-bois: that redirect drops ?spec=json.
    await open('/case-studies/du-bois-wrapped', '#courses .chart svg path');
    const wChart = (id) => page.locator(`#${id} .chart`).first();
    const wData = async (id) => wChart(id).locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const wPath = async (id, points) => {
        const svg = wChart(id).locator('svg').first();
        await svg.scrollIntoViewIfNeeded();
        await settled();
        const box = await svg.boundingBox();
        const k = box.width / Number(await svg.getAttribute('width'));
        const at = ([x, y]) => [box.x + x * k, box.y + y * k];
        await page.mouse.move(...at(points[0]));
        await page.mouse.down();
        for (const p of points.slice(1)) await page.mouse.move(...at(p), { steps: 8 });
        await page.mouse.up();
        await settled();
    };
    // Normal (383) ends at x 360 on its first lane (y 324). Drag it to the
    // lane's end at x 590, round the turn and back to x 500 on the second
    // lane (y 350): 900 + 90 / 400 * 900 = 1,102.
    await wPath('courses', [[360, 324], [590, 324], [602, 337], [590, 350], [500, 350]]);
    const wNormal = (await wData('courses'))[4].students;
    check('wrapped bars: dragging Normal round the turn carries it into the next lane', wNormal > 1085 && wNormal < 1120, `students ${wNormal}`);
    // Business (12) has almost no bar. A press further along its route
    // (y 28, x 500) writes nothing; dragging 40px on adds 40 / 400 * 900 = 90.
    await wPath('courses', [[500, 28], [500, 28]]);
    const wPress = (await wData('courses'))[0].students;
    check('wrapped bars: a press on an empty part of a route writes nothing', wPress === 12, `students ${wPress}`);
    await wPath('courses', [[500, 28], [540, 28]]);
    const wBusiness = (await wData('courses'))[0].students;
    check('wrapped bars: a drag from there moves the end as far as the pointer walks', wBusiness > 95 && wBusiness < 110, `students ${wBusiness}`);
    // B (1,750) ends on its second lane (y 87.6) at x 462. Drag it back to the
    // left end, round the turn and along the third lane (y 98.4) to x 200:
    // 3,000 + 130 / 470 * 1,500 = 3,415. B wraps a second time and the rows
    // after it move down.
    const wLabelY = async () => wChart('threshold').locator('svg text.mark').evaluateAll((ts) =>
        ts.filter((t) => t.textContent === 'C').map((t) => t.getBoundingClientRect().y - t.ownerSVGElement.getBoundingClientRect().y)[0]);
    const wC0 = await wLabelY();
    await wPath('threshold', [[462, 87.6], [300, 87.6], [70, 87.6], [62, 93], [70, 98.4], [200, 98.4]]);
    const wB = (await wData('threshold'))[1].value;
    const wC1 = await wLabelY();
    check('wrapped bars: dragging B round the left turn wraps it again', wB > 3350 && wB < 3480, `B ${wB}`);
    check('wrapped bars: the rows after B move down', wC1 - wC0 > 5, `C label y ${wC0} -> ${wC1}`);
});

test('Track route guide (/marks/track)', async ({ page }) => {
    // `guide: { track: true }` draws each ring's whole circle faintly, beneath the rings.
    await open('/marks/track', '#route .chart svg path');
    const svg = page.locator('#route .chart svg').first();
    const found = await svg.evaluate((s) => {
        const paths = [...s.querySelectorAll('path')];
        const faint = paths.filter((p) => Math.abs(parseFloat(getComputedStyle(p).opacity) - 0.15) < 0.01);
        const bars = paths.filter((p) => p.getAttribute('stroke') === '#50AEB7' && parseFloat(getComputedStyle(p).opacity) > 0.9);
        const before = faint.length && bars.length
            && !!(faint[0].compareDocumentPosition(bars[0]) & Node.DOCUMENT_POSITION_FOLLOWING);
        return { faint: faint.length, bars: bars.length, before };
    });
    check('track route guide: one faint full circle per ring, beneath the rings', found.faint === 3 && found.before, JSON.stringify(found));
});

test('Line authoring: anchor + newSeries (/marks/line)', async ({ page }) => {
    // The series-aware creators, driven by real gestures (mount-only checks
    // never fired these). anchor = click one point onto the nearest line;
    // newSeries = dblclick a whole seeded line. Both mint via the shared core.
    await open('/marks/line', '#connected-scatter .chart svg');

    const csAt = await frameOf('connected-scatter', {
        m: { top: 14, right: 14, bottom: 26, left: 30 }, w: 420, h: 300, xd: [0, 100], yd: [0, 100]
    });
    const csBefore = await rowsOf('connected-scatter');
    check('line.anchor: the path seeds 4 points', csBefore.length === 4, `${csBefore.length} rows`);
    await page.mouse.click(csAt(60, 55).x, csAt(60, 55).y);   // click near the line -> anchor
    await settled();
    const csAfter = await rowsOf('connected-scatter');
    check('line.anchor: a click appends one anchor', csAfter.length === 5, `${csAfter.length} rows`);
    check('line.anchor: the anchor joins the nearest series (s=0)', csAfter[4].s === 0,
        JSON.stringify(csAfter[4]));
    check('line.anchor: the anchor lands at the pointer (inverse of encode)',
        Math.abs(csAfter[4].x - 60) < 3 && Math.abs(csAfter[4].y - 55) < 3,
        `${csAfter[4].x}, ${csAfter[4].y}`);

    const nsAt = await frameOf('samples', {
        m: { top: 14, right: 14, bottom: 26, left: 30 }, w: 420, h: 300, xd: [0, 10], yd: [0, 100]
    });
    const nsBefore = await rowsOf('samples');
    check('line.newSeries: starts empty', nsBefore.length === 0, `${nsBefore.length} rows`);
    await page.mouse.dblclick(nsAt(5, 50).x, nsAt(5, 50).y);  // dblclick -> seed a whole line
    await settled();
    const nsAfter = await rowsOf('samples');
    check('line.newSeries: a dblclick seeds 6 samples', nsAfter.length === 6, `${nsAfter.length} rows`);
    check('line.newSeries: the seeded line is flat at the clicked value',
        nsAfter.length === 6 && nsAfter.every((d) => Math.abs(d.y - 50) < 5),
        JSON.stringify(nsAfter.map((d) => d.y)));
});

test('Derived fn channel (/concepts)', async ({ page }) => {
    // A derived channel ({ fn }) is computed per datum in visual space and is
    // read-only: the edit lives on the source field (x), and the fill must
    // re-derive on the committed rows every render. Only a real drag across the
    // threshold proves the recompute path — a static render can't.
    await open('/concepts', '#derived .chart svg circle');
    const fnAt = await frameOf('derived', {
        m: { top: 16, right: 16, bottom: 32, left: 40 }, w: 420, h: 260, xd: [0, 100], yd: [0, 100]
    });
    const fnRows = () => page.$eval('#derived .chart > div', (el) => el.__chart.getData());
    const fnFill = () => page.$eval('#derived .chart svg circle',
        (c) => (c.getAttribute('fill') || c.style.fill || '').toLowerCase());
    check('fn: row 0 starts below the threshold and derives the blue fill', (await fnFill()) === '#50aeb7');
    let fr = await fnRows();
    await dragPath(fnAt(fr[0].x, fr[0].y), fnAt(85, fr[0].y));
    fr = await fnRows();
    check('fn: the drag wrote the source field across the threshold', fr[0].x > 50, `x=${fr[0].x}`);
    check('fn: the fill re-derived to the above-threshold red', (await fnFill()) === '#ee7b5e');
    await dragPath(fnAt(fr[0].x, fr[0].y), fnAt(20, fr[0].y));
    check('fn: dragging back below re-derives the original blue', (await fnFill()) === '#50aeb7');
});

test('Grouped bars and waffles (xOffset)', async ({ page }) => {
    // A nested category splits each band into sub-bands. The geometry is the
    // whole feature, and a drag has to land on the sub-band the pointer is over:
    // only real pointer events prove a press on the third bar of a group writes
    // that row and no other.
    await open('/marks/bar', '#grouped svg rect.mark');
    // The section holds two examples; drive the first chart.
    const groupedEl = '#grouped .chart > div';
    const groupedBars = await page.$eval(groupedEl, (e) => [...e.querySelectorAll('svg rect.mark')].map((r) => ({
        x: +r.getAttribute('x'), w: +r.getAttribute('width'),
    })).sort((a, b) => a.x - b.x));
    check('grouped bars: 3 regions × 3 years = 9 bars', groupedBars.length === 9, `got ${groupedBars.length}`);
    check('grouped bars: sub-bands of one region abut',
        groupedBars.length === 9
        && Math.abs(groupedBars[0].x + groupedBars[0].w - groupedBars[1].x) < 0.5
        && Math.abs(groupedBars[1].x + groupedBars[1].w - groupedBars[2].x) < 0.5
        && groupedBars[3].x - (groupedBars[2].x + groupedBars[2].w) > 1,
        JSON.stringify(groupedBars.slice(0, 4)));
    const groupedRows = () => page.$eval(groupedEl, (e) => e.__chart.getData());
    const beforeGrouped = await groupedRows();
    await page.locator(groupedEl).first().scrollIntoViewIfNeeded();
    const gBoxes = await page.$eval(groupedEl, (e) => [...e.querySelectorAll('svg rect.mark')].map((r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x, y: b.y, w: b.width, h: b.height, row: r.__data__ && r.__data__.data };
    }));
    const north24 = gBoxes.find((b) => b.row && b.row.region === 'North' && b.row.year === '2024');
    await page.mouse.move(north24.x + north24.w / 2, north24.y + 4);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(north24.x + north24.w / 2, north24.y + 4 + k * 5);
    await page.mouse.up();
    await settled();
    const afterGrouped = await groupedRows();
    const changed = afterGrouped.filter((d, i) => d.sales !== beforeGrouped[i].sales);
    check('grouped bars: a drag on one sub-band writes that row only',
        changed.length === 1 && changed[0].region === 'North' && changed[0].year === '2024',
        JSON.stringify(changed));

    await open('/marks/waffle', '#grouped svg rect.mark');
    const groupedCells = await page.$$eval('#grouped svg rect.mark', (rs) => rs
        .map((r) => r.__data__ && r.__data__.data && r.__data__.grid)
        .filter(Boolean)
        .map((g) => g.bandStart));
    check('grouped waffle: 3 sports × 2 sexes = 6 blocks side by side',
        new Set(groupedCells.map((v) => Math.round(v))).size === 6,
        `${new Set(groupedCells.map((v) => Math.round(v))).size} distinct block starts`);
});

test('Uncertainty band: area span mode + the ordering invariant', async ({ page }) => {
    // The whole stack composing: a y1/y2 pair fills between the fields, both
    // edges are grabbable, and a dataset invariant holds the edge you grabbed
    // while pushing the other — which only a real drag can show.
    await open('/marks/area', '#band svg path.mark-line');

    const bandEl = '#band .chart > div';
    const bandRows = () => page.$eval(bandEl, (e) => e.__chart.getData());
    const bandHandles = await page.locator('#band svg circle').count();
    check('band: both edges get handles', bandHandles === 8, `${bandHandles} handles for 4 rows x lo/hi`);

    const bandBefore = await bandRows();
    check('band: seeded lo <= hi', bandBefore.every((d) => d.lo <= d.hi));

    // Drag one row's LOW edge up past its high edge.
    const lowEdge = page.locator('#band svg circle').first();
    await lowEdge.scrollIntoViewIfNeeded();
    const lb = await lowEdge.boundingBox();
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    await page.mouse.down();
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2 - 150, { steps: 10 });
    await page.mouse.up();
    await settled();
    const bandAfter = await bandRows();
    check('band: the dragged edge moved', bandAfter[0].lo !== bandBefore[0].lo,
        `${bandBefore[0].lo} -> ${bandAfter[0].lo}`);
    check('band: ordering held (lo <= hi) by carrying the other edge',
        bandAfter[0].lo <= bandAfter[0].hi,
        `lo ${bandAfter[0].lo}, hi ${bandAfter[0].hi}`);
    check('band: ordering left the other rows alone',
        bandAfter[1].lo === bandBefore[1].lo && bandAfter[1].hi === bandBefore[1].hi);

    // One handle is one edge. Both edges live on ONE feature over ONE datum, so
    // an unguarded drag fans to the sibling edge's edit too and snaps the far
    // handle onto the pointer — a small drag that never trips ordering is what
    // tells the two apart.
    const edgeSolo = page.locator('#band svg circle').nth(2); // row 1's low edge
    const eb = await edgeSolo.boundingBox();
    await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2);
    await page.mouse.down();
    await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2 - 20, { steps: 5 });
    await page.mouse.up();
    await settled();
    const bandSolo = await bandRows();
    check('band: dragging the low edge moved it', bandSolo[1].lo > bandAfter[1].lo,
        `${bandAfter[1].lo} -> ${bandSolo[1].lo}`);
    check('band: dragging one edge left the OTHER edge of the same row alone',
        bandSolo[1].hi === bandAfter[1].hi,
        `hi ${bandAfter[1].hi} -> ${bandSolo[1].hi}`);

    // handles: 'hit' — invisible but still grabbable (area used to treat false
    // as inert and ignore 'hit'). Opacity 0 circles must still drag.
    await open('/marks/area', '#hit .chart svg');
    const hitEl = '#hit .chart > div';
    const hitRows = () => page.$eval(hitEl, (e) => e.__chart.getData());
    const hitBefore = await hitRows();
    const hitOpacities = await page.$$eval('#hit svg circle', (cs) =>
        cs.map((c) => ({
            opacity: getComputedStyle(c).opacity || c.getAttribute('opacity') || '1',
            fill: c.getAttribute('fill') || getComputedStyle(c).fill,
        })));
    check('hit: handles are present', hitOpacities.length >= 5, `${hitOpacities.length} circles`);
    check('hit: handles are invisible (transparent fill, not opacity:0)',
        hitOpacities.every((o) => o.fill === 'transparent' || o.fill === 'none' || Number(o.opacity) === 0),
        JSON.stringify(hitOpacities));
    const hitHandle = page.locator('#hit svg circle').nth(2);
    await hitHandle.scrollIntoViewIfNeeded();
    const hb = await hitHandle.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 - 60, { steps: 8 });
    await page.mouse.up();
    await settled();
    const hitAfter = await hitRows();
    check('hit: invisible handle still writes on drag',
        hitAfter.some((d, i) => d.n !== hitBefore[i].n),
        JSON.stringify({ before: hitBefore.map((d) => d.n), after: hitAfter.map((d) => d.n) }));

    // Chart elements via elicit.elements + ElicitSpec.elements
    await open('/marks/axes', '#elements-ns .chart svg');
    const elErrs = await page.locator('#elements-ns .live-error').allTextContents();
    check('elements: example evaluates', elErrs.length === 0, elErrs.join(' | '));
    const elBars = await page.locator('#elements-ns svg rect:not(.plane)').count();
    check('elements: bar marks render beside element chrome', elBars >= 3, `${elBars} bars`);
    const elNsRows = () => page.$eval('#elements-ns .chart > div', (e) => e.__chart.getData());
    const elBefore = await elNsRows();
    const elBar = page.locator('#elements-ns svg rect:not(.plane)').nth(1);
    await elBar.scrollIntoViewIfNeeded();
    const ebb = await elBar.boundingBox();
    // Grab the bar body (mid-height), drag upward to raise n.
    await page.mouse.move(ebb.x + ebb.width / 2, ebb.y + ebb.height / 2);
    await page.mouse.down();
    await page.mouse.move(ebb.x + ebb.width / 2, ebb.y + ebb.height / 2 - 80, { steps: 8 });
    await page.mouse.up();
    await settled();
    const elAfter = await elNsRows();
    check('elements: dragging a bar still writes data',
        elAfter[1].n !== elBefore[1].n, `${elBefore[1].n} -> ${elAfter[1].n}`);
});

test('Trend + band: a parametric line and its envelope', async ({ page }) => {
    // A trend is edited through its PARAMETERS, not its position, so nothing
    // here is visible to typecheck: each drag has to solve back to intercept /
    // slope, and both handles live on ONE feature over ONE datum (the
    // arbitration that keeps a drag on one from moving the other).
    // A mark is INERT until an edit names the column a gesture writes. trend and
    // face used to violate that — both attached their own edits unconditionally,
    // so `trend({ edits: [] })` was still fully draggable and nothing in the spec
    // said which columns a drag would set. Only a real pointer can prove the
    // removal: the handles are still DRAWN, so the chart looks identical either
    // way, and typecheck/check:warnings both stay green on the broken version.
    await open('/marks/trend', '#inert .chart svg line');
    const inertChart = page.locator('#inert .chart').first();
    const inertRows = () => inertChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const inertBefore = await inertRows();
    // A ROW HANDLE draws only where a live edit can reach its row (the engine
    // drops `node.rowHandle` otherwise), so a trend with no edit draws its line
    // and no grips: a dot a drag cannot move is an affordance that lies.
    const inertHandles = await inertChart.locator('svg circle').count();
    check('trend (no edit): no handles are drawn', inertHandles === 0, `${inertHandles} circles`);
    // Drag across the line where the intercept handle used to sit: still nothing.
    const inertBox = await inertChart.locator('svg').first().boundingBox();
    if (inertBox) {
        const cx = inertBox.x + inertBox.width / 2, cy = inertBox.y + inertBox.height / 2;
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        await page.mouse.move(cx, cy - 45, { steps: 6 });
        await page.mouse.up();
    }
    await settled();
    const inertAfter = await inertRows();
    check('trend (no edit): dragging the line writes NOTHING',
        JSON.stringify(inertAfter) === JSON.stringify(inertBefore),
        `${JSON.stringify(inertBefore)} -> ${JSON.stringify(inertAfter)}`);

    await open('/marks/trend', '#twostep .chart svg circle');

    // The staged chart: at stage 0 only the intercept handle is live, so this
    // is also the stage gate under a real pointer.
    const stagedChart = page.locator('#twostep .chart').first();
    const stagedRows = () => stagedChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const trendBefore = await stagedRows();

    // The intercept handle: translate. Slope is HELD.
    const iHandle = stagedChart.locator('svg circle').first();
    await iHandle.scrollIntoViewIfNeeded();
    const ib = await iHandle.boundingBox();
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
    await page.mouse.down();
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2 - 40, { steps: 8 });
    await page.mouse.up();
    await settled();
    const afterIntercept = await stagedRows();
    check('trend: dragging the intercept handle moved the intercept',
        afterIntercept[0].intercept !== trendBefore[0].intercept,
        `${trendBefore[0].intercept} -> ${afterIntercept[0].intercept}`);
    check('trend: it HELD the slope',
        Math.abs(afterIntercept[0].slope - trendBefore[0].slope) < 1e-9,
        `slope ${trendBefore[0].slope} -> ${afterIntercept[0].slope}`);

    // The slope handle rotates about the anchor, holding its VALUE — which is
    // the whole point of the pivot, and what the slope edit firing on the
    // intercept handle (an unclaimed `when`) would break. Read it off the
    // unstaged chart, where both handles are live at once.
    const anchorValue = (d) => d.intercept + d.slope * 0;
    const freeChart = page.locator('#twostep .chart').nth(1);
    const freeRows = () => freeChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const freeBefore = await freeRows();
    const sHandle = freeChart.locator('svg circle').nth(1);
    await sHandle.scrollIntoViewIfNeeded();
    const sb = await sHandle.boundingBox();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2 + 50, { steps: 8 });
    await page.mouse.up();
    await settled();
    const afterSlope = await freeRows();
    check('trend: dragging the slope handle moved the slope',
        afterSlope[0].slope !== freeBefore[0].slope,
        `${freeBefore[0].slope} -> ${afterSlope[0].slope}`);
    check('trend: it HELD the anchor point',
        Math.abs(anchorValue(afterSlope[0]) - anchorValue(freeBefore[0])) < 1e-9,
        `value at anchor ${anchorValue(freeBefore[0])} -> ${anchorValue(afterSlope[0])}`);

    // A slope grip mounted on the line's END reads the pointer's whole position,
    // so the line rotates instead of sliding one column. Both halves are
    // invisible to typecheck and to check:warnings — the old pinned handle drew
    // and dragged perfectly well, it just couldn't reach past
    // `ySpan / (probe - anchor)`, which on this chart is a slope of 1.
    await open('/marks/trend', '#grip .chart svg circle');
    const gripChart = page.locator('#grip .chart').first();
    const gripRows = () => gripChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const gripHandles = await gripChart.locator('svg circle').count();
    check('trend: the default grip draws the intercept handle plus TWO end grips',
        gripHandles === 3, `${gripHandles} circles`);

    // The intercept handle sits AT the anchor, so it reports the pivot's column
    // without this test having to re-derive the plot rect from the margins.
    const pivotHandle = gripChart.locator('svg circle').first();
    await pivotHandle.scrollIntoViewIfNeeded();
    const pivotBox = await pivotHandle.boundingBox();
    const pivotX = pivotBox.x + pivotBox.width / 2;
    const gripSvg = await gripChart.locator('svg').boundingBox();
    const highY = gripSvg.y + gripSvg.height * 0.12;

    const endGrip = gripChart.locator('svg circle').nth(1);
    const egb = await endGrip.boundingBox();
    await page.mouse.move(egb.x + egb.width / 2, egb.y + egb.height / 2);
    await page.mouse.down();
    // Up and just to the RIGHT of the pivot: steeply positive.
    await page.mouse.move(pivotX + 12, highY, { steps: 10 });
    await settled();
    const steep = (await gripRows())[0].slope;
    // Straight across the pivot's column: the line passes vertical and comes
    // down the far side, which is the whole point — the slope flips sign.
    await page.mouse.move(pivotX - 12, highY, { steps: 10 });
    await page.mouse.up();
    await settled();
    const flipped = (await gripRows())[0].slope;
    check('trend: dragging an end grip reaches a slope the pinned handle could not',
        steep > 2, `slope ${steep}`);
    check('trend: dragging across the pivot flips the slope through vertical',
        flipped < -2, `slope ${steep} -> ${flipped}`);
    // The clamp in the example is what keeps that unbounded growth honest.
    check('trend: the slope clamp still holds at the extreme',
        Math.abs(flipped) <= 20 + 1e-9, `slope ${flipped}`);

    // The three renders are three readings of ONE family, so each has to emit
    // its own shape count — a render name silently falling through to the
    // default would still draw a plausible chart. All three charts come from
    // one example, so they share a `.chart` and differ only in the band.
    await open('/marks/trend', '#render .chart svg');
    const renderCharts = page.locator('#render .chart > div');
    const regionPaths = await renderCharts.nth(0).locator('svg path').count();
    const gradientPaths = await renderCharts.nth(1).locator('svg path').count();
    // Axis/tick lines land in the same layer, so measure the fan against the
    // region chart — identical but for the band — rather than a magic total.
    const axisLines = await renderCharts.nth(0).locator('svg line').count();
    const sampleLines = await renderCharts.nth(2).locator('svg line').count();
    check('band: region draws ONE envelope polygon', regionPaths === 1, `${regionPaths} paths`);
    check('band: gradient draws one polygon per level', gradientPaths === 6, `${gradientPaths} paths for levels: 6`);
    check('band: samples draws one line per sample', sampleLines - axisLines === 80,
        `${sampleLines} - ${axisLines} axis lines, for samples: 80`);

    // The band's own handles write the SPREADS, and each claims its own.
    await open('/marks/trend', '#band .chart svg circle');
    const editBand = page.locator('#band .chart').nth(1);
    const editBandRows = () => editBand.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const spreadBefore = await editBandRows();
    const spreadHandle = editBand.locator('svg circle').first();
    await spreadHandle.scrollIntoViewIfNeeded();
    const pb = await spreadHandle.boundingBox();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await page.mouse.down();
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2 - 30, { steps: 6 });
    await page.mouse.up();
    await settled();
    const spreadAfter = await editBandRows();
    check('band: dragging a spread handle widened that spread',
        spreadAfter[0].aSd !== spreadBefore[0].aSd,
        `aSd ${spreadBefore[0].aSd} -> ${spreadAfter[0].aSd}`);
    check('band: it left the line itself alone',
        spreadAfter[0].intercept === spreadBefore[0].intercept
        && spreadAfter[0].slope === spreadBefore[0].slope);
});

test('symlog & diverging', async ({ page }) => {
    // symlog is continuous and invertible, so it must drag like any other
    // positional scale; diverging is a colour scale that turns at its pivot.
    await open('/scales', '#zero-crossing .chart svg');

    const zcEl = '#zero-crossing .chart > div';
    const zcDot = page.locator('#zero-crossing svg circle').first();
    await zcDot.scrollIntoViewIfNeeded();
    await settled();
    const zcBefore = await page.$eval(zcEl, (e) => e.__chart.getData());
    const zcFill0 = await zcDot.getAttribute('fill');
    const zBox = await zcDot.boundingBox();
    await page.mouse.move(zBox.x + zBox.width / 2, zBox.y + zBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(zBox.x + zBox.width / 2 - 150, zBox.y + zBox.height / 2, { steps: 8 });
    await page.mouse.up();
    await settled();
    const zcAfter = await page.$eval(zcEl, (e) => e.__chart.getData());
    const zcFill1 = await zcDot.getAttribute('fill');
    check('symlog: an invertible scale drags', zcAfter[0].delta !== zcBefore[0].delta,
        `${zcBefore[0].delta} -> ${zcAfter[0].delta}`);
    check('diverging: the ramp re-colours as the value crosses the pivot',
        zcFill1 !== zcFill0, `${zcFill0} -> ${zcFill1}`);
});

test('colour follows the MEASURE, and one scale per encoding', async ({ page }) => {
    // A scale is one ENCODING — (channel, field) — not one channel. Two marks
    // colouring by different fields get two scales with their own domains, so
    // the key stops being a union. Colour then follows what the data IS: an
    // `ordinal` field is ORDERED and gets a ramp sampled per category, a
    // `categorical` one gets distinct hues. Asserted as PROPERTIES (monotonic
    // lightness, hue spread, disjointness) rather than hex literals, so colour
    // stays free to improve without rewriting the suite each time.
    await open('/scales', '#ordered-colour .chart svg');
    await page.locator('#ordered-colour .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const swatchSets = await page.$eval('#ordered-colour .chart svg', (svg) => {
        const lum = (c) => {
            const m = c.match(/\d+/g);
            if (!m) return null;
            const [r, g, b] = m.map(Number);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const toRgb = (el) => getComputedStyle(el).fill;
        // The plot dots: 4 for the ordinal encoding, 4 for the categorical one,
        // in mark order (ordinal mark declared first).
        const dots = [...svg.querySelectorAll('circle.mark')].map(toRgb);
        return { ordinal: dots.slice(0, 4).map(lum), categorical: dots.slice(4, 8).map(lum) };
    });
    const ord = swatchSets.ordinal;
    const cat = swatchSets.categorical;
    // Ordered data must read as ordered: lightness moves one way across the
    // domain. (Q1..Q4 carry disagree..strongly agree, so the dots are in
    // domain order.)
    const monotonic = ord.every((v, i) => i === 0 || v <= ord[i - 1] + 1)
        || ord.every((v, i) => i === 0 || v >= ord[i - 1] - 1);
    check('colour: an ordinal field ramps monotonically in lightness',
        ord.length === 4 && monotonic, JSON.stringify(ord.map(Math.round)));
    // Unordered data must NOT: distinct hues have no lightness order, and the
    // spread of a categorical palette is not a ramp.
    check('colour: a categorical field does not ramp',
        cat.length === 4 && !(cat.every((v, i) => i === 0 || v <= cat[i - 1] + 1)
            || cat.every((v, i) => i === 0 || v >= cat[i - 1] - 1)),
        JSON.stringify(cat.map(Math.round)));
    // Two encodings on one channel are two scales, so their colour sets are
    // disjoint — the separation the union used to give by accident.
    const disjoint = await page.$eval('#ordered-colour .chart svg', (svg) => {
        const f = [...svg.querySelectorAll('circle.mark')].map((c) => getComputedStyle(c).fill);
        const a = new Set(f.slice(0, 4)), b = new Set(f.slice(4, 8));
        return [...b].every((c) => !a.has(c));
    });
    check('colour: two encodings on one channel use disjoint colours', disjoint);
    // …and two scales means two keys, not one union key.
    const keyCount = await page.$eval('#ordered-colour .chart svg', (svg) =>
        [...svg.querySelectorAll('rect.bg-rect')]
            .filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none').length);
    check('colour: legends: true draws one key per encoding, not one union key',
        keyCount === 7, `swatches=${keyCount}`);
});

test('Text: typing over a label', async ({ page }) => {
    // The editor stands in for the label: same place, same font and colour,
    // the label hidden beneath it. It used to open a fixed-size form field
    // about half a line above the text, with the label still showing through.
    await open('/marks/text', '#editing .chart svg text.mark');
    const chart = page.locator('#editing .chart').nth(2); // "Type to edit content"
    await chart.scrollIntoViewIfNeeded();
    await settled();
    const labels = () => chart.evaluate((el) =>
        el.querySelector('div').__chart.getData().map((d) => d.label));
    const before = await labels();
    const label = chart.locator('svg text.mark').first();
    await label.dblclick();
    await settled();
    const place = async () => chart.evaluate((el) => {
        const text = el.querySelector('svg text.mark');
        const field = el.querySelector('foreignObject.text-editor input');
        if (!field) return null;
        const a = text.getBoundingClientRect();
        const b = field.getBoundingClientRect();
        return {
            hidden: getComputedStyle(text).visibility === 'hidden',
            dx: Math.abs((a.x + a.width / 2) - (b.x + b.width / 2)),
            dy: Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)),
            width: b.width,
            color: [getComputedStyle(text).fill, getComputedStyle(field).color],
        };
    });
    const opened = await place();
    check('text: double-clicking a label opens its editor', !!opened);
    check('text: the label hides while its editor is open', !!opened && opened.hidden);
    check('text: the editor sits on the label, not above it',
        !!opened && opened.dx < 3 && opened.dy < 3, JSON.stringify(opened));
    check('text: the editor types in the label\'s colour',
        !!opened && opened.color[0] === opened.color[1], opened && opened.color.join(' vs '));
    await page.keyboard.type('a much longer label than before');
    const grown = await place();
    check('text: the editor grows with what is typed',
        !!grown && !!opened && grown.width > opened.width + 40,
        `${opened && opened.width} -> ${grown && grown.width}`);
    await page.keyboard.press('Escape');
    await settled();
    check('text: Esc closes the editor and shows the label again',
        !(await chart.locator('foreignObject.text-editor').count()) &&
        (await label.evaluate((t) => getComputedStyle(t).visibility)) !== 'hidden');
    check('text: Esc writes nothing', JSON.stringify(await labels()) === JSON.stringify(before));
    await label.dblclick();
    await settled();
    await page.keyboard.type('renamed');
    await page.keyboard.press('Enter');
    await settled();
    check('text: Enter commits the typed text', (await labels())[0] === 'renamed',
        JSON.stringify(await labels()));
});

test('Sticker: typing grows down, and a press outside only commits', async ({ page }) => {
    // The editor used to widen a box to its text and let the press that closed it
    // through, so clicking empty space to finish a note also made a new one.
    await open('/marks/sticker', '#editing .chart svg rect.mark');
    const svg = page.locator('#editing .chart svg');
    await svg.scrollIntoViewIfNeeded();
    await settled();
    const rows = () => page.$eval('#editing .chart > div', (el) => el.__chart.getData());
    const body = (i = 0) => page.$$eval('#editing .chart svg rect.mark', (rs, i) => {
        const r = rs[i];
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: +r.getAttribute('width'), h: +r.getAttribute('height') };
    }, i);
    const editor = () => page.evaluate(() => {
        const fo = document.querySelector('#editing foreignObject.text-editor');
        const f = fo && fo.querySelector('textarea, input');
        return f && { w: f.getBoundingClientRect().width, h: f.getBoundingClientRect().height, fo: +fo.getAttribute('width') };
    });
    const empty = async () => {
        const b = await svg.boundingBox();
        return { x: b.x + b.width - 12, y: b.y + b.height - 12 };
    };
    const before = await rows();
    const box0 = await body(0);
    await page.mouse.dblclick(box0.x, box0.y);
    await settled();
    const opened = await editor();
    await page.keyboard.press('End');
    await page.keyboard.type(' and a much longer sentence, with a supercalifragilisticexpialidocious word in it');
    await settled();
    const typing = await editor();
    const box1 = await body(0);
    check('typing: the box grows taller as you type', box1.h > box0.h + 20, `${box0.h} -> ${box1.h}`);
    check('typing: the box stays inside its maxWidth (140)', box1.w <= 140.5, `width ${box1.w}`);
    check('typing: the field grows down, not wider than the box',
        !!typing && !!opened && typing.h > opened.h && typing.w <= box1.w, JSON.stringify({ opened, typing, box1 }));
    // (The double-click's own clicks cycle the note's colour: compare the text.)
    const notes = (rs) => JSON.stringify(rs.map((r) => r.note));
    check('typing: nothing is written while typing', notes(await rows()) === notes(before));
    const away = await empty();
    await page.mouse.click(away.x, away.y);
    await settled();
    const after = await rows();
    check('typing: a click outside closes the editor',
        !(await page.$('#editing foreignObject.text-editor')));
    check('typing: a click outside commits the text', after[0].note.endsWith('in it'), JSON.stringify(after[0].note));
    check('typing: a click outside makes no new note', after.length === before.length, `${before.length} -> ${after.length}`);

    // The double-click that would make a note on empty space only commits.
    const box2 = await body(1);
    await page.mouse.dblclick(box2.x, box2.y);
    await settled();
    await page.keyboard.type('!');
    await page.mouse.dblclick(away.x, away.y);
    await settled();
    const twice = await rows();
    check('typing: a double-click outside commits', twice[1].note.endsWith('!'), JSON.stringify(twice[1].note));
    check('typing: a double-click outside makes no new note', twice.length === before.length, `${before.length} -> ${twice.length}`);

    // Esc puts the drawing back.
    await page.waitForTimeout(600);
    const box3 = await body(2);
    await page.mouse.dblclick(box3.x, box3.y);
    await settled();
    await page.keyboard.type(' with plenty of extra words to make the note grow taller');
    await settled();
    const grown = await body(2);
    await page.keyboard.press('Escape');
    await settled();
    const back = await body(2);
    check('typing: Esc restores the box', grown.h > box3.h && back.w === box3.w && back.h === box3.h,
        `${box3.h} -> ${grown.h} -> ${back.h}`);
    check('typing: Esc writes nothing', notes(await rows()) === notes(twice));

    // overflow: "scroll" keeps the card's pinned size, and clips the text at rest.
    const card = page.locator('#typing .chart svg rect.mark').first();
    await card.scrollIntoViewIfNeeded();
    await settled();
    const c0 = await card.evaluate((r) => +r.getAttribute('height'));
    await card.dblclick();
    await settled();
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    await page.keyboard.type(' And a good deal more text than the card can show at once.');
    await settled();
    const scrolls = await page.evaluate(() => {
        const f = document.querySelector('#typing foreignObject.text-editor textarea');
        return f && { scroll: f.scrollHeight, client: f.clientHeight };
    });
    const c1 = await card.evaluate((r) => +r.getAttribute('height'));
    check('scroll: the card keeps its height while typing', c1 === c0, `${c0} -> ${c1}`);
    check('scroll: the text scrolls inside the card', !!scrolls && scrolls.scroll > scrolls.client, JSON.stringify(scrolls));
    await page.keyboard.press('ControlOrMeta+Enter');
    await settled();
    const c2 = await card.evaluate((r) => +r.getAttribute('height'));
    const last = await page.$$eval('#typing .chart svg text.mark', (ts) => {
        const spans = ts[0].querySelectorAll('tspan');
        return spans.length ? spans[spans.length - 1].textContent : ts[0].textContent;
    });
    check('scroll: the card keeps its height once committed', c2 === c0, `${c0} -> ${c2}`);
    check('scroll: at rest the clipped text ends in an ellipsis', last.endsWith('…'), JSON.stringify(last));
});

test('Sticker: a box sized by its text, typed into', async ({ page }) => {
    // Every check here is invisible to typecheck and check:warnings — the page
    // renders either way. The drag one in particular: with `editText` on the
    // LABEL rather than the box, the pick layer's text hit disc sits dead
    // centre of the note and eats the gesture, so a sticker you cannot pick up
    // by its middle is exactly what this catches.
    await open('/marks/sticker', '#editing .chart svg rect.mark');
    await page.locator('#editing .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const stEl = '#editing .chart > div';
    const stData = () => page.$eval(stEl, (el) => el.__chart.getData());
    const stickerBoxes = () => page.$$eval('#editing .chart svg rect.mark',
        (rs) => rs.map((r) => ({
            w: +r.getAttribute('width'), h: +r.getAttribute('height'),
            rx: r.getAttribute('rx'),
        })));

    const boxes0 = await stickerBoxes();
    check('sticker: one box per row', boxes0.length === 3, `${boxes0.length} boxes`);
    check('sticker: corners are rounded', boxes0.every((b) => b.rx && +b.rx > 0),
        JSON.stringify(boxes0.map((b) => b.rx)));
    check('sticker: a long note wraps and makes a taller box',
        Math.max(...boxes0.map((b) => b.h)) > Math.min(...boxes0.map((b) => b.h)),
        JSON.stringify(boxes0.map((b) => b.h)));
    check('sticker: the label is ONE node per row, not one per line',
        (await page.$$('#editing .chart svg text.mark')).length === 3);
    check('sticker: a wrapped label paints as tspans',
        (await page.$$('#editing .chart svg text.mark tspan')).length > 1);
    const labelPE = await page.$$eval('#editing .chart svg text.mark',
        (ts) => ts.map((t) => getComputedStyle(t).pointerEvents));
    check('sticker: labels are pointer-transparent, so the box keeps the gesture',
        labelPE.every((v) => v === 'none'), labelPE.join(','));

    // Paint order. A glyph is one OBJECT, so its parts group per ROW: box,
    // label, box, label. Painting feature by feature — every box, then every
    // label — reads fine until two notes overlap, and then the lower note's
    // text sits on top of the upper note's paper. Only the DOM order sees it.
    const stOrder = await page.$$eval('#editing .chart svg g.mark-layer > *',
        (ns) => ns.map((n) => n.tagName.toLowerCase()).join(','));
    check('sticker: each note paints whole (box,label per row), not all boxes then all labels',
        stOrder === 'rect,text,rect,text,rect,text', stOrder);

    // WHERE it lands, not just that it moved. Two bugs live in this gap and
    // both shipped. (1) d3.drag's default subject is the bound datum, so on a
    // node carrying x/y — a rect carries its TOP-LEFT — every drag reported a
    // pointer displaced by that corner, and the note jumped (-w/2, -h/2) the
    // moment you pressed it. (2) An absolute `move` puts the box's CENTRE at
    // the pointer, so grabbing a note near its corner teleports it; the example
    // uses mode:'relative', where the grabbed point stays under the pointer.
    // Both draw a perfectly good chart, so only a measured drag sees them.
    const stBox = () => page.$eval('#editing .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height };
    });
    const st0 = await stData();
    const stFrom = await stBox();
    // Grab well off centre, so an absolute move would be visibly wrong.
    const stGrab = { x: stFrom.cx - stFrom.w / 2 + 8, y: stFrom.cy - stFrom.h / 2 + 6 };
    await page.mouse.move(stGrab.x, stGrab.y);
    await page.mouse.down();
    await page.mouse.move(stGrab.x + 45, stGrab.y - 35, { steps: 10 });
    await page.mouse.up();
    await settled();
    const stMoved = await stData();
    const stTo = await stBox();
    check('sticker: dragging by the box centre moves the note',
        stMoved[0].x !== st0[0].x || stMoved[0].y !== st0[0].y,
        `${st0[0].x},${st0[0].y} -> ${stMoved[0].x},${stMoved[0].y}`);
    check('sticker: a relative move keeps the grabbed point under the pointer',
        Math.abs(stTo.cx - (stFrom.cx + 45)) < 3 && Math.abs(stTo.cy - (stFrom.cy - 35)) < 3,
        `expected ${(stFrom.cx + 45).toFixed(1)},${(stFrom.cy - 35).toFixed(1)} ` +
        `— got ${stTo.cx.toFixed(1)},${stTo.cy.toFixed(1)}`);

    // Double-click the BODY (not a glyph) and type a second line.
    const stCentre2 = await page.$eval('#editing .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    await page.mouse.dblclick(stCentre2.x, stCentre2.y);
    await settled();
    check('sticker: double-clicking the body opens the editor',
        !!(await page.$('#editing .chart svg foreignObject.text-editor')));
    const editorTag = await page.$eval(
        '#editing .chart svg foreignObject.text-editor :is(input, textarea)',
        (n) => n.tagName.toLowerCase()).catch(() => 'none');
    check('sticker: multiline gives a textarea', editorTag === 'textarea', editorTag);
    // The editor stands in for the label: the label hides, and the typed text
    // sits where the label was drawn, in its font.
    const stCover = await page.$eval('#editing .chart svg', (svg) => {
        const label = svg.querySelector('text.mark');
        const field = svg.querySelector('foreignObject.text-editor textarea');
        const a = label.getBoundingClientRect();
        const b = field.getBoundingClientRect();
        return {
            hidden: getComputedStyle(label).visibility === 'hidden',
            dy: Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)),
            size: [getComputedStyle(label).fontSize, getComputedStyle(field).fontSize],
            top: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === field,
        };
    });
    check('sticker: the label hides while its editor is open', stCover.hidden);
    check('sticker: the typed text sits where the label was drawn',
        stCover.dy < 3, `off by ${stCover.dy.toFixed(1)}px`);
    check('sticker: the editor types in the label\'s font size',
        stCover.size[0] === stCover.size[1], stCover.size.join(' vs '));
    check('sticker: nothing in the chart covers the editor', stCover.top);
    const editorW = await page.$eval('#editing .chart svg foreignObject.text-editor',
        (n) => +n.getAttribute('width')).catch(() => -1);
    check('sticker: the editor is sized to the box, not the 140px default',
        editorW > 0 && editorW !== 140, `width=${editorW}`);

    // The seed. A sticker's typable surface is its BOX, and a rect paints no
    // text — its string is drawn by a sibling mark — so an editor seeded only
    // from `node.text` opened EMPTY and every double-click silently became
    // "retype the note from scratch". The page looks identical either way.
    const editorSeed = await page.$eval(
        '#editing .chart svg foreignObject.text-editor textarea',
        (n) => /** @type {HTMLTextAreaElement} */ (n).value).catch(() => null);
    check('sticker: the editor opens with the note already in it',
        editorSeed === stMoved[0].note,
        `${JSON.stringify(editorSeed)} vs ${JSON.stringify(stMoved[0].note)}`);
    const editorCaret = await page.$eval(
        '#editing .chart svg foreignObject.text-editor textarea',
        (n) => /** @type {HTMLTextAreaElement} */ (n).selectionStart).catch(() => -1);
    check('sticker: a multiline editor puts the caret at the end, not over everything',
        editorCaret === (editorSeed || '').length, `caret=${editorCaret}`);

    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('one');
    await page.keyboard.press('Enter');
    check('sticker: Enter inserts a newline instead of committing',
        !!(await page.$('#editing .chart svg foreignObject.text-editor')));
    await page.keyboard.type('two');
    await page.keyboard.press('ControlOrMeta+Enter');
    await settled();
    const stTyped = await stData();
    check('sticker: Cmd/Ctrl+Enter commits the typed text',
        stTyped[0].note === 'one\ntwo', JSON.stringify(stTyped[0].note));
    const boxesTyped = await stickerBoxes();
    check('sticker: the box re-sizes to what was typed',
        boxesTyped[0].h !== boxes0[0].h || boxesTyped[0].w !== boxes0[0].w,
        `${boxes0[0].w}x${boxes0[0].h} -> ${boxesTyped[0].w}x${boxesTyped[0].h}`);

    // Clicking the note cycles its colour. `tone` is a `scale: null` column (the
    // datum holds the literal colour), so it resolves NO scale — a cycle that
    // steps only `ch.scale.domain()` finds nothing, returns undefined, and the
    // click does nothing at all with no warning. The domain is the SCHEMA's.
    const stFillOf = () => page.$eval('#editing .chart svg rect.mark',
        (r) => r.getAttribute('fill'));
    const stCentre3 = await page.$eval('#editing .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    const stFill0 = await stFillOf();
    const stTone0 = (await stData())[0].tone;
    await page.mouse.click(stCentre3.x, stCentre3.y);
    await settled();
    const stCycled = await stData();
    check('sticker: clicking a note cycles its colour through the schema domain',
        stCycled[0].tone !== stTone0, `${stTone0} -> ${stCycled[0].tone}`);
    check('sticker: the painted fill follows the cycled column',
        (await stFillOf()) !== stFill0, `${stFill0} -> ${await stFillOf()}`);

    // -- Sticker: resizing a note re-wraps it (continues on the page above)
    // A pinned `width` is the wrap width too. Wrapping at `maxWidth` while the
    // box is drawn at `width` renders fine and is wrong both ways — the text
    // spills out of a narrowed note, and leaves dead paper in a widened one —
    // so the assertion is on the LINE COUNT, not just the box.
    await page.locator('#resizing .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const stRzEl = '#resizing .chart > div';
    const stRzBox = () => page.$eval('#resizing .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height };
    });
    const stRzLines = () => page.$$eval('#resizing .chart svg text.mark tspan', (t) => t.length);
    const stRz0 = await stRzBox();
    const stRzLines0 = await stRzLines();
    // Shift-drag the right edge inward. `extent` is half the domain span, so the
    // edge tracks the pointer even though the box grows about its centre.
    const stRzEdge = { x: stRz0.cx + stRz0.w / 2 - 4, y: stRz0.cy };
    await page.keyboard.down('Shift');
    await page.mouse.move(stRzEdge.x, stRzEdge.y);
    await page.mouse.down();
    await page.mouse.move(stRzEdge.x - 40, stRzEdge.y, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await settled();
    const stRz1 = await stRzBox();
    const stRzData = await page.$eval(stRzEl, (el) => el.__chart.getData());
    // The box grows about its centre, so the WIDTH moves twice as fast as the
    // pointer — which is exactly why the example halves `extent`. Assert the
    // edge, since that is the thing the reader has hold of.
    check('sticker: the dragged edge tracks the pointer',
        Math.abs((stRz1.cx + stRz1.w / 2) - (stRzEdge.x - 40)) < 5,
        `edge ${(stRz1.cx + stRz1.w / 2).toFixed(1)}, pointer ${(stRzEdge.x - 40).toFixed(1)} ` +
        `(w ${stRz0.w} -> ${stRz1.w})`);
    check('sticker: the width lands in the column, not a pixel of chrome',
        Math.abs(stRzData[0].w - stRz1.w) < 1.5, `w=${stRzData[0].w}, box=${stRz1.w}`);
    check('sticker: the box keeps its centre while it resizes',
        Math.abs(stRz1.cx - stRz0.cx) < 2, `${stRz0.cx.toFixed(1)} -> ${stRz1.cx.toFixed(1)}`);
    check('sticker: a narrowed note re-wraps onto more lines and grows taller',
        (await stRzLines()) > stRzLines0 && stRz1.h > stRz0.h,
        `lines ${stRzLines0} -> ${await stRzLines()}, h ${stRz0.h} -> ${stRz1.h}`);

    // -- Sticker: a band scale re-files a card (continues on the page above)
    await page.locator('#lanes .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const lnEl = '#lanes .chart > div';
    const ln0 = await page.$eval(lnEl, (el) => el.__chart.getData());
    const lnBox = await page.$eval('#lanes .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    });
    await page.mouse.move(lnBox.cx, lnBox.cy);
    await page.mouse.down();
    await page.mouse.move(lnBox.cx + 150, lnBox.cy, { steps: 12 });
    await page.mouse.up();
    await settled();
    const ln1 = await page.$eval(lnEl, (el) => el.__chart.getData());
    check('sticker: dragging a card across writes the new category',
        ln1[0].lane !== ln0[0].lane && ln1[0].lane === 'Next',
        `${ln0[0].lane} -> ${ln1[0].lane}`);
    check('sticker: the other cards stay where they were',
        ln1.slice(1).every((/** @type {any} */ d, /** @type {number} */ i) => d.lane === ln0[i + 1].lane),
        JSON.stringify(ln1.map((/** @type {any} */ d) => d.lane)));
});

test('gallery-findings features', async ({ page }) => {
    /** Drag from (x0,y0) to (x1,y1) in page coordinates. */
    /** Centre of a locator's box. */

    // A band sweep paints ONE edge: the one whose handle was nearest at dragstart.
    await open('/editing/sweep', '#band svg path.mark-line');
    const bsEl = '#band .chart > div';
    const bsBefore = await page.$eval(bsEl, (e) => e.__chart.getData());
    const topHandles = page.locator('#band svg circle[data-channel="y2"]');
    const t0 = await boxCentre(topHandles.nth(1));
    const t3 = await boxCentre(topHandles.nth(4));
    // Hovering just above the top edge outlines a TOP handle — the edge a press
    // there would paint — not the row's first node (its lower edge).
    await page.mouse.move(t0.x, t0.y - 6);
    await settled();
    const outlineY = await page.locator('#band svg circle.effect:not([stroke-dasharray])').first()
        .evaluate((c) => c.getBoundingClientRect().y + c.getBoundingClientRect().height / 2).catch(() => null);
    check('band sweep: hover over the top edge outlines a top handle',
        outlineY != null && Math.abs(outlineY - t0.y) < 3, `outline y ${outlineY}, top handle y ${t0.y}`);
    await dragPage(t0.x, t0.y, t3.x, t0.y - 30, 16);
    const bsAfter = await page.$eval(bsEl, (e) => e.__chart.getData());
    const hiMoved = bsAfter.filter((d, i) => Math.abs(d.hi - bsBefore[i].hi) > 0.5).length;
    check('band sweep: dragging along the top edge repaints several highs', hiMoved >= 2, `${hiMoved} highs moved`);
    check('band sweep: every low is untouched', bsAfter.every((d, i) => d.lo === bsBefore[i].lo),
        bsAfter.map((d) => d.lo).join(','));

    // Context rows are drawn, read-only, and not part of the answer.
    await open('/editing/existence', '#context svg path.mark-line');
    const ctxEl = '#context .chart > div';
    const ctxData = await page.$eval(ctxEl, (e) => e.__chart.getData());
    check('context: getData() is the bare array of answers', Array.isArray(ctxData) && ctxData.length === 4
        && ctxData.every((d) => d.year > 2020), JSON.stringify(ctxData).slice(0, 80));
    check('context: one line draws record and forecast', (await page.locator('#context svg path.mark-line').count()) === 1);
    // Drag the first record point: it is locked, so the answer is unchanged.
    // A handle draws only where a drag can move its row: the four answers, not
    // the six context rows (`node.rowHandle`, dropped on a locked row).
    const ctxDots = page.locator('#context svg circle.mark:not([data-hit])');
    check('context: only the answer rows draw a handle', (await ctxDots.count()) === 4, `${await ctxDots.count()} handles`);
    // Drag the line where the first record point sits: the answer is unchanged.
    const rec = await page.locator('#context svg path.mark-line').first().evaluate((path) => {
        const p = path.getPointAtLength(0);
        const m = path.getScreenCTM();
        return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
    });
    await dragPage(rec.x, rec.y, rec.x, rec.y - 40);
    const ctxAfterRec = await page.$eval(ctxEl, (e) => e.__chart.getData());
    check('context: a record point does not move', JSON.stringify(ctxAfterRec) === JSON.stringify(ctxData));
    // Drag a forecast point: getData() reports it.
    const fc = await boxCentre(ctxDots.nth(1));
    await dragPage(fc.x, fc.y, fc.x, fc.y - 40);
    const ctxAfterFc = await page.$eval(ctxEl, (e) => e.__chart.getData());
    check('context: a forecast drag is reported', ctxAfterFc.length === 4 && ctxAfterFc[1].rate > ctxData[1].rate + 0.5,
        `${ctxData[1].rate} -> ${ctxAfterFc[1] && ctxAfterFc[1].rate}`);

    // follow: dragging the mean carries the interval.
    await open('/constraints', '#follow svg circle.mark');
    const flEl = '#follow .chart > div';
    const flBefore = (await page.$eval(flEl, (e) => e.__chart.getData()))[0];
    const meanDot = await boxCentre(page.locator('#follow svg circle.mark:not([data-hit])').first());
    await dragPage(meanDot.x, meanDot.y, meanDot.x, meanDot.y - 30);
    const flAfter = (await page.$eval(flEl, (e) => e.__chart.getData()))[0];
    const dMean = flAfter.mean - flBefore.mean;
    check('follow: the mean rose', dMean > 0.3, `${flBefore.mean} -> ${flAfter.mean}`);
    check('follow: lo and hi moved by the same delta',
        Math.abs((flAfter.lo - flBefore.lo) - dMean) < 1e-6 && Math.abs((flAfter.hi - flBefore.hi) - dMean) < 1e-6,
        JSON.stringify(flAfter));

    // A tip shows the row under the pointer and never blocks the drag beneath it.
    await open('/guides', '#tips svg rect.mark');
    const tipBar = await boxCentre(page.locator('#tips svg rect.mark').nth(1));
    await page.mouse.move(tipBar.x, tipBar.y + tipBar.b.height / 4);
    await settled();
    const tipText = await page.locator('#tips svg .guide-front-layer text').allTextContents();
    check('tip: hovering a bar shows its row', tipText.some((t) => /rain/.test(t)), tipText.join(' | '));
    check('tip: its box paints above the marks',
        (await page.locator('#tips svg .guide-front-layer rect.guide-rect').count()) === 1);
    const tipEl = '#tips .chart > div';
    const rainBefore = (await page.$eval(tipEl, (e) => e.__chart.getData()))[1].rain;
    await dragPage(tipBar.x, tipBar.b.y + 2, tipBar.x, tipBar.b.y + 40);
    const rainAfter = (await page.$eval(tipEl, (e) => e.__chart.getData()))[1].rain;
    check('tip: a drag under the tip still edits', rainAfter < rainBefore, `${rainBefore} -> ${rainAfter}`);

    // A rose's rim: radius is a polar position a move inverts.
    await open('/marks/arc', '#radius svg path.mark-line');
    const roseEl = '#radius .chart > div';
    const roseBefore = (await page.$eval(roseEl, (e) => e.__chart.getData()))[5].speed;
    const roseSvg = await boxCentre(page.locator('#radius svg').first());
    const slice = await boxCentre(page.locator('#radius svg path.mark-line').nth(5));
    const vx = slice.x - roseSvg.x, vy = slice.y - roseSvg.y, vl = Math.hypot(vx, vy) || 1;
    await dragPage(slice.x, slice.y, slice.x + (vx / vl) * 40, slice.y + (vy / vl) * 40);
    const roseAfter = (await page.$eval(roseEl, (e) => e.__chart.getData()))[5].speed;
    check('rose: dragging a slice outward raises its value', roseAfter > roseBefore, `${roseBefore} -> ${roseAfter}`);

    // The wheel zooms the DOMAIN about the pointer, without scrolling the page.
    await open('/editing/axis', '#wheel svg circle.mark');
    const zEl = '#wheel .chart > div';
    const zBefore = await page.$eval(zEl, (e) => e.__chart.getSchema());
    const zc = await boxCentre(page.locator('#wheel svg rect.plane').first());
    await page.mouse.move(zc.x, zc.y);
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(250);
    const zAfter = await page.$eval(zEl, (e) => e.__chart.getSchema());
    const span = (s) => { const d = s.x.domain; return Number(d[1]) - Number(d[0]); };
    check('zoom: a wheel-up narrows the domain', span(zAfter) < span(zBefore), `${span(zBefore)} -> ${span(zAfter)}`);
    check('zoom: the page did not scroll', (await page.evaluate(() => window.scrollY)) === scrollBefore);

    // Pan: a drag on empty plot slides the zoomed domain; a press on a point
    // still edits the point; the buttons zoom from outside; the marks clip.
    await open('/editing/axis', '#pan svg circle.mark');
    const pEl = '#pan .chart > div';
    const pDom = async () => (await page.$eval(pEl, (e) => e.__chart.getSchema())).week.domain.map(Number);
    check('pan: the marks clip to the plot by default',
        /^url\(#/.test((await page.locator('#pan svg g.mark-layer').getAttribute('clip-path')) || ''));
    await page.locator('#pan button', { hasText: 'Zoom in' }).click();
    await settled();
    const pz = await pDom();
    check('pan: the Zoom in button narrows the domain', pz[1] - pz[0] < 52, pz.join(' – '));
    const plane = await boxCentre(page.locator('#pan svg rect.plane').first());
    // Near the top of the plot, above every point (rain stays under 80 of 100).
    const topY = plane.b.y + plane.b.height * 0.06;
    const pDataBefore = await page.$eval(pEl, (e) => JSON.stringify(e.__chart.getData()));
    await dragPage(plane.x, topY, plane.x - 80, topY);
    const pp = await pDom();
    check('pan: dragging the plot left moves the window right', pp[0] > pz[0] + 1, `${pz[0]} -> ${pp[0]}`);
    check('pan: the span is kept', Math.abs((pp[1] - pp[0]) - (pz[1] - pz[0])) < 1e-6);
    check('pan: the data is untouched', (await page.$eval(pEl, (e) => JSON.stringify(e.__chart.getData()))) === pDataBefore);
    // A point inside the plot is still grabbed by its own move().
    const inside = await page.$$eval('#pan svg g.mark-layer circle.mark', (cs, box) => {
        const c = cs.map((el) => el.getBoundingClientRect())
            .find((r) => r.x > box.x + 20 && r.right < box.x + box.width - 20);
        return c ? { x: c.x + c.width / 2, y: c.y + c.height / 2 } : null;
    }, plane.b);
    if (inside) {
        const rainBefore = (await page.$eval(pEl, (e) => e.__chart.getData())).map((d) => d.rain).join();
        await dragPage(inside.x, inside.y, inside.x, inside.y + 30);
        const rainAfter = (await page.$eval(pEl, (e) => e.__chart.getData())).map((d) => d.rain).join();
        const pAfter = await pDom();
        check('pan: a press on a point edits it rather than panning', rainAfter !== rainBefore && pAfter[0] === pp[0]);
    } else check('pan: a point is visible inside the zoomed plot', false);

    // clip: { padding } grows the clip rect; clip: false on a mark paints it in
    // the margin, where it still follows its row.
    await open('/editing/axis', '#clip svg circle.mark');
    const cEl = '#clip .chart > div';
    check('clip: padding grows the clip rect past the plot',
        (await page.locator('#clip svg clipPath rect').first().getAttribute('x')) === '-6');
    const cPlane = (await boxCentre(page.locator('#clip svg rect.plane').first())).b;
    const label = () => page.$eval('#clip svg', (svg) => {
        const t = [...svg.querySelectorAll('text')].find((n) => /today/.test(n.textContent || ''));
        if (!t) return null;
        const r = t.getBoundingClientRect();
        return { chrome: !!t.closest('g.chrome-layer'), x: r.x, y: r.y + r.height / 2 };
    });
    const l0 = await label();
    check('clip: a clip:false label paints in the margin, outside the clip',
        !!l0 && l0.chrome && l0.x > cPlane.x + cPlane.width, JSON.stringify(l0));
    const last = await page.$$eval('#clip svg circle.mark', (cs) => {
        const r = cs.map((c) => c.getBoundingClientRect()).sort((a, b) => b.x - a.x)[0];
        return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
    });
    if (last && l0) {
        const highBefore = (await page.$eval(cEl, (e) => e.__chart.getData())).at(-1).high;
        await dragPage(last.x, last.y, last.x, last.y + (last.y < cPlane.y + cPlane.height / 2 ? 40 : -40));
        const highAfter = (await page.$eval(cEl, (e) => e.__chart.getData())).at(-1).high;
        const l1 = await label();
        check('clip: the edge point is grabbed and its margin label follows',
            highAfter !== highBefore && !!l1 && Math.abs(l1.y - l0.y) > 10, `${highBefore} -> ${highAfter}`);
    } else check('clip: the last point and its label render', false);

    // Sizes in data units: a span rect grows with a wheel zoom, and a relative
    // move shifts both edges, keeping the size.
    await open('/editing/axis', '#data-sizes svg rect.mark');
    const dsEl = '#data-sizes .chart > div';
    const dsWidth = () => page.$eval('#data-sizes svg g.mark-layer rect.mark', (r) => r.getBoundingClientRect().width);
    const w0 = await dsWidth();
    const dsPlane = await boxCentre(page.locator('#data-sizes svg rect.plane').first());
    await page.mouse.move(dsPlane.x, dsPlane.y);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(250);
    const w1 = await dsWidth();
    check('data sizes: a wheel zoom grows a span rect', w1 > w0 * 1.2, `${w0} -> ${w1}`);
    await page.$eval(dsEl, (e) => { e.__chart.setDomain('x0', null); e.__chart.setDomain('y0', null); });
    await settled();
    const ds0 = (await page.$eval(dsEl, (e) => e.__chart.getData()))[1];
    const box = await boxCentre(page.locator('#data-sizes svg g.mark-layer rect.mark').nth(1));
    await dragPage(box.x, box.y, box.x + 30, box.y + 24);
    const ds1 = (await page.$eval(dsEl, (e) => e.__chart.getData()))[1];
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    check('data sizes: a drag moves the shape and keeps its size',
        ds1.x0 > ds0.x0 + 2 && near(ds1.x1 - ds1.x0, ds0.x1 - ds0.x0) && near(ds1.y1 - ds1.y0, ds0.y1 - ds0.y0),
        `${JSON.stringify(ds0)} -> ${JSON.stringify(ds1)}`);

    // Magnify: sizes and text follow the zoom, a layout keeps its rows, and a
    // grip writes the same width at any zoom level.
    await open('/editing/axis', '#magnify svg rect.mark');
    {
        await page.locator('#magnify .chart').first().scrollIntoViewIfNeeded();
        const mgBox = () => page.$eval(chartOf('magnify'), (e) => e.__chart.scene({ mark: 'step/body', index: 0 })[0].box);
        const mgFont = () => page.$eval('#magnify svg text.mark', (t) => parseFloat(getComputedStyle(t).fontSize));
        const mgRows = async () => (await data('magnify')).steps;
        const rows0 = await mgRows();
        const b0 = await mgBox();
        const f0 = await mgFont();
        const mid = await at('magnify', { mark: 'step/body', index: 0 });
        await page.mouse.move(mid.x, mid.y);
        await page.mouse.wheel(0, -380);
        await page.waitForTimeout(450);
        const b1 = await mgBox();
        const f1 = await mgFont();
        const k = b1.width / b0.width;
        check('magnify: a wheel zoom grows the note', k > 1.5, `${b0.width} -> ${b1.width}`);
        check('magnify: the text grows by the same factor', Math.abs(f1 / f0 - k) < 0.05, `${f0} -> ${f1} at ${k.toFixed(2)}x`);
        check('magnify: the height grows with the width', Math.abs(b1.height / b0.height - k) < 0.05, `${b0.height} -> ${b1.height}`);
        const rows1 = await mgRows();
        check('magnify: zooming moves no row of the layout',
            rows1.every((r, i) => Math.abs(r.x - rows0[i].x) < 1e-6 && Math.abs(r.y - rows0[i].y) < 1e-6 && r.w === rows0[i].w),
            `${JSON.stringify(rows0[0])} -> ${JSON.stringify(rows1[0])}`);
        // A grip dragged 60 px at k times the size widens the note by 60 / k.
        const c = await at('magnify', { mark: 'step/body', index: 0 });
        await page.mouse.move(c.x - 20, c.y - 6);
        await page.mouse.move(c.x, c.y);
        await settled();
        const grips = await page.$$eval('#magnify .elicit-ui-handle:not([hidden])', (gs) => gs.map((g) => {
            const r = g.getBoundingClientRect();
            return { label: g.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }));
        const right = grips.find((g) => /right/.test(g.label));
        check('magnify: the grips sit on the zoomed note', !!right && Math.abs(right.x - (c.x + b1.width / 2)) < 6, JSON.stringify({ grips, c, w: b1.width }));
        if (right) {
            await drag(right, { x: right.x + 60, y: right.y + 2 });
            const rows2 = await mgRows();
            check('magnify: a grip writes the same width at any zoom', Math.abs((rows2[0].w - rows1[0].w) - 60 / k) <= 1.5,
                `${rows1[0].w} -> ${rows2[0].w} at ${k.toFixed(2)}x`);
            const b2 = await mgBox();
            check('magnify: the note widens by what the pointer travelled', Math.abs((b2.width - b1.width) - 60) <= 3, `${b1.width} -> ${b2.width}`);
        }
    }

    // A shape is a mark: picked inside its body and moved by move().
    await open('/marks/shape', '#named svg path.mark-line');
    const shEl = '#named .chart > div';
    const shBefore = await page.$eval(shEl, (e) => JSON.stringify(e.__chart.getData()));
    const sh = await boxCentre(page.locator('#named svg path.mark-line').first());
    await dragPage(sh.x, sh.y, sh.x + 30, sh.y - 20);
    const shAfter = await page.$eval(shEl, (e) => JSON.stringify(e.__chart.getData()));
    check('shape: dragging a shape by its body moves its row', shAfter !== shBefore);

    // Pictures: plot.image is a mark like any other, and a picture fill keeps
    // its <pattern> across a drag (no re-fetch, no flicker).
    await open('/marks/image', '#per-row svg rect.mark');
    const imEl = '#per-row .chart > div';
    const imFill = await page.locator('#per-row svg rect.mark').first().getAttribute('fill');
    check('image: a picture is filled with a pattern', /^url\(#/.test(imFill || ''), `fill=${imFill}`);
    const imBefore = await page.$eval(imEl, (e) => JSON.stringify(e.__chart.getData()));
    const im = await boxCentre(page.locator('#per-row svg rect.mark').first());
    await dragPage(im.x, im.y, im.x + 40, im.y + 30);
    const imAfter = await page.$eval(imEl, (e) => JSON.stringify(e.__chart.getData()));
    check('image: dragging a picture moves its row', imAfter !== imBefore);

    await page.locator('#inside .chart svg').first().scrollIntoViewIfNeeded();
    const ibSel = '#inside svg';
    const ibMark = await page.$$eval(ibSel, (svgs) => {
        const img = svgs[0].querySelector('pattern.image-fill image');
        if (img) img.setAttribute('data-probe', '1');
        return { href: img && img.getAttribute('href'), n: svgs[0].querySelectorAll('pattern.image-fill').length };
    });
    check('image: a bar paints its picture through a pattern', ibMark.href === '/images/person.svg' && ibMark.n === 3, JSON.stringify(ibMark));
    // contain + repeat-y: once the icon's size is known, each tile is a square as wide as the bar.
    await page.waitForFunction(() => {
        const p = document.querySelector('#inside svg pattern.image-fill');
        return p && +p.getAttribute('width') > 0;
    }, null, { timeout: 5000 }).catch(() => {});
    const ibTile = await page.$eval('#inside svg', (svg) => {
        const bar = svg.querySelector('rect.mark');
        const id = /url\(#(.+)\)/.exec(bar.getAttribute('fill') || '');
        const p = id && svg.querySelector(`pattern#${id[1]}`);
        const img = p && p.querySelector('image');
        // The picture is the tile; the pattern repeats every tile on y only.
        return img ? { bar: +bar.getAttribute('width'), w: +img.getAttribute('width'), h: +img.getAttribute('height'), step: +p.getAttribute('height') } : null;
    });
    check('image: contain + repeat-y tiles squares as wide as the bar',
        !!ibTile && ibTile.w > 0 && Math.abs(ibTile.w - ibTile.bar) < 0.5 && Math.abs(ibTile.h - ibTile.bar) < 0.5
        && Math.abs(ibTile.step - ibTile.h) < 0.5, JSON.stringify(ibTile));
    const ibEl = '#inside .chart > div';
    const ibBefore = await page.$eval(ibEl, (e) => e.__chart.getData()[0].people);
    const ibBar = await boxCentre(page.locator("#inside svg rect.mark").first());
    await dragPage(ibBar.x, ibBar.y, ibBar.x, ibBar.y - 40);
    const ibAfter = await page.$eval(ibEl, (e) => e.__chart.getData()[0].people);
    const ibKept = await page.$$eval(ibSel, (svgs) => ({
        probe: !!svgs[0].querySelector('pattern.image-fill image[data-probe]'),
        n: svgs[0].querySelectorAll('pattern.image-fill').length,
    }));
    check('image: dragging an image bar writes its row', ibAfter !== ibBefore, `${ibBefore} -> ${ibAfter}`);
    check('image: the bar keeps its pattern through the drag', ibKept.probe && ibKept.n === 3, JSON.stringify(ibKept));

    await open('/guides', '#image svg circle.mark');
    const giOrder = await page.$eval('#image svg', (svg) => {
        const bg = [...svg.querySelectorAll('rect.bg-rect, line')];
        const pic = bg.findIndex((n) => /^url\(#/.test(n.getAttribute('fill') || ''));
        const grid = bg.findIndex((n) => n.tagName === 'line');
        return { pic, grid };
    });
    check('guides.image: the picture sits beneath the gridlines', giOrder.pic >= 0 && (giOrder.grid < 0 || giOrder.pic < giOrder.grid), JSON.stringify(giOrder));
    const giEl = '#image .chart > div';
    const giBefore = await page.$eval(giEl, (e) => JSON.stringify(e.__chart.getData()));
    const gi = await boxCentre(page.locator('#image svg circle.mark').first());
    await dragPage(gi.x, gi.y, gi.x + 50, gi.y + 20);
    const giAfter = await page.$eval(giEl, (e) => JSON.stringify(e.__chart.getData()));
    check('guides.image: a point on the picture still drags', giAfter !== giBefore);

    // Titles reserve space: the chart keeps its declared size.
    await open('/theming', '#titles svg');
    const ttTexts = await page.locator('#titles svg text').allTextContents();
    check('titles: the title, subtitle and caption draw',
        ttTexts.includes('How will the vote split?') && ttTexts.some((t) => /percent/.test(t)), ttTexts.slice(0, 4).join(' | '));
    check('titles: the chart keeps its declared height',
        (await page.locator('#titles svg').first().getAttribute('height')) === '260');
});

test('Two marks over parts of the rows: where (/concepts #one-dataset)', async ({ page }) => {
    await open('/concepts', '#one-dataset .chart svg circle');
    const chart = page.locator('#one-dataset .chart > div').nth(1);
    await chart.scrollIntoViewIfNeeded();
    // Each mark's nodes by row, and a row's centre on the page.
    const read = () => chart.evaluate((e) => {
        const c = e.__chart;
        const marks = {};
        for (const v of c.scene()) if (v.index != null && v.center) (marks[v.mark] ||= []).push(v.index);
        const centre = (i) => { const v = c.scene({ index: i }).find((s) => s.center); return c.toClient(v.center); };
        return { marks: Object.values(marks).map((m) => [...new Set(m)].sort()), rows: c.getData().map((d) => d.n), c3: centre(3), c5: centre(5) };
    });
    const r0 = await read();
    check('where: each mark draws only its rows', JSON.stringify(r0.marks.sort((a, b) => a.length - b.length)) === '[[4,5],[0,1,2,3]]', JSON.stringify(r0.marks));
    await drag(r0.c5, { x: r0.c5.x, y: r0.c5.y - 40 });
    const r1 = await read();
    check('where: a row the edited mark takes moves', r1.rows[5] > r0.rows[5], `${r0.rows[5]} -> ${r1.rows[5]}`);
    await drag(r1.c3, { x: r1.c3.x, y: r1.c3.y - 40 });
    const r2 = await read();
    check('where: a row only the inert mark takes stays', r2.rows[3] === r0.rows[3], `${r0.rows[3]} -> ${r2.rows[3]}`);
});
