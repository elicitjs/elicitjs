// Edits and the chart API on real pages: hover, locks, keyboard, undo buttons, external inputs, probe, shared datasets, maps.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, centreOf, rowsOf, frameOf, dragPath, data, at, drag } from './kit.mjs';

test('hovered effect on a DIRECT-PICK mark (/editing/gestures)', async ({ page }) => {
    // Hover used to exist only in plane-on-top mode, so a direct-pick mark gave
    // no pre-press signal at all — the cursor was the whole vocabulary. Nothing
    // but a real pointer can prove this: the effect is a CSS property plus an
    // overlay node the engine adds on a pointerenter it only now emits, and both
    // typecheck and check:warnings are blind to it.
    await open('/editing/gestures', '#slide .chart svg circle.mark');
    const fxCount = () => page.$eval('#slide .chart svg .effects-layer',
        (el) => el.querySelectorAll('.effect').length).catch(() => 0);
    const fxIdle = await fxCount();
    check('hover: no effect overlay while the pointer is away', fxIdle === 0, `${fxIdle} nodes`);
    const paintOf = () => page.$eval('#slide .chart svg circle.mark',
        (el) => `${el.getAttribute('fill')}|${el.getAttribute('stroke')}`);
    const paintBeforeHover = await paintOf();
    const hoverTarget = await centreOf(page.locator('#slide .chart svg circle.mark').first());
    await page.mouse.move(hoverTarget.x, hoverTarget.y);
    await settled();
    const fxOver = await fxCount();
    check('hover: pointing at a draggable mark outlines it', fxOver > 0, `${fxOver} nodes`);
    // And it must go away again — a hover effect that leaks is worse than none.
    await page.mouse.move(hoverTarget.x + 260, hoverTarget.y + 160);
    await settled();
    const fxOut = await fxCount();
    check('hover: leaving the mark clears the outline', fxOut === 0, `${fxOut} nodes`);
    // The mark's own paint is untouched throughout — the whole reason an effect
    // is a CSS property / overlay rather than a style attribute.
    const paintAfterHover = await paintOf();
    check('hover: the mark\'s own paint attributes are untouched',
        paintAfterHover === paintBeforeHover, `${paintBeforeHover} -> ${paintAfterHover}`);
});

test('Locked rows (spec.lock)', async ({ page }) => {
    // The lock is half data-invariant, half pointer policy, and only the second
    // half proves out under real pointer events: a locked mark must be
    // ungrabbable AND invisible to proximity picking, so a drag beside a locked
    // line draws instead of grabbing it. Drive the actual gestures.
    await open('/editing/existence', '#seed .chart svg');

    // Scatter: the 5 seeded points are read-only; created points are not.
    const at = await frameOf('seed', {
        m: { top: 16, right: 16, bottom: 32, left: 40 }, w: 400, h: 300, xd: [0, 10], yd: [0, 10]
    });
    const seed = await rowsOf('seed');

    await page.mouse.click(at(8, 8).x, at(8, 8).y);       // plane click -> create
    await settled();
    let rows = await rowsOf('seed');
    check('lock: a click still creates a free row', rows.length === 6, `${rows.length} rows`);

    await dragPath(at(seed[0].x, seed[0].y), at(9, 1));    // a locked point does not
    rows = await rowsOf('seed');
    check('lock: a drag on a locked row leaves it unchanged',
        JSON.stringify(rows.slice(0, 5)) === JSON.stringify(seed), JSON.stringify(rows.slice(0, 5)));

    // You-draw-it: draw the free years beside the locked record.
    const ny = await frameOf('you-draw-it', {
        m: { top: 20, right: 24, bottom: 32, left: 56 }, w: 560, h: 340, xd: [1968, 2016], yd: [0, 60000]
    });
    const record = await rowsOf('you-draw-it');
    check('lock: the record seeds 1968-1990', record.length === 23 && record[22].year === 1990);

    await dragPath(ny(1991, 20000), ny(2016, 20000), 40);
    const drawn = await rowsOf('you-draw-it');
    const mine = drawn.filter((d) => d.year > 1990);
    check('lock: a drag beside a locked line DRAWS (it never grabs it)', mine.length >= 20, `${mine.length} drawn`);

    // -- A gesture ends where it ends (/editing/existence, reusing both charts) ---
    // The stuck-gesture class of bug: a stroke that is never retired stays live,
    // and the next pointermove over the chart resumes editing with no button
    // held. Two ways in, one per pick mode — both invisible to typecheck and to
    // check:warnings, because the page renders perfectly either way.

    // PLANE (sweep): release outside the chart. The plane's pointer capture was
    // dropped by the first commit's re-render — `plane.raise()` is an
    // appendChild, and moving a node releases its capture — so the off-chart
    // `pointerup` never reached it. Now the whole drag is tracked on the window.
    const ydiBox = await page.locator('#you-draw-it .chart svg').boundingBox();
    await page.mouse.move(ny(2000, 30000).x, ny(2000, 30000).y);
    await page.mouse.down();
    await page.mouse.move(ny(2010, 30000).x, ny(2010, 30000).y);
    await page.mouse.move(ydiBox.x + ydiBox.width / 2, ydiBox.y + ydiBox.height + 120);
    await page.mouse.up();
    await settled();
    const offChartRelease = await rowsOf('you-draw-it');
    await page.mouse.move(ny(1995, 10000).x, ny(1995, 10000).y);
    await page.mouse.move(ny(2015, 50000).x, ny(2015, 50000).y);
    await settled();
    check('gesture: released off-chart, a re-entering pointer paints nothing',
        JSON.stringify(await rowsOf('you-draw-it')) === JSON.stringify(offChartRelease));

    // DIRECT (d3.drag): no release at all — the pointer left the browser window
    // and was let go there, so `mouseup` never arrives. d3 keeps its window
    // listeners, so the next mousemove over the page resumes the drag. A move
    // reporting `buttons === 0` is the tell; dispatch one by hand, since
    // Playwright's mouse cannot leave the viewport.
    /** @param {{x: number, y: number}} pt */
    const phantomMove = (pt) => page.evaluate(([x, y]) => window.dispatchEvent(
        new MouseEvent('mousemove', { clientX: x, clientY: y, buttons: 0, bubbles: true, view: window })
    ), [pt.x, pt.y]);
    // Back to the scatter above — frameOf captures the box as it scrolls, so the
    // mapper has to be re-derived rather than reusing `at`.
    const at2 = await frameOf('seed', {
        m: { top: 16, right: 16, bottom: 32, left: 40 }, w: 400, h: 300, xd: [0, 10], yd: [0, 10]
    });
    const free = (await rowsOf('seed'))[5];                   // the free row created above
    await page.mouse.move(at2(free.x, free.y).x, at2(free.x, free.y).y);
    await page.mouse.down();
    await page.mouse.move(at2(5, 5).x, at2(5, 5).y);
    await phantomMove(at2(2, 2));                             // the missed release
    const strandedRows = await rowsOf('seed');
    await phantomMove(at2(9, 2));
    await phantomMove(at2(2, 9));
    await settled();
    check('gesture: a move with no button held retires the stranded drag',
        JSON.stringify(await rowsOf('seed')) === JSON.stringify(strandedRows));
    await page.mouse.up();
    // …and the next real drag still works, so retiring it did not wedge d3.
    await dragPath(at2(strandedRows[5].x, strandedRows[5].y), at2(7, 3));
    const resumed = (await rowsOf('seed'))[5];
    check('gesture: the next drag after a stranded one still edits',
        Math.abs(resumed.x - 7) < 0.5 && Math.abs(resumed.y - 3) < 0.5, JSON.stringify(resumed));
});

