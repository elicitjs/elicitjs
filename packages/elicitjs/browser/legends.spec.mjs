// Legends: reserved space, pickers and domain edits.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, data, at } from './kit.mjs';

test('the `legends` spec key (/marks/legend)', async ({ page }) => {
    // The counterpart to `axes`: an IMPLICIT layer that desugars into legend
    // marks. It has to both draw AND reserve space, and reserving space is the
    // one thing in this library that changes the plot's size — so the check is
    // that the swatches exist and the bars were actually squeezed for them.
    await open('/marks/legend', '#legends-key .chart svg');
    const lkChart = page.locator('#legends-key .chart').first();
    const lkSwatches = await lkChart.locator('svg rect').count();
    const lkTexts = await lkChart.locator('svg text').count();
    check('legends: true injects a legend with no legend mark composed',
        lkSwatches > 3 && lkTexts > 3, `${lkSwatches} rects, ${lkTexts} texts`);
    // The reserved band must actually shrink the plot: the rightmost bar's right
    // edge has to stop short of the chart's own width.
    const lkFit = await lkChart.locator('svg').evaluate((svg) => {
        const w = +svg.getAttribute('width');
        let right = 0;
        for (const r of svg.querySelectorAll('rect.mark')) {
            right = Math.max(right, +r.getAttribute('x') + +r.getAttribute('width'));
        }
        return { w, right };
    });
    check('legends: the injected legend reserves space (bars stop short of the edge)',
        lkFit.right > 0 && lkFit.right < lkFit.w - 40, `bars end at ${lkFit.right} of ${lkFit.w}`);
});

test('Legend: reserves space + pickers write back', async ({ page }) => {
    // A legend is the first chrome that RESERVES space (shrinks the plot), and
    // its pickers write to the dataset through the normal edit pipeline. Both
    // are invisible to typecheck: reservation is a layout negotiation, and the
    // pickers are direct-pick on nodes out in the reserved margin band, where
    // the interaction plane doesn't reach.
    await open('/marks/legend', '#discrete .chart svg rect.plane');

    // Reservation: the plot's interaction plane (== inner width) must be smaller
    // than the no-legend inner width (svg width - author margins 40+16 = 324),
    // proving the right legend band shrank the plot instead of overlapping it.
    const disc = await page.$eval('#discrete .chart svg', (svg) => ({
        svgW: Number(svg.getAttribute('width')),
        planeW: Number(svg.querySelector('rect.plane')?.getAttribute('width')),
    }));
    check('legend: reserves space (plane narrower than no-legend inner)',
        disc.planeW > 150 && disc.planeW < 300, `plane ${disc.planeW}, svg ${disc.svgW}`);

    // Colours: inert legend chips live in the background layer (bg-rect). Their
    // fills must be the fill-scale palette — the same colours the bars encode —
    // otherwise a missing bg-rect paint path would leave labels with no chips.
    const colours = await page.$eval('#discrete .chart svg', (svg) => {
        const swatches = [...svg.querySelectorAll('rect.bg-rect')]
            .filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none')
            .map((r) => r.getAttribute('fill'));
        const bars = [...svg.querySelectorAll('rect.mark')]
            .map((r) => r.getAttribute('fill'));
        return { swatches, bars };
    });
    check('legend: draws one coloured swatch per category',
        colours.swatches.length === 4, `swatches=${JSON.stringify(colours.swatches)}`);
    check('legend: swatch colours match the fill channel (bars)',
        colours.swatches.length === colours.bars.length
        && colours.swatches.every((c, i) => c === colours.bars[i]),
        `swatches=${JSON.stringify(colours.swatches)} bars=${JSON.stringify(colours.bars)}`);
});

test('graduated size legend (#size)', async ({ page }) => {
    // A quantitative `size` scale is continuous, so the old ramp branch caught it
    // and painted a flat grey bar with numbers beside it — a size legend showing
    // no sizes. It draws nested circles at tick values instead, and their radii
    // come from `scale.encode`, so the key reports whichever scale the channel
    // resolved rather than assuming one.
    await open('/marks/legend', '#size .chart svg');
    await page.locator('#size .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const sizeLegend = await page.$eval('#size .chart svg', (svg) => {
        const circles = [...svg.querySelectorAll('circle')].map((c) => Number(c.getAttribute('r')));
        const slices = [...svg.querySelectorAll('rect')].filter(
            (r) => r.getAttribute('fill') === '#94a3b8'
        ).length;
        return { circles, slices };
    });
    // The dots in the plot plus the legend's own stack; the legend's must ASCEND
    // and span a real range, not all collapse to one clamped radius.
    const legendCircles = sizeLegend.circles.slice().sort((a, b) => a - b);
    check('legend: a quantitative size legend draws no grey ramp slices',
        sizeLegend.slices === 0, `slices=${sizeLegend.slices}`);
    check('legend: it draws graduated circles spanning the size range',
        legendCircles.length >= 6
        && legendCircles[legendCircles.length - 1] > legendCircles[0] + 6,
        JSON.stringify(legendCircles));
});

