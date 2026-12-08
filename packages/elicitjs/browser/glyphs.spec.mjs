// Glyphs: the face, composites and their parts.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, rowsOf, frameOf, data, at, near, drag } from './kit.mjs';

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
    const mouthPaths = await mouthChart.locator('svg path.mark-line').count();
    check('face mouth: the curve draws a visual path plus a hit path',
        mouthPaths === 2, `${mouthPaths} paths`);
    const mouthBefore = await mouthData();
    const mouthBox = await mouthChart.locator('svg path.mark-line').last().boundingBox();
    const mx = mouthBox.x + mouthBox.width / 2;
    const my = mouthBox.y + mouthBox.height / 2;
    await mouseDrag(mx, my, mx, my - 100);
    const mouthAfter = await mouthData();
    check('face mouth: dragging the mouth up raises valence (slide on curvature)',
        mouthAfter[0].valence > mouthBefore[0].valence + 0.2,
        `valence ${mouthBefore[0].valence} -> ${mouthAfter[0].valence}`);
    // And back down — the mapping is signed, not a one-way pull. Re-measure
    // first: the mouth just bowed, so its box is not where it was.
    const mouthBox2 = await mouthChart.locator('svg path.mark-line').last().boundingBox();
    const mx2 = mouthBox2.x + mouthBox2.width / 2;
    const my2 = mouthBox2.y + mouthBox2.height / 2;
    await mouseDrag(mx2, my2, mx2, my2 + 100);
    const mouthDown = await mouthData();
    check('face mouth: dragging it back down lowers valence',
        mouthDown[0].valence < mouthAfter[0].valence - 0.2,
        `valence ${mouthAfter[0].valence} -> ${mouthDown[0].valence}`);
});

test('Face as a GROUP of marks (/marks/face)', async ({ page }) => {
    // The face is a `group`: a `point` head, `ellipse` eyes, `tickY` brows and a
    // `curveY` mouth, each placed through a per-datum FRAME scale. Three things
    // only a real gesture proves, and all three were impossible in the old
    // one-feature face: the head takes an ordinary move(); a drag on a facial
    // feature edits ONLY its own field (per-part direct-pick isolation); and a
    // resize of the head rescales the features with it, because their positions
    // are fractions of the frame rather than pixels.
    await open('/marks/face', '#head .chart svg circle.mark');
    const headChart = page.locator('#head .chart').first();
    const headData = () => headChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    // Scroll the chart into view first — mouseDrag uses viewport coords, and this
    // section sits far down the page (a bbox read while off-screen would miss).
    await headChart.locator('svg circle.mark').first().scrollIntoViewIfNeeded();
    await settled();
    // The head is the only circle.mark; its bbox gives the centre and radius.
    const head = await headChart.locator('svg circle.mark').first().evaluate((c) => {
        const r = c.getBoundingClientRect();
        return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, r: Math.min(r.width, r.height) / 2 };
    });
    const headBefore = await headData();
    // Grab the chin — head fill, below the mouth and clear of every feature.
    const chinX = head.cx, chinY = head.cy + head.r * 0.72;
    await mouseDrag(chinX, chinY, chinX + 55, chinY);
    const headMoved = await headData();
    check('face head: dragging the head moves it (px rises on a rightward drag)',
        headMoved[0].px > headBefore[0].px + 0.05, `px ${headBefore[0].px} -> ${headMoved[0].px}`);
    check('face head: moving the head leaves the expression alone',
        headMoved[0].valence === headBefore[0].valence
        && headMoved[0].arousal === headBefore[0].arousal,
        `valence ${headBefore[0].valence} -> ${headMoved[0].valence}`);
    // An eye is an <ellipse> — a node type that did not exist before this glyph
    // was a composition. Dragging one writes arousal and NOTHING else: with the
    // parts as separate features, direct-pick can't fan a gesture across them.
    const eyes = await headChart.locator('svg ellipse.mark').count();
    check('face: the eyes render as ellipse nodes', eyes === 2, `${eyes} ellipses`);
    const eyeBefore = await headData();
    const eyeBox = await headChart.locator('svg ellipse.mark').last().boundingBox();
    await mouseDrag(eyeBox.x + eyeBox.width / 2, eyeBox.y + eyeBox.height / 2,
        eyeBox.x + eyeBox.width / 2 + 60, eyeBox.y + eyeBox.height / 2);
    const eyeAfter = await headData();
    check('face eye: dragging an eye right widens it (arousal rises)',
        eyeAfter[0].arousal > eyeBefore[0].arousal + 0.05,
        `arousal ${eyeBefore[0].arousal} -> ${eyeAfter[0].arousal}`);
    check('face eye: the drag does not move the head (per-part direct pick)',
        eyeAfter[0].px === eyeBefore[0].px && eyeAfter[0].py === eyeBefore[0].py,
        `px ${eyeBefore[0].px} -> ${eyeAfter[0].px}`);
});