test('Keyboard editing + undo/redo', async ({ page }) => {
    // A real focus and key press: the nudge has to step from where the datum's
    // VALUE is (a bar's node centre is halfway up the bar, so anchoring there
    // teleports it). Undo per key and per drag is in test/keyboard.test.js and
    // test/edit-commit.test.js.
    await open('/marks/bar', '#editing svg rect.mark');

    // The section holds several examples; drive the first chart.
    const barEl = '#editing .chart > div';
    const barRows = () => page.$eval(barEl, (e) => e.__chart.getData());
    const barY = async (i) => (await barRows())[i].y;

    const bar0 = page.locator('#editing svg rect.mark').first();
    await bar0.scrollIntoViewIfNeeded();

    const y0 = await barY(0);
    await bar0.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    const trace = page.locator('#editing .chart').first().locator('.effects-focus rect.effect');
    check('keyboard: the focused bar has a shape highlight and describes the value', await trace.count() === 1 && await bar0.evaluate(node =>
        document.activeElement === node && getComputedStyle(node).outlineStyle === 'none'
        && node.getAttribute('role') === 'group' && !!node.getAttribute('aria-label')));
    await page.emulateMedia({ forcedColors: 'active' });
    await trace.waitFor({ state: 'detached' });
    check('keyboard: forced colors restore the browser indicator', await bar0.evaluate(node =>
        document.activeElement === node && getComputedStyle(node).outlineStyle !== 'none'));
    await page.emulateMedia({ forcedColors: 'none' });
    await trace.waitFor({ state: 'visible' });
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await settled();
    const y1 = await barY(0);
    check('keyboard: the highlight follows the bar after a nudge', await bar0.evaluate(node => {
        const shape = node.ownerSVGElement.querySelector('.effects-focus rect');
        return document.activeElement === node && shape && ['x', 'y', 'width', 'height'].every(k =>
            node.getAttribute(k) === shape.getAttribute(k));
    }));
    // Domain [0,100], so a 1% step is one unit per press — and it goes UP.
    check('keyboard: ArrowUp steps the value up from its current value',
        Math.abs(y1 - (y0 + 3)) < 0.01, `${y0} -> ${y1}`);

    // -- A bar emptied to the baseline stays grabbable (SVG overlay) ----
    // A zero-height <rect> takes no pointer events, so dragging a bar to 0 used
    // to strand it: you could never drag it back up. The renderer now lays a
    // transparent min-height hit rect over a collapsed editable bar. Drive it:
    // empty bar A to the baseline, then re-grab AT the baseline and drag up.
    const eBox = await bar0.boundingBox();
    const eColX = eBox.x + eBox.width / 2;
    const eBaseY = eBox.y + eBox.height; // bars grow up from the baseline
    await page.mouse.move(eColX, eBox.y + 6);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) await page.mouse.move(eColX, eBox.y + 6 + k * ((eBaseY - eBox.y) / 12));
    await page.mouse.move(eColX, eBaseY + 20); // overshoot to pin it at 0
    await page.mouse.up();
    await settled();
    const emptied = (await barRows())[0].y;
    check('empty: bar drags down to (near) zero', emptied <= 1, `y=${emptied}`);
    // The visible rect is now zero-height; only the hit overlay can catch this.
    const hitCount = await page.locator('#editing svg rect.mark-hit').count();
    check('empty: a hit overlay exists over the collapsed bar', hitCount >= 1, `overlays=${hitCount}`);
    await page.mouse.move(eColX, eBaseY - 2); // inside the overlay band, not the 0-area rect
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) await page.mouse.move(eColX, eBaseY - 2 - k * 12);
    await page.mouse.up();
    await settled();
    const regrabbed = (await barRows())[0].y;
    check('empty: the collapsed bar is still grabbable (drags back up)',
        regrabbed > emptied + 5, `${emptied} -> ${regrabbed}`);

    // -- brushSpan honours a custom edgeInset (/marks/bar #span) (continues on the page above)
    // edgeInset used to be silently dropped by makeEdit (only canonical keys
    // survived), so the brush driver always fell back to its 8px default. The
    // Gantt example passes edgeInset: 10 — a grab 9px inside an edge is an
    // EDGE grab only if the custom inset reached the driver; with the dropped
    // option it classified as body and translated BOTH fields.
    const spanRows = () => page.$$eval('#span .chart > div', (els) => els[1].__chart.getData());
    const ganttBar = page.locator('#span .chart').nth(1).locator('svg rect.mark').first();
    await ganttBar.scrollIntoViewIfNeeded();
    const gBox = await ganttBar.boundingBox();
    const sBefore = await spanRows();
    const gx = gBox.x + gBox.width - 9; // 9px inside the right edge
    const gy = gBox.y + gBox.height / 2;
    await page.mouse.move(gx, gy);
    await page.mouse.down();
    for (let k = 1; k <= 6; k++) await page.mouse.move(gx + k * 5, gy);
    await page.mouse.up();
    await settled();
    const sAfter = await spanRows();
    check('brushSpan: the grabbed edge resized outward',
        sAfter[0].end > sBefore[0].end + 5,
        `end ${sBefore[0].end} -> ${sAfter[0].end}`);
});

