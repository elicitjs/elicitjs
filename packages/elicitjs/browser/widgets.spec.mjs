// Widgets: the correlation preset, the matrix probe, the ranking card and the designs.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, data, at, drag } from './kit.mjs';

test('Line + Cone: the correlation preset', async ({ page }) => {
    // Two probe clicks, no handles at all: with no node to read a channel tag
    // off, an edit that insisted on one could never fire. The pinned intercept
    // must also survive — a stray write would add an `intercept` column to the
    // elicited data.
    await open('/widgets', '#linecone .chart svg');
    const coneChart = page.locator('#linecone .chart').first().locator(':scope > div').first();
    const coneRows = () => coneChart.evaluate((e) => e.__chart.getData());
    const coneStage = () => coneChart.evaluate((e) => e.__chart.getStage());
    await coneChart.scrollIntoViewIfNeeded();
    check('lineCone: starts at stage 0', (await coneStage()) === 0);

    const coneSvg = await coneChart.locator('svg').boundingBox();
    const aimX = coneSvg.x + coneSvg.width * 0.72;
    const aimY = coneSvg.y + coneSvg.height * 0.32;
    await page.mouse.move(aimX, aimY);
    await settled();
    await page.mouse.click(aimX, aimY);
    await settled();
    const afterAim = await coneRows();
    check('lineCone: the first click committed r', afterAim[0].r !== 0, `r = ${afterAim[0].r}`);
    check('lineCone: and advanced the stage', (await coneStage()) === 1);

    // Stage 1 opens the cone. The gesture is declared on the LINE, but the band
    // is what shows it, so hovering has to ghost a sibling feature's nodes —
    // otherwise half the glyph sits frozen until the click and the reader is
    // aiming blind. The committed spread is still 0 here, so every band node on
    // screen is a ghost.
    await page.mouse.move(aimX, aimY + 40, { steps: 4 });
    await settled();
    const ghostFan = await coneChart.locator('svg line[data-ghost]').count();
    const stillZero = (await coneRows())[0].spread;
    check('lineCone: hovering ghosts the BAND, not just the line',
        ghostFan > 1, `${ghostFan} ghost band lines`);
    check('lineCone: the ghost committed nothing', stillZero === 0, `spread = ${stillZero}`);

    await page.mouse.click(aimX, aimY + 40);
    await settled();
    const afterOpen = await coneRows();
    check('lineCone: the second click committed spread', afterOpen[0].spread > 0,
        `spread = ${afterOpen[0].spread}`);
    check('lineCone: it FROZE r (stage 0 is gated off)', afterOpen[0].r === afterAim[0].r,
        `r ${afterAim[0].r} -> ${afterOpen[0].r}`);
    check('lineCone: the pinned intercept wrote no column',
        !('intercept' in afterOpen[0]), Object.keys(afterOpen[0]).join(','));
    check('lineCone: and advanced past the last stage', (await coneStage()) === 2);
});

test('Probe on a matrix: no flicker, no stale preview', async ({ page }) => {
    // The matrix was the worst case: substituting the whole dataset for a hover
    // rebuilt every committed cell, so they jumped. Now a hover only ADDS a ghost
    // of the touched cell; committed cells never move, and leaving clears it.
    await open('/widgets', '#matrix .chart svg');
    // The matrix section shows the widget; .first() is defensive if that changes.
    const mxChart = page.locator('#matrix .chart').first();
    const mxEl = '#matrix .chart > div';
    const mxLen = () => page.$eval(mxEl, (e) => e.__chart.getData().length);
    await mxChart.locator('svg').scrollIntoViewIfNeeded();
    await settled();
    const mxBox = await mxChart.locator('svg').boundingBox();
    const lenBefore = await mxLen();
    await page.mouse.move(mxBox.x + mxBox.width * 0.5, mxBox.y + mxBox.height * 0.5);
    await settled();
    const lenHover = await mxLen();
    const mxGhosts = await mxChart.locator('svg [data-ghost]').count();
    check('matrix: hovering a cell does NOT commit', lenHover === lenBefore, `len ${lenBefore} -> ${lenHover}`);
    check('matrix: hovering a cell shows a ghost preview', mxGhosts > 0, `ghosts=${mxGhosts}`);
    await page.mouse.move(mxBox.x - 30, mxBox.y - 30);   // leave the plane
    await settled();
    const mxGone = await mxChart.locator('svg [data-ghost]').count();
    check('matrix: leaving clears the ghost (no stale preview)', mxGone === 0, `ghosts=${mxGone}`);
});

