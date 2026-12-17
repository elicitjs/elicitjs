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

    // -- Causal map: the button under the map adds a factor and opens its name
    const cm = page.locator('#causal-map .chart > div').first();
    await cm.scrollIntoViewIfNeeded();
    await settled();
    const before = (await data('causal-map')).factors.length;
    await page.locator('#causal-map [data-add-bar] [data-add="addFactor"]').click();
    await settled();
    check('causalMap: "Add a factor" opens the new factor\'s name for typing',
        await page.locator('#causal-map foreignObject.text-editor').count() === 1);
    await page.keyboard.type('Parking');
    await page.keyboard.press('Enter');
    await settled();
    const factors = (await data('causal-map')).factors;
    check('causalMap: the typed name is the new factor\'s label',
        factors.length === before + 1 && factors[before].label === 'Parking', JSON.stringify(factors.map((f) => f.label)));
    const apart = await cm.evaluate((e, i) => {
        const box = (k) => e.__chart.scene({ mark: 'factor', index: k }).find((v) => v.type === 'rect').box;
        const fresh = box(i);
        return Array.from({ length: i }, (_, k) => box(k)).every((b) => fresh.x >= b.x + b.width || b.x >= fresh.x + fresh.width
            || fresh.y >= b.y + b.height || b.y >= fresh.y + fresh.height);
    }, before);
    check('causalMap: the new factor sits clear of every other factor', apart);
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

test('Diagram widgets: sequence reordering, class editing and phase tasks', async ({ page }) => {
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

    // -- Class diagram: double-click attributes to add a line, and empty methods to add a method
    const cls = page.locator('#class-diagram .chart > div').first();
    await cls.scrollIntoViewIfNeeded();
    await settled();
    const attrsAt = await cls.evaluate((e) => {
        const c = e.__chart;
        const idx = c.getData().classes.findIndex((d) => d.id === 'order');
        const v = c.scene({ mark: 'class/attrs' }).find((s) => s.index === idx);
        return c.toClient({ x: v.center.x, y: v.box.y + v.box.height / 2 });
    });
    await page.mouse.dblclick(attrsAt.x, attrsAt.y);
    await settled();
    const attrEditor = cls.locator('foreignObject.text-editor textarea');
    check('classDiagram: double-clicking attributes opens a multiline editor', (await attrEditor.count()) === 1);
    await page.keyboard.press('Enter');
    await page.keyboard.type('- note: string');
    await page.keyboard.press('Meta+Enter');
    await settled();
    const orderAttrs = (await data('class-diagram')).classes.find((d) => d.id === 'order').attributes;
    check('classDiagram: pressing Enter adds a new attribute line', orderAttrs.includes('- note: string'), orderAttrs);

    // -- Class diagram: double-clicking an empty methods compartment adds a method
    const emptyMethAt = await cls.evaluate((e) => {
        const c = e.__chart;
        const idx = c.getData().classes.findIndex((d) => d.id === 'customer');
        const v = c.scene({ mark: 'class/meths' }).find((s) => s.index === idx);
        return c.toClient({ x: v.center.x, y: v.box.y + v.box.height - 10 });
    });
    await page.mouse.dblclick(emptyMethAt.x, emptyMethAt.y);
    await settled();
    await page.keyboard.type('+ greet(): string');
    await page.keyboard.press('Control+Enter');
    await settled();
    const customerMeths = (await data('class-diagram')).classes.find((d) => d.id === 'customer').methods;
    check('classDiagram: double-clicking empty methods adds a method', customerMeths === '+ greet(): string', customerMeths);

    // -- Phases: drag a task to another phase, reorder vertically, and open status menu
    const ph = page.locator('#phases .chart > div').first();
    await ph.scrollIntoViewIfNeeded();
    await settled();
    const phaseDrag = await ph.evaluate((e) => {
        const c = e.__chart;
        const bar = c.scene({ mark: 'task/bar' }).find((v) => v.datum.id === 'phases-w');
        const verifyX = c.scale('x').encode('Verify');
        return { from: c.toClient(bar.center), to: c.toClient({ x: verifyX, y: bar.center.y }) };
    });
    await drag(phaseDrag.from, phaseDrag.to);
    const movedTask = (await data('phases')).tasks.find((d) => d.id === 'phases-w');
    check('phases: dragging a task across columns moves it to that phase', movedTask.phase === 'Verify', JSON.stringify(movedTask));

    await page.mouse.click(phaseDrag.to.x, phaseDrag.to.y, { button: 'right' });
    await settled();
    const phaseRows = await menuRows('phases');
    check('phases: right-clicking a task offers Status choices', phaseRows.some((t) => t.includes('In progress')) && phaseRows.some((t) => t.includes('Done')), JSON.stringify(phaseRows));
    await page.keyboard.press('Escape');

    // -- Dark mode: diagram cards use dark surfaces, never white-on-white
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await settled();
    await page.waitForTimeout(150);
    const darkFills = await page.evaluate(() => {
        const out = {};
        for (const id of ['data-model', 'class-diagram', 'architecture', 'sequence', 'phases']) {
            const rects = [...document.querySelectorAll(`#${id} .chart svg rect`)].map((r) => (r.getAttribute('fill') || '').toLowerCase());
            out[id] = rects.filter((f) => f === '#ffffff' || f === '#f1f5f9').length;
        }
        return out;
    });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await settled();
    check('dark mode: diagram widgets render dark card surfaces without white boxes',
        Object.values(darkFills).every((n) => n === 0), JSON.stringify(darkFills));
});

