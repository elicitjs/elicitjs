// Glyphs: the face, composites and their parts. What a drag on a part writes is in
// the unit tests (test/face.test.js, test/glyphs.test.js); these drive the real pointer
// through the layered parts of a glyph.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, rowsOf, frameOf } from './kit.mjs';

test('The mouth is a `curve` mark (/marks/face)', async ({ page }) => {
    // A stroked curve is a few pixels wide, so the mark lays a fat TRANSPARENT
    // hit path over it and leaves `pointerEvents` unset — which means the engine
    // silences it when the mark is inert and hands the pointer back when it
    // isn't. Whether a transparent stroke is actually hittable is a browser
    // question no amount of typechecking answers; drag it and see.
    await open('/marks/face', '#emotion .chart svg path.mark-line');
    const mouthChart = page.locator('#emotion .chart').first();
    await mouthChart.locator('svg path.mark-line').first().scrollIntoViewIfNeeded();
    await settled();
    const mouthData = () => mouthChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const mouthBefore = await mouthData();
    const mouth = mouthChart.locator('svg path.mark-line').last();
    const mouthBox = await mouth.boundingBox();
    const mx = mouthBox.x + mouthBox.width / 2;
    const my = mouthBox.y + mouthBox.height / 2;
    await mouseDrag(mx, my, mx, my - 100);
    const mouthAfter = await mouthData();
    check('face mouth: dragging the mouth up raises valence (slide on curvature)',
        mouthAfter[0].valence > mouthBefore[0].valence + 0.2,
        `valence ${mouthBefore[0].valence} -> ${mouthAfter[0].valence}`);

    // The transparent hit path has no visible stroke for the keyboard trace.
    const outlined = () => mouth.evaluate(node => getComputedStyle(node).outlineStyle !== 'none');
    check('face mouth: dragging leaves no box around the hit path', !(await outlined()));
    await page.keyboard.press('ArrowDown');
    await settled();
    check('face mouth: a key restores the browser focus indicator', await outlined());
    await mouth.click();
    await settled();
    check('face mouth: clicking the focused path hides the box again',
        await mouth.evaluate(node => document.activeElement === node) && !(await outlined()));
});

