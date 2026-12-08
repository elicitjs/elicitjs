// Edits and the chart API: gestures, locks, keyboard, undo, external controls, probe, selection, shared datasets.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, centreOf, rowsOf, frameOf, dragPath, data, at, buttons, near, drag } from './kit.mjs';

test('slide() — linear-along-axis magnitude (/editing/gestures)', async ({ page }) => {
    // slide({ axis:'x', increase:'left' }) on the size channel: dragging LEFT
    // (toward smaller x) grows the value, unlike resize()'s radial distance.
    // The face's eye interaction, generalized onto a plain circle.
    await open('/editing/gestures', '#slide .chart svg circle.mark');
    const slideData = () => page.$eval('#slide .chart > div', (el) => el.__chart.getData());
    const slBefore = await slideData();
    const slc = await centreOf(page.locator('#slide .chart svg circle.mark').first());
    await mouseDrag(slc.x, slc.y, slc.x - 60, slc.y);
    const slAfter = await slideData();
    check('slide: dragging LEFT raises the value (increase:"left")',
        slAfter[0].mag > slBefore[0].mag + 1, `mag ${slBefore[0].mag} -> ${slAfter[0].mag}`);
    // And the opposite direction lowers it — the mapping is signed, not radial.
    const slc2 = await centreOf(page.locator('#slide .chart svg circle.mark').first());
    await mouseDrag(slc2.x, slc2.y, slc2.x + 90, slc2.y);
    const slAfter2 = await slideData();
    check('slide: dragging RIGHT lowers the value',
        slAfter2[0].mag < slAfter[0].mag - 1, `mag ${slAfter[0].mag} -> ${slAfter2[0].mag}`);
});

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
    const lockedPE = await page.$$eval('#seed .chart svg circle',
        (cs) => cs.slice(0, 5).every((c) => (c.style.pointerEvents || c.getAttribute('pointer-events')) === 'none'));
    check('lock: seeded marks are pointer-transparent', lockedPE);

    await page.mouse.click(at(8, 8).x, at(8, 8).y);       // plane click -> create
    await settled();
    let rows = await rowsOf('seed');
    check('lock: a click still creates a free row', rows.length === 6, `${rows.length} rows`);
    check('lock: the created row takes the schema default', rows[5].source === 'yours');

    await dragPath(at(rows[5].x, rows[5].y), at(3, 8));    // your point moves
    rows = await rowsOf('seed');
    check('lock: a free row drags', Math.abs(rows[5].x - 3) < 0.5 && Math.abs(rows[5].y - 8) < 0.5);

    await dragPath(at(seed[0].x, seed[0].y), at(9, 1));    // a locked point does not
    rows = await rowsOf('seed');
    check('lock: a drag on a locked row leaves it unchanged',
        JSON.stringify(rows.slice(0, 5)) === JSON.stringify(seed), JSON.stringify(rows.slice(0, 5)));

    // You-draw-it: draw the free years, then sweep back over the locked record.
    const ny = await frameOf('you-draw-it', {
        m: { top: 20, right: 24, bottom: 32, left: 56 }, w: 560, h: 340, xd: [1968, 2016], yd: [0, 60000]
    });
    const record = await rowsOf('you-draw-it');
    check('lock: the record seeds 1968-1990', record.length === 23 && record[22].year === 1990);

    await dragPath(ny(1991, 20000), ny(2016, 20000), 40);
    let drawn = await rowsOf('you-draw-it');
    const mine = drawn.filter((d) => d.year > 1990);
    check('lock: a drag beside a locked line DRAWS (it never grabs it)', mine.length >= 20, `${mine.length} drawn`);
    check('lock: the drawn years took the swept value',
        mine.every((d) => Math.abs(d.deaths - 20000) < 3000));
    check('lock: the record survived the draw',
        JSON.stringify(drawn.slice(0, 23)) === JSON.stringify(record));

    // A stroke back across the record: the locked rows repair, the free rows
    // the SAME stroke crossed still take the paint (a lock repairs, not rejects).
    await dragPath(ny(2010, 55000), ny(1970, 55000), 40);
    drawn = await rowsOf('you-draw-it');
    check('lock: sweeping back over the record leaves it intact',
        JSON.stringify(drawn.slice(0, 23)) === JSON.stringify(record));
    const repainted = drawn.filter((d) => d.year >= 1991 && d.year <= 2010);
    check('lock: the free years in that same stroke were repainted',
        repainted.length > 0 && repainted.every((d) => Math.abs(d.deaths - 55000) < 3000));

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
    // Both are gesture-shaped and only prove out under real input: the nudge has
    // to step from where the datum's VALUE is (a bar's node centre is halfway up
    // the bar, so anchoring there teleports it), and undo has to treat a whole
    // drag as one entry however many commits it made along the way.
    await open('/marks/bar', '#editing svg rect.mark');

    // The section holds several examples; drive the first chart.
    const barEl = '#editing .chart > div';
    const barRows = () => page.$eval(barEl, (e) => e.__chart.getData());
    const barY = async (i) => (await barRows())[i].y;
    const history = () => page.$eval(barEl, (e) => ({ undo: e.__chart.canUndo(), redo: e.__chart.canRedo() }));

    const bar0 = page.locator('#editing svg rect.mark').first();
    await bar0.scrollIntoViewIfNeeded();
    check('keyboard: an editable mark is focusable',
        (await bar0.getAttribute('tabindex')) === '0');
    check('keyboard: history starts empty', (await history()).undo === false);

    const y0 = await barY(0);
    await bar0.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await settled();
    const y1 = await barY(0);
    // Domain [0,100], so a 1% step is one unit per press — and it goes UP.
    check('keyboard: ArrowUp steps the value up from its current value',
        Math.abs(y1 - (y0 + 3)) < 0.01, `${y0} -> ${y1}`);

    await page.keyboard.down('Shift');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.up('Shift');
    await settled();
    check('keyboard: Shift takes a coarse step',
        Math.abs((await barY(0)) - (y1 - 10)) < 0.01, `${y1} -> ${await barY(0)}`);

    // Each press is its own undo entry; the others are untouched.
    await page.$eval(barEl, (e) => e.__chart.undo());
    check('undo: steps back one keypress', Math.abs((await barY(0)) - y1) < 0.01);
    for (let i = 0; i < 3; i++) await page.$eval(barEl, (e) => e.__chart.undo());
    check('undo: unwinds to the seeded value', Math.abs((await barY(0)) - y0) < 0.01,
        `${await barY(0)} vs ${y0}`);
    check('undo: bottoms out', (await history()).undo === false);
    check('redo: available after undo', (await history()).redo === true);
    await page.$eval(barEl, (e) => e.__chart.redo());
    check('redo: replays the keypress', Math.abs((await barY(0)) - (y0 + 1)) < 0.01);

    // A DRAG is one entry, however many commits it made.
    const dragBox = await bar0.boundingBox();
    const beforeDrag = await barRows();
    await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + 6);
    await page.mouse.down();
    for (let k = 1; k <= 12; k++) await page.mouse.move(dragBox.x + dragBox.width / 2, dragBox.y + 6 + k * 5);
    await page.mouse.up();
    await settled();
    const afterDrag = await barRows();
    check('drag: moved the value', afterDrag[0].y !== beforeDrag[0].y,
        `${beforeDrag[0].y} -> ${afterDrag[0].y}`);
    await page.$eval(barEl, (e) => e.__chart.undo());
    const undone = await barRows();
    check('undo: a whole drag is ONE entry (not one per pointermove)',
        Math.abs(undone[0].y - beforeDrag[0].y) < 0.01,
        `${afterDrag[0].y} -> ${undone[0].y}, expected ${beforeDrag[0].y}`);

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
    check('brushSpan: custom edgeInset makes it an edge grab (start untouched)',
        Math.abs(sAfter[0].start - sBefore[0].start) < 0.01,
        `start ${sBefore[0].start} -> ${sAfter[0].start}`);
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

    // Keyboard on a point: x AND y take arrows, because both carry a drag.
    // `#keyboard` lives on /editing/gestures, not on the history route the
    // undo/redo block above left us on — navigate before reaching for it.
    await open('/editing/gestures', '#keyboard svg circle');
    const kbDot = page.locator('#keyboard svg circle').first();
    await kbDot.scrollIntoViewIfNeeded();
    await kbDot.focus();
    const kbFocused = await page.evaluate(() => document.activeElement?.tagName);
    check('keyboard: a point mark takes focus', kbFocused === 'circle', `activeElement=${kbFocused}`);
    const kbRows = () => page.$eval('#keyboard .chart > div', (e) => e.__chart.getData());
    const kb0 = (await kbRows())[0].value;
    await page.keyboard.press('ArrowUp');
    await settled();
    const kb1 = (await kbRows())[0].value;
    check('keyboard: ArrowUp steps y by 1% of the domain',
        Math.abs(kb1 - (kb0 + 1)) < 0.01, `${kb0} -> ${kb1}`);
    const kbx0 = (await kbRows())[0].effort;
    await page.keyboard.press('ArrowRight');
    await settled();
    const kbx1 = (await kbRows())[0].effort;
    check('keyboard: ArrowRight steps x too (both axes carry a drag)',
        Math.abs(kbx1 - (kbx0 + 1)) < 0.01, `${kbx0} -> ${kbx1}`);
});