test('Undo/redo, driven the way a caller would', async ({ page }) => {
    // The docs page wires real buttons off canUndo()/canRedo(); that wiring is
    // the part an app copies, so drive the buttons rather than the methods.
    await open('/editing/history', '#undo .chart svg');

    const undoBtn = page.getByRole('button', { name: /Undo/ }).first();
    const redoBtn = page.getByRole('button', { name: /Redo/ }).first();
    await undoBtn.scrollIntoViewIfNeeded();
    check('undo button: starts disabled (nothing to undo)', await undoBtn.isDisabled());

    const histBar = page.locator('#undo svg rect.mark').first();
    const hBox = await histBar.boundingBox();
    const hBefore = await page.$eval('#undo .chart > div', (e) => e.__chart.getData());
    await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + 5);
    await page.mouse.down();
    for (const dy of [20, 40, 60, 80]) await page.mouse.move(hBox.x + hBox.width / 2, hBox.y + 5 + dy);
    await page.mouse.up();
    await settled();
    const hAfter = await page.$eval('#undo .chart > div', (e) => e.__chart.getData());
    check('undo button: enabled once there is a gesture to undo', await undoBtn.isEnabled());
    check('undo button: the drag changed the data', hAfter[0].n !== hBefore[0].n,
        `${hBefore[0].n} -> ${hAfter[0].n}`);

    await undoBtn.click();
    await settled();
    const hUndone = await page.$eval('#undo .chart > div', (e) => e.__chart.getData());
    check('undo button: one click restores the whole gesture',
        Math.abs(hUndone[0].n - hBefore[0].n) < 0.01, `${hUndone[0].n} vs ${hBefore[0].n}`);
    check('undo button: Redo lights up', await redoBtn.isEnabled());
    await redoBtn.click();
    await settled();
    const hRedone = await page.$eval('#undo .chart > div', (e) => e.__chart.getData());
    check('redo button: replays the gesture',
        Math.abs(hRedone[0].n - hAfter[0].n) < 0.01, `${hRedone[0].n} vs ${hAfter[0].n}`);

    await page.getByRole('button', { name: 'Set all to 50' }).click();
    const level = await rowsOf('undo');
    check('transaction: one button updates all four bars', level.length === 4 && level.every(d => d.n === 50));
    await undoBtn.click();
    check('transaction: one Undo restores every previous value', JSON.stringify(await rowsOf('undo')) === JSON.stringify(hRedone));
});

test('Select matching bars from a button (/editing/selection)', async ({ page }) => {
    await open('/editing/selection', '#multi .chart svg');
    await page.getByRole('button', { name: 'Select values above 10' }).click();
    const selected = await page.$eval('#multi .chart > div', e => e.__chart.getSelectionAll());
    check('predicate selection: the button selects A and C', JSON.stringify(selected) === '[0,2]');
});

test('External controls: drive an edit from outside the chart', async ({ page }) => {
    // The docs example wires real <input>s to the control API: a sweep edit driven
    // by a ROW. The control names the row, so the sweep's target search is skipped
    // and year i is written, through the real <input>.
    await open('/editing/external-controls', '#plane .chart svg path');
    const plEl = '#plane .chart > div';
    const plData = () => page.$eval(plEl, (e) => e.__chart.getData());
    const plBefore = await plData();
    await page.fill('#plane input[type=number] >> nth=3', '82');
    await page.press('#plane input[type=number] >> nth=3', 'Enter');
    await page.locator('#plane input[type=number] >> nth=0').focus();
    const pl = await plData();
    check('external: an input drives a sweep edit on its own row',
        Math.abs(pl[3].v - 82) < 0.5 && pl.every((d, i) => i === 3 || d.v === plBefore[i].v),
        JSON.stringify(pl.map((d) => Math.round(d.v))));
});

test('Probe: ghost preview + drag-commit', async ({ page }) => {
    // The interaction the redesign targets. A hover/drag must PREVIEW as an inert
    // ghost (the committed mark stays put — no flicker/jump), getData must not move
    // until a commit, and BOTH a click and a drag-release must settle. Before this,
    // a dragged probe committed NOTHING: the driver ignored drag and the renderer
    // swallowed the trailing click. None of that is visible to the typechecker.
    await open('/editing/probe', '#preview .chart svg circle');
    // The preview section has two examples; target the FIRST (probe-a-single-value).
    const pvChart = page.locator('#preview .chart').first();
    const pvEl = '#preview .chart > div';   // $eval => first match, same chart
    const pvV = () => page.$eval(pvEl, (e) => e.__chart.getData()[0].v);
    const pvGhosts = () => pvChart.locator('svg [data-ghost]').count();
    await pvChart.locator('svg').scrollIntoViewIfNeeded();
    await settled();
    const pvSvg = await pvChart.locator('svg').boundingBox();
    const pvKnob0 = await pvChart.locator('svg circle').first().boundingBox();
    const pvCy = pvKnob0.y + pvKnob0.height / 2;
    const pvHoverX = pvSvg.x + pvSvg.width * 0.7;   // well right of the seeded knob

    // HOVER — preview only, no button.
    await page.mouse.move(pvHoverX, pvCy);
    await settled();
    const ghostsHover = await pvGhosts();
    check('probe: hover shows a ghost preview node', ghostsHover > 0, `ghosts=${ghostsHover}`);

    // CLICK — settle at the hovered spot.
    await page.mouse.click(pvHoverX, pvCy);
    await settled();
    const vClicked = await pvV();

    // DRAG-RELEASE — grab the knob, drag left, release. THE slider fix.
    const pvKnob1 = await pvChart.locator('svg circle').first().boundingBox();
    const pvFromX = pvKnob1.x + pvKnob1.width / 2;
    const pvToX = pvSvg.x + pvSvg.width * 0.3;
    await page.mouse.move(pvFromX, pvCy);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(pvFromX + (pvToX - pvFromX) * k / 8, pvCy);
    await page.mouse.up();
    await settled();
    const vDragged = await pvV();
    const ghostsDragged = await pvGhosts();
    check('probe: a drag-release commits (was a total no-op before)', vDragged < vClicked - 5,
        `v ${vClicked} -> ${vDragged}`);
    check('probe: no ghost remains after a drag commit', ghostsDragged === 0, `ghosts=${ghostsDragged}`);
});

