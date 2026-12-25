// The UI layer: menus, icons, grips, custom parts and its motion.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, centreOf, chartOf, data, at, buttons, menuRows, near, drag } from './kit.mjs';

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

    // A menu near the bottom of the flowchart.
    await page.locator('#menu-fields .chart').scrollIntoViewIfNeeded();
    await page.waitForSelector('#menu-fields .elicit-ui', { state: 'attached' });
    // Let the scroll settle before aiming at a node.
    await settled();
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

    await page.locator('#actions .chart').scrollIntoViewIfNeeded();
    const a0 = await data('actions');
    await near(await at('actions', { mark: 'note/body', index: 1 }));
    let bs = await buttons('actions');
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
    await near(await at('handles', { mark: 'note/body', index: 0 }));
    const grips = await page.$$eval('#handles .elicit-ui-handle:not([hidden])', (gs) => gs.map((g) => {
        const r = g.getBoundingClientRect();
        return { label: g.getAttribute('aria-label'), x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }));
    const right = grips.find((g) => /right/.test(g.label));
    await drag(right, { x: right.x + 40, y: right.y + 4 });
    const h1 = await data('handles');
    check('ui handles: the right grip widens the note', Math.abs(h1[0].w - (h0[0].w + 40)) <= 1, `${h0[0].w} -> ${h1[0].w}`);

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
        await page.mouse.click(n1.x, n1.y);
        await away();
        check('ui handles: the selected note keeps its grips with the pointer away', await gripNear(n1));
        // Enter on a focused note selects it; Tab then reaches its grips.
        await turnChart.locator('svg [tabindex="0"]').first().focus();
        await page.keyboard.press('Enter');
        await settled();
        const picked = await call((e) => e.__chart.getSelection());
        let onGrip = false;
        for (let i = 0; i < 8 && !onGrip; i++) {
            await page.keyboard.press('Tab');
            onGrip = await page.evaluate(() => document.activeElement?.matches('.elicit-ui-handle[data-kind=rotate]') || false);
        }
        check('ui handles: Tab reaches the rotate grip of the selected note', onGrip);
        if (onGrip) {
            await near(picked === 0 ? n1 : n0, { dx: 0, dy: 10 });
            check('ui handles: keyboard focus holds the grips while the pointer is elsewhere', await gripNear(picked === 0 ? await centreAt(0) : await centreAt(1)));
            await call((e) => { e.__chart.clearSelection(); });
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
                // A glyph part's outline paints in the mark layer, after its part.
                const overlays = [...c.ownerSVGElement.querySelectorAll('.effect')];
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
        await page.$eval(chartOf('board'), (e) => e.__chart.undo());
    }

    const s1right = await at('board', { mark: 'note', index: 0, channel: 'port', side: 'right' });
    await near(await at('board', s3right));
    await drag(await btn(LINK), await at('board', { mark: 'note/body', index: 1 }));
    check('network ui: dragging the link icon draws a link to where it is dropped', JSON.stringify(await flows()) === '["s1>s2","s3>s2"]', JSON.stringify(await flows()));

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
    // Take that link out again, so one link leaves s1's right side.
    await page.$eval(chartOf('board'), (e) => e.__chart.undo());

    // A link's icons come to the pointer, wherever along the link it is.
    {
        const ends = await page.$eval(chartOf('board'), (e) => ['source', 'target'].map((ch) => e.__chart.toClient(e.__chart.scene({ mark: 'flow', index: 0, channel: ch })[0].center)));
        const third = { x: ends[0].x + (ends[1].x - ends[0].x) / 3, y: ends[0].y + (ends[1].y - ends[0].y) / 3 };
        await near(third, { dx: 14, dy: 18 });
        bs = await buttons('board');
        check('network ui: a link\'s icons are beside the pointer', bs.length === 3 && Math.hypot(bs[0].x - third.x, bs[0].y - third.y) < 60, JSON.stringify([bs[0], third]));
        let lost = 0;
        for (let i = 1; i <= 12; i++) {
            await page.mouse.move(third.x + (bs[1].x - third.x) * i / 12, third.y + (bs[1].y - third.y) * i / 12);
            await settled();
            if ((await buttons('board')).length !== 3) lost++;
        }
        check('network ui: a link\'s icons stay while the pointer travels to them', lost === 0, 'lost on ' + lost + ' of 12 steps');
    }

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
});

test('Membership chips, set buttons and the batch bar (/marks/sets/ui)', async ({ page }) => {
    await open('/marks/sets/ui', '#overlay .elicit-ui[data-motion]');
    await page.locator('#overlay .chart').scrollIntoViewIfNeeded();
    await settled();
    // What the layer shows, once its fades are over.
    const seen = async () => {
        await page.waitForTimeout(600);
        return page.$$eval('#overlay .elicit-ui > *', (els) => els
            .filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0)
            .map((e) => [...e.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent)));
    };
    const plot = await page.locator('#overlay .chart > div > svg').boundingBox();
    const away = () => page.mouse.move(plot.x + 4, plot.y + 4);
    const spot = (id, dx, dy) => page.$eval(chartOf('overlay'), (e, [id, dx, dy]) => {
        const c = e.__chart;
        const b = c.scene({ table: 'nodes' }).find((v) => v.type !== 'text' && v.datum.id === id).box;
        const p = c.toClient({ x: b.x + (dx < 0 ? b.width + dx : dx), y: b.y + dy });
        return { x: p.x, y: p.y };
    }, [id, dx, dy]);

    await away();
    const idle = await seen();
    check('sets ui: nothing shows with nothing hovered or selected', idle.length === 0, JSON.stringify(idle));

    await near(await spot('i1', 20, 13));
    const item = await seen();
    check('sets ui: an item shows its chips and no set buttons', JSON.stringify(item) === '[["✓ Research","+ Design"]]', JSON.stringify(item));

    await away();
    await seen();
    // In the set, just above its item: near enough to the item for its chips.
    await near(await spot('a', 30, 14), { dx: -80, dy: -30 });
    const set = await seen();
    check('sets ui: a set near an item shows its buttons and no chips', set.length === 1 && set[0].includes('Union with…'), JSON.stringify(set));

    // Two items picked: the batch bar, gone again once nothing is.
    const first = await spot('i1', 20, 13);
    const second = await spot('i3', 60, 13);
    await page.mouse.click(first.x, first.y);
    await page.keyboard.down('Shift');
    await page.mouse.click(second.x, second.y);
    await page.keyboard.up('Shift');
    await away();
    const two = await seen();
    check('sets ui: two picked items show the batch bar', JSON.stringify(two) === '[["+ Add 2 to set…","− Remove from set…","New set"]]', JSON.stringify(two));
    await page.locator('#overlay .elicit-ui-chip', { hasText: 'Remove from set' }).click();
    await settled();
    check('sets ui: a menu counts the picked items in each set', JSON.stringify(await menuRows('overlay')) === '["Research (1 of 2)","Design (1 of 2)"]', JSON.stringify(await menuRows('overlay')));
    await page.keyboard.press('Escape');
    await page.locator('#overlay .elicit-ui-chip', { hasText: 'New set' }).click();
    await settled();
    const { nodes, memberships } = await data('overlay');
    const made = nodes[nodes.length - 1];
    check('sets ui: New set holds the picked items', made.kind === 'set' && memberships.filter((m) => m.set === made.id).map((m) => m.member).join() === 'i1,i3', JSON.stringify([made, memberships]));

    await page.mouse.click(plot.x + 40, plot.y + plot.height - 40);
    await away();
    const none = await seen();
    check('sets ui: the bar goes with the selection', none.length === 0, JSON.stringify(none));
});