test('External controls: drive an edit from outside the chart', async ({ page }) => {
    // The whole point is reaching the edit pipeline WITHOUT a pointer event, so
    // these call the public control API directly (a slider/picker/icon is just a
    // handler that does the same). The proof is that everything the pointer path
    // gives — the scale round-trip, constraints, undo — still holds.
    await open('/editing/external-controls', '#scatter .chart svg circle');

    const scEl = '#scatter .chart > div';
    const scData = () => page.$eval(scEl, (e) => e.__chart.getData());

    // accepts() surfaces what the channel allows, from its scale.
    const cats = await page.$eval(scEl, (e) => e.__chart.control('category', 0).accepts().values);
    check('external: accepts() lists the categorical domain',
        JSON.stringify(cats) === JSON.stringify(['A', 'B', 'C']), JSON.stringify(cats));

    // A value write (the picker's commit path).
    await page.$eval(scEl, (e) => e.__chart.control('category', 0).set('C'));
    check('external: set() writes a category value', (await scData())[0].group === 'C');

    // Forward-encode a 2-D data value to a drag; the clamp on y must still gate it.
    await page.$eval(scEl, (e) => e.__chart.control('move', 0).set({ x: 3, y: 999 }));
    let sd = await scData();
    check('external: set({x,y}) forward-encodes through the scale',
        Math.abs(sd[0].x - 3) < 0.8, `x=${sd[0].x}`);
    check('external: a dataset constraint gates the external edit too',
        sd[0].y === 80, `y=${sd[0].y} (clamp max 80)`);

    // Undo reverts the external edit and flips redo — it is an ordinary commit.
    const canBefore = await page.$eval(scEl, (e) => ({ u: e.__chart.canUndo(), r: e.__chart.canRedo() }));
    await page.$eval(scEl, (e) => e.__chart.undo());
    sd = await scData();
    check('external: undo reverts the external edit', sd[0].y !== 80, `y=${sd[0].y}`);
    const canAfter = await page.$eval(scEl, (e) => ({ u: e.__chart.canUndo(), r: e.__chart.canRedo() }));
    check('external: undo flips canRedo', canBefore.r === false && canAfter.r === true);

    // A live drag (begin … set … set … end) collapses into ONE undo entry.
    const pre = (await scData())[0];
    await page.$eval(scEl, (e) => {
        const h = e.__chart.control('move', 0);
        h.begin(); h.set({ x: 10, y: 10 }); h.set({ x: 22, y: 15 }); h.end();
    });
    const mid = (await scData())[0];
    check('external: a live drag moves the point', Math.abs(mid.x - 22) < 0.8, `x=${mid.x}`);
    await page.$eval(scEl, (e) => e.__chart.undo());
    const post = (await scData())[0];
    check('external: one undo restores the whole live drag',
        Math.abs(post.x - pre.x) < 0.8 && Math.abs(post.y - pre.y) < 0.8,
        `(${post.x},${post.y}) vs (${pre.x},${pre.y})`);

    // Pick vs cycle on ONE field: set() jumps to a value, fire() steps a click edit.
    await open('/editing/external-controls', '#pick .chart svg circle');
    const pkEl = '#pick .chart > div';
    const pkKind = () => page.$eval(pkEl, (e) => e.__chart.getData()[0].kind);
    await page.$eval(pkEl, (e) => e.__chart.control('pick', 0).set('high'));
    check('external: set() jumps straight to a category', (await pkKind()) === 'high', await pkKind());
    await page.$eval(pkEl, (e) => e.__chart.control('step', 0).fire());
    check('external: fire() steps a click edit (cycle wraps high -> low)',
        (await pkKind()) === 'low', await pkKind());
    await page.$eval(pkEl, (e) => e.__chart.control('step', 0).fire());
    check('external: fire() advances again (low -> med)', (await pkKind()) === 'med', await pkKind());

    // Rotate by a DATA angle: forward-encode degrees -> pointer -> the rotate edit.
    await open('/editing/external-controls', '#rotate .chart svg');
    const rotEl = '#rotate .chart > div';
    await page.$eval(rotEl, (e) => e.__chart.control('spin', 0).set(90));
    const theta = (await page.$eval(rotEl, (e) => e.__chart.getData()))[0].theta;
    check('external: rotate driven by an angle value lands on it',
        Math.abs(theta - 90) < 1.5, `theta=${theta}`);

    // A sweep edit driven by a ROW: the control names the row, so the sweep's
    // target search is skipped and year i is written, through the real <input>.
    await open('/editing/external-controls', '#plane .chart svg path');
    const plEl = '#plane .chart > div';
    const plData = () => page.$eval(plEl, (e) => e.__chart.getData());
    const plBefore = await plData();
    await page.fill('#plane input[type=number] >> nth=3', '82');
    await page.press('#plane input[type=number] >> nth=3', 'Enter');
    await page.locator('#plane input[type=number] >> nth=0').focus();
    let pl = await plData();
    check('external: an input drives a sweep edit on its own row',
        Math.abs(pl[3].v - 82) < 0.5 && pl.every((d, i) => i === 3 || d.v === plBefore[i].v),
        JSON.stringify(pl.map((d) => Math.round(d.v))));
    await page.$eval(plEl, (e) => e.__chart.undo());
    pl = await plData();
    check('external: one undo reverts the controlled sweep write', pl[3].v === plBefore[3].v, `v=${pl[3].v}`);

    // Face params: accepts() reports the schema range; set() writes the field.
    await open('/editing/external-controls', '#face .chart svg');
    const faceEl = '#face .chart > div';
    const faceDomain = await page.$eval(faceEl, (e) => e.__chart.control('smile').accepts().domain);
    check('external: accepts() reports a continuous range',
        JSON.stringify(faceDomain) === JSON.stringify([0, 1]), JSON.stringify(faceDomain));
    const faceBefore = await page.$eval(faceEl, (e) => e.__chart.getData());
    await page.$eval(faceEl, (e) => e.__chart.control('eyes').set(0.9));
    const faceAfter = await page.$eval(faceEl, (e) => e.__chart.getData());
    check('external: a slider set() writes its facial field',
        Math.abs(faceAfter[0].eyes - 0.9) < 1e-9, `eyes=${faceAfter[0].eyes}`);
    // The regression: three set()s on one feature must stay INDEPENDENT — driving
    // one must not move the others (editName addresses just the named edit).
    check('external: driving one face slider leaves the others untouched',
        faceAfter[0].smile === faceBefore[0].smile && faceAfter[0].brow === faceBefore[0].brow,
        `smile ${faceBefore[0].smile}->${faceAfter[0].smile}, brow ${faceBefore[0].brow}->${faceAfter[0].brow}`);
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

    const vBefore = await pvV();
    // HOVER — preview only, no button.
    await page.mouse.move(pvHoverX, pvCy);
    await settled();
    const vHover = await pvV();
    const ghostsHover = await pvGhosts();
    check('probe: hover does NOT commit (getData unchanged)', vHover === vBefore, `v ${vBefore} -> ${vHover}`);
    check('probe: hover shows a ghost preview node', ghostsHover > 0, `ghosts=${ghostsHover}`);

    // CLICK — settle at the hovered spot.
    await page.mouse.click(pvHoverX, pvCy);
    await settled();
    const vClicked = await pvV();
    const ghostsClicked = await pvGhosts();
    check('probe: click commits the previewed value', vClicked > vBefore + 10, `v ${vBefore} -> ${vClicked}`);
    check('probe: no ghost remains after a click commit', ghostsClicked === 0, `ghosts=${ghostsClicked}`);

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

    // The whole drag collapses to ONE undo entry (a lazy per-gesture transaction).
    await page.$eval(pvEl, (e) => e.__chart.undo());
    await settled();
    const vUndone = await pvV();
    check('probe: one undo restores the pre-drag value', Math.abs(vUndone - vClicked) < 1.5,
        `after undo v=${vUndone} vs ${vClicked}`);
});