test('Several charts on one dataset', async ({ page }) => {
    // Every example on /dataset puts two or three charts on one dataset. A
    // real gesture in one chart must redraw the others. The charts of an
    // example are siblings under its `.chart` div.
    { // own scope: the names below are common ones in this file
        await open('/dataset', '#linked .chart svg rect.mark');
        const dsChart = (id, n) => `#${id} .chart > div:nth-child(${n})`;
        const dsData = (id, table) => page.$eval(dsChart(id, 1), (e, t) => {
            const d = e.__chart.getData();
            return t ? d[t] : d;
        }, table);
        const attrs = (sel, name) => page.$$eval(sel, (els, a) => els.map((e) => e.getAttribute(a)), name);
        const sameDataset = (id, n) => page.$eval(`#${id} .chart`, (c, k) =>
            c.children.length === k && [...c.children].every((d) => d.__chart.dataset === c.children[0].__chart.dataset), n);
        const dragFrom = async (x, y, dx, dy, steps = 12) => {
            await page.mouse.move(x, y);
            await page.mouse.down();
            for (let i = 1; i <= steps; i++) { await page.mouse.move(x + dx * i / steps, y + dy * i / steps); await page.waitForTimeout(8); }
            await page.mouse.up();
            await settled();
        };
        const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];
        // A horizontal bar's far end: the end away from zero.
        const barEnd = (b, negative) => [negative ? b.x + 2 : b.x + b.width - 2, b.y + b.height / 2];
        // The box of the bar drawing row `index` in chart n of section id.
        const barOf = (id, n, index) => page.$$eval(`${dsChart(id, n)} svg rect.mark`, (rs, i) => {
            const r = rs.find((e) => e.__data__ && e.__data__.index === i);
            if (!r) return null;
            const b = r.getBoundingClientRect();
            return { x: b.x, y: b.y, width: b.width, height: b.height };
        }, index);

        // #linked: a stacked bar (edge handles) and a waffle (paint) over 4 counts.
        await page.locator(dsChart('linked', 1)).scrollIntoViewIfNeeded();
        check('dataset: both charts in #linked share one dataset', await sameDataset('linked', 2));
        const lk0 = await dsData('linked');
        const edge = page.locator(`${dsChart('linked', 1)} svg circle.mark`).first();
        await dragFrom(...centre(await edge.boundingBox()), 40, 0);
        const lk1 = await dsData('linked');
        check('dataset: dragging the first edge trades Improves for Recovers',
            lk1[0].count > lk0[0].count + 3 && lk1[1].count < lk0[1].count - 3 && lk1[2].count === lk0[2].count && lk1[3].count === lk0[3].count,
            JSON.stringify(lk1.map((d) => Math.round(d.count))));

        // Paint upward from the top filled cell of the Worse block.
        const worse = await page.$$eval(`${dsChart('linked', 2)} svg rect.mark`, (rs) => {
            const filled = rs.filter((r) => r.getAttribute('fill') === '#F2B94B').map((r) => r.getBoundingClientRect());
            const top = filled.sort((a, b) => a.y - b.y)[0];
            return { x: top.x, y: top.y, width: top.width, height: top.height };
        });
        await dragFrom(...centre(worse), 0, -40);
        const lk2 = await dsData('linked');
        check('dataset: painting the waffle raises Worse', lk2[3].count > lk1[3].count + 10, `${lk1[3].count} -> ${lk2[3].count}`);

        // #share-a-column: two swept lines over year, one connected scatter of both.
        await page.locator(dsChart('share-a-column', 1)).scrollIntoViewIfNeeded();
        check('dataset: the three charts in #share-a-column share one dataset', await sameDataset('share-a-column', 3));
        const ec0 = await dsData('share-a-column');
        {
            const sb = await page.locator(`${dsChart('share-a-column', 1)} svg`).boundingBox();
            const m = { top: 10, right: 16, bottom: 26, left: 44 }, ih = 150 - m.top - m.bottom, iw = 440 - m.left - m.right;
            const sy = sb.y + m.top + ih * 0.2;
            await dragFrom(sb.x + m.left + 2, sy, iw - 4, 0, 30);
        }
        const ec1 = await dsData('share-a-column');
        check('dataset: a sweep writes unemployment for every year', ec1.every((d, i) => d.unemployment > 6.5 && d.inflation === ec0[i].inflation),
            JSON.stringify(ec1.map((d) => d.unemployment.toFixed(1))));

        // #tables: a network chart over nodes + links, and bars over nodes.
        await page.locator(dsChart('tables', 1)).scrollIntoViewIfNeeded();
        check('dataset: the network and the bars share one dataset', await sameDataset('tables', 2));
        const links0 = (await dsData('tables', 'links')).length;
        const circles = page.locator(`${dsChart('tables', 1)} svg circle.mark`);
        const [fx, fy] = centre(await circles.nth(3).boundingBox());
        const [tx, ty] = centre(await circles.nth(4).boundingBox());
        await page.keyboard.down('Shift');
        await dragFrom(fx, fy, tx - fx, ty - fy, 16);
        await page.keyboard.up('Shift');
        const links1 = await dsData('tables', 'links');
        check('dataset: shift-drag between two factors adds a link',
            links1.length === links0 + 1 && links1.some((l) => l.source === 'Speculation' && l.target === 'House prices'), JSON.stringify(links1));

        // #view: bars edit, the map only shows.
        await page.locator(dsChart('view', 2)).scrollIntoViewIfNeeded();
        check('dataset: the map and the bars share one dataset', await sameDataset('view', 2));

        // The slider calls ds.set: real keyboard input on a real <input type=range>.
        const slider = page.locator('#set input[type=range]');
        await slider.scrollIntoViewIfNeeded();
        const st0 = await dsData('set');
        await slider.focus();
        for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
        await settled();
        const st1 = await dsData('set');
        check('dataset: the slider writes row 0 through ds.set',
            st1[0].share === st0[0].share + 10, `${st0[0].share} -> ${st1[0].share}`);

        // A drag in a chart moves the slider back.
        {
            const b = await page.locator(`${dsChart('set', 2)} svg rect.mark`).first().boundingBox();
            await dragFrom(b.x + b.width / 2, b.y + Math.min(6, b.height / 2), 0, 30);
        }
        const st2 = await dsData('set');
        const sv = Number(await slider.inputValue());
        check('dataset: a bar drag updates the slider', st2[0].share < st1[0].share && Math.abs(sv - st2[0].share) <= 1,
            `share ${st2[0].share}, slider ${sv}`);

        // #history: click the map to mint a place, drag its bar, undo both.
        await page.locator(dsChart('history', 1)).scrollIntoViewIfNeeded();
        // The third child is the Undo/Redo row.
        check('dataset: the flood map and the bars share one dataset', await page.$eval('#history .chart', (c) =>
            c.children[0].__chart.dataset === c.children[1].__chart.dataset));
        {
            const mb = await page.locator(`${dsChart('history', 1)} svg`).boundingBox();
            await page.mouse.click(mb.x + mb.width * 0.75, mb.y + mb.height * 0.5);
            await settled();
        }
        const hy1 = await dsData('history');
        await page.locator(dsChart('history', 2)).scrollIntoViewIfNeeded();
        await dragFrom(...barEnd(await barOf('history', 2, 2), false), 80, 0);
        const hUndo = page.locator('#history button', { hasText: 'Undo' });
        await hUndo.click();
        await settled();
        check('dataset: Undo first steps back the depth', JSON.stringify(await dsData('history')) === JSON.stringify(hy1));
        await hUndo.click();
        await settled();
        check('dataset: Undo disables at the start of the shared history', await hUndo.isDisabled());

        // #hover: draggable bars and a view-only scatter. Neither sets `effects`.
        await page.locator(dsChart('hover', 2)).scrollIntoViewIfNeeded();
        const hovered = () => page.$eval(dsChart('hover', 1), (e) => e.__chart.getHover());
        const fadedBars = () => page.$$eval(`${dsChart('hover', 1)} svg rect.mark`, (rs) =>
            rs.filter((r) => r.style.opacity !== '' && Number(r.style.opacity) < 1).map((r) => r.__data__.index).sort());
        const fadedDots = () => page.$$eval(`${dsChart('hover', 2)} svg circle.mark`, (cs) =>
            cs.filter((c) => c.style.opacity !== '' && Number(c.style.opacity) < 1).map((c) => c.__data__.index).sort());
        const dot = await page.$$eval(`${dsChart('hover', 2)} svg circle.mark`, (cs) => {
            const b = cs.find((c) => c.__data__ && c.__data__.index === 3).getBoundingClientRect();
            return { x: b.x, y: b.y, width: b.width, height: b.height };
        });
        await page.mouse.move(...centre(dot));
        await settled();
        check('hover link: a view-only dot sets the dataset hover', (await hovered()) === 3, String(await hovered()));
        {
            const sb = await page.locator(`${dsChart('hover', 2)} svg`).boundingBox();
            await page.mouse.move(sb.x + 3, sb.y + 3);
            // A linked hover fades out: wait for it to arrive.
            await page.waitForTimeout(500);
        }
        check('hover link: leaving the row clears it in both charts',
            (await hovered()) === null && (await fadedBars()).length === 0 && (await fadedDots()).length === 0);
    }


    // ==== The UI layer (ui.*): menus, icons and handles over a chart =========
});

