// Hierarchies and layouts: containers, folding, dodge and boards.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, data, at, drag } from './kit.mjs';

test('Sorting cards into a fixed bucket (/marks/hierarchy/containers #fixed)', async ({ page }) => {
    // Five cards fill one bucket's column with little to spare. Every drop must
    // leave no two cards overlapping, the drop must preview in place (no ghost),
    // and each card's box and label must paint together.
    // Reduced motion draws each change at once, so these checks can read the
    // drawing right after an event. Eased drawing is checked after them.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open('/marks/hierarchy/containers', '#fixed .chart svg rect.mark');
    const hSvg = '#fixed .chart svg';
    const cardLabelBox = async (label) => {
        const t = page.locator(`${hSvg} text`, { hasText: label }).first();
        await t.scrollIntoViewIfNeeded();
        return t.boundingBox();
    };
    const bucketOf = () => page.$$eval(`${hSvg} rect.mark`, (rs) => {
        const boxes = rs.map((r) => r.getBoundingClientRect()).filter((b) => b.height > 150);
        const label = [...document.querySelectorAll('#fixed .chart svg text')].find((t) => t.textContent === 'Should have');
        const lb = label.getBoundingClientRect();
        const b = boxes.find((r) => lb.x >= r.left && lb.right <= r.right);
        return b && { left: b.left, top: b.top, width: b.width, height: b.height };
    });
    const hDrops = [['Offline mode', 0.7, 0.92], ['Dark theme', 0.3, 0.8], ['Export PDF', 0.7, 0.62], ['Comments', 0.25, 0.45], ['Search', 0.55, 0.25]];
    let hGhosts = -1;
    let hOverlapAt = null;
    for (const [label, fx, fy] of hDrops) {
        const from = await cardLabelBox(label);
        const bucketRect = await bucketOf(); // measured after the scroll
        const fromX = from.x + from.width / 2, fromY = from.y + from.height / 2;
        const toX = bucketRect.left + bucketRect.width * fx, toY = bucketRect.top + bucketRect.height * fy;
        await page.mouse.move(fromX, fromY);
        await page.mouse.down();
        for (let i = 1; i <= 15; i++) {
            await page.mouse.move(fromX + (toX - fromX) * i / 15, fromY + (toY - fromY) * i / 15);
            await settled();
        }
        hGhosts = Math.max(hGhosts, await page.$$eval(`${hSvg} [data-ghost]`, (g) => g.length));
        await page.mouse.up();
        await settled();
        const cards = (await page.$eval('#fixed .chart > div', (el) => el.__chart.getData().nodes)).filter((d) => d.kind === 'card');
        const cardRects = await page.$$eval(`${hSvg} rect.mark`, (rs) => rs.map((r) => r.getBoundingClientRect())
            .filter((b) => b.height < 100).map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })));
        const hit = cardRects.some((a, i) => cardRects.slice(i + 1).some((b) =>
            a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5));
        if (hit && !hOverlapAt) hOverlapAt = `${label} (${cards.length} cards)`;
    }
    const hNesting = await page.$eval('#fixed .chart > div', (el) => el.__chart.getData().nesting);
    check('hierarchy: five cards sorted into one bucket',
        hNesting.filter((r) => r.parent === 'should').length === 5, JSON.stringify(hNesting));
    check('hierarchy: no two cards overlap after any drop', !hOverlapAt, `overlap after ${hOverlapAt}`);
    check('hierarchy: a drop previews in place, with no ghost', hGhosts === 0, `ghost nodes ${hGhosts}`);
    const hOrder = await page.$$eval(`${hSvg} rect.mark, ${hSvg} text`, (ns) => ns.map((n) => n.tagName.toLowerCase()).join(','));
    check('hierarchy: each node paints its box then its label', /^(rect,text,)*rect,text$/.test(hOrder), hOrder);

    // Moving inside a bucket previews too: the card under the dragged one is
    // drawn out of the way before the release, and the data waits.
    // Each card's drawn position, by its label (a full column swaps slots, so positions alone can't tell).
    const cardRectsNow = () => page.$$eval(`${hSvg} text`, (ts) => Object.fromEntries(ts.map((t) => {
        const b = t.getBoundingClientRect();
        return [t.textContent, { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }];
    })));
    const hDataBefore = JSON.stringify((await page.$eval('#fixed .chart > div', (el) => el.__chart.getData())).nodes);
    const hRectsBefore = await cardRectsNow();
    const hFrom = await cardLabelBox('Search');
    const hOnto = await cardLabelBox('Export PDF');
    await page.mouse.move(hFrom.x + hFrom.width / 2, hFrom.y + hFrom.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
        await page.mouse.move(hFrom.x + hFrom.width / 2 + (hOnto.x - hFrom.x) * i / 10, hFrom.y + hFrom.height / 2 + (hOnto.y - hFrom.y) * i / 10);
        await settled();
    }
    const hRectsMid = await cardRectsNow();
    const hDataMid = (await page.$eval('#fixed .chart > div', (el) => el.__chart.getData())).nodes;
    await page.mouse.up();
    await settled();
    // Other cards moved on screen, and no data but the dragged card's did.
    const hOthersMoved = ['Offline mode', 'Dark theme', 'Export PDF', 'Comments']
        .filter((k) => hRectsMid[k].x !== hRectsBefore[k].x || hRectsMid[k].y !== hRectsBefore[k].y).length;
    const hOnlySearchMoved = JSON.parse(hDataBefore).every((d) => d.id === 'c5' || JSON.stringify(hDataMid.find((m) => m.id === d.id)) === JSON.stringify(d));
    check('hierarchy: moving inside a bucket shows the other cards making room before the release',
        hOthersMoved >= 1 && hOnlySearchMoved, `moved on screen ${hOthersMoved}, data untouched ${hOnlySearchMoved}: ${JSON.stringify(hRectsBefore)} -> ${JSON.stringify(hRectsMid)}`);

    // Dragging out of a fitted group previews the group shrinking.
    await open('/marks/hierarchy', '#schema .chart svg rect.mark');
    const gSvg = '#schema .chart svg';
    const groupWidth = () => page.$$eval(`${gSvg} rect.mark`, (rs) => {
        const label = [...document.querySelectorAll('#schema .chart svg text')].find((t) => t.textContent === 'Research');
        const lb = label.getBoundingClientRect();
        const box = rs.map((r) => r.getBoundingClientRect()).filter((b) => b.left <= lb.left + lb.width / 2 && b.right >= lb.left + lb.width / 2 && b.top > lb.bottom - 4)
            .sort((p, q) => q.width - p.width)[0];
        return box ? box.width : null;
    });
    const gData = () => page.$eval('#schema .chart > div', (el) => el.__chart.getData().nodes.find((d) => d.id === 'g1').w);
    const gW0 = await groupWidth(), gD0 = await gData();
    const survey = page.locator(`${gSvg} text`, { hasText: 'Survey' }).first();
    await survey.scrollIntoViewIfNeeded();
    const surveyBox = await survey.boundingBox();
    const surveyX = surveyBox.x + surveyBox.width / 2, surveyY = surveyBox.y + surveyBox.height / 2;
    await page.mouse.move(surveyX, surveyY);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(surveyX + 200 * i / 12, surveyY - 70 * i / 12); await page.waitForTimeout(6); }
    const gWMid = await groupWidth(), gDMid = await gData();
    await page.mouse.up();
    await settled();
    const gDEnd = await gData();
    check('hierarchy: dragging out of a group shows it shrinking before the release',
        gWMid < gW0 - 2 && gDMid === gD0 && gDEnd < gD0, `drawn ${gW0} -> ${gWMid}; data ${gD0} -> ${gDMid} -> ${gDEnd}`);

    // -- A board that grows (/marks/hierarchy #arrange) --------------------
    // Lanes stack their cards (`arrange: "column"`). A drag inside a lane
    // reorders it and opens the slot mid-drag; a drop in another lane takes the
    // nearest slot, and an emptied lane returns to its schema default.
    await open('/marks/hierarchy/arrange', '#arrange .chart svg rect.mark');
    const kSvg = '#arrange .chart svg';
    const kChart = '#arrange .chart > div';
    const kLabel = async (label) => {
        const t = page.locator(`${kSvg} text`, { hasText: label }).first();
        await t.scrollIntoViewIfNeeded();
        const b = await t.boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const kDrag = async (from, to, mid) => {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12); await page.waitForTimeout(6); }
        const seen = mid ? await mid() : null;
        await page.mouse.up();
        await settled();
        return seen;
    };
    const kRows = () => page.$eval(kChart, (el) => el.__chart.getData());
    // the cards of a lane, top first (data y runs up)
    const kLane = (data, lane) => data.nesting.filter((r) => r.parent === lane)
        .map((r) => data.nodes.find((d) => d.id === r.child)).sort((p, q) => q.y - p.y).map((d) => d.label);
    const kTidy = (data) => {
        const px = (d) => ({ x0: d.x * 5.28 - d.w / 2, x1: d.x * 5.28 + d.w / 2, y0: -d.y * 3.28 - d.h / 2, y1: -d.y * 3.28 + d.h / 2 });
        const cards = data.nodes.filter((d) => d.kind === 'card').map(px);
        const overlap = cards.some((a, i) => cards.slice(i + 1).some((b) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5));
        const outside = data.nesting.some((r) => {
            const c = px(data.nodes.find((d) => d.id === r.child)), l = px(data.nodes.find((d) => d.id === r.parent));
            return c.x0 < l.x0 - 0.5 || c.x1 > l.x1 + 0.5 || c.y0 < l.y0 - 0.5 || c.y1 > l.y1 + 0.5;
        });
        return !overlap && !outside;
    };
    const kSurvey0 = await kLabel('Write survey');
    const kPilot = await kLabel('Pilot study');
    const kMid = await kDrag(kPilot, { x: kSurvey0.x, y: kSurvey0.y - 14 }, () => kLabel('Write survey'));
    const kAfter = await kRows();
    check('hierarchy arrange: dragging a card above another reorders the lane',
        JSON.stringify(kLane(kAfter, 'todo')) === JSON.stringify(['Pilot study', 'Write survey', 'Recruit']), JSON.stringify(kLane(kAfter, 'todo')));
    check('hierarchy arrange: mid-drag, the cards below open a slot',
        kMid.y > kSurvey0.y + 10, `Write survey drawn at ${kSurvey0.y} -> ${kMid.y}`);
    check('hierarchy arrange: no cards overlap, and each sits inside its lane', kTidy(kAfter), 'overlap or outside');
    const kLit = await kLabel('Literature');
    // Below Literature's centre and inside Done: a fitted lane ends 10px under its last card.
    await kDrag(await kLabel('Ethics form'), { x: kLit.x, y: kLit.y + 20 });
    const kMoved = await kRows();
    const kDoing = kMoved.nodes.find((d) => d.id === 'doing');
    check('hierarchy arrange: a card dropped in another lane takes the nearest slot',
        JSON.stringify(kLane(kMoved, 'done')) === JSON.stringify(['Literature', 'Ethics form']) && kTidy(kMoved), JSON.stringify(kLane(kMoved, 'done')));
    check('hierarchy arrange: an emptied lane returns to its schema default',
        kDoing.w === 140 && kDoing.h === 70, `doing ${kDoing.w} x ${kDoing.h}`);

    // The pack example: nothing in a pack moves until the release, and a dropped
    // circle lands beside the one it was dropped on, which stays put.
    const pChart = page.locator('#arrange .chart > div', { hasText: 'Unlikely' }).first();
    const pLabel = async (label) => {
        const t = pChart.locator('svg text', { hasText: label }).first();
        await t.scrollIntoViewIfNeeded();
        const b = await t.boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const pRows = () => pChart.evaluate((el) => el.__chart.getData());
    const pSnow0 = await pLabel('Snow');
    const pHail0 = await pLabel('Hail');
    const pBefore = await pRows();
    const pMid = await kDrag(await pLabel('Rain'), { x: pSnow0.x + 4, y: pSnow0.y + 4 }, async () => [await pLabel('Snow'), await pLabel('Hail')]);
    const pAfter = await pRows();
    const pById = (data, id) => data.nodes.find((d) => d.id === id);
    const pStill = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
    check('hierarchy pack: mid-drag, the circles in the set aimed at hold still',
        pStill(pMid[0], pSnow0) && pStill(pMid[1], pHail0), `Snow ${JSON.stringify(pSnow0)} -> ${JSON.stringify(pMid[0])}`);
    const pItems = pAfter.nesting.filter((r) => r.parent === 'unlikely').map((r) => pById(pAfter, r.child));
    const pPx = (d) => ({ x: d.x * 5.28, y: -d.y * 3, r: d.r });
    const pApart = pItems.every((a, i) => pItems.slice(i + 1).every((b) => {
        const p = pPx(a), q = pPx(b);
        return Math.hypot(p.x - q.x, p.y - q.y) >= p.r + q.r - 0.5;
    }));
    check('hierarchy pack: the dropped circle joins the set, beside the one it was dropped on',
        pItems.some((d) => d.id === 'a') && pApart && pStill(pById(pAfter, 'e'), pById(pBefore, 'e')),
        JSON.stringify(pItems.map((d) => [d.id, d.x, d.y])));

    // The packed-boxes example: a card dropped to one side of Price slides in
    // along that direction until it touches, edge to edge, and nothing overlaps.
    const bChart = page.locator('#arrange .chart > div', { hasText: 'What drives the price?' }).first();
    const bLabel = async (label) => {
        // exact: the board's title also holds "price"
        const t = bChart.locator('svg text', { hasText: new RegExp(`^${label}$`) }).first();
        await t.scrollIntoViewIfNeeded();
        const b = await t.boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    const bRows = () => bChart.evaluate((el) => el.__chart.getData());
    const bPrice = await bLabel('Price');
    await kDrag(await bLabel('Fuel'), { x: bPrice.x + 200, y: bPrice.y });
    const bAfter = await bRows();
    // in px, y down: x 0..100 over 528, y 0..100 over 308
    const bPx = (d) => ({ id: d.id, x: d.x * 5.28, y: (100 - d.y) * 3.08, hw: d.w / 2, hh: d.h / 2 });
    const bCards = bAfter.nodes.filter((d) => d.kind !== 'board').map(bPx);
    const bGap = (a, b) => Math.max(Math.abs(a.x - b.x) - a.hw - b.hw, Math.abs(a.y - b.y) - a.hh - b.hh);
    const bFuel = bCards.find((d) => d.id === 'c'), bMid = bCards.find((d) => d.id === 'price');
    check('hierarchy pack by angle: a card dropped right of Price lands beside it, at the same height',
        bFuel.x > bMid.x && Math.abs(bFuel.y - bMid.y) < 2 && Math.abs(bGap(bFuel, bMid) - 6) < 1,
        `Fuel ${JSON.stringify(bFuel)} Price ${JSON.stringify(bMid)}`);
    check('hierarchy pack by angle: no cards overlap',
        bCards.every((a, i) => bCards.slice(i + 1).every((b) => bGap(a, b) > 6 - 0.5)),
        JSON.stringify(bCards.map((d) => [d.id, Math.round(d.x), Math.round(d.y)])));

    // With motion on, the group eases to its new size: it is seen at widths in
    // between, never in one jump, and ends where the data says.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open('/marks/hierarchy', '#schema .chart svg rect.mark');
    const easeW0 = await groupWidth();
    const easeSurvey = page.locator(`${gSvg} text`, { hasText: 'Survey' }).first();
    await easeSurvey.scrollIntoViewIfNeeded();
    const easeBox = await easeSurvey.boundingBox();
    const easeX = easeBox.x + easeBox.width / 2, easeY = easeBox.y + easeBox.height / 2;
    await page.mouse.move(easeX, easeY);
    await page.mouse.down();
    const easeWidths = [];
    for (let i = 1; i <= 12; i++) { await page.mouse.move(easeX + 200 * i / 12, easeY - 70 * i / 12); easeWidths.push(await groupWidth()); }
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(16); easeWidths.push(await groupWidth()); }
    const easeWEnd = easeWidths[easeWidths.length - 1];
    const easeBetween = easeWidths.filter((w) => w < easeW0 - 1 && w > easeWEnd + 1).length;
    const easeSteps = easeWidths.map((w, i) => Math.abs(w - (i ? easeWidths[i - 1] : easeW0)));
    const easeCardPx = async () => { const b = await easeSurvey.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const easeCard = await easeCardPx();
    await page.mouse.up();
    await page.waitForTimeout(500);
    const easeWRest = await groupWidth();
    check('hierarchy motion: a group eases to its new size while a node is dragged out',
        easeWEnd < easeW0 - 2 && easeBetween >= 2 && Math.max(...easeSteps) < (easeW0 - easeWEnd) * 0.9,
        `drawn ${easeW0} -> ${easeWEnd}, in-between samples ${easeBetween}, largest step ${Math.max(...easeSteps).toFixed(1)}`);
    check('hierarchy motion: the dragged node stays on the pointer',
        Math.abs(easeCard.x - (easeX + 200)) < 2 && Math.abs(easeCard.y - (easeY - 70)) < 2, `card ${JSON.stringify(easeCard)} vs pointer ${easeX + 200},${easeY - 70}`);
    check('hierarchy motion: the layout comes to rest after the release',
        Math.abs(easeWRest - (await groupWidth())) < 0.01, `width ${easeWRest}`);
});