test('Selection: external API (item + category)', async ({ page }) => {
    // el.select(index) picks a SPECIFIC item; el.selectWhere(field, value) picks
    // a CATEGORY (first match). Both go through the same commit a click does.
    await open('/editing/external-controls', '#selection .chart svg');
    const xsel = '#selection .chart > div';
    await page.locator('#selection .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const xIndex = () => page.$eval(xsel, (el) => el.__chart.getSelection());
    const xData = () => page.$eval(xsel, (el) => el.__chart.getData());

    const s1 = await page.$eval(xsel, (el) => el.__chart.select(2));
    check('el.select: selects a specific item by index', s1 === true && (await xIndex()) === 2, `sel=${await xIndex()}`);

    await page.$eval(xsel, (el) => el.__chart.selectWhere('group', 'South'));
    check('el.selectWhere: selects the first row of a category (index 1)',
        (await xIndex()) === 1, `sel=${await xIndex()}`);

    await page.$eval(xsel, (el) => el.__chart.clearSelection());
    check('el.clearSelection: deselects', (await xIndex()) === null, `sel=${await xIndex()}`);

    check('selection: never writes the dataset (no `selected` column)',
        (await xData()).every((d) => !('selected' in d)), JSON.stringify((await xData())[0]));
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
        const sum = (rows) => rows.reduce((s, d) => s + d.count, 0);
        const cellFills = () => attrs(`${dsChart('linked', 2)} svg rect.mark`, 'fill');
        const lk0 = await dsData('linked');
        const cells0 = await cellFills();
        const edge = page.locator(`${dsChart('linked', 1)} svg circle.mark`).first();
        await dragFrom(...centre(await edge.boundingBox()), 40, 0);
        const lk1 = await dsData('linked');
        const cells1 = await cellFills();
        check('dataset: dragging the first edge trades Improves for Recovers',
            lk1[0].count > lk0[0].count + 3 && lk1[1].count < lk0[1].count - 3 && lk1[2].count === lk0[2].count && lk1[3].count === lk0[3].count,
            JSON.stringify(lk1.map((d) => Math.round(d.count))));
        check('dataset: the edge drag keeps the total at 100', Math.abs(sum(lk1) - 100) < 1e-6, String(sum(lk1)));
        check('dataset: the edge drag repaints the waffle', cells1.some((f, i) => f !== cells0[i]));

        // Paint upward from the top filled cell of the Worse block.
        const worse = await page.$$eval(`${dsChart('linked', 2)} svg rect.mark`, (rs) => {
            const filled = rs.filter((r) => r.getAttribute('fill') === '#F2B94B').map((r) => r.getBoundingClientRect());
            const top = filled.sort((a, b) => a.y - b.y)[0];
            return { x: top.x, y: top.y, width: top.width, height: top.height };
        });
        const widths1 = await attrs(`${dsChart('linked', 1)} svg rect.mark`, 'width');
        await dragFrom(...centre(worse), 0, -40);
        const lk2 = await dsData('linked');
        const widths2 = await attrs(`${dsChart('linked', 1)} svg rect.mark`, 'width');
        check('dataset: painting the waffle raises Worse', lk2[3].count > lk1[3].count + 10, `${lk1[3].count} -> ${lk2[3].count}`);
        check('dataset: the paint keeps the total at 100 (maintainSum)', Math.abs(sum(lk2) - 100) < 1e-6, JSON.stringify(lk2.map((d) => d.count)));
        check('dataset: the paint resizes the stacked bar', widths2.some((w, i) => w !== widths1[i]), `${widths1} -> ${widths2}`);
        await page.$eval(dsChart('linked', 2), (e) => e.__chart.undo());
        check('dataset: undo from the waffle chart steps back its paint', JSON.stringify(await dsData('linked')) === JSON.stringify(lk1));

        // #share-a-column: two swept lines over year, one connected scatter of both.
        await page.locator(dsChart('share-a-column', 1)).scrollIntoViewIfNeeded();
        check('dataset: the three charts in #share-a-column share one dataset', await sameDataset('share-a-column', 3));
        const scatter = (a) => attrs(`${dsChart('share-a-column', 3)} svg circle.mark`, a);
        const ec0 = await dsData('share-a-column');
        const cx0 = await scatter('cx'), cy0 = await scatter('cy');
        {
            const sb = await page.locator(`${dsChart('share-a-column', 1)} svg`).boundingBox();
            const m = { top: 10, right: 16, bottom: 26, left: 44 }, ih = 150 - m.top - m.bottom, iw = 440 - m.left - m.right;
            const sy = sb.y + m.top + ih * 0.2;
            await dragFrom(sb.x + m.left + 2, sy, iw - 4, 0, 30);
        }
        const ec1 = await dsData('share-a-column');
        const cx1 = await scatter('cx'), cy1 = await scatter('cy');
        check('dataset: a sweep writes unemployment for every year', ec1.every((d, i) => d.unemployment > 6.5 && d.inflation === ec0[i].inflation),
            JSON.stringify(ec1.map((d) => d.unemployment.toFixed(1))));
        check('dataset: the sweep moves every scatter dot sideways only',
            cx1.every((x, i) => x !== cx0[i]) && cy1.every((y, i) => y === cy0[i]), `${cx0} -> ${cx1}`);
        const yearDot = page.locator(`${dsChart('share-a-column', 3)} svg circle.mark`).nth(3);
        await yearDot.scrollIntoViewIfNeeded();
        // `.mark` leaves out the linked-hover outline, which follows the hovered year.
        const inflLine0 = await attrs(`${dsChart('share-a-column', 2)} svg circle.mark`, 'cy');
        await dragFrom(...centre(await yearDot.boundingBox()), -40, -30);
        const ec2 = await dsData('share-a-column');
        const inflLine1 = await attrs(`${dsChart('share-a-column', 2)} svg circle.mark`, 'cy');
        check('dataset: a scatter drag writes both columns of one year',
            ec2[3].unemployment < ec1[3].unemployment - 0.3 && ec2[3].inflation > ec1[3].inflation + 0.3
                && ec2.every((d, i) => i === 3 || JSON.stringify(d) === JSON.stringify(ec1[i])),
            `${JSON.stringify(ec1[3])} -> ${JSON.stringify(ec2[3])}`);
        check('dataset: the scatter drag moves one point of the inflation line',
            inflLine1.filter((y, i) => y !== inflLine0[i]).length === 1, `${inflLine0} -> ${inflLine1}`);

        // #tables: a network chart over nodes + links, and bars over nodes.
        await page.locator(dsChart('tables', 1)).scrollIntoViewIfNeeded();
        check('dataset: the network and the bars share one dataset', await sameDataset('tables', 2));
        const nodeR = () => attrs(`${dsChart('tables', 1)} svg circle.mark`, 'r');
        const tb0 = await dsData('tables', 'nodes');
        const r0 = await nodeR();
        const b0 = await barOf('tables', 2, 3); // Speculation, importance 3
        await dragFrom(...barEnd(b0, false), 60, 0);
        const tb1 = await dsData('tables', 'nodes');
        const r1 = await nodeR();
        check('dataset: a bar drag writes one node\'s importance',
            tb1[3].importance > tb0[3].importance + 1 && tb1.every((d, i) => i === 3 || d.importance === tb0[i].importance),
            JSON.stringify(tb1.map((d) => d.importance)));
        check('dataset: the bar drag grows that node\'s circle', Number(r1[3]) > Number(r0[3]) && r1.filter((r, i) => r !== r0[i]).length === 1, `${r0} -> ${r1}`);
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
        {
            const gb = await page.locator(`${dsChart('tables', 1)} svg`).boundingBox();
            await page.mouse.click(gb.x + 44 + 352 * 0.5, gb.y + 24 + 212 * 0.5);
            await settled();
        }
        const tb2 = await dsData('tables', 'nodes');
        const bars2 = await page.$$eval(`${dsChart('tables', 2)} svg rect.mark`, (rs) => rs.length);
        check('dataset: a click on empty space mints a node with the declared default',
            tb2.length === tb1.length + 1 && tb2[tb2.length - 1].id === 'Item 1' && tb2[tb2.length - 1].importance === 5, JSON.stringify(tb2[tb2.length - 1]));
        check('dataset: the new node gets a bar', bars2 === tb2.length, `${bars2} bars, ${tb2.length} nodes`);

        // #view: bars edit, the map only shows.
        await page.locator(dsChart('view', 2)).scrollIntoViewIfNeeded();
        check('dataset: the map and the bars share one dataset', await sameDataset('view', 2));
        const areaFills = () => attrs(`${dsChart('view', 1)} svg path.mark-line`, 'fill');
        // The map answers hover (its hover is linked) but nothing on it is editable.
        const mapInert = await page.$$eval(`${dsChart('view', 1)} svg path.mark-line`, (ps) => ps.length > 0 && ps.every((p) => !p.__data__.editable));
        check('dataset: the view map has no editable node', mapInert);
        const vw0 = await dsData('view');
        const f0 = await areaFills();
        const vb = await barOf('view', 2, 0); // Arbutus Ridge, negative
        await dragFrom(...barEnd(vb, true), 60, 0);
        const vw1 = await dsData('view');
        const f1 = await areaFills();
        check('dataset: a bar drag writes one area\'s change',
            vw1[0].change > vw0[0].change + 1 && vw1.every((d, i) => i === 0 || d.change === vw0[i].change), `${vw0[0].change} -> ${vw1[0].change}`);
        check('dataset: the bar drag recolours exactly one area on the map',
            f1.filter((f, i) => f !== f0[i]).length === 1, `${f1.filter((f, i) => f !== f0[i]).length} changed`);

        // The slider calls ds.set: real keyboard input on a real <input type=range>.
        const slider = page.locator('#set input[type=range]');
        await slider.scrollIntoViewIfNeeded();
        const st0 = await dsData('set');
        const pie0 = await attrs(`${dsChart('set', 1)} svg path`, 'd');
        const sbar0 = await attrs(`${dsChart('set', 2)} svg rect.mark`, 'height');
        await slider.focus();
        for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
        await settled();
        const st1 = await dsData('set');
        const pie1 = await attrs(`${dsChart('set', 1)} svg path`, 'd');
        const sbar1 = await attrs(`${dsChart('set', 2)} svg rect.mark`, 'height');
        const total = st1.reduce((s, d) => s + d.share, 0);
        check('dataset: the slider writes row 0 through ds.set',
            st1[0].share === st0[0].share + 10, `${st0[0].share} -> ${st1[0].share}`);
        check('dataset: ds.set runs the dataset constraints (the shares still sum to 100)',
            Math.abs(total - 100) < 1e-6 && st1[1].share < st0[1].share, JSON.stringify(st1.map((d) => d.share)));
        check('dataset: ds.set redraws chart 1 (pie)', pie1.some((d, i) => d !== pie0[i]), `${pie0.length} paths`);
        check('dataset: ds.set redraws chart 2 (bars)', sbar1.some((h, i) => h !== sbar0[i]), `${sbar0} -> ${sbar1}`);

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
        const pinR = () => attrs(`${dsChart('history', 1)} svg circle.mark`, 'r');
        const hy0 = await dsData('history');
        {
            const mb = await page.locator(`${dsChart('history', 1)} svg`).boundingBox();
            await page.mouse.click(mb.x + mb.width * 0.75, mb.y + mb.height * 0.5);
            await settled();
        }
        const hy1 = await dsData('history');
        const nb1 = await page.$$eval(`${dsChart('history', 2)} svg rect.mark`, (rs) => rs.length);
        const pr1 = await pinR();
        check('dataset: a click on the map mints a place at the default depth',
            hy1.length === hy0.length + 1 && hy1[2].id === 'Item 3' && hy1[2].depth === 0.5, JSON.stringify(hy1[2]));
        check('dataset: the new place gets a bar and a pin', nb1 === 3 && pr1.length === 3, `${nb1} bars, ${pr1.length} pins`);
        await page.locator(dsChart('history', 2)).scrollIntoViewIfNeeded();
        await dragFrom(...barEnd(await barOf('history', 2, 2), false), 80, 0);
        const hy2 = await dsData('history');
        const pr2 = await pinR();
        check('dataset: dragging the new bar writes its depth', hy2[2].depth > 1, String(hy2[2].depth));
        check('dataset: the depth drag grows that pin\'s circle on the map', Number(pr2[2]) > Number(pr1[2]), `${pr1[2]} -> ${pr2[2]}`);
        const hUndo = page.locator('#history button', { hasText: 'Undo' });
        await hUndo.click();
        await settled();
        check('dataset: Undo first steps back the depth', JSON.stringify(await dsData('history')) === JSON.stringify(hy1));
        await hUndo.click();
        await settled();
        const hy3 = await dsData('history');
        const nb3 = await page.$$eval(`${dsChart('history', 2)} svg rect.mark`, (rs) => rs.length);
        check('dataset: Undo then removes the place from both charts',
            JSON.stringify(hy3) === JSON.stringify(hy0) && nb3 === 2 && (await pinR()).length === 2, `${hy3.length} rows, ${nb3} bars`);
        check('dataset: Undo disables at the start of the shared history', await hUndo.isDisabled());

        // #hover: draggable bars and a view-only scatter. Neither sets `effects`.
        await page.locator(dsChart('hover', 2)).scrollIntoViewIfNeeded();
        const hovered = () => page.$eval(dsChart('hover', 1), (e) => e.__chart.getHover());
        const fadedBars = () => page.$$eval(`${dsChart('hover', 1)} svg rect.mark`, (rs) =>
            rs.filter((r) => r.style.opacity !== '' && Number(r.style.opacity) < 1).map((r) => r.__data__.index).sort());
        const fadedDots = () => page.$$eval(`${dsChart('hover', 2)} svg circle.mark`, (cs) =>
            cs.filter((c) => c.style.opacity !== '' && Number(c.style.opacity) < 1).map((c) => c.__data__.index).sort());
        const outlinesIn = (n) => page.$$eval(`${dsChart('hover', n)} svg .effects-layer *`, (els) => els.length);
        const hv0 = JSON.stringify(await dsData('hover'));
        const dot = await page.$$eval(`${dsChart('hover', 2)} svg circle.mark`, (cs) => {
            const b = cs.find((c) => c.__data__ && c.__data__.index === 3).getBoundingClientRect();
            return { x: b.x, y: b.y, width: b.width, height: b.height };
        });
        await page.mouse.move(...centre(dot));
        await settled();
        check('hover link: a view-only dot sets the dataset hover', (await hovered()) === 3, String(await hovered()));
        check('hover link: the same row is outlined in the bar chart', (await outlinesIn(1)) >= 1 && (await outlinesIn(2)) >= 1);
        check('hover link: the other bars fade', JSON.stringify(await fadedBars()) === '[0,1,2,4,5]', JSON.stringify(await fadedBars()));
        check('hover link: the other dots fade', JSON.stringify(await fadedDots()) === '[0,1,2,4,5]', JSON.stringify(await fadedDots()));
        await page.mouse.move(...centre(await barOf('hover', 1, 1)));
        // The new row fades up from the mute: wait for it to arrive.
        await page.waitForTimeout(500);
        check('hover link: a bar hover reaches the scatter', (await hovered()) === 1 && JSON.stringify(await fadedDots()) === '[0,2,3,4,5]',
            `${await hovered()} ${JSON.stringify(await fadedDots())}`);
        {
            const sb = await page.locator(`${dsChart('hover', 2)} svg`).boundingBox();
            await page.mouse.move(sb.x + 3, sb.y + 3);
            // A linked hover fades out: wait for it to arrive.
            await page.waitForTimeout(500);
        }
        check('hover link: leaving the row clears it in both charts',
            (await hovered()) === null && (await fadedBars()).length === 0 && (await fadedDots()).length === 0);
        check('hover link: hovering wrote no data', JSON.stringify(await dsData('hover')) === hv0);
        // A press still drags a bar while the hover is linked.
        const hb = await barOf('hover', 1, 0);
        await dragFrom(hb.x + hb.width / 2, hb.y + 2, 0, 40);
        check('hover link: a linked bar still drags', (await dsData('hover'))[0].rent < JSON.parse(hv0)[0].rent - 100,
            String((await dsData('hover'))[0].rent));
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

    // -- Pins: drag one, click to add one.
    await chartIn('points').scrollIntoViewIfNeeded();
    const pins0 = await rows('points');
    const dots0 = await pieces('points', 'circle');
    // Pixels per degree of longitude.
    const k = (dots0[1].x - dots0[0].x) / (pins0[1].lon - pins0[0].lon);
    await pull(dots0[0], { x: dots0[0].x + 40, y: dots0[0].y + 25 });
    const pins1 = await rows('points');
    check('geo: dragging a pin moves its lon by the pixels dragged',
        pins1.length === 2 && close(pins1[0].lon, pins0[0].lon + 40 / k, 2 / k), `${pins0[0].lon} -> ${pins1[0].lon}`);
    check('geo: dragging a pin down lowers its lat and leaves the other pin', pins1[0].lat < pins0[0].lat - 0.001
        && pins1[1].lon === pins0[1].lon && pins1[1].lat === pins0[1].lat, JSON.stringify(pins1));
    const empty = { x: dots0[1].x - 60, y: dots0[1].y + 70 };
    await page.mouse.click(empty.x, empty.y);
    await settled();
    const pins2 = await rows('points');
    check('geo: a click on the map adds a pin there', pins2.length === 3
        && close(pins2[2].lon, pins0[1].lon - 60 / k, 2 / k) && pins2[2].lat < pins0[1].lat, JSON.stringify(pins2[2]));

    // -- Zoom and pan: the view edits write the lon and lat domains.
    await open('/marks/geo', '#zoom-pan .chart svg');
    // Each example mounts its buttons beside the chart, so find the chart by its own box.
    const zoomChart = (n) => page.locator('#zoom-pan .chart').nth(n).locator('> div').first();
    const zoomPins = (n) => zoomChart(n).evaluate((e) => {
        const c = e.__chart;
        return c.scene().filter((s) => s.type === 'circle' && s.index != null && s.center).map((s) => c.toClient(s.center));
    });
    for (const [n, name] of [[0, 'tiles'], [1, 'basemap']]) {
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
        const schema = await zoomChart(n).evaluate((e) => e.__chart.getSchema());
        check(`geo ${name}: the zoom wrote the lon and lat domains`, Array.isArray(schema.lon.domain) && Array.isArray(schema.lat.domain), JSON.stringify(schema.lon));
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
        const before = await zoomChart(n).evaluate((e) => e.__chart.getData());
        await zoomChart(n).evaluate((e) => { e.__chart.undo(); e.__chart.undo(); });
        await settled();
        const z3 = await zoomPins(n);
        check(`geo ${name}: undo takes the view back and leaves the pins`, close(z3[0].x, z0[0].x, 1.5) && close(z3[1].x, z0[1].x, 1.5)
            && JSON.stringify(await zoomChart(n).evaluate((e) => e.__chart.getData())) === JSON.stringify(before), `${z0[1].x} -> ${z3[1].x}`);
    }

    // -- A drawn line.
    await open('/marks/geo/shapes', '#lines .chart svg');
    await chartIn('lines', 0).scrollIntoViewIfNeeded();
    const frame = await chartIn('lines', 0).boundingBox();
    const a = { x: frame.x + 120, y: frame.y + 150 }, b = { x: frame.x + 380, y: frame.y + 210 };
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 12 });
    await page.mouse.up();
    await settled();
    const drawn = await rows('lines', 0);
    check('geo: a drag across the map draws one line, a row per vertex',
        drawn.length >= 4 && new Set(drawn.map((d) => d.route)).size === 1, JSON.stringify(drawn).slice(0, 200));
    check('geo: the drawn line runs east and south with the pointer', drawn.length >= 2
        && drawn[drawn.length - 1].lon > drawn[0].lon + 100 / k
        && drawn[drawn.length - 1].lat < drawn[0].lat, JSON.stringify([drawn[0], drawn[drawn.length - 1]]));
    await page.mouse.move(a.x, a.y + 60);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y + 60, { steps: 12 });
    await page.mouse.up();
    await settled();
    const strokes = await rows('lines', 0);
    check('geo: a second stroke starts a second line', new Set(strokes.map((d) => d.route)).size === 2);
    // The same mark carries geo.move: a press on a vertex moves it and draws nothing.
    const knot = (await pieces('lines', 'circle', 0)).find((h) => h.index === 1);
    await pull(knot, { x: knot.x, y: knot.y - 25 });
    const reshaped = await rows('lines', 0);
    check('geo: a press on a vertex of a drawn line moves that vertex and adds no row',
        reshaped.length === strokes.length && reshaped[1].lat > strokes[1].lat + 0.001,
        `${strokes.length} -> ${reshaped.length} rows, ${JSON.stringify(strokes[1])} -> ${JSON.stringify(reshaped[1])}`);

    // -- A vertex of a seeded line is a row.
    await chartIn('lines', 1).scrollIntoViewIfNeeded();
    const line0 = await rows('lines', 1);
    const handles = await pieces('lines', 'circle', 1);
    check('geo: a seeded line shows a handle per vertex', handles.length === line0.length, `${handles.length} handles`);
    const grip = handles.find((h) => h.index === 2);
    await pull(grip, { x: grip.x + 10, y: grip.y - 30 });
    const line1 = await rows('lines', 1);
    check('geo: dragging a vertex up raises its lat', line1.length === line0.length && line1[2].lat > line0[2].lat + 0.001
        && close(line1[2].lon, line0[2].lon + 10 / k, 2 / k), `${JSON.stringify(line0[2])} -> ${JSON.stringify(line1[2])}`);
    check('geo: the other vertices stay put', line1.every((c, i) => i === 2 || (c.lon === line0[i].lon && c.lat === line0[i].lat)));

    // -- A connected trail: its stops are a sibling geoPoint.
    await chartIn('connected').scrollIntoViewIfNeeded();
    const stops0 = await rows('connected');
    const stopDots = await pieces('connected', 'circle');
    const stop = stopDots.find((s) => s.index === 2);
    await pull(stop, { x: stop.x + 30, y: stop.y });
    const stops1 = await rows('connected');
    check('geo: dragging a stop of a trail moves that row', stops1.length === 5
        && close(stops1[2].lon, stops0[2].lon + 30 / k, 2 / k), `${stops0[2].lon} -> ${stops1[2].lon}`);

    // -- Boxes: an edge, the body, a new one.
    await chartIn('rects').scrollIntoViewIfNeeded();
    const boxes0 = await rows('rects');
    const hit = (await pieces('rects', 'rect')).find((r) => r.index === 0).box;
    const midY = (hit.y0 + hit.y1) / 2;
    await pull({ x: hit.x1 - 2, y: midY }, { x: hit.x1 + 28, y: midY });
    const boxes1 = await rows('rects');
    check('geo: dragging a box edge moves that edge only', close(boxes1[0].east, boxes0[0].east + 30 / k, 3 / k)
        && boxes1[0].west === boxes0[0].west && boxes1[0].north === boxes0[0].north && boxes1[0].south === boxes0[0].south,
        `${JSON.stringify(boxes0[0])} -> ${JSON.stringify(boxes1[0])}`);
    const body = (await pieces('rects', 'rect')).find((r) => r.index === 1).box;
    const mid = { x: (body.x0 + body.x1) / 2, y: (body.y0 + body.y1) / 2 };
    await pull(mid, { x: mid.x + 24, y: mid.y + 16 });
    const boxes2 = await rows('rects');
    check('geo: dragging a box by its middle moves it and keeps its size',
        close(boxes2[1].west, boxes0[1].west + 24 / k, 3 / k)
        && close(boxes2[1].east - boxes2[1].west, boxes0[1].east - boxes0[1].west, 1e-6)
        && boxes2[1].south < boxes0[1].south
        && close(boxes2[1].north - boxes2[1].south, boxes0[1].north - boxes0[1].south, 1e-6),
        `${JSON.stringify(boxes0[1])} -> ${JSON.stringify(boxes2[1])}`);
    const rectFrame = await chartIn('rects').boundingBox();
    await page.mouse.click(rectFrame.x + 60, rectFrame.y + rectFrame.height - 60);
    await settled();
    const boxes3 = await rows('rects');
    check('geo: a click on open map adds a box of the stated size', boxes3.length === 3 && boxes3[2].name === 'new area'
        && close(boxes3[2].east - boxes3[2].west, 0.024, 1e-6) && close(boxes3[2].north - boxes3[2].south, 0.014, 1e-6),
        JSON.stringify(boxes3[2]));

    // -- Closed regions: a row per vertex, on a map and on plain axes.
    // The inside drags the whole region, a handle drags one vertex.
    const centre = (hs) => ({ x: hs.reduce((t, h) => t + h.x, 0) / hs.length, y: hs.reduce((t, h) => t + h.y, 0) / hs.length });
    const regionChecks = async (label, id, [u, v], drawsOutside) => {
        await chartIn(id).scrollIntoViewIfNeeded();
        await settled();
        const filled = await chartIn(id).evaluate((e) => {
            const p = [...e.querySelectorAll('path.mark-line')].find((n) => /Z$/.test(n.getAttribute('d') || ''));
            return p ? Number(getComputedStyle(p).fillOpacity) : null;
        });
        check(`${label}: a closed path is drawn closed, with a tinted fill`, filled != null && filled > 0 && filled < 1, String(filled));
        const before = await rows(id);
        const grips = await pieces(id, 'circle');
        check(`${label}: a handle per vertex`, grips.length === before.length, `${grips.length} for ${before.length} rows`);
        const first = grips.find((h) => h.index === 0);
        await pull(first, { x: first.x - 14, y: first.y - 10 });
        const reshaped = await rows(id);
        check(`${label}: dragging a vertex moves that row only`,
            reshaped[0][u] !== before[0][u] && reshaped[0][v] !== before[0][v]
            && reshaped.slice(1).every((d, i) => d[u] === before[i + 1][u] && d[v] === before[i + 1][v]),
            `${JSON.stringify(before[0])} -> ${JSON.stringify(reshaped[0])}`);
        const mid = centre(await pieces(id, 'circle'));
        await pull(mid, { x: mid.x + 36, y: mid.y + 18 });
        const moved = await rows(id);
        const du = moved[0][u] - reshaped[0][u], dv = moved[0][v] - reshaped[0][v];
        check(`${label}: dragging the inside moves every vertex together`,
            moved.length === reshaped.length && du > 0 && dv < 0
            && moved.every((d, i) => close(d[u] - reshaped[i][u], du, Math.abs(du) * 0.02) && close(d[v] - reshaped[i][v], dv, Math.abs(dv) * 0.02)),
            `${du}, ${dv}`);
        const frameOfChart = await chartIn(id).boundingBox();
        const from = { x: frameOfChart.x + 30, y: frameOfChart.y + frameOfChart.height - 40 };
        await pull(from, { x: from.x + 90, y: from.y - 30 });
        const after = await rows(id);
        if (drawsOutside) {
            check(`${label}: a drag on open map draws a second region, a vertex every few pixels`,
                after.length >= moved.length + 6 && new Set(after.map((d) => d.area)).size === 2, `${moved.length} -> ${after.length} rows`);
        } else {
            check(`${label}: a drag outside the region changes nothing`, JSON.stringify(after) === JSON.stringify(moved));
        }
    };
    await regionChecks('geo region', 'regions', ['lon', 'lat'], true);
    await open('/marks/line', '#closed .chart svg');
    await regionChecks('polygon', 'closed', ['x', 'y'], false);
    }
});