test('Reading the chart, without the ui namespace', async ({ page }) => {
    await open('/editing/external-controls', '#reading .chart svg');
    await page.locator('#reading .chart').scrollIntoViewIfNeeded();
    const labelAt = () => page.$$eval('#reading .chart > div > div', (ls) => ls.filter((l) => !l.classList.contains('elicit-ui')).map((l) => { const r = l.getBoundingClientRect(); return { x: r.x + r.width / 2, text: l.textContent }; }));
    const l0 = await labelAt();
    check('reading: a label per dot, from scene()', l0.length === 2, JSON.stringify(l0));
    const dot = await at('reading', { mark: 'dot', index: 0 });
    await drag(dot, { x: dot.x + 60, y: dot.y + 20 });
    const l1 = await labelAt();
    check('reading: the label follows its dot on render', l1[0].x > l0[0].x + 40 && l1[0].text !== l0[0].text, `${JSON.stringify(l0[0])} -> ${JSON.stringify(l1[0])}`);

    // A right-press is the menu's: dragging with it held moves no note.
    {
        await open('/marks/network/ui', '#board .chart svg');
        await page.locator('#board .chart').scrollIntoViewIfNeeded();
        const note = await at('board', { mark: 'note/body', index: 1 });
        const stepsBefore = JSON.stringify((await data('board')).steps);
        await page.mouse.move(note.x, note.y);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(note.x + 50, note.y + 30, { steps: 4 });
        await page.mouse.up({ button: 'right' });
        await page.keyboard.press('Escape');
        await settled();
        check('network ui: a right-press drag moves no note', JSON.stringify((await data('board')).steps) === stepsBefore);
        // Typing into a note writes its label and leaves its category alone.
        const kindBefore = (await data('board')).steps[1].kind;
        await page.mouse.dblclick(note.x, note.y);
        await settled();
        await page.keyboard.type(' again');
        await page.keyboard.press('Meta+Enter');
        await page.keyboard.press('Control+Enter');
        await settled();
        const typed = (await data('board')).steps[1];
        check('network ui: typing in a note writes its label only', /again/.test(typed.label) && typed.kind === kindBefore, JSON.stringify(typed));
    }


    // ==== Maps: every geo gesture (/marks/geo) ================================
    // Lon/lat come back through the projection. A mercator map is linear in
    // longitude, so two seeded pins give the pixels per degree.
    {
    await open('/marks/geo/points', '#points .chart svg');
    // The nth chart of a section, its rows, and where its pieces sit on the page.
    const chartIn = (id, n = 0) => page.locator(`#${id} .chart > div`).nth(n);
    const rows = (id, n = 0) => chartIn(id, n).evaluate((e) => e.__chart.getData());
    const pieces = (id, type, n = 0) => chartIn(id, n).evaluate((e, type) => {
        const c = e.__chart;
        return c.scene().filter((s) => s.type === type && s.index != null && s.center).map((s) => {
            const p = c.toClient(s.center);
            const b = s.box ? [c.toClient({ x: s.box.x, y: s.box.y }), c.toClient({ x: s.box.x + s.box.width, y: s.box.y + s.box.height })] : null;
            return { index: s.index, channel: s.channel, x: p.x, y: p.y, box: b && { x0: b[0].x, y0: b[0].y, x1: b[1].x, y1: b[1].y } };
        });
    }, type);
    const pull = async (from, to) => {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
        await page.mouse.move(to.x, to.y, { steps: 4 });
        await page.mouse.up();
        await settled();
    };
    const close = (a, b, tol) => Math.abs(a - b) <= tol;

    // -- Pins: drag one.
    await chartIn('points').scrollIntoViewIfNeeded();
    const pins0 = await rows('points');
    const dots0 = await pieces('points', 'circle');
    // Pixels per degree of longitude.
    const k = (dots0[1].x - dots0[0].x) / (pins0[1].lon - pins0[0].lon);
    await pull(dots0[0], { x: dots0[0].x + 40, y: dots0[0].y + 25 });
    const pins1 = await rows('points');
    check('geo: dragging a pin moves its lon by the pixels dragged',
        pins1.length === 2 && close(pins1[0].lon, pins0[0].lon + 40 / k, 2 / k), `${pins0[0].lon} -> ${pins1[0].lon}`);

    // -- Zoom and pan on the tile map: the view edits write the lon and lat domains.
    await open('/marks/geo', '#zoom-pan .chart svg');
    // Each example mounts its buttons beside the chart, so find the chart by its own box.
    const zoomChart = (n) => page.locator('#zoom-pan .chart').nth(n).locator('> div').first();
    const zoomPins = (n) => zoomChart(n).evaluate((e) => {
        const c = e.__chart;
        return c.scene().filter((s) => s.type === 'circle' && s.index != null && s.center).map((s) => c.toClient(s.center));
    });
    {
        const [n, name] = [0, 'tiles'];
        await zoomChart(n).scrollIntoViewIfNeeded();
        const z0 = await zoomPins(n);
        const tileZ = () => zoomChart(n).evaluate((e) => {
            const href = [...e.querySelectorAll('image')].map((i) => i.getAttribute('href') || '').find((h) => /\/\d+\/\d+\/\d+\.png/.test(h));
            return href ? Number(href.match(/\/(\d+)\/\d+\/\d+\.png/)[1]) : null;
        });
        const tz0 = await tileZ();
        await page.mouse.move(z0[0].x, z0[0].y);
        await page.mouse.wheel(0, -380);
        await page.waitForTimeout(450);
        const z1 = await zoomPins(n);
        const grew = (z1[1].x - z1[0].x) / (z0[1].x - z0[0].x);
        check(`geo ${name}: the wheel zooms about the pin under the pointer`, grew > 1.5
            && close(z1[0].x, z0[0].x, 1.5) && close(z1[0].y, z0[0].y, 1.5), `${grew.toFixed(2)}x, pin ${z0[0].x},${z0[0].y} -> ${z1[0].x},${z1[0].y}`);
        if (tz0 != null) {
            const tz1 = await tileZ();
            check('geo tiles: the tiles load at the zoom level on show', tz1 > tz0, `z${tz0} -> z${tz1}`);
        }
        // Drag open map: every pin follows the pointer.
        const frame = await zoomChart(n).boundingBox();
        const open0 = { x: frame.x + 30, y: frame.y + 30 };
        await pull(open0, { x: open0.x + 50, y: open0.y + 20 });
        const z2 = await zoomPins(n);
        check(`geo ${name}: a drag on open map pans with the pointer`, close(z2[0].x - z1[0].x, 50, 2) && close(z2[0].y - z1[0].y, 20, 2),
            `${(z2[0].x - z1[0].x).toFixed(1)}, ${(z2[0].y - z1[0].y).toFixed(1)}`);
    }

    await open('/marks/geo/shapes', '#regions .chart svg');
    // -- Closed regions: a row per vertex, on a map and on plain axes.
    // The inside drags the whole region, a handle drags one vertex.
    const centre = (hs) => ({ x: hs.reduce((t, h) => t + h.x, 0) / hs.length, y: hs.reduce((t, h) => t + h.y, 0) / hs.length });
    const regionChecks = async (label, id, [u, v]) => {
        await chartIn(id).scrollIntoViewIfNeeded();
        await settled();
        const filled = await chartIn(id).evaluate((e) => {
            const p = [...e.querySelectorAll('path.mark-line')].find((n) => /Z$/.test(n.getAttribute('d') || ''));
            return p ? Number(getComputedStyle(p).fillOpacity) : null;
        });
        check(`${label}: a closed path is drawn closed, with a tinted fill`, filled != null && filled > 0 && filled < 1, String(filled));
        // Reshape it first by one vertex, so the whole region moves from a new shape.
        const grips = await pieces(id, 'circle');
        const first = grips.find((h) => h.index === 0);
        await pull(first, { x: first.x - 14, y: first.y - 10 });
        const reshaped = await rows(id);
        const mid = centre(await pieces(id, 'circle'));
        await pull(mid, { x: mid.x + 36, y: mid.y + 18 });
        const moved = await rows(id);
        const du = moved[0][u] - reshaped[0][u], dv = moved[0][v] - reshaped[0][v];
        check(`${label}: dragging the inside moves every vertex together`,
            moved.length === reshaped.length && du > 0 && dv < 0
            && moved.every((d, i) => close(d[u] - reshaped[i][u], du, Math.abs(du) * 0.02) && close(d[v] - reshaped[i][v], dv, Math.abs(dv) * 0.02)),
            `${du}, ${dv}`);
    };
    await regionChecks('geo region', 'regions', ['lon', 'lat']);
    await open('/marks/line', '#closed .chart svg');
    await regionChecks('polygon', 'closed', ['x', 'y']);
    }
});