test('Folding a hierarchy node (/marks/hierarchy/fold #fold)', async ({ page }) => {
    // A fold writes the fold column only. Its button folds and opens, links to
    // what it hides merge, `room` and `drop` decide what happens around it, and
    // the UI layer can fold a composite glyph by a named edit.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open('/marks/hierarchy/fold', '#fold .chart svg rect.mark');
    let fSection = '#fold';
    const fChart = (n) => page.locator(`${fSection} .chart > div`).nth(n);
    const fData = (n) => fChart(n).evaluate((el) => el.__chart.getData());
    const fById = async (n) => Object.fromEntries((await fData(n)).nodes.map((d) => [d.id, d]));
    // A fold button, in viewport pixels: the circle the fold channel draws on a row.
    const fButton = (n, id) => fChart(n).evaluate((el, key) => {
        const c = el.__chart;
        const i = c.getData().nodes.findIndex((d) => d.id === key);
        const v = c.scene({ channel: 'fold', index: i }).find((s) => s.type === 'circle');
        return v ? c.toClient(v.center) : null;
    }, id);
    const fDrawn = (n, id) => fChart(n).evaluate((el, key) => {
        const c = el.__chart;
        const i = c.getData().nodes.findIndex((d) => d.id === key);
        return c.scene({ table: 'nodes', index: i }).filter((v) => v.type === 'rect').length;
    }, id);
    const fClick = async (n, id) => {
        await fChart(n).scrollIntoViewIfNeeded();
        const at = await fButton(n, id);
        if (!at) throw new Error(`no fold button on ${id}`);
        await page.mouse.click(at.x, at.y);
        await settled();
    };
    const fDrag = async (n, id, ontoId) => {
        await fChart(n).scrollIntoViewIfNeeded();
        const [from, to] = await fChart(n).evaluate((el, [a, b]) => {
            const c = el.__chart;
            const at = (key) => {
                const i = c.getData().nodes.findIndex((d) => d.id === key);
                const v = c.scene({ table: 'nodes', index: i }).find((s) => s.type === 'rect');
                return c.toClient(v.center);
            };
            return [at(a), at(b)];
        }, [id, ontoId]);
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12);
            await settled();
        }
        await page.mouse.up();
        await settled();
    };

    // -- room: 'push', drop: 'open'
    const before = await fById(0);
    check('fold: a folded node hides what it holds', before.back.folded === true && await fDrawn(0, 'api') === 0, `api rects ${await fDrawn(0, 'api')}`);
    await fClick(0, 'back');
    const opened = await fById(0);
    const others = Object.keys(before).filter((k) => k !== 'back' && k !== 'cache' && k !== 'api' && k !== 'db');
    check('fold: the + button opens it and only the fold column changes on it',
        opened.back.folded === false && opened.back.w === before.back.w && opened.back.h === before.back.h && await fDrawn(0, 'api') === 1,
        JSON.stringify(opened.back));
    check("fold: room 'push' moves a neighbour aside as it opens",
        opened.cache.x !== before.cache.x || opened.cache.y !== before.cache.y, `${JSON.stringify(before.cache)} -> ${JSON.stringify(opened.cache)}`);
    check('fold: nodes away from it hold still', others.every((k) => JSON.stringify(opened[k]) === JSON.stringify(before[k])), JSON.stringify(others));
    await fClick(0, 'front');
    const merged = await fChart(0).evaluate((el) => [...el.querySelectorAll('svg text')].map((t) => t.textContent));
    check('fold: links into a folded node merge, with their count', merged.includes('×2'), merged.join(','));
    await fDrag(0, 'logs', 'front');
    const dropped = await fData(0);
    check("fold: drop 'open' opens the node a dragged node lands in",
        dropped.nesting.some((r) => r.child === 'logs' && r.parent === 'front') && dropped.nodes.find((d) => d.id === 'front').folded === false,
        JSON.stringify(dropped.nesting));

    // -- room: 'overlap', drop: 'stay'
    const b2 = await fById(1);
    await fClick(1, 'back');
    const o2 = await fById(1);
    check("fold: room 'overlap' moves nothing as it opens",
        Object.keys(b2).every((k) => k === 'back' || JSON.stringify(o2[k]) === JSON.stringify(b2[k])) && o2.back.folded === false,
        `${JSON.stringify(b2.cache)} -> ${JSON.stringify(o2.cache)}`);
    await fClick(1, 'front');
    await fDrag(1, 'logs', 'front');
    const s2 = await fData(1);
    check("fold: drop 'stay' nests the node and keeps the node folded",
        s2.nesting.some((r) => r.child === 'logs' && r.parent === 'front') && s2.nodes.find((d) => d.id === 'front').folded === true && await fDrawn(1, 'logs') === 0,
        JSON.stringify(s2.nesting));

    // -- the UI layer folds a composite glyph by a named edit
    await open('/marks/hierarchy/ui', '#icons .chart svg rect.mark');
    fSection = '#icons';
    await fChart(0).scrollIntoViewIfNeeded();
    const theme = await fChart(0).evaluate((el) => {
        const c = el.__chart;
        const v = c.scene({ mark: 'topic/box', index: 0 }).find((s) => s.type === 'rect');
        return c.toClient({ x: v.center.x, y: v.box.y + 4 });
    });
    await page.mouse.move(theme.x, theme.y);
    await page.waitForTimeout(300);
    const foldIcon = fChart(0).locator('button[aria-label="Fold"]').first();
    check('fold: ui.actions shows a Fold icon on a theme', await foldIcon.count() > 0, 'no icon');
    if (await foldIcon.count()) {
        await foldIcon.click();
        await settled();
        const u = await fData(0);
        check('fold: the icon folds the theme', u.nodes[0].folded === true && await fDrawn(0, 'q1') === 0, JSON.stringify(u.nodes[0]));
    }

    // -- two charts over one dataset: boxes (0) and a network (1)
    await open('/structure', '#two-drawings .chart svg rect.mark');
    fSection = '#two-drawings';
    await fChart(1).scrollIntoViewIfNeeded();
    const netAt = () => fChart(1).evaluate((el) => Object.fromEntries(el.__chart.getData().nodes.map((d) => [d.id, [d.nx, d.ny]])));
    const netBefore = await netAt();
    // A press on the − that drifts onto the circle before the release still folds.
    const nb = await fButton(1, 'back');
    await page.mouse.move(nb.x, nb.y);
    await page.mouse.down();
    await page.mouse.move(nb.x + 2, nb.y + 2, { steps: 3 });
    await page.mouse.up();
    await settled();
    const linked = await fData(0);
    check('fold: a press that drifts a little still folds',
        linked.nodes.find((d) => d.id === 'back').folded === true, JSON.stringify(linked.nodes.find((d) => d.id === 'back')));
    check('fold: the other chart over the dataset folds it too', await fDrawn(0, 'api') === 0, `api rects ${await fDrawn(0, 'api')}`);
    const netCircles = (id) => fChart(1).evaluate((el, key) => {
        const c = el.__chart;
        const i = c.getData().nodes.findIndex((d) => d.id === key);
        return c.scene({ table: 'nodes', index: i }).filter((v) => v.type === 'circle' && v.channel == null).length;
    }, id);
    check('fold: the network hides what it holds', await netCircles('api') === 0 && await netCircles('back') > 0, `api ${await netCircles('api')}`);
    check('fold: a network that draws its nesting as links moves no node', JSON.stringify(await netAt()) === JSON.stringify(netBefore),
        `${JSON.stringify(netBefore)} -> ${JSON.stringify(await netAt())}`);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('Layout: flat table dodge + multi-level board (/layout)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open('/layout', '#dodge .chart svg rect.mark');
    {
        const dSvg = '#dodge .chart svg';
        const dLabel = async (label) => {
            const t = page.locator(`${dSvg} text`, { hasText: label }).first();
            await t.scrollIntoViewIfNeeded();
            const b = await t.boundingBox();
            return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        const dClarity = await dLabel('Clarity');
        const dSpeed = await dLabel('Speed');
        const dBefore = await page.$eval('#dodge .chart > div', (el) => el.__chart.getData());
        await page.mouse.move(dClarity.x, dClarity.y);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(dClarity.x + (dSpeed.x - dClarity.x) * i / 12, dClarity.y + (dSpeed.y - dClarity.y) * i / 12);
            await settled();
        }
        await page.mouse.up();
        await settled();
        const dAfter = await page.$eval('#dodge .chart > div', (el) => el.__chart.getData());
        const dRects = await page.$$eval(`${dSvg} rect.mark`, (rs) => rs.map((r) => {
            const b = r.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
        }));
        const dOverlap = dRects.some((a, i) => dRects.slice(i + 1).some((b) =>
            a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5));
        const speedMoved = dAfter[1].x !== dBefore[1].x || dAfter[1].y !== dBefore[1].y;
        check('layout dodge (flat table): dropping a card onto another pushes the other clear',
            speedMoved && !dOverlap, `speed ${JSON.stringify(dBefore[1])} -> ${JSON.stringify(dAfter[1])}, overlap=${dOverlap}`);

        const cSvg = '#composing .chart svg';
        const cLabel = async (label) => {
            const t = page.locator(`${cSvg} text`, { hasText: label }).first();
            await t.scrollIntoViewIfNeeded();
            const b = await t.boundingBox();
            return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        const cBefore = await page.$eval('#composing .chart > div', (el) => el.__chart.getData());
        const todoBefore = cBefore.nodes.find((d) => d.id === 'todo');
        const cPilot = await cLabel('Pilot');
        const cRecruit = await cLabel('Recruit');
        await page.mouse.move(cPilot.x, cPilot.y);
        await page.mouse.down();
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(cPilot.x + (cRecruit.x - cPilot.x) * i / 12, cPilot.y + (cRecruit.y + 16 - cPilot.y) * i / 12);
            await settled();
        }
        await page.mouse.up();
        await settled();
        const cAfter = await page.$eval('#composing .chart > div', (el) => el.__chart.getData());
        const todoAfter = cAfter.nodes.find((d) => d.id === 'todo');
        const pilotNested = cAfter.nesting.some((r) => r.child === 'c3' && r.parent === 'todo');
        check('layout composing: fit:"y" grows lane vertically while preserving width',
            pilotNested && todoAfter.h > todoBefore.h + 10 && Math.abs(todoAfter.w - todoBefore.w) < 0.5,
            `nested=${pilotNested}, todo ${todoBefore.w}x${todoBefore.h} -> ${todoAfter.w}x${todoAfter.h}`);

        // A network layout settles on release, in the same undo step. Under
        // place: 'all' a drop reorders siblings; under place: 'new' nothing else moves.
        const dragLabel = async (svg, from, to, dy) => {
            const at = async (label) => {
                const t = page.locator(`${svg} text`, { hasText: label }).first();
                await t.scrollIntoViewIfNeeded();
                const b = await t.boundingBox();
                return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
            };
            const a = await at(from), b = await at(to);
            await page.mouse.move(a.x, a.y);
            await page.mouse.down();
            for (let i = 1; i <= 12; i++) {
                await page.mouse.move(a.x + (b.x - a.x) * i / 12, a.y + (b.y + dy - a.y) * i / 12);
                await settled();
            }
            await page.mouse.up();
            await settled();
        };
        await open('/marks/network/layouts', '#network .chart svg');
        const tChart = '#network .chart > div:has(text:text-is("Hiking"))';
        const tRows = () => page.$eval(tChart, (el) => Object.fromEntries(el.__chart.getData().ideas.map((d) => [d.id, d])));
        const tBefore = await tRows();
        await dragLabel(`${tChart} svg`, 'Hiking', 'Museums', 40);
        const tAfter = await tRows();
        check('layout.network.tree place:"all": dropping a node below its sibling swaps their order',
            tBefore.hike.y > tBefore.museum.y && tAfter.hike.y < tAfter.museum.y && Math.abs(tAfter.hike.x - tAfter.museum.x) < 0.01,
            `hike ${JSON.stringify(tBefore.hike)} -> ${JSON.stringify(tAfter.hike)}, museum ${JSON.stringify(tAfter.museum)}`);
        await page.$eval(tChart, (el) => el.__chart.undo());
        await settled();
        const tUndone = await tRows();
        check('layout.network.tree: one undo takes back the drop and the re-layout',
            tUndone.hike.y === tBefore.hike.y && tUndone.museum.y === tBefore.museum.y,
            `hike ${JSON.stringify(tUndone.hike)}`);

        const fChart = '#place .chart > div';
        const fRows = () => page.$eval(fChart, (el) => el.__chart.getData().concepts);
        const fBefore = await fRows();
        await dragLabel(`${fChart} svg`, 'Forests', 'Oceans', -60);
        const fAfter = await fRows();
        const fOthers = fAfter.filter((d, i) => d.id !== 'forest' && (d.x !== fBefore[i].x || d.y !== fBefore[i].y));
        const fMoved = fAfter.find((d) => d.id === 'forest').y !== fBefore.find((d) => d.id === 'forest').y;
        check('layout.network.force place:"new": a dragged node moves and nothing else does',
            fMoved && fOthers.length === 0, `moved others: ${fOthers.map((d) => d.id).join(', ') || 'none'}`);
    }
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('A data model: list rows and tables placed by their fields (/marks/hierarchy/arrange #lists)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open('/marks/hierarchy/arrange', '#lists .chart svg rect.mark');
    await page.locator('#lists .chart').first().scrollIntoViewIfNeeded();
    // Each row's drawn box, by node id, in client pixels.
    const boxes = () => page.$eval('#lists .chart > div', (e) => {
        const c = e.__chart;
        const nodes = c.getData().nodes;
        const out = {};
        for (const v of c.scene()) {
            if (v.table !== 'nodes' || v.type !== 'rect' || !v.box || v.index == null) continue;
            const a = c.toClient({ x: v.box.x, y: v.box.y });
            const b = c.toClient({ x: v.box.x + v.box.width, y: v.box.y + v.box.height });
            out[nodes[v.index].id] = { left: a.x, top: a.y, right: b.x, bottom: b.y };
        }
        return out;
    });
    const b0 = await boxes();
    const fieldsOf = (t, b) => Object.keys(b).filter((k) => k.startsWith(`${t}.`));
    const spans = ['users', 'orders', 'products'].every((t) => fieldsOf(t, b0).every((f) =>
        Math.abs(b0[f].left - b0[t].left) < 1 && Math.abs(b0[f].right - b0[t].right) < 1
        && b0[f].top >= b0[t].top - 0.5 && b0[f].bottom <= b0[t].bottom + 0.5));
    check('stretch: every field row spans its table', spans, JSON.stringify(b0));
    check('layered: the tables are placed by the links between their fields, one rank below the other',
        b0.products.top > b0.users.bottom && b0.orders.top > b0.products.bottom, JSON.stringify({ users: b0.users, products: b0.products, orders: b0.orders }));
    // -- The relationships: elbows from wall to wall, crow's feet, labels clear of the tables
    // Each link's route, label and marker count, with the client boxes of its two fields.
    const erLinks = () => page.$eval('#lists .chart > div', (e) => {
        const c = e.__chart;
        const client = (p) => c.toClient({ x: p[0], y: p[1] });
        return c.getData().links.map((l, i) => {
            const views = c.scene({ table: 'links', index: i });
            const line = views.find((v) => v.route);
            const marks = views.filter((v) => v.type === 'path').length;
            return {
                source: l.source, target: l.target,
                route: line ? line.route.map(client) : [],
                label: line && line.labelPoint ? c.toClient(line.labelPoint) : null,
                paths: marks,
            };
        });
    });
    const tables = ['users', 'products', 'orders'];
    const crossesTable = (route, b, skip) => tables.filter((t) => !skip.includes(t)).some((t) => route.slice(1).some((q, k) => {
        const p = route[k];
        const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), y0 = Math.min(p.y, q.y), y1 = Math.max(p.y, q.y);
        return x0 < b[t].right - 0.5 && x1 > b[t].left + 0.5 && y0 < b[t].bottom - 0.5 && y1 > b[t].top + 0.5;
    }));
    const onWall = (pt, f) => (Math.abs(pt.x - f.left) < 1.5 || Math.abs(pt.x - f.right) < 1.5)
        && Math.abs(pt.y - (f.top + f.bottom) / 2) < 1;
    const erTidy = (ls, b) => ls.every((l) => l.route.length > 2
        && onWall(l.route[0], b[l.source]) && onWall(l.route[l.route.length - 1], b[l.target])
        && !crossesTable(l.route, b, [l.source.split('.')[0], l.target.split('.')[0]]));
    const l0 = await erLinks();
    check('data model: each link leaves its field at the table\'s wall, level with the row, and crosses no other table',
        l0.length === 3 && erTidy(l0, b0), JSON.stringify(l0.map((l) => [l.source, l.target, l.route[0], l.route[l.route.length - 1]])));
    // Line, hit path, and a crow's foot of two or more parts at each end.
    check('data model: each link draws a marker of several parts at both ends', l0.every((l) => l.paths >= 6), JSON.stringify(l0.map((l) => l.paths)));
    check('data model: no label sits on a table', l0.every((l) => l.label && !tables.some((t) =>
        l.label.x > b0[t].left && l.label.x < b0[t].right && l.label.y > b0[t].top && l.label.y < b0[t].bottom)), JSON.stringify(l0.map((l) => l.label)));
    // Users and products are stacked: their link loops round one side.
    const sells = l0.find((l) => l.target === 'products.seller_id');
    const sellsSide = (pt, f) => (Math.abs(pt.x - f.right) < 1.5 ? 'right' : 'left');
    check('data model: a link between stacked tables leaves and enters on one side',
        sells && sellsSide(sells.route[0], b0['users.id']) === sellsSide(sells.route[sells.route.length - 1], b0['products.seller_id']),
        JSON.stringify(sells && [sells.route[0], sells.route[sells.route.length - 1]]));
    // -- Dragging a table carries its rows, and the links stay tidy
    const from = { x: (b0.orders.left + b0.orders.right) / 2, y: b0.orders.top + 8 };
    await drag(from, { x: from.x + 40, y: from.y + 30 });
    const b1 = await boxes();
    const l1 = await erLinks();
    check('data model: after a drag, the links still meet their rows at the walls and cross no other table',
        erTidy(l1, b1), JSON.stringify(l1.map((l) => [l.source, l.target, l.route[0], l.route[l.route.length - 1]])));
    const moved = (id) => ({ dx: b1[id].left - b0[id].left, dy: b1[id].top - b0[id].top });
    const m = moved('orders');
    check('drag: the table moves', Math.abs(m.dx - 40) < 2 && Math.abs(m.dy - 30) < 2, JSON.stringify(m));
    check('drag: its rows move with it', fieldsOf('orders', b1).every((f) => {
        const d = moved(f);
        return Math.abs(d.dx - m.dx) < 0.5 && Math.abs(d.dy - m.dy) < 0.5;
    }));
    check('drag: the other tables stay', Math.abs(moved('users').dx) < 0.5 && Math.abs(moved('products').dy) < 0.5);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});

