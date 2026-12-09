// The UI layer: menus, icons, grips, custom parts and its motion.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, centreOf, chartOf, data, at, buttons, menuRows, warningsDuring, near, drag } from './kit.mjs';

test('The UI layer fades with motion (/ui #actions)', async ({ page }) => {
    await open('/ui', '#actions .elicit-ui[data-motion]');
    await page.locator('#actions .chart').scrollIntoViewIfNeeded();
    const note = await page.$eval('#actions .chart > div', (e) => {
        const c = e.__chart;
        return c.toClient(c.scene({ mark: 'note/body', index: 0 })[0].center);
    });
    // The icons' opacity, once a frame for `ms`; 0 while hidden.
    const groupOpacity = (ms) => page.evaluate(async (ms) => {
        const out = [];
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
            await new Promise((r) => requestAnimationFrame(r));
            const g = document.querySelector('#actions .elicit-ui-group');
            out.push(g && !g.hidden ? Number(getComputedStyle(g).opacity) : 0);
        }
        return out;
    }, ms);
    const sampling = groupOpacity(400);
    await page.mouse.move(note.x, note.y);
    const seen = await sampling;
    check('ui fade: the icons fade in', seen.some((o) => o > 0.02 && o < 0.98) && seen[seen.length - 1] === 1, seen.map((o) => o.toFixed(2)).join(' '));
});