test('brushSelect and duplicate (/editing/selection, /editing/existence)', async ({ page }) => {
    // 1. Brush-select a cluster of points on /editing/selection#brush, move all
    //    selected points together, and recategorise them via the legend swatch.
    await open('/editing/selection', '#brush .chart svg circle.mark');
    const firstSvg = page.locator('#brush .chart svg').first();
    await firstSvg.scrollIntoViewIfNeeded();
    await settled();
    const before = await rowsOf('brush');
    const c0 = await centreOf(firstSvg.locator('circle.mark').nth(0));
    const c1 = await centreOf(firstSvg.locator('circle.mark').nth(1));
    const c2 = await centreOf(firstSvg.locator('circle.mark').nth(2));
    const x0 = Math.min(c0.x, c1.x, c2.x) - 18;
    const y0 = Math.min(c0.y, c1.y, c2.y) - 18;
    const x1 = Math.max(c0.x, c1.x, c2.x) + 18;
    const y1 = Math.max(c0.y, c1.y, c2.y) + 18;
    // Drag a marquee over the left cluster (points 0, 1, 2).
    await dragPath({ x: x0, y: y0 }, { x: x1, y: y1 });
    const selOutlines = await firstSvg.locator('.effects-layer .effect').count();
    check('brushSelect: marquee highlights the 3 brushed points', selOutlines >= 3, `${selOutlines} overlays`);
    // Drag point 0 right by +40px.
    const p0 = await centreOf(firstSvg.locator('circle.mark').first());
    await dragPath(p0, { x: p0.x + 40, y: p0.y });
    const after = await rowsOf('brush');
    const dx0 = after[0].x - before[0].x;
    const movedGroup = dx0 > 5 && [0, 1, 2].every((i) => Math.abs((after[i].x - before[i].x) - dx0) < 2);
    const untouchedRest = [3, 4].every((i) => Math.abs(after[i].x - before[i].x) < 0.5);
    check('brushSelect: dragging one selected point moves all 3 selected points together',
        movedGroup && untouchedRest, JSON.stringify(after.map((d) => d.x)));
    // Click legend swatch B to recategorise the 3 brushed points together.
    const swatchB = firstSvg.locator('rect.mark').nth(1);
    const swB = await centreOf(swatchB);
    await page.mouse.click(swB.x, swB.y);
    await settled();
    const recoloured = await rowsOf('brush');
    check('brushSelect: clicking a legend swatch recategorises all selected points',
        [0, 1, 2].every((i) => recoloured[i].group === 'B'),
        JSON.stringify(recoloured.map((d) => d.group)));

    // 2. Alt+drag a point on /editing/existence#duplicate to clone it with its data.
    await open('/editing/existence', '#duplicate .chart svg circle.mark');
    const dupBefore = await rowsOf('duplicate');
    const target = await centreOf(page.locator('#duplicate .chart svg circle.mark').first());
    await page.keyboard.down('Alt');
    await dragPath(target, { x: target.x + 80, y: target.y });
    await page.keyboard.up('Alt');
    await settled();
    const dupAfter = await rowsOf('duplicate');
    check('duplicate: Alt+drag creates a new row with the source data and leaves original untouched',
        dupAfter.length === dupBefore.length + 1
        && Math.abs(dupAfter[0].x - dupBefore[0].x) < 0.5
        && dupAfter[dupAfter.length - 1].group === dupBefore[0].group
        && dupAfter[dupAfter.length - 1].x > dupBefore[0].x + 10,
        `${dupBefore.length} -> ${dupAfter.length}, orig=${dupAfter[0]?.x}, copy=${dupAfter[dupAfter.length - 1]?.x}`);
});