test('A drag on a glyph part is proportional and orthogonal', async ({ page }) => {
    // Two properties that only a real gesture can show, and both were broken
    // when the parts first went live:
    //   1. NO GRAB JUMP. `slide` defaults to relative, so a small drag makes a
    //      small change. Absolute mode reads the value off the pointer's
    //      POSITION on a track centred on the mark, so merely PRESSING a part
    //      whose centre isn't at its value's place on that track teleported the
    //      value (a brow jumped a third of its domain on a 12px nudge).
    //   2. ORTHOGONALITY. Two params share a part (a brow's height and tilt),
    //      so they must read different COMPONENTS of one drag. An angular edit
    //      cannot: you grab a brow at its own pivot, so a few pixels of vertical
    //      travel swung the pointer ~90° and pinned the tilt to its extreme.
    await open('/marks/face', '#expressive .chart svg line.mark');
    const exChart = page.locator('#expressive .chart').first();
    await exChart.locator('svg line.mark').first().scrollIntoViewIfNeeded();
    await settled();
    const exData = () => exChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    // A brow: `browH` on the y component (move), `browT` on the x (slide).
    const browAt = () => exChart.locator('svg line.mark').first().evaluate((l) => {
        const r = l.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const exBefore = (await exData())[0];
    const brow1 = await browAt();
    await mouseDrag(brow1.x, brow1.y, brow1.x, brow1.y - 12);
    const browNudged = (await exData())[0];
    check('face brow: a 12px nudge moves browH a little, not a lot (no grab jump)',
        browNudged.browH > exBefore.browH && browNudged.browH < exBefore.browH + 0.45,
        `browH ${exBefore.browH} -> ${browNudged.browH}`);
    check('face brow: a VERTICAL drag leaves the tilt alone (orthogonal params)',
        Math.abs(browNudged.browT - exBefore.browT) < 0.05,
        `browT ${exBefore.browT} -> ${browNudged.browT}`);
    // And the mouth, whose two params share one curve the same way.
    const mouthAt = () => exChart.locator('svg path.mark-line').last().evaluate((p) => {
        const r = p.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const mouth1 = await mouthAt();
    const beforeMouth = (await exData())[0];
    await mouseDrag(mouth1.x, mouth1.y, mouth1.x + 14, mouth1.y);
    const mouthNudged = (await exData())[0];
    check('face mouth: a HORIZONTAL drag smirks it without bending it',
        mouthNudged.smirk > beforeMouth.smirk
        && Math.abs(mouthNudged.curve - beforeMouth.curve) < 0.05,
        `smirk ${beforeMouth.smirk} -> ${mouthNudged.smirk}, curve ${beforeMouth.curve} -> ${mouthNudged.curve}`);
});

test('Three new glyphs (/case-studies/glyphs)', async ({ page }) => {
    // Built from existing marks only, so these assert the claims the page makes:
    // a slide writes a COLOUR field (and the head repaints), two parts on one
    // field stay gAligned, and a relative move keeps an area's edge under the
    // pointer while a constraint snaps the value.
    await open('/case-studies/glyphs', '#hourglass .chart svg rect');
    const gGlyphChart = (id) => page.locator(`#${id} .chart`).first();
    const gGlyphData = async (id) => (await gGlyphChart(id).locator(':scope > div').first().evaluate((e) => e.__chart.getData()))[0];
    const gToView = async (id) => {
        await gGlyphChart(id).locator('svg').first().scrollIntoViewIfNeeded();
        await settled();
    };

    await gToView('face');
    // The head is the largest circle; grab it left of the eyes, below the brows.
    const gHeadAt = await gGlyphChart('face').locator('svg circle.mark').evaluateAll((cs) => {
        const r = cs.map((c) => c.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0];
        return { x: r.x + r.width * 0.25, y: r.y + r.height * 0.55 };
    });
    // The box's hit circle is the head's size too, so skip it (it paints nothing).
    const gHeadFill = () => gGlyphChart('face').locator('svg circle.mark').evaluateAll((cs) =>
        cs.filter((c) => !c.hasAttribute('data-hit') && c.getAttribute('fill') !== 'none')
            .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]
            .getAttribute('fill'));
    const gFaceBefore = await gGlyphData('face');
    const gFillBefore = await gHeadFill();
    await mouseDrag(gHeadAt.x, gHeadAt.y, gHeadAt.x + 80, gHeadAt.y);
    const gFaceAfter = await gGlyphData('face');
    check('glyphs face: sliding the head right writes the colour field (toward disgust)',
        gFaceAfter.feeling > gFaceBefore.feeling + 0.4, `feeling ${gFaceBefore.feeling} -> ${gFaceAfter.feeling}`);
    check('glyphs face: the head repaints from the field', (await gHeadFill()) !== gFillBefore);
    check('glyphs face: the colour slide leaves valence alone', gFaceAfter.valence === gFaceBefore.valence);

    await gToView('plant');
    const gFlowerAt = () => gGlyphChart('plant').locator('svg circle.mark').evaluateAll((cs) => {
        const c = cs.find((n) => n.getAttribute('fill') === '#db2777');
        const r = c.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const gPlantBefore = await gGlyphData('plant');
    const gF0 = await gFlowerAt();
    await mouseDrag(gF0.x, gF0.y, gF0.x, gF0.y - 30);
    const gPlantGrown = await gGlyphData('plant');
    check('glyphs plant: dragging the flower up raises energy',
        gPlantGrown.energy > gPlantBefore.energy + 0.1, `energy ${gPlantBefore.energy} -> ${gPlantGrown.energy}`);
    const gAligned = await gGlyphChart('plant').locator('svg').first().evaluate((s) => {
        const stem = s.querySelector('line.mark');
        const flower = [...s.querySelectorAll('circle.mark')].find((n) => n.getAttribute('fill') === '#db2777');
        const ys = [+stem.getAttribute('y1'), +stem.getAttribute('y2')];
        return Math.abs(Math.min(...ys) - +flower.getAttribute('cy'));
    });
    check('glyphs plant: the stem top and the flower read one field, so they meet', gAligned < 0.5, `gap ${gAligned}`);
    const gF1 = await gFlowerAt();
    await mouseDrag(gF1.x, gF1.y, gF1.x + 40, gF1.y);
    const gPlantBloomed = await gGlyphData('plant');
    check('glyphs plant: a sideways drag on the flower writes joy, not energy',
        gPlantBloomed.joy > gPlantGrown.joy + 0.1 && Math.abs(gPlantBloomed.energy - gPlantGrown.energy) < 0.02,
        `joy ${gPlantGrown.joy} -> ${gPlantBloomed.joy}, energy ${gPlantGrown.energy} -> ${gPlantBloomed.energy}`);

    await gToView('hourglass');
    // Two piles share one field over mirrored ranges: the top pile is the
    // higher of the two sand rects.
    const gSand = () => gGlyphChart('hourglass').locator('svg rect').evaluateAll((rs) => {
        const piles = rs.filter((n) => n.getAttribute('fill') === '#eab308')
            .map((n) => n.getBoundingClientRect()).sort((a, b) => a.y - b.y);
        const box = (r) => ({ x: r.x + r.width / 2, top: r.y, bottom: r.y + r.height, height: r.height });
        return { top: box(piles[0]), bottom: box(piles[1]) };
    });
    const gSand0 = await gSand();
    const gWeeks0 = (await gGlyphData('hourglass')).weeks;
    // Grab near the bottom of the top pile, far from its surface: a relative
    // move must shift the surface by the drag distance, not jump to the pointer.
    await mouseDrag(gSand0.top.x, gSand0.top.bottom - 4, gSand0.top.x, gSand0.top.bottom - 4 - 28);
    const gWeeks1 = (await gGlyphData('hourglass')).weeks;
    const gSand1 = await gSand();
    check('glyphs hourglass: dragging the top sand up adds whole weeks',
        gWeeks1 > gWeeks0 && Number.isInteger(gWeeks1), `weeks ${gWeeks0} -> ${gWeeks1}`);
    check('glyphs hourglass: the top surface moves with the pointer (relative move, snapped)',
        Math.abs((gSand0.top.top - gSand1.top.top) - 28) < 9,
        `surface moved ${gSand0.top.top - gSand1.top.top}px for a 28px drag`);
    check('glyphs hourglass: the bottom pile shrinks as the top grows (one field, mirrored ranges)',
        gSand1.bottom.height < gSand0.bottom.height - 10,
        `bottom ${gSand0.bottom.height}px -> ${gSand1.bottom.height}px`);
    await mouseDrag(gSand1.bottom.x, gSand1.bottom.bottom - 4, gSand1.bottom.x, gSand1.bottom.bottom - 4 - 28);
    const gWeeks2 = (await gGlyphData('hourglass')).weeks;
    check('glyphs hourglass: dragging the bottom pile up takes the weeks back',
        gWeeks2 < gWeeks1, `weeks ${gWeeks1} -> ${gWeeks2}`);

    // Positioned glyphs: one per row, placed by the composite's x / y. A gesture
    // on one glyph must write that row alone.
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
    check('glyphs positions: one face per row', gHeads.length === 5, `${gHeads.length} heads`);
    const gFaces0 = await gPosData(0);
    await mouseDrag(gHeads[0].x, gHeads[0].y, gHeads[0].x + 40, gHeads[0].y);
    const gFaces1 = await gPosData(0);
    const gChanged = gFaces1.map((d, i) => d.feeling !== gFaces0[i].feeling);
    check('glyphs positions: sliding one head colours that face alone',
        gChanged.filter(Boolean).length === 1, `changed rows: ${gChanged}`);
    check('glyphs positions: a plain drag keeps every face where it is',
        gFaces1.every((d, i) => d.slept === gFaces0[i].slept && d.worked === gFaces0[i].worked));
    // Shift flips the arbitration: every part's edit declines (when.noShift),
    // and the composite's nearest-pick move (when.shift) takes the drag.
    await page.keyboard.down('Shift');
    await mouseDrag(gHeads[0].x, gHeads[0].y, gHeads[0].x + 50, gHeads[0].y - 40);
    await page.keyboard.up('Shift');
    const gFaces2 = await gPosData(0);
    const gMoved = gFaces2.map((d, i) => d.slept !== gFaces1[i].slept || d.worked !== gFaces1[i].worked);
    check('glyphs positions: Shift-drag moves one face (when.shift on the composite\'s move)',
        gMoved.filter(Boolean).length === 1, `moved rows: ${gMoved}`);
    check('glyphs positions: moving a face leaves its answers alone',
        gFaces2.every((d, i) => d.feeling === gFaces1[i].feeling && d.valence === gFaces1[i].valence));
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

    await gPos(2).locator('svg').first().scrollIntoViewIfNeeded();
    await settled();
    const gGlass0 = await gPosData(2);
    const gTopPile = await gPos(2).locator('svg rect').evaluateAll((rs) => {
        const piles = rs.filter((n) => n.getAttribute('fill') === '#eab308')
            .map((n) => n.getBoundingClientRect()).sort((a, b) => a.x - b.x || a.y - b.y);
        const r = piles[0];   // the first task's top pile
        return { x: r.x + r.width / 2, y: r.y + r.height - 2 };
    });
    await mouseDrag(gTopPile.x, gTopPile.y, gTopPile.x, gTopPile.y - 12);
    const gGlass1 = await gPosData(2);
    check('glyphs positions: dragging one hourglass changes that task\'s estimate alone',
        gGlass1[0].weeks > gGlass0[0].weeks && gGlass1.slice(1).every((d, i) => d.weeks === gGlass0[i + 1].weeks),
        `weeks ${gGlass0.map((d) => d.weeks)} -> ${gGlass1.map((d) => d.weeks)}`);
});

test('Resize scales the whole glyph (/marks/face)', async ({ page }) => {
    // `size` is the head's radius AND the frame's half-size, so growing it must
    // grow the eyes with it. That is the frame doing its job: the eye's rx is a
    // FRACTION of the half-size, not a pixel count.
    await open('/marks/face', '#head .chart svg');
    const rzChart = page.locator('#head .chart').nth(1);
    await rzChart.locator('svg circle.mark').first().scrollIntoViewIfNeeded();
    await settled();
    const rzData = () => rzChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
    const eyeWidth = () => rzChart.locator('svg ellipse.mark').first()
        .evaluate((e) => +e.getAttribute('rx'));
    const rzHead = await rzChart.locator('svg circle.mark').first().evaluate((c) => {
        const r = c.getBoundingClientRect();
        return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, r: Math.min(r.width, r.height) / 2 };
    });
    const magBefore = (await rzData())[0].mag;
    const rxBefore = await eyeWidth();
    // Drag outward from the centre: resize() reads the pointer's RADIUS.
    await mouseDrag(rzHead.cx, rzHead.cy + rzHead.r * 0.72, rzHead.cx, rzHead.cy + rzHead.r * 1.4);
    const magAfter = (await rzData())[0].mag;
    const rxAfter = await eyeWidth();
    check('face resize: dragging outward grows the head (resize on size)',
        magAfter > magBefore + 1, `mag ${magBefore} -> ${magAfter}`);
    check('face resize: the eyes grow with it (frame-relative geometry)',
        rxAfter > rxBefore + 0.5, `eye rx ${rxBefore} -> ${rxAfter}`);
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
    const glyphBefore = await rowsOf('creating');
    check('composite.create: three glyphs to start', glyphBefore.length === 3, `${glyphBefore.length} rows`);
    await page.mouse.dblclick(glyphAt(40, 50).x, glyphAt(40, 50).y);   // dblclick -> one lollipop
    await settled();
    const glyphAfter = await rowsOf('creating');
    check('composite.create: a dblclick appends ONE row (not one per part)',
        glyphAfter.length === 4, `${glyphAfter.length} rows`);
    check('composite.create: the new glyph lands at the pointer',
        glyphAfter.length === 4 && Math.abs(glyphAfter[3].x - 40) < 3 && Math.abs(glyphAfter[3].value - 50) < 3,
        JSON.stringify(glyphAfter[3]));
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
    check('composite box: the outer disc is the box, the inner one a fraction of it',
        outer.r > inner.r, `outer r ${outer.r}, inner r ${inner.r}`);
    // Grab the RING — outer disc, clear of the inner one — and drag outward.
    const ringY = outer.cy + (inner.r + outer.r) / 2;
    const pipBefore = (await pipData())[0];
    await mouseDrag(outer.cx, ringY, outer.cx, outer.cy + outer.r * 1.6);
    const pipGrown = (await pipData())[0];
    check('composite box: dragging an inert part resizes the GLYPH (falls through to the box)',
        pipGrown.weight > pipBefore.weight + 1, `weight ${pipBefore.weight} -> ${pipGrown.weight}`);
    check('composite box: resizing the glyph leaves the inner part’s field alone',
        Math.abs(pipGrown.share - pipBefore.share) < 0.02,
        `share ${pipBefore.share} -> ${pipGrown.share}`);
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
    // Guide nodes are pointer-transparent lines carrying the guide dash. Both
    // brows carry the same declared travel, so both draw one.
    const trackLines = await trackChart.locator('svg line[stroke-dasharray="3 3"]').count();
    check('track: guide draws a segment per bound handle', trackLines >= 2, `${trackLines} tracks`);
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

test('Face create + unique per day (/marks/face)', async ({ page }) => {
    // Create on an ordinal (band) x × numeric y: click an empty day to add a
    // face; unique({ field:'day' }) rejects a create in an occupied day. The x
    // axis is a BAND, so band centres are computed directly (frameOf is linear).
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
    const fBefore = await faceRows();
    check('face.create: three days filled to start', fBefore.length === 3, `${fBefore.length} rows`);

    const sun = dayAt(6, 0.6);   // Sun (index 6) is empty
    await page.mouse.click(sun.x, sun.y);
    await settled();
    let fAfter = await faceRows();
    check('face.create: clicking an empty day adds one face', fAfter.length === 4, `${fAfter.length} rows`);
    check('face.create: the new face lands on the clicked day (band invert)',
        !!fAfter[3] && fAfter[3].day === 'Sun', JSON.stringify(fAfter[3]));

    const mon = dayAt(0, 0.3);   // Mon (index 0) is already filled (mood 0.7); click its empty lower area
    await page.mouse.click(mon.x, mon.y);
    await settled();
    fAfter = await faceRows();
    check('face.unique: a create in an occupied day is rejected', fAfter.length === 4, `${fAfter.length} rows`);
    const monRows = fAfter.filter((d) => d.day === 'Mon');
    check('face.unique: Monday still holds exactly one face at its original mood',
        monRows.length === 1 && Math.abs(monRows[0].mood - 0.7) < 0.01, JSON.stringify(monRows));
});