test('The UI layer: menu, icons, grips, a custom part', async ({ page }) => {
    await open('/ui', '#menu .chart svg');
    await page.locator('#menu .chart').scrollIntoViewIfNeeded();
    await page.waitForSelector('#menu .elicit-ui', { state: 'attached' });

    const m0 = await data('menu');
    const plot = await page.locator('#menu .chart > div > svg').boundingBox();
    await page.mouse.click(plot.x + plot.width * 0.45, plot.y + plot.height * 0.3, { button: 'right' });
    await settled();
    check('ui menu: right-click on empty space lists the teams to add', JSON.stringify(await menuRows('menu')) === '["Design","Research","Build"]', JSON.stringify(await menuRows('menu')));
    await page.locator('#menu .elicit-ui-menu [role^=menuitem]', { hasText: 'Research' }).click();
    await settled();
    const m1 = await data('menu');
    check('ui menu: choosing a team adds a point of that team', m1.length === m0.length + 1 && m1[m1.length - 1].team === 'Research', JSON.stringify(m1[m1.length - 1]));
    await page.$eval(chartOf('menu'), (e) => e.__chart.undo());
    check('ui menu: the new point and its team are one undo step', (await data('menu')).length === m0.length);

    const p0 = await at('menu', { mark: 'idea', index: 0 });
    await page.mouse.click(p0.x, p0.y, { button: 'right' });
    await settled();
    check('ui menu: right-click on a point offers its team and Remove', JSON.stringify(await menuRows('menu')) === '["Design","Research","Build","Remove"]', JSON.stringify(await menuRows('menu')));
    await page.locator('#menu .elicit-ui-menu [role^=menuitem]', { hasText: 'Build' }).click();
    await settled();
    check('ui menu: a team choice writes the category', (await data('menu'))[0].team === 'Build', (await data('menu'))[0].team);
    await page.mouse.click(p0.x, p0.y, { button: 'right' });
    await page.keyboard.press('Escape');
    check('ui menu: Escape closes it', (await page.locator('#menu .elicit-ui-menu').count()) === 0);
    // A plain click adds nothing: the create is a commit-gesture edit.
    const before = (await data('menu')).length;
    await page.mouse.click(plot.x + plot.width * 0.7, plot.y + plot.height * 0.25);
    check('ui menu: a plain click on the plot adds nothing', (await data('menu')).length === before);

    // One menu, two fields: a step's kind (its shape) and its status (its colour).
    await page.locator('#menu-fields .chart').scrollIntoViewIfNeeded();
    await page.waitForSelector('#menu-fields .elicit-ui', { state: 'attached' });
    // Let the scroll settle before aiming at a node.
    await settled();
    const step = await at('menu-fields', { mark: 'step', index: 2 });
    await page.mouse.click(step.x, step.y, { button: 'right' });
    await settled();
    check('ui menu: a step offers its kind and its status', JSON.stringify(await menuRows('menu-fields'))
        === '["start","process","decision","data","done","in progress","blocked","not started","Remove"]', JSON.stringify(await menuRows('menu-fields')));
    await page.locator('#menu-fields .elicit-ui-menu [role^=menuitem]', { hasText: 'decision' }).click();
    await page.mouse.click(step.x, step.y, { button: 'right' });
    await page.locator('#menu-fields .elicit-ui-menu [role^=menuitem]', { hasText: 'blocked' }).click();
    await settled();
    const f1 = (await data('menu-fields')).steps[2];
    check('ui menu: kind and status each write their own field', f1.kind === 'decision' && f1.status === 'blocked', JSON.stringify(f1));
    // Near the bottom the menu spills past the chart: drawn on top, nothing scrolls.
    const low = await at('menu-fields', { mark: 'step', index: 4 });
    await page.mouse.click(low.x, low.y, { button: 'right' });
    await settled();
    const spill = await page.$eval('#menu-fields .elicit-ui-menu', (m) => {
        const box = m.closest('.chart');
        return { top: m.matches(':popover-open'), past: m.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom, scrolls: box.scrollHeight > box.clientHeight };
    });
    check('ui menu: a menu past the chart\'s edge is drawn on top and scrolls nothing', spill.top && spill.past && !spill.scrolls, JSON.stringify(spill));
    await page.mouse.wheel(0, 120);
    await settled();
    check('ui menu: scrolling the page closes it', (await page.locator('#menu-fields .elicit-ui-menu').count()) === 0);
    await page.mouse.wheel(0, -120);
    await settled();

    const flowMid = await at('menu-fields', { table: 'flows', index: 1 }, 'line');
    const fw = await warningsDuring(async () => {
        await page.mouse.click(flowMid.x, flowMid.y, { button: 'right' });
        await settled();
    });
    check('ui menu: a link offers only its own entries, with no warning', JSON.stringify(await menuRows('menu-fields')) === '["Reverse","Remove link"]' && fw.length === 0,
        `${JSON.stringify(await menuRows('menu-fields'))} ${JSON.stringify(fw)}`);
    await page.keyboard.press('Escape');

    // Preset values on a continuous channel, and rows of the page's own.
    await page.locator('#menu-rows .chart').scrollIntoViewIfNeeded();
    await page.waitForSelector('#menu-rows .elicit-ui', { state: 'attached' });
    // Let the scroll settle before aiming at a bar.
    await settled();
    const r0 = (await data('menu-rows')).map((d) => d.hours);
    const bar0 = await at('menu-rows', { mark: 'bar', index: 0 });
    await page.mouse.click(bar0.x, bar0.y, { button: 'right' });
    await settled();
    check('ui menu: a bar offers the preset values and its own row', JSON.stringify(await menuRows('menu-rows')) === '["0","5","10","15","20","Match the average"]', JSON.stringify(await menuRows('menu-rows')));
    await page.locator('#menu-rows .elicit-ui-menu [role^=menuitem]', { hasText: /^15$/ }).click();
    await settled();
    check('ui menu: a preset value writes the bar', (await data('menu-rows'))[0].hours === 15, String((await data('menu-rows'))[0].hours));
    const rowsPlot = await page.locator('#menu-rows .chart > div > svg').boundingBox();
    await page.mouse.click(rowsPlot.x + rowsPlot.width - 30, rowsPlot.y + 25, { button: 'right' });
    await settled();
    check('ui menu: empty space offers only the plane row', JSON.stringify(await menuRows('menu-rows')) === '["Even them all out"]', JSON.stringify(await menuRows('menu-rows')));
    await page.locator('#menu-rows .elicit-ui-menu [role^=menuitem]', { hasText: 'Even' }).click();
    await settled();
    const even = (await data('menu-rows')).map((d) => d.hours);
    check('ui menu: a row of your own writes every bar', new Set(even).size === 1, JSON.stringify(even));
    await page.$eval(chartOf('menu-rows'), (e) => e.__chart.undo());
    const back = (await data('menu-rows')).map((d) => d.hours);
    check('ui menu: its writes in one transaction are one undo step', JSON.stringify(back) === JSON.stringify([15, ...r0.slice(1)]), JSON.stringify(back));

    await page.locator('#actions .chart').scrollIntoViewIfNeeded();
    const a0 = await data('actions');
    await near(await at('actions', { mark: 'note/body', index: 1 }));
    let bs = await buttons('actions');
    check('ui actions: icons appear beside the note the pointer is near', JSON.stringify(bs.map((b) => b.label)) === '["Move","Remove"]', JSON.stringify(bs.map((b) => b.label)));
    const grip = bs.find((b) => b.label === 'Move');
    await drag(grip, { x: grip.x - 60, y: grip.y + 30 });
    const a1 = await data('actions');
    check('ui actions: dragging the grip moves the note as far as the pointer went', a1[1].x < a0[1].x - 10 && a1[1].y < a0[1].y - 5, `${a0[1].x},${a0[1].y} -> ${a1[1].x},${a1[1].y}`);
    await near(await at('actions', { mark: 'note/body', index: 0 }));
    bs = await buttons('actions');
    const bin = bs.find((b) => b.label === 'Remove');
    await page.mouse.click(bin.x, bin.y);
    await settled();
    check('ui actions: the bin removes the note', (await data('actions')).length === a0.length - 1);

    await page.locator('#handles .chart').first().scrollIntoViewIfNeeded();
    const h0 = await data('handles');
    const box0 = await page.$eval(chartOf('handles'), (e) => e.__chart.scene({ mark: 'note/body', index: 0 })[0].box);
    await near(await at('handles', { mark: 'note/body', index: 0 }));
    const grips = await page.$$eval('#handles .elicit-ui-handle:not([hidden])', (gs) => gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { label: g.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    check('ui handles: a grip on each side of the note', grips.length === 2, JSON.stringify(grips.map((g) => g.label)));
    const right = grips.find((g) => /right/.test(g.label));
    await drag(right, { x: right.x + 40, y: right.y + 4 });
    const h1 = await data('handles');
    const box1 = await page.$eval(chartOf('handles'), (e) => e.__chart.scene({ mark: 'note/body', index: 0 })[0].box);
    check('ui handles: the right grip widens the note', Math.abs(h1[0].w - (h0[0].w + 40)) <= 1, `${h0[0].w} -> ${h1[0].w}`);
    check('ui handles: the left side stays where it was', Math.abs(box1.x - box0.x) < 0.5, `${box0.x} -> ${box1.x}`);
    await page.$eval(chartOf('handles'), (e) => e.__chart.undo());
    const h2 = await data('handles');
    check('ui handles: the resize is one undo step', h2[0].w === h0[0].w && h2[0].x === h0[0].x, JSON.stringify(h2[0]));

    // The second chart under #handles: notes turned by a tilt column.
    {
        const turnChart = page.locator('#handles .chart').nth(1);
        await turnChart.scrollIntoViewIfNeeded();
        const call = (fn, arg) => turnChart.locator(':scope > div').evaluate(fn, arg);
        const tData = () => call((e) => e.__chart.getData());
        const centreOf = () => call((e) => { const c = e.__chart; const v = c.scene({ mark: 'note/body', index: 0 })[0]; return c.toClient(v.center); });
        const gripOf = async (kind) => {
            const g = turnChart.locator('..').locator(`.elicit-ui-handle[data-kind=${kind}]:not([hidden])`).first();
            const b = await g.boundingBox();
            return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null;
        };
        const t0 = await tData();
        const c0 = await centreOf();
        await near(c0);
        const turn = await gripOf('rotate');
        check('ui handles: a rotate grip sits above the turned note', !!turn && turn.y < c0.y - 20, JSON.stringify({ turn, c0 }));
        const moveGrip = await gripOf('move');
        check('ui handles: a move grip sits below it', !!moveGrip && moveGrip.y > c0.y + 20, JSON.stringify({ moveGrip, c0 }));
        if (turn) {
            // Dragged to the right of the centre, the note's top turns to face the pointer: -90 degrees.
            await drag(turn, { x: c0.x + 120, y: c0.y });
            const t1 = await tData();
            check('ui handles: dragging the rotate grip turns the note to face the pointer', Math.abs(t1[0].tilt + 90) <= 2, `${t0[0].tilt} -> ${t1[0].tilt}`);
            await near(c0, { dx: 0, dy: 10 });
            const after = await gripOf('rotate');
            check('ui handles: the rotate grip turns with the note', !!after && after.x > c0.x + 20, JSON.stringify({ after, c0 }));
            await call((e) => e.__chart.undo());
            check('ui handles: the turn is one undo step', (await tData())[0].tilt === t0[0].tilt, String((await tData())[0].tilt));
        }
        await near(c0, { dx: 0, dy: 10 });
        const mv = await gripOf('move');
        if (mv) {
            await drag(mv, { x: mv.x + 40, y: mv.y - 20 });
            const c1 = await centreOf();
            check('ui handles: dragging the move grip moves the note as far as the pointer went', Math.abs(c1.x - c0.x - 40) <= 2 && Math.abs(c1.y - c0.y + 20) <= 2, `${JSON.stringify(c0)} -> ${JSON.stringify(c1)}`);
            await call((e) => e.__chart.undo());
        }

        // The selected note keeps its grips with no pointer near, and the keyboard reaches them.
        const centreAt = (i) => call((e, i) => { const c = e.__chart; return c.toClient(c.scene({ mark: 'note/body', index: i })[0].center); }, i);
        // The rotate grip now, or null when none is shown (no waiting for one).
        const gripNow = async () => {
            const g = turnChart.locator('..').locator('.elicit-ui-handle[data-kind=rotate]:not([hidden])');
            return (await g.count()) ? gripOf('rotate') : null;
        };
        const gripNear = async (p) => { const g = await gripNow(); return !!g && Math.hypot(g.x - p.x, g.y - p.y) < 90; };
        const away = async () => { const b = await turnChart.boundingBox(); await page.mouse.move(b.x + b.width + 60, b.y - 40); await settled(); };
        const n0 = await centreAt(0);
        const n1 = await centreAt(1);
        await away();
        check('ui handles: no grips with no pointer and no selection', (await gripNow()) === null);
        await page.mouse.click(n1.x, n1.y);
        await away();
        check('ui handles: a click selects the note', (await call((e) => e.__chart.getSelection())) === 1);
        check('ui handles: the selected note keeps its grips with the pointer away', await gripNear(n1));
        await near(n0, { dx: 0, dy: 10 });
        check('ui handles: hover on another note takes the grips', await gripNear(n0));
        await away();
        check('ui handles: and they return to the selected note', await gripNear(n1));
        // Enter on a focused note selects it; Tab then reaches its grips.
        await turnChart.locator('svg [tabindex="0"]').first().focus();
        await page.keyboard.press('Enter');
        await settled();
        const picked = await call((e) => e.__chart.getSelection());
        check('ui handles: Enter on a focused note selects it', picked === 0 || picked === 1, String(picked));
        let onGrip = false;
        for (let i = 0; i < 8 && !onGrip; i++) {
            await page.keyboard.press('Tab');
            onGrip = await page.evaluate(() => document.activeElement?.matches('.elicit-ui-handle[data-kind=rotate]') || false);
        }
        check('ui handles: Tab reaches the rotate grip of the selected note', onGrip);
        if (onGrip) {
            const before = (await tData())[picked].tilt;
            await page.keyboard.press('ArrowLeft');
            await settled();
            const after = (await tData())[picked].tilt;
            check('ui handles: an arrow key on the focused grip turns the note', after !== before, `${before} -> ${after}`);
            await near(picked === 0 ? n1 : n0, { dx: 0, dy: 10 });
            check('ui handles: keyboard focus holds the grips while the pointer is elsewhere', await gripNear(picked === 0 ? await centreAt(0) : await centreAt(1)));
            await call((e) => { e.__chart.undo(); e.__chart.clearSelection(); });
            await page.evaluate(() => document.activeElement?.blur());
        }
    }

    await page.locator('#custom .chart').scrollIntoViewIfNeeded();
    const c0 = await data('custom');
    const bar = await at('custom', { mark: 'bar', index: 1 });
    await near(bar, { dx: 0, dy: 20 });
    const more = page.locator('#custom .elicit-ui-button[aria-label="Five more"]');
    check('ui custom: the stepper shows over the hovered bar', await more.isVisible());
    await more.click();
    await settled();
    check('ui custom: a custom part writes with set', (await data('custom'))[1].n === c0[1].n + 5, String((await data('custom'))[1].n));

    // -- The network preset ---------------------------------------------------
    await open('/marks/network/ui', '#board .chart svg');
    await page.locator('#board .chart').scrollIntoViewIfNeeded();
    await page.waitForSelector('#board .elicit-ui', { state: 'attached' });
    const flows = async () => (await data('board')).flows.map((f) => `${f.source}>${f.target}`);

    // A hovered note's outline paints beneath its ports: each lit dot is the top element at its centre.
    {
        const body = await at('board', { mark: 'note/body', index: 1 });
        await page.mouse.move(body.x - 30, body.y + 10);
        await page.mouse.move(body.x, body.y + 8, { steps: 4 });
        await settled();
        await page.waitForTimeout(300);
        const dots = await page.$$eval('#board .chart svg circle[data-channel="port"]', (cs) => cs
            .filter((c) => +getComputedStyle(c).opacity > 0.5)
            .map((c) => {
                const r = c.getBoundingClientRect();
                // The outline takes no pointer, so also ask that the dot comes after every overlay.
                const overlays = [...c.ownerSVGElement.querySelectorAll('.effects-layer rect, .effects-layer path, .effects-layer circle')];
                return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === c
                    && overlays.length > 0
                    && overlays.every((o) => o.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING);
            }));
        check('network ui: a hovered note paints beneath its own port dots', dots.length === 4 && dots.every(Boolean), JSON.stringify(dots));
    }

    const labels = async () => (await buttons('board')).map((b) => b.label);
    const btn = async (label) => (await buttons('board')).find((b) => b.label === label);
    const ADD = 'Add a linked node', LINK = 'Link to a node';
    const s3right = { mark: 'note', index: 2, channel: 'port', side: 'right' };
    await near(await at('board', s3right));
    check('network ui: a free port offers a new node and a link', JSON.stringify(await labels()) === JSON.stringify([ADD, LINK]), JSON.stringify(await labels()));
    check('network ui: the port the icons belong to is lit', await page.$eval(chartOf('board'), (e, q) => e.__chart.scene(q)[0].visible, s3right));

    // Travel to the + in small steps: the icons must still be there on arrival.
    {
        const from = await at('board', s3right);
        const plus = await btn(ADD);
        let lost = 0;
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(from.x + (plus.x - from.x) * i / 12, from.y + (plus.y - from.y) * i / 12);
            await settled();
            if ((await buttons('board')).length !== 2) lost++;
        }
        check('network ui: the icons stay while the pointer travels to them', lost === 0, 'lost on ' + lost + ' of 12 steps');
        const before = await data('board');
        await page.mouse.click(plus.x, plus.y);
        await settled();
        const after = await data('board');
        const fresh = after.steps[after.steps.length - 1];
        check('network ui: + adds a node, linked from that port', after.steps.length === before.steps.length + 1 && after.flows.length === before.flows.length + 1
            && after.flows[after.flows.length - 1].source === 's3' && after.flows[after.flows.length - 1].target === fresh.id && after.flows[after.flows.length - 1].fromSide === 'right',
            JSON.stringify(after.flows[after.flows.length - 1]));
        check('network ui: the new node is to that side, with the same category and size', fresh.x > before.steps[2].x + 5 && fresh.kind === before.steps[2].kind && fresh.w === before.steps[2].w, JSON.stringify(fresh));
        await page.$eval(chartOf('board'), (e) => e.__chart.undo());
        const undone = await data('board');
        check('network ui: the node and its link are one undo step', undone.steps.length === before.steps.length && undone.flows.length === before.flows.length);
    }

    const s1right = await at('board', { mark: 'note', index: 0, channel: 'port', side: 'right' });
    await near(s1right);
    check('network ui: a port holding a link also offers detach', JSON.stringify(await labels()) === JSON.stringify([ADD, LINK, 'Detach link']), JSON.stringify(await labels()));
    // Drag detach: that end of the link moves to the note it is dropped on.
    await drag(await btn('Detach link'), await at('board', { mark: 'note/body', index: 2 }));
    check('network ui: dragging detach re-points the link\'s end', JSON.stringify(await flows()) === '["s3>s2"]', JSON.stringify(await flows()));
    await page.$eval(chartOf('board'), (e) => e.__chart.undo());
    check('network ui: the re-point is one undo step', JSON.stringify(await flows()) === '["s1>s2"]', JSON.stringify(await flows()));

    await near(await at('board', s3right));
    await drag(await btn(LINK), await at('board', { mark: 'note/body', index: 1 }));
    check('network ui: dragging the link icon draws a link to where it is dropped', JSON.stringify(await flows()) === '["s1>s2","s3>s2"]', JSON.stringify(await flows()));

    // Drag + onto empty space: the new node is made there.
    {
        await near(await at('board', { mark: 'note', index: 1, channel: 'port', side: 'bottom' }));
        const plus = await btn(ADD);
        const plotBox = await page.locator('#board .chart > div > svg').boundingBox();
        const drop = { x: plotBox.x + plotBox.width * 0.78, y: plotBox.y + plotBox.height * 0.82 };
        const n = (await data('board')).steps.length;
        await drag(plus, drop);
        const after = await data('board');
        check('network ui: dragging + onto empty space makes the node there', after.steps.length === n + 1 && after.flows[after.flows.length - 1].source === 's2', JSON.stringify(after.flows));
        await page.$eval(chartOf('board'), (e) => e.__chart.undo());
    }

    // Click the link icon, then click the target: the note under that click must not move.
    await near(s1right);
    const steps0 = (await data('board')).steps;
    const arm = await btn(LINK);
    await page.mouse.click(arm.x, arm.y);
    const s3 = await at('board', { mark: 'note/body', index: 2 });
    await page.mouse.move(s3.x, s3.y - 40, { steps: 4 });
    await page.mouse.click(s3.x, s3.y);
    await settled();
    check('network ui: click the link icon, then a note, links them', (await flows()).includes('s1>s3'), JSON.stringify(await flows()));
    check('network ui: that second click moved nothing', JSON.stringify((await data('board')).steps) === JSON.stringify(steps0));

    // Two links now leave s1's right side: detach asks which.
    await near(s1right);
    const detach = await btn('Detach a link');
    await page.mouse.click(detach.x, detach.y);
    await settled();
    const which = await menuRows('board');
    check('network ui: with two links at a port, detach lists them', which.length === 2, JSON.stringify(which));
    await page.locator('#board .elicit-ui-menu [role^=menuitem]', { hasText: 's3' }).click();
    await settled();
    check('network ui: the chosen link is removed', JSON.stringify(await flows()) === '["s1>s2","s3>s2"]', JSON.stringify(await flows()));

    // A link's icons come to the pointer, wherever along the link it is.
    {
        const ends = await page.$eval(chartOf('board'), (e) => ['source', 'target'].map((ch) => e.__chart.toClient(e.__chart.scene({ mark: 'flow', index: 0, channel: ch })[0].center)));
        const third = { x: ends[0].x + (ends[1].x - ends[0].x) / 3, y: ends[0].y + (ends[1].y - ends[0].y) / 3 };
        await near(third, { dx: 14, dy: 18 });
        bs = await buttons('board');
        check('network ui: a link offers reverse, a node in between and remove', JSON.stringify(bs.map((b) => b.label)) === '["Reverse link","Add a node in between","Remove link"]', JSON.stringify(bs.map((b) => b.label)));
        check('network ui: a link\'s icons are beside the pointer', bs.length === 3 && Math.hypot(bs[0].x - third.x, bs[0].y - third.y) < 60, JSON.stringify([bs[0], third]));
        let lost = 0;
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(third.x + (bs[1].x - third.x) * i / 12, third.y + (bs[1].y - third.y) * i / 12);
            await settled();
            if ((await buttons('board')).length !== 3) lost++;
        }
        check('network ui: a link\'s icons stay while the pointer travels to them', lost === 0, 'lost on ' + lost + ' of 12 steps');
        const f0 = (await data('board')).flows[0];
        await page.mouse.click(bs[0].x, bs[0].y);
        await settled();
        const f1 = (await data('board')).flows[0];
        check('network ui: reverse swaps the link\'s ends', f1.source === f0.target && f1.target === f0.source, JSON.stringify(f1));
        check('network ui: reverse keeps each node at its port', f1.fromSide === f0.toSide && f1.toSide === f0.fromSide, JSON.stringify([f0, f1]));

        // "+" puts a new node on the link, between its two ends.
        const d0 = await data('board');
        await page.mouse.move(third.x + 30, third.y + 40);
        await page.waitForTimeout(500);
        await near(third, { dx: 14, dy: 18 });
        const plus = (await buttons('board')).find((b) => b.label === 'Add a node in between');
        check('network ui: the + icon shows on the link', !!plus);
        if (plus) {
            await page.mouse.click(plus.x, plus.y);
            await settled();
            const d1 = await data('board');
            const added = d1.steps[d1.steps.length - 1];
            const old = d0.flows[0];
            check('network ui: + adds a node on the link', d1.steps.length === d0.steps.length + 1 && d1.flows.length === d0.flows.length + 1
                && d1.flows[0].source === old.source && d1.flows[0].target === added.id
                && d1.flows.some((f) => f.source === added.id && f.target === old.target), JSON.stringify({ old, flows: d1.flows, added: added.id }));
            await page.$eval(chartOf('board'), (e) => e.__chart.undo());
            const d2 = await data('board');
            check('network ui: + is one undo step', d2.steps.length === d0.steps.length && JSON.stringify(d2.flows) === JSON.stringify(d0.flows), JSON.stringify(d2.flows));
        }
    }

    const board = await page.locator('#board .chart > div > svg').boundingBox();
    const n0 = (await data('board')).steps.length;
    await page.mouse.click(board.x + board.width * 0.8, board.y + board.height * 0.85, { button: 'right' });
    await settled();
    check('network ui: the board menu lists the categories to add', JSON.stringify(await menuRows('board')) === '["idea","task","risk"]', JSON.stringify(await menuRows('board')));
    await page.locator('#board .elicit-ui-menu [role^=menuitem]', { hasText: 'risk' }).click();
    await settled();
    const added = (await data('board')).steps;
    check('network ui: Add makes a note of that category', added.length === n0 + 1 && added[n0].kind === 'risk', JSON.stringify(added[n0]));
    await page.$eval(chartOf('board'), (e) => e.__chart.undo());
    check('network ui: the note and its category are one undo step', (await data('board')).steps.length === n0);

    await near(await at('board', { mark: 'note/body', index: 1 }), { dx: 0, dy: 0 });
    const corner = await page.$$eval('#board .elicit-ui-handle:not([hidden])', (gs) => gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { label: g.getAttribute('aria-label'), corner: g.dataset.corner != null, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    check('network ui: resize grips take the corners, clear of the ports', corner.length === 2 && corner.every((g) => g.corner), JSON.stringify(corner));
    const dots = await page.$eval(chartOf('board'), (e) => e.__chart.scene({ index: 1 })
        .filter((v) => v.mark.endsWith('/ports') && v.center).map((v) => e.__chart.toClient(v.center)));
    const gap = Math.min(...corner.flatMap((g) => dots.map((d) => Math.hypot(g.x - d.x, g.y - d.y))));
    check('network ui: no grip overlaps a port dot', dots.length > 0 && gap >= 16, `${dots.length} dots, nearest ${gap.toFixed(1)}px`);
    const w0 = (await data('board')).steps[1].w;
    const rg = corner.find((g) => /right/.test(g.label));
    await drag(rg, { x: rg.x + 30, y: rg.y });
    check('network ui: a grip resizes the note', Math.abs((await data('board')).steps[1].w - (w0 + 30)) <= 1, `${w0} -> ${(await data('board')).steps[1].w}`);
});