test('Cursors show what a press does (/editing/existence)', async ({ page }) => {
    // The cursor is CSS and a modifier key is a window event: jsdom sees neither
    // the computed cursor nor a real Alt press over a hovered mark.
    await open('/editing/existence', '#duplicate .chart svg circle.mark');
    const planeCursor = await page.$eval('#create .chart svg rect.plane', (el) => getComputedStyle(el).cursor);
    check('cursor: empty space under create() shows crosshair', planeCursor === 'crosshair', planeCursor);
    const dot = page.locator('#duplicate .chart svg circle.mark').first();
    const cursorOfDot = () => dot.evaluate((el) => getComputedStyle(el).cursor);
    const c = await centreOf(dot);
    await page.mouse.move(c.x, c.y);
    await settled();
    const rest = await cursorOfDot();
    await page.keyboard.down('Alt');
    await settled();
    const held = await cursorOfDot();
    await page.keyboard.up('Alt');
    await settled();
    const released = await cursorOfDot();
    check('cursor: a dot with move() and duplicate() shows move, copy with Alt held, move again',
        rest === 'move' && held === 'copy' && released === 'move', `${rest} -> ${held} -> ${released}`);
});

async function dragMood(page, demo) {
    const head = demo.locator('circle[data-hit]').first();
    await head.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await head.boundingBox();
    const cx = x + width / 2, cy = y + height / 2;
    const eye = demo.locator('ellipse.mark').first();
    const radius = () => eye.evaluate(el => el.rx.baseVal.value);
    const mouth = () => demo.locator('path.mark-line').first().evaluate(path => {
        const d = path.getAttribute('d').split(' ');
        return Number(d[5]) - Number(d[2]);
    });
    const before = await radius();
    check('calm starts with a smile', await mouth() > 0);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 130, cy, { steps: 6 });
    check('moving left turns the smile into a frown', await mouth() < 0);
    await page.mouse.move(cx - 130, cy - 110, { steps: 6 });
    await page.mouse.up();
    await settled();
    check('moving up widens the eyes', await radius() > before && await mouth() < 0);
    return mouth;
}