test('angle + strokeWidth forms (#angle-width)', async ({ page }) => {
    // Both resolve real scales but had no legend SHAPE, so they rendered the
    // colour ramp's grey bar — a key that reports the domain and nothing about
    // the channel. `angle` draws spokes at their encoded bearings, `strokeWidth`
    // segments at their encoded thicknesses, both read off `scale.encode`.
    await open('/marks/legend', '#angle-width .chart svg');
    await page.locator('#angle-width .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const forms = await page.$eval('#angle-width .chart svg', (svg) => {
        const lines = [...svg.querySelectorAll('line')].map((l) => ({
            dx: Number(l.getAttribute('x2')) - Number(l.getAttribute('x1')),
            dy: Number(l.getAttribute('y2')) - Number(l.getAttribute('y1')),
            w: Number(l.getAttribute('stroke-width')),
        }));
        // Weights: horizontal segments, so dy ~ 0 and the widths differ.
        const flat = lines.filter((l) => Math.abs(l.dy) < 0.5 && Math.abs(l.dx) > 20);
        // Spokes: same length from one hub, at different bearings.
        const angled = lines.filter((l) => Math.abs(l.dy) > 0.5 || (Math.abs(l.dx) > 0 && Math.abs(l.dx) < 25));
        return {
            weights: [...new Set(flat.map((l) => l.w))].sort((a, b) => a - b),
            bearings: [...new Set(angled.map((l) => Math.round(Math.atan2(-l.dy, l.dx) * 180 / Math.PI)))]
                .sort((a, b) => a - b),
        };
    });
    check('legend: a strokeWidth key draws segments of differing weight',
        forms.weights.length >= 4 && forms.weights[forms.weights.length - 1] > forms.weights[0],
        JSON.stringify(forms.weights));
    check('legend: an angle key draws spokes at differing bearings',
        forms.bearings.length >= 3
        && forms.bearings[forms.bearings.length - 1] - forms.bearings[0] > 60,
        JSON.stringify(forms.bearings));

    // Title falls back to the column the scale was built from, so a legend is
    // never an unlabelled row of colours.
    const discTexts = await page.$eval('#discrete .chart svg', (svg) =>
        [...svg.querySelectorAll('text')].map((t) => t.textContent));
    check('legend: the title defaults to the field name',
        discTexts.includes('group'), JSON.stringify(discTexts));

    await open('/marks/legend', '#picker .chart svg');
    // Category picker: clicking a swatch sets the field to that category. Swatch
    // DOM order === domain order [A,B,C,D]; nth(2) is "C".
    const groupOf = () => page.$eval('#picker .data-body', (el) => {
        const m = el.textContent.match(/group:\s*"([^"]+)"/);
        return m ? m[1] : null;
    });
    await page.locator('#picker .chart svg').scrollIntoViewIfNeeded();
    const groupBefore = await groupOf();
    const swatches = page.locator('#picker .chart svg rect.mark');
    const swatchCount = await swatches.count();
    check('legend: draws one interactive swatch per category', swatchCount === 4, `swatches=${swatchCount}`);
    await swatches.nth(2).click();
    await settled();
    const groupAfter = await groupOf();
    check('legend: clicking a swatch sets the category',
        groupBefore === 'A' && groupAfter === 'C', `${groupBefore} -> ${groupAfter}`);

    // -- two encodings on one channel (#two-encodings) (continues on the page above)
    // Two marks bind `fill` to different columns. That is TWO encodings, so it is
    // two scales, two keys, and two pickers that each write their own column —
    // where it used to be one union scale whose picker took `scale.fields[0]`,
    // i.e. whichever mark was declared first. Only a real click proves the write
    // lands in the right column; the page renders either way.
    const pinned = () => page.$eval('#two-encodings .data-body', (el) => {
        const t = el.textContent;
        const now = t.match(/now:\s*"([^"]+)"/);
        const goal = t.match(/goal:\s*"([^"]+)"/);
        return { now: now ? now[1] : null, goal: goal ? goal[1] : null };
    });
    await page.locator('#two-encodings .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const pinBefore = await pinned();
    check('legend: two pinned legends start at their seeded values',
        pinBefore.now === 'low' && pinBefore.goal === 'mid', JSON.stringify(pinBefore));

    // Swatches are the interactive (mark-layer) rects: 3 per legend, in domain
    // order [low, mid, high], first legend ("now") then second ("goal").
    const pinSwatches = page.locator('#two-encodings .chart svg rect.mark');
    check('legend: each pinned legend draws its own swatch column',
        (await pinSwatches.count()) === 6, `swatches=${await pinSwatches.count()}`);

    // Click "high" in the FIRST legend -> only `now` moves.
    await pinSwatches.nth(2).click();
    await settled();
    const afterNow = await pinned();
    check('legend: a pinned swatch writes its own column',
        afterNow.now === 'high' && afterNow.goal === 'mid', JSON.stringify(afterNow));

    // Click "low" in the SECOND legend -> only `goal` moves. This is the
    // discriminating half: `fields[0]` is `now`, so before the pin was read this
    // wrote `now` and left `goal` untouched — both halves of the assertion flip.
    await pinSwatches.nth(3).click();
    await settled();
    const afterGoal = await pinned();
    check('legend: the second legend writes the OTHER column, not fields[0]',
        afterGoal.goal === 'low' && afterGoal.now === 'high', JSON.stringify(afterGoal));
});