test('Examples keep the code beside the chart, and Hide code gives the chart the row', async ({ page }) => {
    await open('/widgets/diagrams', '#swimlanes .chart svg');
    const layout = () => page.locator('#swimlanes .ex-body').evaluate((body) => {
        const box = (el) => el.getBoundingClientRect();
        const code = box(body.querySelector('.code-wrap'));
        const result = box(body.querySelector('.result'));
        const chart = body.querySelector('.chart');
        const toolbar = body.querySelector('.ex-toolbar');
        return {
            code: code.width,
            result: result.width,
            side: code.width > 0 && code.right <= result.left,
            stacked: code.bottom <= result.top,
            contained: box(chart).right <= window.innerWidth,
            scrolls: chart.scrollWidth > chart.clientWidth + 1,
            oneRow: toolbar.clientHeight < 44 && toolbar.scrollWidth <= toolbar.clientWidth + 1,
        };
    });
    for (const width of [1600, 1228, 960]) {
        await page.setViewportSize({ width, height: 900 });
        await settled();
        const l = await layout();
        check(`swimlanes at ${width}px: the code keeps its width beside the chart`,
            l.side && l.code >= 351 && l.contained && l.oneRow, JSON.stringify(l));
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await settled();
    const narrow = await layout();
    check('swimlanes at 390px: the code stacks over the chart', narrow.stacked && narrow.code >= 340 && narrow.contained, JSON.stringify(narrow));

    await page.setViewportSize({ width: 1228, height: 900 });
    await settled();
    const card = page.locator('#swimlanes .card');
    const source = await card.locator('.code-wrap').innerText();
    const before = await layout();
    await card.getByRole('button', { name: 'Hide code' }).click();
    await settled();
    const hidden = await layout();
    check('Hide code: the chart takes the row and the code is out of view',
        before.scrolls && hidden.code === 0 && hidden.result > before.result + 300 && hidden.contained,
        JSON.stringify({ before, hidden }));
    await card.getByRole('button', { name: 'Show code' }).click();
    await settled();
    const shown = await layout();
    check('Show code: the code comes back beside the chart, unchanged',
        shown.side && shown.code >= 351 && (await card.locator('.code-wrap').innerText()) === source, JSON.stringify(shown));
});

test('Architecture groups move together and sequence names open their card menu', async ({ page }) => {
    await open('/widgets/diagrams', '#architecture .chart svg');
    const front = page.locator('#architecture .chart svg text').filter({ hasText: /^Frontend$/ });
    await front.scrollIntoViewIfNeeded();
    await settled();
    const web = page.locator('#architecture .chart svg text').filter({ hasText: /^Web app$/ });
    const start = await front.boundingBox();
    const before = await web.boundingBox();
    await drag({ x: start.x + 10, y: start.y + 5 }, { x: start.x + 50, y: start.y + 5 });
    const after = await web.boundingBox();
    check('architecture: moving Frontend moves its web app', Math.abs(after.x - before.x - 40) < 2);
    const db = page.locator('#sequence .chart svg text').filter({ hasText: /^Users DB$/ });
    await db.scrollIntoViewIfNeeded();
    await settled();
    await db.click({ button: 'right' });
    await page.locator('#sequence .elicit-ui-menu').getByText('Remove participant', { exact: true }).click();
    await settled();
    const result = await data('sequence');
    check('sequence: removing the database also removes its messages',
        result.participants.length === 3 && result.messages.length === 5);
});

test('Phases keeps task names clear of status icons after adding a column', async ({ page }) => {
    await open('/widgets/diagrams', '#phases .chart svg');
    const board = page.locator('#phases .chart > div').first();
    const measure = () => board.evaluate((el) => {
        const bars = el.__chart.scene({ mark: 'task/bar' });
        const text = [...el.querySelectorAll('svg text')];
        return bars.map(({ box, datum }) => {
            const label = text.find((t) => t.__data__?.featureId === 'task/label' && t.__data__.data.id === datum.id);
            const r = label.getBoundingClientRect();
            const left = el.__chart.toClient({ x: box.x, y: box.y }).x;
            const right = el.__chart.toClient({ x: box.x + box.width, y: box.y }).x;
            return { width: box.width, fits: r.left >= left + (datum.status === 'todo' ? 8 : 22) && r.right <= right - 8 };
        });
    });
    const before = await measure();
    await board.getByText('＋', { exact: true }).dblclick();
    const input = board.locator('foreignObject.text-editor :is(input, textarea)');
    await input.fill('Review');
    await input.press('Enter');
    await settled();
    const after = await measure();
    check('phases: a fifth column preserves card width', await board.evaluate((el) => el.__chart.scale('x').domain.length === 5)
        && Math.abs(before[0].width - after[0].width) < 1);
    check('phases: every label fits with padding on both sides', [...before, ...after].every((v) => v.fits), JSON.stringify(after));
});