test('host actions (/agents/co-authoring/actions)', async ({ page }) => {
    await open('/agents/co-authoring/actions', '#actions svg circle[data-hit]');
    const faces = page.locator('#actions circle[data-hit]');
    const remove = page.getByRole('button', { name: 'Remove face', exact: true });
    check('remove needs a selection', await remove.isDisabled());
    await page.getByRole('button', { name: 'Add face', exact: true }).click();
    check('add selects the new face', await faces.count() === 2 && await remove.isEnabled());
    await remove.click();
    check('remove deletes the selected face', await faces.count() === 1);
    await dragMood(page, page.locator('#actions'));
});

test('bound rows (/agents/co-authoring/json-render)', async ({ page }) => {
    await open('/agents/co-authoring/json-render', '#json-render svg');
    const demo = page.locator('#json-render');
    const mouth = await dragMood(page, demo);
    check('the store receives negative valence', (await demo.locator('output').innerText()).includes('"valence":-'));
    await demo.getByRole('button', { name: 'Set Excited from the store' }).click();
    await settled();
    check('the store restores a smile', await mouth() > 0);
});

test('A2UI model and action context (/agents/co-authoring/a2ui)', async ({ page }) => {
    await open('/agents/co-authoring/a2ui', '#a2ui svg');
    const demo = page.locator('#a2ui');
    const answer = demo.locator('output').first();
    const event = demo.locator('output').last();
    const mouth = await dragMood(page, demo);
    await event.filter({ hasText: /changed.*"valence":-/ }).waitFor({ timeout: 3000 });
    const previous = await event.innerText();
    await demo.getByRole('button', { name: 'Set Excited from the model' }).click();
    await settled();
    check('the model restores a smile without sending an event', await mouth() > 0 &&
        (await answer.innerText()).includes('"valence":0.7') && await event.innerText() === previous);
    await demo.getByRole('button', { name: 'Submit', exact: true }).click();
    await event.filter({ hasText: /submitted.*"valence":0.7/ }).waitFor({ timeout: 3000 });
});

test('OpenUI rows and submission (/agents/co-authoring/openui)', async ({ page }) => {
    await open('/agents/co-authoring/openui', '#openui svg');
    const demo = page.locator('#openui');
    const mouth = await dragMood(page, demo);
    const answer = demo.locator('output').first();
    const saved = demo.locator('output').last();
    check('the OpenUI variable receives negative valence', (await answer.innerText()).includes('"valence":-'));
    await demo.getByRole('button', { name: 'Submit', exact: true }).click();
    await saved.filter({ hasText: /"valence":-/ }).waitFor({ timeout: 3000 });
    const previous = await saved.innerText();
    await demo.getByRole('button', { name: 'Restore Excited' }).click();
    await settled();
    check('restoring the variable moves the face and keeps the submitted rows', await mouth() > 0 && await saved.innerText() === previous);
});

test('AG-UI and AI SDK stream budget operations (/agents/co-authoring/ag-ui)', async ({ page }) => {
    await open('/agents/co-authoring/ag-ui', '#budget svg');
    const demo = page.locator('#budget');
    const click = name => demo.getByRole('button', { name, exact: true }).click();
    const answer = demo.locator('output');
    for (const protocol of ['AG-UI', 'AI SDK']) {
        await click(protocol);
        await click('Ask the agent');
        await answer.filter({ hasText: 'Savings 30' }).waitFor({ timeout: 6000 });
        check(protocol + ' applies one proposal', (await answer.innerText()).includes('Revision 1'));
        await click('Submit budget');
        await demo.getByText('The agent received your budget.').waitFor({ timeout: 6000 });
        check(protocol + ' does not echo the agent edit', await demo.locator('pre').count() === 2);
        const messages = await demo.locator('pre').allTextContents();
        const { message } = JSON.parse(messages[0]);
        check(protocol + ' submits the revised rows', message.kind === 'submit' && message.rev === 1 && message.data[3].share === 30);
    }
});

test('AG-UI preserves a drag during a proposal (/agents/co-authoring/ag-ui)', async ({ page }) => {
    await open('/agents/co-authoring/ag-ui', '#budget svg');
    const demo = page.locator('#budget');
    const bar = demo.locator('svg rect.mark').first();
    await bar.scrollIntoViewIfNeeded();
    // Hold the first simulated response until the drag has committed.
    await page.evaluate(() => {
        const schedule = window.setTimeout;
        window.setTimeout = (fn, ms, ...args) => {
            if (ms !== 800) return schedule(fn, ms, ...args);
            window.setTimeout = schedule;
            window.releaseProposal = fn;
            return 0;
        };
    });
    await demo.getByRole('button', { name: 'Ask the agent' }).click();
    await page.waitForFunction(() => !!window.releaseProposal);
    const box = await bar.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 23, { steps: 5 });
    await page.mouse.up();
    const answer = demo.locator('output');
    const rent = Number(/Rent (\d+)/.exec(await answer.innerText())[1]);
    check('the drag reduces rent', rent < 35);
    await page.evaluate(() => window.releaseProposal());
    await answer.filter({ hasText: 'Savings ' + (65 - rent) }).waitFor({ timeout: 6000 });
    const messages = (await demo.locator('pre').allTextContents()).map(text => JSON.parse(text));
    check('only the fresh reply advances the revision', (await answer.innerText()).includes('Revision ' + (messages[0].message.rev + 1)));
    check('the agent sees the person edit', messages.length === 2 && messages[0].message.data[0].share === rent);
});