test('the edit declared on the MARK (#declare-on-the-mark)', async ({ page }) => {
    // The spec composes no legendColor() at all: the picker sits on the bar's
    // `fill` channel and the legend is minted from it, carrying the mark's field
    // and table. Two things have to hold, and only a real gesture shows either —
    // the legend must EXIST and work, and the edit must have been STRIPPED off
    // the bar, or a click on a bar would dispatch it with no node.category and
    // silently eat the selection gesture.
    await open('/marks/legend', '#declare-on-the-mark .chart svg');
    await page.locator('#declare-on-the-mark .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const dmData = () => page.$eval('#declare-on-the-mark .chart > div', (el) => el.__chart.getData());
    const dmSel = () => page.$eval('#declare-on-the-mark .chart > div', (el) => el.__chart.getSelection());

    // The legend is minted even though the spec composes none. With nothing
    // selected yet its swatches are inert chrome (`bg-rect`), so count them
    // there — they only become mark-layer rects once a row is the target.
    const dmRects = page.locator('#declare-on-the-mark .chart svg rect.mark');
    const dmSwatchesInert = await page.locator(
        '#declare-on-the-mark .chart svg rect.bg-rect[fill]:not([fill="none"])'
    ).count();
    check('legend: a mark-declared edit mints a legend',
        dmSwatchesInert === 4 && (await dmRects.count()) === 4,
        `swatches=${dmSwatchesInert} bars=${await dmRects.count()}`);

    // Clicking a BAR must still only select — the legend edit is no longer on it.
    await dmRects.nth(1).click();
    await settled();
    check('legend: the minted swatches arm once a row is selected',
        (await dmRects.count()) === 8, `rects=${await dmRects.count()}`);
    const dmAfterBar = await dmData();
    check('legend: clicking a bar selects it', (await dmSel()) === 1, `selection=${await dmSel()}`);
    check('legend: the relocated edit no longer fires on the mark',
        dmAfterBar[1].group === 'South', `row1=${JSON.stringify(dmAfterBar[1])}`);

    // Clicking a minted swatch edits the selected row. Swatches are rects 4..7 in
    // domain order [North, South, East, West]; nth(6) is "East".
    await dmRects.nth(6).click();
    await settled();
    const dmAfterSwatch = await dmData();
    check('legend: a minted swatch writes the mark\'s column on the selected row',
        dmAfterSwatch[1].group === 'East' && dmAfterSwatch[0].group === 'North',
        JSON.stringify(dmAfterSwatch.map((d) => d.group)));
});

test('unarmed state + current-value ring (#multi-select)', async ({ page }) => {
    // The ring marks the value(s) the target rows hold, so the legend says what
    // a click would REPLACE and not merely what it can set — and by its absence,
    // that there is nothing to write to. A legend is a KEY first, so it must
    // stay fully legible while unarmed: its swatch fills are the encoding, and
    // fading them would report colours the marks do not have. Drawn by the
    // legend, not the engine's effects pass (which is row-indexed and skips
    // scale-viewing features), so only a render proves any of it.
    await open('/marks/legend', '#multi-select .chart svg');
    await page.locator('#multi-select .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const msEl = '#multi-select .chart > div';
    const msData = () => page.$eval(msEl, (el) => el.__chart.getData());
    const msSelAll = () => page.$eval(msEl, (el) => el.__chart.getSelectionAll());
    const ringCount = () => page.locator(
        '#multi-select .chart svg rect[stroke-width="2"][fill="none"]'
    ).count();

    // The swatch fills must equal the bar fills, armed or not — same assertion
    // the inert #discrete legend makes, here in the state where it was tempting
    // to fade them.
    const msKey = await page.$eval('#multi-select .chart svg', (svg) => ({
        swatches: [...svg.querySelectorAll('rect.bg-rect')]
            .filter((r) => r.getAttribute('fill') && r.getAttribute('fill') !== 'none')
            .map((r) => ({ fill: r.getAttribute('fill'), opacity: r.getAttribute('opacity') })),
        bars: [...svg.querySelectorAll('rect.mark')].map((r) => r.getAttribute('fill')),
    }));
    check('legend: an unarmed picker stays a legible key (no dimming)',
        msKey.swatches.length === 4
        && msKey.swatches.every((s) => s.opacity == null || Number(s.opacity) === 1)
        && msKey.swatches.every((s, i) => s.fill === msKey.bars[i]),
        JSON.stringify(msKey));
    check('legend: an unarmed picker draws no current-value ring',
        (await ringCount()) === 0, `rings=${await ringCount()}`);

    // Select bar A, then shift-click bar C -> both selected.
    const msBars = page.locator('#multi-select .chart svg rect.mark');
    await msBars.nth(0).click();
    await settled();
    await msBars.nth(2).click({ modifiers: ['Shift'] });
    await settled();
    check('legend: shift-click builds a multi-row selection',
        JSON.stringify(await msSelAll()) === '[0,2]', JSON.stringify(await msSelAll()));

    // A and C hold North and East -> two swatches ringed.
    check('legend: a swatch is ringed per value the selection holds',
        (await ringCount()) === 2, `rings=${await ringCount()}`);

    // One swatch click writes EVERY selected row. Swatches are the 4 mark rects
    // after the bars; nth(7) is "West" (domain [North, South, East, West]).
    await page.locator('#multi-select .chart svg rect.mark').nth(7).click();
    await settled();
    const msAfter = await msData();
    check('legend: one swatch click writes every selected row',
        msAfter[0].group === 'West' && msAfter[2].group === 'West'
        && msAfter[1].group === 'South' && msAfter[3].group === 'West',
        JSON.stringify(msAfter.map((d) => d.group)));

    // Both selected rows now hold the same value -> one ring, not two.
    check('legend: the ring collapses when the selection agrees',
        (await ringCount()) === 1, `rings=${await ringCount()}`);

    // Shift-clicking a selected row REMOVES it. `has && size === 1` is false for
    // a member of a multi-row selection, so this used to re-add it instead.
    await page.locator('#multi-select .chart svg rect.mark').nth(2).click({ modifiers: ['Shift'] });
    await settled();
    check('legend: shift-click removes a row from the selection',
        JSON.stringify(await msSelAll()) === '[0]', JSON.stringify(await msSelAll()));
});

test('domain edits from a legend (#categories)', async ({ page }) => {
    // edit.scale.categories writes the DOMAIN, which is a property of the scale
    // the element draws — so it needs no target row, and the swatches must be
    // live on a chart with nothing selected. That is a different arming rule
    // from the picker's, and reading one flag for both left it inert.
    // Two charts live in this section; the single-table one is first.
    await open('/marks/legend', '#categories .chart svg');
    const catSvg = page.locator('#categories .chart svg').first();
    const catRoot = page.locator('#categories .chart > div').first();
    await catSvg.scrollIntoViewIfNeeded();
    await settled();
    const catGroups = async () =>
        (await catRoot.evaluate((el) => el.__chart.getData())).map((d) => d.group);
    const catTexts = () => catSvg.evaluate((svg) =>
        [...svg.querySelectorAll('text')].map((t) => t.textContent));

    const texts0 = await catTexts();
    check('legend: a domain-editable legend draws × per category and a ＋',
        texts0.filter((t) => t === '×').length === 2 && texts0.includes('＋'),
        JSON.stringify(texts0));

    // The swatches are live with NOTHING selected — a domain edit needs no row.
    const catSwatches = catSvg.locator('rect.mark');
    check('legend: domain-edit swatches are live with no selection',
        (await catSwatches.count()) === 4 + 2, `rects=${await catSwatches.count()}`);

    // Rename: double-click the "North" swatch -> the editor opens SEEDED with the
    // category (the chip paints no text, so this only works via editValue), type,
    // Enter. Domain and rows must move together.
    await catSwatches.nth(4).dblclick();
    await settled();
    const seeded = await page.$eval('#categories .chart input, #categories .chart textarea',
        (i) => i.value).catch(() => null);
    check('legend: the rename editor opens seeded with the category',
        seeded === 'North', `seeded=${JSON.stringify(seeded)}`);
    // A single-line editor opens SELECTED (double-click-to-rename), so typing
    // replaces rather than appends — no select-all needed.
    await page.keyboard.type('Up');
    await page.keyboard.press('Enter');
    await settled();
    check('legend: renaming a category relabels every row carrying it',
        JSON.stringify(await catGroups()) === '["Up","South","Up","South"]',
        JSON.stringify(await catGroups()));
    check('legend: the renamed category shows in the legend',
        (await catTexts()).includes('Up'), JSON.stringify(await catTexts()));

    // Remove: click the × beside "South" -> its rows go too.
    const xs = catSvg.locator('text', { hasText: '×' });
    await xs.nth(1).click();
    await settled();
    check('legend: removing a category deletes its rows',
        JSON.stringify(await catGroups()) === '["Up","Up"]', JSON.stringify(await catGroups()));

    // -- one vocabulary across two TABLES (#categories) (continues on the page above)
    // `team` is declared on both `people` and `ties`, and one `stroke` scale
    // spans them. A field NAME alone cannot say whose schema to write, so the
    // rename resolves through scale.fieldRefs (table-qualified) and commits
    // BOTH tables' schemas and BOTH row sets. Renaming one and not the other
    // splits one vocabulary in two, and the chart still draws.
    // The cross-table example is the SECOND chart in the categories section.
    const xtRoot = page.locator('#categories .chart > div').nth(1);
    const xtSvg = page.locator('#categories .chart svg').nth(1);
    await xtRoot.scrollIntoViewIfNeeded();
    await settled();
    const xtBefore = await xtRoot.evaluate((el) => el.__chart.getData());
    check('legend: the cross-table chart seeds both tables with `team`',
        xtBefore.people.map((d) => d.team).join(',') === '#EE7B5E,#50AEB7,#EE7B5E'
        && xtBefore.ties.map((d) => d.team).join(',') === '#EE7B5E,#50AEB7',
        JSON.stringify(xtBefore));

    // Rename "#EE7B5E" -> "crimson" from the legend.
    const xtSwatches = xtSvg.locator('rect.mark');
    await xtSwatches.first().dblclick();
    await settled();
    await page.keyboard.type('crimson');
    await page.keyboard.press('Enter');
    await settled();
    const xtAfter = await xtRoot.evaluate((el) => el.__chart.getData());
    check('legend: a cross-table rename writes the NODE table\'s rows',
        xtAfter.people.map((d) => d.team).join(',') === 'crimson,#50AEB7,crimson',
        JSON.stringify(xtAfter.people.map((d) => d.team)));
    check('legend: a cross-table rename writes the LINK table\'s rows too',
        xtAfter.ties.map((d) => d.team).join(',') === 'crimson,#50AEB7',
        JSON.stringify(xtAfter.ties.map((d) => d.team)));

    // Continuous value picker: dragging the ramp handle DOWN (toward the low end
    // of a vertical ramp) lowers the value, clamped into [0,30]. The handle is
    // the rightmost circle mark (the point sits in the plot, the handle in the
    // band).
    const tempOf = () => page.$eval('#value .data-body', (el) => {
        const m = el.textContent.match(/temp:\s*(-?\d+(?:\.\d+)?)/);
        return m ? Number(m[1]) : null;
    });
    await page.locator('#value .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const handleBox = await page.$$eval('#value .chart svg circle.mark', (cs) => {
        const svg = cs[0].ownerSVGElement.getBoundingClientRect();
        let best = null;
        for (const c of cs) {
            const r = c.getBoundingClientRect();
            const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
            if (!best || cx > best.cx) best = { cx, cy };
        }
        return best ? { cx: best.cx, cy: best.cy, svgTop: svg.top } : null;
    });
    const tempBefore = await tempOf();
    check('legend: ramp renders a draggable handle', handleBox != null, `handle=${JSON.stringify(handleBox)}`);
    if (handleBox) {
        await page.mouse.move(handleBox.cx, handleBox.cy);
        await page.mouse.down();
        for (let k = 1; k <= 12; k++) await page.mouse.move(handleBox.cx, handleBox.cy + k * 5);
        await page.mouse.up();
        await settled();
        const tempAfter = await tempOf();
        check('legend: dragging the ramp handle lowers the value (by-hand invert)',
            tempBefore != null && tempAfter != null && tempAfter < tempBefore - 3 && tempAfter >= 0,
            `temp ${tempBefore} -> ${tempAfter}`);
    }

    // -- Selection as pipeline state (pick-and-edit) (continues on the page above)
    // Clicking a bar SELECTS it (edit.select) — selection is transient engine
    // state, never a `selected` data column — and the legend then edits the
    // SELECTED row. Only real pointer events prove the select/toggle/exclusive
    // state machine, and that the legend targets the selection (not row 0).
    const selEl = '#dynamic-target .chart > div';
    const selData = () => page.$eval(selEl, (el) => el.__chart.getData());
    const selIndex = () => page.$eval(selEl, (el) => el.__chart.getSelection());
    await page.locator('#dynamic-target .chart svg').scrollIntoViewIfNeeded();
    await settled();

    // Bars are always rect.mark (the tall rects in the plot). Legend swatches
    // become interactive rect.mark ONLY once a row is selected (before that the
    // legend has no target row, so its swatches stay inert bg-rects) — which is
    // itself the point, so query them after a selection exists.
    const markCentres = (filter) => page.$$eval('#dynamic-target .chart svg rect.mark',
        (rs, hi) => rs.filter((r) => { const h = Number(r.getAttribute('height')); return hi ? h > 20 : Math.abs(h - 14) < 1; })
            .map((r) => { const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }),
        filter === 'bar');
    const bars = await markCentres('bar');
    check('select: four bars to pick from', bars.length === 4, `bars=${bars.length}`);

    const beforeSel = await selData();
    check('select: the dataset carries no `selected` column',
        beforeSel.every((d) => !('selected' in d)), JSON.stringify(beforeSel[0]));

    // Click bar A → selected index 0.
    await page.mouse.click(bars[0].x, bars[0].y);
    await settled();
    check('select: clicking a bar selects it', (await selIndex()) === 0, `sel=${await selIndex()}`);

    // Click bar B → the exclusive selection MOVES.
    await page.mouse.click(bars[1].x, bars[1].y);
    await settled();
    check('select: exclusive — selecting another moves the selection', (await selIndex()) === 1, `sel=${await selIndex()}`);

    // Click bar B again → toggles OFF.
    await page.mouse.click(bars[1].x, bars[1].y);
    await settled();
    check('select: clicking the selected bar deselects it', (await selIndex()) === null, `sel=${await selIndex()}`);

    // Select bar C (index 2, group "East"), then click the "South" swatch
    // (domain order North/South/East/West → index 1). The legend must edit ROW 2
    // (the selection), leaving row 0 untouched — proving it targets the selection
    // rather than the old default row 0.
    await page.mouse.click(bars[2].x, bars[2].y);
    await settled();
    check('select: bar C is now selected', (await selIndex()) === 2, `sel=${await selIndex()}`);
    // With a row selected, the legend's swatches turn interactive.
    const swatchBoxes = await markCentres('swatch');
    check('select: a selection makes the legend swatches interactive', swatchBoxes.length === 4, `swatches=${swatchBoxes.length}`);
    const g0Before = (await selData())[0].group, g2Before = (await selData())[2].group;
    await page.mouse.click(swatchBoxes[1].x, swatchBoxes[1].y);
    await settled();
    const selAfter = await selData();
    check('select: the legend edits the SELECTED row (row 2), not row 0',
        g2Before === 'East' && selAfter[2].group === 'South' && selAfter[0].group === g0Before,
        `row2 ${g2Before}->${selAfter[2].group}, row0 ${g0Before}->${selAfter[0].group}`);
    check('select: editing through the legend still writes no `selected` column',
        selAfter.every((d) => !('selected' in d)), JSON.stringify(selAfter[2]));
});