test('Glyphs as points: Shift moves a face (/case-studies/glyphs)', async ({ page }) => {
    // Positioned glyphs: one per row, placed by the composite's x / y. The nearest
    // move raises the plane over the faces, and Shift chooses between it and the
    // parts' edits, so the real pointer and keyboard drive it here.
    await open('/case-studies/glyphs', '#positions .chart svg');
    const gPos = (n) => page.locator('#positions .chart').nth(n);
    const gPosData = (n) => gPos(n).locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    await gPos(0).locator('svg').first().scrollIntoViewIfNeeded();
    await settled();
    const gHeads = await gPos(0).locator('svg circle.mark').evaluateAll((cs) => cs
        .filter((c) => !c.hasAttribute('data-hit') && c.getAttribute('fill') !== 'none')
        .map((c) => c.getBoundingClientRect())
        .filter((r) => r.width > 40)
        // The forehead: clear of the mouth, whose hit path covers the lower face.
        .map((r) => ({ x: r.x + r.width * 0.42, y: r.y + r.height * 0.22 })));
    const gFaces1 = await gPosData(0);
    // Shift flips the arbitration: every part's edit declines (when.noShift),
    // and the composite's nearest-pick move (when.shift) takes the drag.
    await page.keyboard.down('Shift');
    await mouseDrag(gHeads[0].x, gHeads[0].y, gHeads[0].x + 50, gHeads[0].y - 40);
    await page.keyboard.up('Shift');
    const gFaces2 = await gPosData(0);
    const gMoved = gFaces2.map((d, i) => d.slept !== gFaces1[i].slept || d.worked !== gFaces1[i].worked);
    check('glyphs positions: Shift-drag moves one face (when.shift on the composite\'s move)',
        gMoved.filter(Boolean).length === 1, `moved rows: ${gMoved}`);

    // Releasing Shift under a still pointer retires the Shift-only hover ring.
    // Pressing or releasing a key moves nothing, so the renderer re-reports the
    // hover, and the engine tells the move's driver (which no longer accepts it)
    // that the pointer left. Over a pot — a part with no edit — nothing is lit.
    await gPos(1).locator('svg').first().scrollIntoViewIfNeeded();
    await settled();
    const gPot = await gPos(1).locator('svg rect.mark').evaluateAll((rs) => {
        const r = rs.filter((n) => n.getAttribute('fill') === '#b45309')[0].getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const gRings = () => gPos(1).locator('svg .effect').count();
    await page.mouse.move(gPot.x + 2, gPot.y);
    await page.mouse.move(gPot.x, gPot.y);
    await settled();
    await page.keyboard.down('Shift');
    await page.mouse.move(gPot.x + 1, gPot.y);
    await settled();
    const gRingsHeld = await gRings();
    await page.keyboard.up('Shift');
    await settled();
    const gRingsReleased = await gRings();
    check('glyphs positions: holding Shift lights the move\'s hover ring', gRingsHeld > 0, `${gRingsHeld} rings`);
    check('glyphs positions: releasing Shift without moving clears it', gRingsReleased === 0, `${gRingsReleased} rings`);
    await page.mouse.move(5, 5);
});

test('Composite create (/marks/composite)', async ({ page }) => {
    // Creation is mark-agnostic: create on ONE part of a glyph appends ONE row,
    // and every part re-derives it — a whole lollipop appears from a dblclick.
    // The "one row, not one per part" assertion proves the whole-dataset-edit-on-
    // -exactly-one-mark invariant end to end.
    await open('/marks/composite', '#creating .chart svg');
    const glyphAt = await frameOf('creating', {
        m: { top: 14, right: 14, bottom: 26, left: 30 }, w: 380, h: 260, xd: [0, 100], yd: [0, 100]
    });
    await page.mouse.dblclick(glyphAt(40, 50).x, glyphAt(40, 50).y);   // dblclick -> one lollipop
    await settled();
    const glyphAfter = await rowsOf('creating');
    check('composite.create: a dblclick appends ONE row (not one per part)',
        glyphAfter.length === 4, `${glyphAfter.length} rows`);
});

test('Composite BOX mode (/marks/composite)', async ({ page }) => {
    // A part stating a `frame:` channel turns the composite into a per-datum
    // box, and the box is a real feature drawing an INVISIBLE hit circle under
    // every part. Two things only a real gesture proves:
    //   1. An edit on the composite's own `size` is grabbable THROUGH a part
    //      that carries no edit of its own. The outer disc is pointer-transparent
    //      (the engine's rule for a mark with no direct-pick edit), so the drag
    //      falls through to the box beneath it. Before the box drew nodes, that
    //      edit had nothing to grab and was silently stripped.
    //   2. A part that DOES carry an edit is drawn above the box and still wins
    //      the pick, so the inner disc writes `share` and leaves `weight` alone.
    //      Losing that would make every glyph part un-grabbable at once.
    await open('/marks/composite', '#scaling .chart svg circle.mark:not([data-hit])');
    const pipChart = page.locator('#scaling .chart').first();
    await pipChart.locator('svg circle.mark:not([data-hit])').first().scrollIntoViewIfNeeded();
    await settled();
    const pipData = () => pipChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    // The renderer joins by SHAPE, so all three outer discs precede all three
    // inner ones — index tells you nothing about which pip a circle belongs to.
    // Take the FIRST pip's pair by concentricity instead, and re-read it after
    // each gesture (a resize moves the geometry).
    const pipPair = async () => {
        const cs = await pipChart.locator('svg circle.mark:not([data-hit])').evaluateAll((els) =>
            els.map((c) => {
                const r = c.getBoundingClientRect();
                return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, r: Math.min(r.width, r.height) / 2 };
            }));
        const same = cs.filter((c) => Math.abs(c.cx - cs[0].cx) < 2);
        return {
            outer: same.reduce((a, b) => (a.r >= b.r ? a : b)),
            inner: same.reduce((a, b) => (a.r <= b.r ? a : b)),
        };
    };
    const { outer, inner } = await pipPair();
    // Grab the RING — outer disc, clear of the inner one — and drag outward.
    const ringY = outer.cy + (inner.r + outer.r) / 2;
    const pipBefore = (await pipData())[0];
    await mouseDrag(outer.cx, ringY, outer.cx, outer.cy + outer.r * 1.6);
    const pipGrown = (await pipData())[0];
    check('composite box: dragging an inert part resizes the GLYPH (falls through to the box)',
        pipGrown.weight > pipBefore.weight + 1, `weight ${pipBefore.weight} -> ${pipGrown.weight}`);
    // Now the inner disc, which has its own edit: it must win the pick.
    const inner2 = (await pipPair()).inner;
    const shareBefore = (await pipData())[0];
    await mouseDrag(inner2.cx, inner2.cy, inner2.cx, inner2.cy - 40);
    const shareAfter = (await pipData())[0];
    check('composite box: a part with its own edit still wins the pick (share rises)',
        shareAfter.share > shareBefore.share + 0.02,
        `share ${shareBefore.share} -> ${shareAfter.share}`);
    check('composite box: that drag does not resize the glyph',
        Math.abs(shareAfter.weight - shareBefore.weight) < 0.5,
        `weight ${shareBefore.weight} -> ${shareAfter.weight}`);
});

test('guide: { track } — a handle\'s declared travel range (/marks/face)', async ({ page }) => {
    // The track is the SAME descriptor the edit inverts the pointer through
    // (node.dm), drawn. So the check is not "a dashed line exists" but "the
    // handle actually moves along it": drag to each end of the drawn segment and
    // the value must hit the domain's ends.
    await open('/marks/face', '#track .chart svg');
    const trackChart = page.locator('#track .chart').first();
    const trackRows = () => trackChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    // The track's own on-screen box, rather than re-deriving the plot translate.
    // Scroll first: boundingBox() is viewport-relative, and this section sits far
    // down the page, so an unscrolled measurement aims the pointer off-screen.
    const trackLine = trackChart.locator('svg line[stroke-dasharray="3 3"]').first();
    await trackLine.scrollIntoViewIfNeeded();
    const trackBox = await trackLine.boundingBox();
    const tBefore = await trackRows();
    // Grab the brow itself (it sits at its current value on the track, seeded
    // mid-range) and drag PAST the track's top end. The whole claim of the guide
    // is that the drawn segment IS the mapping — so overshooting it must land on
    // the domain's end exactly, not somewhere beyond it.
    const brow = await trackChart.locator('svg line.mark').first().boundingBox();
    await mouseDrag(
        brow.x + brow.width / 2, brow.y + brow.height / 2,
        trackBox.x + trackBox.width / 2, trackBox.y - 40);
    const tEnd = await trackRows();
    check('track: dragging past the drawn end clamps to the domain end',
        Math.abs(tEnd[0].brow - 1) < 1e-6,
        `brow ${tBefore[0].brow} -> ${tEnd[0].brow}`);
});

test('Face create: click an empty day (/marks/face)', async ({ page }) => {
    // Create on an ordinal (band) x × numeric y: click an empty day to add a
    // face. The x axis is a BAND, so band centres are computed directly (frameOf
    // is linear).
    await open('/marks/face', '#creating .chart svg');
    await page.locator('#creating .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const faceBox = await page.$eval('#creating .chart svg', (svg) => {
        const r = svg.getBoundingClientRect();
        return { left: r.left, top: r.top };
    });
    const fm = { top: 16, right: 20, bottom: 32, left: 34 };
    const fw = 560, fh = 300, days = 7;
    const fiw = fw - fm.left - fm.right, fih = fh - fm.top - fm.bottom;
    // Band centre for day index i (padding-agnostic); mood is linear on y in [0,1].
    const dayAt = (i, mood) => ({
        x: faceBox.left + fm.left + (i + 0.5) / days * fiw,
        y: faceBox.top + fm.top + (1 - mood) * fih,
    });
    const faceRows = () => page.$eval('#creating .chart > div', (el) => el.__chart.getData());
    const sun = dayAt(6, 0.6);   // Sun (index 6) is empty
    await page.mouse.click(sun.x, sun.y);
    await settled();
    const fAfter = await faceRows();
    check('face.create: clicking an empty day adds one face', fAfter.length === 4, `${fAfter.length} rows`);
});