test('Widgets: the ranking card, its motion, and the designs', async ({ page }) => {
    // A card is a glyph whose body alone takes the drag, so a press on its
    // label must reach the body. With motion on, the grabbed card is drawn at
    // the pointer and the others ease to their slots; with reduced motion,
    // cards only ever sit on slots. None of this shows in a unit test's
    // synthetic events: it needs real pointer capture and real frames.
    { // own scope: the names below are common ones in this file
        const rkItems = ['Cost', 'Speed', 'Quality', 'Risk'];
        const rkEl = '#ranking .chart > div';   // the first chart in the section: the widget
        const rkOrder = () => page.$eval(rkEl, (e) => e.__chart.getData().slice()
            .sort((a, b) => a.rank - b.rank).map((d) => d.item).join(','));
        const rkLabels = () => page.$eval(rkEl, (e, items) => Object.fromEntries([...e.querySelectorAll('text')]
            .filter((t) => items.includes(t.textContent))
            .map((t) => { const b = t.getBoundingClientRect(); return [t.textContent, b.top + b.height / 2]; })), rkItems);
        // Press on the "Cost" LABEL and drag it 1.6 slots down, sampling each frame.
        const rkDrag = async () => {
            await open('/widgets', '#ranking .chart svg rect.mark');
            await page.locator(`${rkEl} svg`).first().scrollIntoViewIfNeeded();
            await settled();
            const start = await rkLabels();
            const step = start.Speed - start.Cost;
            const label = page.locator(`${rkEl} svg text`, { hasText: 'Cost' }).first();
            const box = await label.boundingBox();
            const x = box.x + box.width / 2, y = box.y + box.height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            const samples = [];
            for (let i = 1; i <= 14; i++) {
                const at = y + step * 1.6 * i / 14;
                await page.mouse.move(x, at);
                await settled();
                samples.push({ pointer: at, ...(await rkLabels()) });
            }
            return { start, step, samples };
        };

        const rk = await rkDrag();
        const rkMid = await rkOrder();
        check('ranking: a press on a card\'s label drags the card (the label is inert)',
            rkMid === 'Speed,Quality,Cost,Risk', `order mid-drag ${rkMid}`);
        const rkOff = Math.max(...rk.samples.map((m) => Math.abs(m.Cost - m.pointer)));
        check('ranking motion: the grabbed card stays on the pointer', rkOff < 2, `largest offset ${rkOff.toFixed(2)}px`);
        const rkSpeed = rk.samples.map((m) => m.Speed);
        const rkBetween = rkSpeed.filter((v) => v < rk.start.Speed - 1 && v > rk.start.Cost + 1).length;
        const rkSteps = rkSpeed.map((v, i) => Math.abs(v - (i ? rkSpeed[i - 1] : rk.start.Speed)));
        // Samples are a round trip apart, so a slow machine sees few of them: a
        // jump is one step of nearly the whole way, with nothing in between.
        check('ranking motion: the next card eases into the freed slot',
            rkBetween >= 2 && Math.max(...rkSteps) < rk.step * 0.9,
            `in-between samples ${rkBetween}, largest step ${Math.max(...rkSteps).toFixed(1)} of ${rk.step}`);
        await page.waitForTimeout(450);
        const rkHeld = await rkLabels();
        check('ranking motion: the others come to rest on their slots while the card is held',
            Math.abs(rkHeld.Speed - rk.start.Cost) < 0.5 && Math.abs(rkHeld.Quality - rk.start.Speed) < 0.5,
            `Speed ${rkHeld.Speed} (slot ${rk.start.Cost}), Quality ${rkHeld.Quality} (slot ${rk.start.Speed})`);
        await page.mouse.up();
        const rkHome = [];
        for (let i = 0; i < 5; i++) { await page.waitForTimeout(16); rkHome.push((await rkLabels()).Cost); }
        await page.waitForTimeout(500);
        const rkEnd = await rkLabels();
        check('ranking motion: the released card eases into its slot',
            Math.abs(rkHome[0] - rk.start.Quality) > 1 && Math.abs(rkEnd.Cost - rk.start.Quality) < 0.5,
            `first frame ${rkHome[0].toFixed(1)}, slot ${rk.start.Quality}, at rest ${rkEnd.Cost}`);
        await page.$eval(rkEl, (e) => e.__chart.undo());
        await page.waitForTimeout(500);
        const rkUndone = await rkLabels();
        check('ranking: one undo restores the order, and the drawing follows',
            (await rkOrder()) === rkItems.join(',') && Math.abs(rkUndone.Cost - rk.start.Cost) < 0.5,
            `order ${await rkOrder()}, Cost at ${rkUndone.Cost} (slot ${rk.start.Cost})`);

        // Reduced motion: the same drag, and the card is only ever drawn on a slot.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const still = await rkDrag();
        const slots = Object.values(still.start);
        const offSlot = still.samples.filter((m) => !slots.some((v) => Math.abs(v - m.Cost) < 0.5)).length;
        await page.mouse.up();
        check('ranking, reduced motion: the card steps from slot to slot',
            offSlot === 0 && (await rkOrder()) === 'Speed,Quality,Cost,Risk', `${offSlot} samples off a slot; order ${await rkOrder()}`);
        await page.emulateMedia({ reducedMotion: 'no-preference' });

        // The designs: the same click answers in each, on a row or on a block.
        await open('/widgets', '#designs .chart svg');
        const dsChartEl = (n) => page.locator('#designs .chart > div').nth(n);
        const dsAnswers = (n) => dsChartEl(n).evaluate((e) => e.__chart.getData().map((d) => d.choice).sort().join(','));
        const dsClick = async (n, text) => {
            const t = dsChartEl(n).locator('svg text', { hasText: text }).first();
            await t.scrollIntoViewIfNeeded();
            const b = await t.boundingBox();
            await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
            await settled();
        };
        await dsClick(0, 'Cheap');
        const dsTwo = await dsAnswers(0);
        await dsClick(0, 'Reliable');
        const dsThird = await dsAnswers(0);
        await dsClick(0, 'Fast');
        check('designs: a click on a boxed row toggles it, and a third pick is refused',
            dsTwo === 'Cheap,Fast' && dsThird === 'Cheap,Fast' && (await dsAnswers(0)) === 'Cheap',
            `after one click ${dsTwo}; after a third ${dsThird}; after un-picking ${await dsAnswers(0)}`);
        await dsClick(1, 'Neutral');
        check('designs: a click on a block moves the answer to it', (await dsAnswers(1)) === 'Neutral', `answer ${await dsAnswers(1)}`);

        // Probability tokens: a click drops a token, Alt-click on one removes it,
        // and a plain click on one never does.
        await open('/widgets', '#more .chart svg');
        const tkCharts = page.locator('#more .chart > div');
        let tkAt = -1;
        for (let n = 0; n < await tkCharts.count(); n++) {
            const isTokens = await tkCharts.nth(n).evaluate((e) => {
                const s = e.__chart && e.__chart.getSchema();
                return !!(s && s.bin && Array.isArray(s.bin.domain) && s.bin.domain.includes('Med'));
            });
            if (isTokens) { tkAt = n; break; }
        }
        check('tokens: the probabilityTokens example is on /widgets#more', tkAt >= 0);
        if (tkAt >= 0) {
            const tk = tkCharts.nth(tkAt);
            const tkCount = () => tk.evaluate((e) => e.__chart.getData().length);
            await tk.scrollIntoViewIfNeeded();
            const box = await tk.locator('svg').boundingBox();
            const midX = box.x + box.width / 2;
            await page.mouse.move(midX, box.y + box.height * 0.6);
            await settled();
            await page.mouse.click(midX, box.y + box.height * 0.6);
            await settled();
            await page.mouse.click(midX, box.y + box.height * 0.6);
            await settled();
            const placed = await tkCount();
            check('tokens: two clicks in a bin drop two tokens', placed === 2, `${placed} tokens`);
            // A placed token, not the empty ring that marks the next slot.
            const tokenAt = () => tk.evaluate((e) => {
                const c = e.__chart;
                const v = c.scene({ mark: 'tokens' }).find((s) => s.index != null);
                return v ? c.toClient(v.center) : null;
            });
            const dot = await tokenAt();
            await page.mouse.click(dot.x, dot.y);
            await settled();
            const afterPlain = await tkCount();
            check('tokens: a plain click on a token does not remove it', afterPlain >= placed, `${placed} -> ${afterPlain}`);
            const dot2 = await tokenAt();
            await page.keyboard.down('Alt');
            await page.mouse.click(dot2.x, dot2.y);
            await page.keyboard.up('Alt');
            await settled();
            check('tokens: Alt-click on a token removes it', (await tkCount()) === afterPlain - 1, `${afterPlain} -> ${await tkCount()}`);
        }
    }
});
