// Widgets: the matrix probe, the ranking card, the designs and the tokens.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, data, at, drag, near, buttons, menuRows, chartOf } from './kit.mjs';

test('Probe on a matrix: no flicker, no stale preview', async ({ page }) => {
    // The matrix was the worst case: substituting the whole dataset for a hover
    // rebuilt every committed cell, so they jumped. Now a hover only ADDS a ghost
    // of the touched cell; committed cells never move, and leaving clears it.
    await open('/widgets', '#matrix .chart svg');
    // The matrix section shows the widget; .first() is defensive if that changes.
    const mxChart = page.locator('#matrix .chart').first();
    await mxChart.locator('svg').scrollIntoViewIfNeeded();
    await settled();
    const mxBox = await mxChart.locator('svg').boundingBox();
    await page.mouse.move(mxBox.x + mxBox.width * 0.5, mxBox.y + mxBox.height * 0.5);
    await settled();
    const mxGhosts = await mxChart.locator('svg [data-ghost]').count();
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
            const afterPlain = await tkCount();
            const dot2 = await tokenAt();
            await page.keyboard.down('Alt');
            await page.mouse.click(dot2.x, dot2.y);
            await page.keyboard.up('Alt');
            await settled();
            check('tokens: Alt-click on a token removes it', (await tkCount()) === afterPlain - 1, `${afterPlain} -> ${await tkCount()}`);
        }
    }
});

test('Board widgets: the kanban preset adds and moves cards, the diagram presets show their icons', async ({ page }) => {
    // A preset is HTML laid over the chart, placed from measured boxes, so only
    // a real browser shows the + under the right column.
    await open('/widgets/diagrams', '#kanban .chart svg');
    await page.locator('#kanban .chart svg').first().scrollIntoViewIfNeeded();
    await settled();
    const parentOf = (rows, id) => rows.nesting.find((l) => l.child === id)?.parent;

    // -- Kanban: + under "Done" adds a card to it
    const done = await page.$eval('#kanban .chart > div', (e) => {
        const v = e.__chart.scene({ mark: 'column/box' }).find((s) => s.datum.id === 'done');
        const p = e.__chart.toClient({ x: v.center.x, y: v.box.y + v.box.height - 6 });
        return { x: p.x, y: p.y };
    });
    await near(done);
    let plus = null;
    for (let k = 0; k < 20 && !plus; k++) {
        plus = (await buttons('kanban')).find((b) => b.label === 'Add a card') || null;
        if (!plus) await page.waitForTimeout(50);
    }
    check('kanban: hovering a column shows "Add a card"', !!plus, JSON.stringify(await buttons('kanban')));
    if (plus) {
        await page.mouse.move(plus.x, plus.y, { steps: 3 });
        await page.mouse.click(plus.x, plus.y);
        await settled();
        const rows = await data('kanban');
        const added = rows.nodes.find((d) => d.kind === 'card' && d.label === 'New card');
        check('kanban: the new card joins the column the + is under', added && parentOf(rows, added.id) === 'done', JSON.stringify(added));
    }

    // -- Kanban: drag a card into another column
    const card = await at('kanban', { mark: 'card/box' });
    const doing = await page.$eval('#kanban .chart > div', (e) => {
        const v = e.__chart.scene({ mark: 'column/box' }).find((s) => s.datum.id === 'doing');
        return e.__chart.toClient(v.center);
    });
    const firstCard = (await data('kanban')).nodes.find((d) => d.kind === 'card').id;
    await drag(card, doing);
    check('kanban: a card dragged onto another column moves into it', parentOf(await data('kanban'), firstCard) === 'doing',
        JSON.stringify((await data('kanban')).nesting));

    // -- Data model: hovering a table shows its + and bin
    const dm = page.locator('#data-model .chart > div').first();
    await dm.scrollIntoViewIfNeeded();
    await settled();
    const table = await dm.evaluate((e) => {
        const v = e.__chart.scene({ mark: 'table/box' })[0];
        return e.__chart.toClient({ x: v.center.x, y: v.box.y + 8 });
    });
    await near(table);
    // The icons fade in (`motion`), so look for them for up to a second.
    let labels = [];
    for (let k = 0; k < 20 && !labels.includes('Add a field'); k++) {
        labels = (await buttons('data-model')).map((b) => b.label);
        if (!labels.includes('Add a field')) await page.waitForTimeout(50);
    }
    check('dataModel: hovering a table shows "Add a field" and "Remove table"',
        labels.includes('Add a field') && labels.includes('Remove table'), JSON.stringify(labels));
});