test('A group keeps its corner when a card is dropped in it (/diagrams #architecture, /marks/hierarchy/arrange #arrange)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Each node's drawn box by id, in client pixels.
    const boxes = (id) => page.$eval(`#${id} .chart > div`, (e) => {
        const c = e.__chart;
        const out = {};
        c.getData().nodes.forEach((d, i) => {
            const v = c.scene({ table: 'nodes', index: i }).filter((s) => s.box && s.type === 'rect')
                .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
            if (!v) return;
            const a = c.toClient({ x: v.box.x, y: v.box.y });
            out[d.id] = { x: a.x, y: a.y, w: v.box.width, h: v.box.height };
        });
        return out;
    });
    const parentOf = (id, child) => page.$eval(`#${id} .chart > div`, (e, child) =>
        (e.__chart.getData().nesting.find((r) => r.child === child) || {}).parent, child);
    const same = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
    // Press a card's body, and drop it at `to`.
    const dropCard = async (b, to) => {
        await page.mouse.move(b.x + 20, b.y + b.h / 2 + 3);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 10 });
        await page.mouse.up();
        await settled();
    };

    await open('/diagrams', '#architecture .chart svg');
    await page.locator('#architecture .chart').first().scrollIntoViewIfNeeded();
    const a0 = await boxes('architecture');
    await dropCard(a0.auth, { x: a0.auth.x + 20, y: a0.auth.y + a0.auth.h / 2 + 3 });
    const a1 = await boxes('architecture');
    check('architecture: a card dropped where it was moves nothing',
        Object.keys(a0).every((k) => same(a0[k], a1[k]) && Math.abs(a0[k].h - a1[k].h) < 0.01), JSON.stringify({ a0: a0.backend, a1: a1.backend }));
    // Into the data group, a little right of its cards and level with its last one.
    await dropCard(a1.orders, { x: a1.kafka.x + 29, y: a1.kafka.y + a1.kafka.h / 2 + 3 });
    const a2 = await boxes('architecture');
    check('architecture: the card joins the group it was dropped in', (await parentOf('architecture', 'orders')) === 'data');
    check('architecture: the group it joins keeps its top-left and grows down',
        same(a2.data, a1.data) && a2.data.h > a1.data.h + 40, JSON.stringify({ before: a1.data, after: a2.data }));
    check('architecture: the group it left keeps its top-left and shrinks',
        same(a2.backend, a1.backend) && a2.backend.h < a1.backend.h - 40, JSON.stringify({ before: a1.backend, after: a2.backend }));
    check('architecture: the card snaps into line with the others', Math.abs(a2.orders.x - a2.kafka.x) < 0.01, JSON.stringify([a2.orders, a2.kafka]));
    check('architecture: no other group moves', same(a2.clients, a1.clients) && Math.abs(a2.clients.h - a1.clients.h) < 0.01);

    // -- A kanban card dropped in another lane
    await open('/marks/hierarchy/arrange', '#arrange .chart svg');
    await page.locator('#arrange .chart').first().scrollIntoViewIfNeeded();
    const k0 = await boxes('arrange');
    await dropCard(k0.a, { x: k0.doing.x + 30, y: k0.doing.y + k0.doing.h - 6 });
    const k1 = await boxes('arrange');
    check('kanban: the card moves to the lane it was dropped in', (await parentOf('arrange', 'a')) === 'doing');
    check('kanban: every lane keeps its top-left', ['todo', 'doing', 'done'].every((l) => same(k0[l], k1[l])),
        JSON.stringify(['todo', 'doing', 'done'].map((l) => [k0[l], k1[l]])));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});
