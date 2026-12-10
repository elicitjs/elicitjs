// Hierarchies: containers, folding, eased layout and a data model's links.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, drag } from './kit.mjs';

test('Sorting cards into a fixed bucket (/marks/hierarchy/containers #fixed)', async ({ page }) => {
    // Five cards dropped one by one into one bucket's column, by a real pointer.
    // Reduced motion draws each change at once, so the check can read the data
    // right after an event. Eased drawing is checked after it.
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
        await page.mouse.up();
        await settled();
    }
    const hNesting = await page.$eval('#fixed .chart > div', (el) => el.__chart.getData().nesting);
    check('hierarchy: five cards sorted into one bucket',
        hNesting.filter((r) => r.parent === 'should').length === 5, JSON.stringify(hNesting));

    // With motion on, the group eases to its new size: it is seen at widths in
    // between, never in one jump, and ends where the data says.
    const gSvg = '#schema .chart svg';
    const groupWidth = () => page.$$eval(`${gSvg} rect.mark`, (rs) => {
        const label = [...document.querySelectorAll('#schema .chart svg text')].find((t) => t.textContent === 'Research');
        const lb = label.getBoundingClientRect();
        const box = rs.map((r) => r.getBoundingClientRect()).filter((b) => b.left <= lb.left + lb.width / 2 && b.right >= lb.left + lb.width / 2 && b.top > lb.bottom - 4)
            .sort((p, q) => q.width - p.width)[0];
        return box ? box.width : null;
    });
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
    // The fold button opens a node by a real click, the UI layer folds a composite
    // glyph by a named edit, and a press that drifts a little still folds.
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

    const before = await fById(0);
    await fClick(0, 'back');
    const opened = await fById(0);
    check('fold: the + button opens it and only the fold column changes on it',
        opened.back.folded === false && opened.back.w === before.back.w && opened.back.h === before.back.h && await fDrawn(0, 'api') === 1,
        JSON.stringify(opened.back));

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
    // -- The relationships: elbows from wall to wall, labels clear of the tables
    // Each link's route and label, with the client boxes of its two fields.
    const erLinks = () => page.$eval('#lists .chart > div', (e) => {
        const c = e.__chart;
        const client = (p) => c.toClient({ x: p[0], y: p[1] });
        return c.getData().links.map((l, i) => {
            const views = c.scene({ table: 'links', index: i });
            const line = views.find((v) => v.route);
            return {
                source: l.source, target: l.target,
                route: line ? line.route.map(client) : [],
                label: line && line.labelPoint ? c.toClient(line.labelPoint) : null,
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
    check('data model: no label sits on a table', l0.every((l) => l.label && !tables.some((t) =>
        l.label.x > b0[t].left && l.label.x < b0[t].right && l.label.y > b0[t].top && l.label.y < b0[t].bottom)), JSON.stringify(l0.map((l) => l.label)));
    // Users and products are stacked: their link loops round one side.
    const sells = l0.find((l) => l.target === 'products.seller_id');
    const sellsSide = (pt, f) => (Math.abs(pt.x - f.right) < 1.5 ? 'right' : 'left');
    check('data model: a link between stacked tables leaves and enters on one side',
        sells && sellsSide(sells.route[0], b0['users.id']) === sellsSide(sells.route[sells.route.length - 1], b0['products.seller_id']),
        JSON.stringify(sells && [sells.route[0], sells.route[sells.route.length - 1]]));
    // -- After a drag of a table, the links stay tidy
    const from = { x: (b0.orders.left + b0.orders.right) / 2, y: b0.orders.top + 8 };
    await drag(from, { x: from.x + 40, y: from.y + 30 });
    const b1 = await boxes();
    const l1 = await erLinks();
    check('data model: after a drag, the links still meet their rows at the walls and cross no other table',
        erTidy(l1, b1), JSON.stringify(l1.map((l) => [l.source, l.target, l.route[0], l.route[l.route.length - 1]])));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});
