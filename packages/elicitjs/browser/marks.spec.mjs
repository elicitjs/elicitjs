// Marks: rotate and proximity on a turned mark, a track route, grouped bars, a trend's
// grips, text and sticker editing, and the gallery findings that need a real browser.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, mouseDrag, centreOf, boxCentre, chartOf, data, at, drag, dragPage } from './kit.mjs';

test('A ROTATED mark: spun by a drag, picked along its arm (/marks/point #angle)', async ({ page }) => {
    const sqChart = page.locator('#angle .chart').first();
    // Rotate a square by a real drag. The outline that follows the turn is in
    // test/edit-rotate.test.js.
    await open('/marks/point', '#angle .chart svg rect.mark');
    const sqMark = sqChart.locator('svg rect.mark').first();
    await sqMark.scrollIntoViewIfNeeded();
    await settled();
    // Spin it well away from its seeded -20°.
    const sqC = await centreOf(sqMark);
    await mouseDrag(sqC.x, sqC.y - 40, sqC.x + 46, sqC.y + 24);
    const sqTransform = await sqMark.getAttribute('transform');
    check('rotate: dragging a square spins it (mark carries a rotate transform)',
        !!sqTransform && /rotate\(/.test(sqTransform), `transform=${sqTransform}`);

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
    // B (1,750) ends on its second lane (y 87.6) at x 462. Drag it back to the
    // left end, round the turn and along the third lane (y 98.4) to x 200: B
    // wraps a second time and the rows after it move down.
    const wLabelY = async () => wChart('threshold').locator('svg text.mark').evaluateAll((ts) =>
        ts.filter((t) => t.textContent === 'C').map((t) => t.getBoundingClientRect().y - t.ownerSVGElement.getBoundingClientRect().y)[0]);
    const wC0 = await wLabelY();
    await wPath('threshold', [[462, 87.6], [300, 87.6], [70, 87.6], [62, 93], [70, 98.4], [200, 98.4]]);
    const wC1 = await wLabelY();
    check('wrapped bars: the rows after B move down', wC1 - wC0 > 5, `C label y ${wC0} -> ${wC1}`);
});

test('Grouped bars (xOffset)', async ({ page }) => {
    // A nested category splits each band into sub-bands. The geometry is the
    // whole feature, and a drag has to land on the sub-band the pointer is over:
    // only real pointer events prove a press on the third bar of a group writes
    // that row and no other.
    await open('/marks/bar', '#grouped svg rect.mark');
    // The section holds two examples; drive the first chart.
    const groupedEl = '#grouped .chart > div';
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
});

test('Trend end grips (/marks/trend #grip)', async ({ page }) => {
    // A slope grip mounted on the line's END reads the pointer's whole position,
    // so the line rotates instead of sliding one column. Both halves are
    // invisible to typecheck and to check:warnings — the old pinned handle drew
    // and dragged perfectly well, it just couldn't reach past
    // `ySpan / (probe - anchor)`, which on this chart is a slope of 1.
    await open('/marks/trend', '#grip .chart svg circle');
    const gripChart = page.locator('#grip .chart').first();
    const gripRows = () => gripChart.locator(':scope > div').first().evaluate((e) => e.__chart.getData());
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
});

test('Text: typing over a label', async ({ page }) => {
    // The editor stands in for the label: same place, same font and colour,
    // the label hidden beneath it. It used to open a fixed-size form field
    // about half a line above the text, with the label still showing through.
    await open('/marks/text', '#editing .chart svg text.mark');
    const chart = page.locator('#editing .chart').nth(2); // "Labels that you retype"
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
    check('sticker: a long note wraps and makes a taller box',
        Math.max(...boxes0.map((b) => b.h)) > Math.min(...boxes0.map((b) => b.h)),
        JSON.stringify(boxes0.map((b) => b.h)));
    check('sticker: a wrapped label paints as tspans',
        (await page.$$('#editing .chart svg text.mark tspan')).length > 1);
    const labelPE = await page.$$eval('#editing .chart svg text.mark',
        (ts) => ts.map((t) => getComputedStyle(t).pointerEvents));
    check('sticker: labels are pointer-transparent, so the box keeps the gesture',
        labelPE.every((v) => v === 'none'), labelPE.join(','));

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
});

test('gallery-findings features', async ({ page }) => {
    // A band sweep paints ONE edge: the one whose handle was nearest at dragstart.
    await open('/editing/sweep', '#band svg path.mark-line');
    const bsEl = '#band .chart > div';
    const bsBefore = await page.$eval(bsEl, (e) => e.__chart.getData());
    const topHandles = page.locator('#band svg circle[data-channel="y2"]');
    const t0 = await boxCentre(topHandles.nth(1));
    const t3 = await boxCentre(topHandles.nth(4));
    await dragPage(t0.x, t0.y, t3.x, t0.y - 30, 16);
    const bsAfter = await page.$eval(bsEl, (e) => e.__chart.getData());
    const hiMoved = bsAfter.filter((d, i) => Math.abs(d.hi - bsBefore[i].hi) > 0.5).length;
    check('band sweep: dragging along the top edge repaints several highs', hiMoved >= 2, `${hiMoved} highs moved`);
    check('band sweep: every low is untouched', bsAfter.every((d, i) => d.lo === bsBefore[i].lo),
        bsAfter.map((d) => d.lo).join(','));

    // A tip shows the row under the pointer and never blocks the drag beneath it.
    await open('/guides/tooltips', '#tips svg rect.mark');
    const tipBar = await boxCentre(page.locator('#tips svg rect.mark').nth(1));
    await page.mouse.move(tipBar.x, tipBar.y + tipBar.b.height / 4);
    await settled();
    const tipEl = '#tips .chart > div';
    const rainBefore = (await page.$eval(tipEl, (e) => e.__chart.getData()))[1].rain;
    await dragPage(tipBar.x, tipBar.b.y + 2, tipBar.x, tipBar.b.y + 40);
    const rainAfter = (await page.$eval(tipEl, (e) => e.__chart.getData()))[1].rain;
    check('tip: a drag under the tip still edits', rainAfter < rainBefore, `${rainBefore} -> ${rainAfter}`);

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

    // Pan: a drag on empty plot slides the zoomed domain; the buttons zoom from outside.
    await open('/editing/axis', '#pan svg circle.mark');
    const pEl = '#pan .chart > div';
    const pDom = async () => (await page.$eval(pEl, (e) => e.__chart.getSchema())).week.domain.map(Number);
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

    // clip: false on a mark paints it in the margin, where it still follows its row.
    await open('/editing/axis', '#clip svg circle.mark');
    const cEl = '#clip .chart > div';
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

    // Magnify: the grips sit on the zoomed note, and a grip writes the same width
    // at any zoom level.
    await open('/editing/axis', '#magnify svg rect.mark');
    {
        await page.locator('#magnify .chart').first().scrollIntoViewIfNeeded();
        const mgBox = () => page.$eval(chartOf('magnify'), (e) => e.__chart.scene({ mark: 'step/body', index: 0 })[0].box);
        const mgRows = async () => (await data('magnify')).steps;
        const b0 = await mgBox();
        const mid = await at('magnify', { mark: 'step/body', index: 0 });
        await page.mouse.move(mid.x, mid.y);
        await page.mouse.wheel(0, -380);
        await page.waitForTimeout(450);
        const b1 = await mgBox();
        const k = b1.width / b0.width;
        const rows1 = await mgRows();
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

    // Pictures: contain + repeat-y tiles a bar with squares as wide as the bar.
    await open('/marks/image', '#inside svg rect.mark');
    await page.locator('#inside .chart svg').first().scrollIntoViewIfNeeded();
    // Once the icon's size is known.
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

    // A point on a guides.image picture still drags.
    await open('/guides/rules', '#image svg circle.mark');
    const giEl = '#image .chart > div';
    const giBefore = await page.$eval(giEl, (e) => JSON.stringify(e.__chart.getData()));
    const gi = await boxCentre(page.locator('#image svg circle.mark').first());
    await dragPage(gi.x, gi.y, gi.x + 50, gi.y + 20);
    const giAfter = await page.$eval(giEl, (e) => JSON.stringify(e.__chart.getData()));
    check('guides.image: a point on the picture still drags', giAfter !== giBefore);
});