test('Board widgets: the whiteboard toolbar adds and recolours notes, the card sort and decision tree take their gestures', async ({ page }) => {
    // The toolbar and the + icons are HTML placed from measured boxes; a card's
    // drop lands on measured containers. Only a real browser shows both.
    await open('/widgets/diagrams', '#whiteboard .chart svg');
    const show = async (id) => {
        await page.locator(`${chartOf(id)}`).first().scrollIntoViewIfNeeded();
        await settled();
    };
    // The icons fade in (`motion`), so look for one for up to a second.
    const findButton = async (id, label) => {
        for (let k = 0; k < 20; k++) {
            const b = (await buttons(id)).find((x) => x.label === label);
            if (b) return b;
            await page.waitForTimeout(50);
        }
        return null;
    };

    // -- Whiteboard: the toolbar adds a sticky, a swatch recolours the selected note
    await show('whiteboard');
    const before = (await data('whiteboard')).notes.length;
    const addSticky = await findButton('whiteboard', 'Add a sticky');
    check('whiteboard: the toolbar shows "Add a sticky"', !!addSticky, JSON.stringify(await buttons('whiteboard')));
    if (addSticky) {
        await page.mouse.click(addSticky.x, addSticky.y);
        await settled();
        check('whiteboard: "Add a sticky" adds a note', (await data('whiteboard')).notes.length === before + 1);
    }
    const note = await at('whiteboard', { mark: 'note/body', index: 0 });
    await page.mouse.click(note.x, note.y);
    await settled();
    const pink = await findButton('whiteboard', 'Pink');
    if (pink) {
        await page.mouse.click(pink.x, pink.y);
        await settled();
    }
    check('whiteboard: a swatch recolours the selected note', (await data('whiteboard')).notes[0].color === 'pink',
        JSON.stringify((await data('whiteboard')).notes[0]));

    // -- Card sort: drag a card from the pile into a category
    await show('card-sort');
    const { card, cardId } = await page.$eval(chartOf('card-sort'), (e) => {
        const v = e.__chart.scene({ mark: 'card/box' })[0];
        return { card: e.__chart.toClient(v.center), cardId: v.datum.id };
    });
    const target = await page.$eval(chartOf('card-sort'), (e) => {
        const v = e.__chart.scene({ mark: 'category/box' }).find((s) => s.datum.id === 'support');
        return e.__chart.toClient(v.center);
    });
    await drag(card, target);
    const parent = (await data('card-sort')).nesting.find((l) => l.child === cardId)?.parent;
    check('cardSort: a card dragged onto a category is sorted into it', parent === 'support', JSON.stringify((await data('card-sort')).nesting));

    // -- Decision tree: + beside a node adds a branch
    await show('decision-tree');
    const links = (await data('decision-tree')).links.length;
    const root = await at('decision-tree', { mark: 'decision/shape', index: 0 });
    await near(root);
    const plus = await findButton('decision-tree', 'Add a branch');
    check('decisionTree: hovering a node shows "Add a branch"', !!plus, JSON.stringify(await buttons('decision-tree')));
    if (plus) {
        await page.mouse.move(plus.x, plus.y, { steps: 3 });
        await page.mouse.click(plus.x, plus.y);
        await settled();
        check('decisionTree: + adds a branch', (await data('decision-tree')).links.length === links + 1);
    }
});

test('Diagram widgets: a sequence message reorders, a Gantt bar moves by days, and their menus list their rows', async ({ page }) => {
    await open('/widgets/diagrams', '#sequence .chart svg');

    // -- Sequence: drag the first message down two rows
    const seq = page.locator('#sequence .chart > div').first();
    await seq.scrollIntoViewIfNeeded();
    await settled();
    const [first, third] = await seq.evaluate((e) => {
        const c = e.__chart;
        const box = (i) => c.scene({ mark: 'message/hit' }).find((v) => v.index === i);
        return [0, 2].map((i) => c.toClient({ x: box(i).center.x - 30, y: box(i).center.y }));
    });
    await drag(first, { x: first.x, y: third.y });
    const order = (await data('sequence')).messages.map((d) => d.order);
    check('sequence: a message dragged down two rows takes the third place', order[0] === 3 && order[1] === 1, JSON.stringify(order));

    // -- Sequence: right-click a message lists its kinds
    await page.mouse.click(first.x, third.y, { button: 'right' });
    await settled();
    const seqRows = await menuRows('sequence');
    check('sequence: the menu on a message offers its kinds and Reverse', ['Call', 'Reply', 'Reverse'].every((r) => seqRows.some((t) => t.includes(r))), JSON.stringify(seqRows));
    await page.keyboard.press('Escape');

    // -- Gantt: drag a bar two days later
    const gantt = page.locator('#gantt .chart > div').first();
    await gantt.scrollIntoViewIfNeeded();
    await settled();
    const move = await gantt.evaluate((e) => {
        const c = e.__chart;
        const bar = c.scene({ mark: 'task/bar' }).find((v) => v.datum.id === 'api');
        const x = c.scale('x');
        const day = 86400000;
        const by = x.encode(new Date(+bar.datum.start + 2 * day)) - x.encode(new Date(bar.datum.start));
        return { from: c.toClient(bar.center), to: c.toClient({ x: bar.center.x + by, y: bar.center.y }), start: bar.datum.start };
    });
    await drag(move.from, move.to);
    const api = (await data('gantt')).tasks.find((d) => d.id === 'api');
    const days = Math.round((new Date(api.start) - new Date(move.start)) / 86400000);
    check('gantt: a bar dragged two days later starts two whole days later', days === 2, `${days} days`);

    // -- Gantt: right-click a bar lists progress
    await page.mouse.click(move.to.x, move.to.y, { button: 'right' });
    await settled();
    const ganttRows = await menuRows('gantt');
    check('gantt: the menu on a task offers its progress', ganttRows.some((t) => t.includes('50%')), JSON.stringify(ganttRows));
    await page.keyboard.press('Escape');
});
