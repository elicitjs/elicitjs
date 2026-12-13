// The docs site itself: the intro walkthrough, the playground and responsive sizing.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, errors, settled, at, drag, JSON_SPECS } from './kit.mjs';

test('Intro walkthrough and mark gallery (/)', async ({ page }) => {
    // The home page drives its charts with external control: scrolling moves
    // a drawn pointer that emits drag events on each step, and scrolling back
    // runs the drag in reverse. Your own pointer over the chart must send it
    // away, and a real drag must edit.
    {
    await open('/', '.walk-chart svg');
    const pull = async (from, to) => {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 12 });
        await page.mouse.up();
        await settled();
    };
    const shares = async () => (await page.locator('.walk-readout .data-body').innerText())
        .match(/share: [\d.]+/g)?.map((s) => Number(s.slice(7))) || [];
    // Put the middle of the window `f` of the way down step `i`.
    const scrollStep = async (i, f) => {
        await page.locator('.walk-step').nth(i).evaluate((el, f) => {
            const r = el.getBoundingClientRect();
            window.scrollTo(0, window.scrollY + r.top + f * r.height - window.innerHeight / 2);
        }, f);
        await page.waitForTimeout(400);
    };
    await page.mouse.move(2, 2);
    await scrollStep(1, 0.1);
    await page.waitForTimeout(400);
    const seed = await shares();
    await scrollStep(1, 0.6);
    const scrolled = await shares();
    check('intro: scrolling drags a bar through external control', scrolled[1] > seed[1] + 5,
        `${JSON.stringify(seed)} -> ${JSON.stringify(scrolled)}`);
    await scrollStep(1, 0.1);
    check('intro: scrolling back runs the drag in reverse', JSON.stringify(await shares()) === JSON.stringify(seed),
        `${JSON.stringify(seed)} -> ${JSON.stringify(await shares())}`);

    await scrollStep(4, 0.6);
    const view = await page.locator('.walk-view').boundingBox();
    await page.mouse.move(view.x + 10, view.y + 10);
    await page.waitForTimeout(300);
    const resting = await shares();
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(400);
    check('intro: your pointer over the chart stops the drawn one',
        JSON.stringify(await shares()) === JSON.stringify(resting)
        && (await page.locator('.walk-pointer.is-on').count()) === 0);
    const bar = await page.locator('.walk-chart rect').evaluateAll((rs) => {
        const r = rs.find((e) => e.__data__ && e.__data__.bandAxis === 'x' && e.__data__.index === 2);
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y };
    });
    await pull({ x: bar.x, y: bar.y }, { x: bar.x, y: bar.y - 60 });
    const after = await shares();
    check('intro: a real drag raises the bar and maintainSum keeps 100',
        after[2] > resting[2] + 5 && Math.abs(after.reduce((s, v) => s + v, 0) - 100) < 0.5, JSON.stringify(after));

    // The gallery: the large chart and its small copy draw one dataset.
    await page.locator('#marks').scrollIntoViewIfNeeded();
    await page.mouse.move(2, 2);
    const houseIcon = page.locator('.gal-icon', { hasText: 'Raise a house' });
    await houseIcon.click();
    await page.waitForTimeout(400);
    const wallsOf = (sel) => page.locator(`${sel} rect`).evaluateAll((rs) => rs
        .filter((e) => e.__data__ && e.__data__.cursor === 'ns-resize').map((e) => Math.round(e.__data__.height)));
    const smallBefore = await wallsOf('.gal-icon.is-active .gal-small');
    const wall = await page.locator('.gal-big rect').evaluateAll((rs) => {
        const r = rs.find((e) => e.__data__ && e.__data__.cursor === 'ns-resize' && e.__data__.index === 0);
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + 3 };
    });
    await pull({ x: wall.x, y: wall.y }, { x: wall.x, y: wall.y - 50 });
    await page.waitForTimeout(300);
    const smallAfter = await wallsOf('.gal-icon.is-active .gal-small');
    check('intro gallery: the small copy follows a drag in the large chart',
        smallBefore.length === 4 && smallAfter[0] > smallBefore[0], `${smallBefore} -> ${smallAfter}`);

    }
});

test('Playground: spec editor', async ({ page }) => {
    // The playground builds a chart from the JSON in its editor. Its
    // helpers write JSON into the editor, so this checks the path from a
    // helper, through compile(), to a redrawn chart. Selectors track
    // apps/docs/components/playground/*.
    await open('/playground', '.sp-chart svg');
    const editorText = () => page.locator('.sp-editor .cm-content').innerText();
    const chartOk = async () => {
        const svgs = await page.locator('.sp-chart svg:not(.lucide)').count();
        const stale = await page.locator('.sp-stale').count();
        return { svgs, stale };
    };
    let state = await chartOk();
    check('playground: the first example mounts a chart', state.svgs === 1 && state.stale === 0, JSON.stringify(state));

    // A helper adds a constraint: the JSON gains it and the chart redraws.
    await page.locator('.sp-chip', { hasText: 'Constraint' }).click();
    await page.locator('.sp-picker input').fill('clamp');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800); // debounce (300ms) + compile + redraw
    check('playground: the constraint helper writes JSON', (await editorText()).includes('"type": "clamp"'));
    state = await chartOk();
    check('playground: the chart redraws with the constraint', state.svgs === 1 && state.stale === 0, JSON.stringify(state));

    // A second, differently shaped mark keeps the chart drawing.
    await page.locator('.sp-chip', { hasText: 'Mark' }).first().click();
    await page.locator('.sp-picker input').fill('lineY');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    check('playground: the mark helper writes JSON', (await editorText()).includes('"type": "lineY"'));
    const inserted = JSON.parse(await editorText()).marks.at(-1);
    check('playground: a new line binds short field names', inserted.channels.x === 'party' && inserted.channels.y === 'share');
    state = await chartOk();
    check('playground: the chart survives a second mark', state.svgs === 1 && state.stale === 0, JSON.stringify(state));
    const errors = await page.locator('.sp-panel-tabs button', { hasText: 'Problems' }).locator('.sp-err').count();
    check('playground: no errors in the spec', errors === 0);

    // Adding an edit to the short binding must preserve its field.
    await page.locator('.sp-editor .cm-content').getByText('"share"', { exact: true }).last().click();
    await page.locator('.sp-chip', { hasText: 'Edit on y' }).click({ timeout: 4000 });
    await page.locator('.sp-picker input').fill('move');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
        const text = document.querySelector('.sp-editor .cm-content').innerText;
        return JSON.parse(text).marks.at(-1).channels.y?.edit;
    }, null, { timeout: 4000 });
    const edited = JSON.parse(await editorText()).marks.at(-1).channels.y;
    check('playground: attaching a move keeps the short binding’s field', edited.field === 'share' && edited.edit.type === 'move');

    // The example search finds a docs example by a keyword its spec uses,
    // and loading it replaces the spec and redraws.
    await page.locator('.sp-select').click();
    await page.locator('.sp-picker-list li').nth(20).waitFor({ timeout: 20000 }); // the docs' examples arrive
    await page.locator('.sp-picker input').fill('maintainSum');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    check('playground: a docs example loads by keyword', (await editorText()).includes('"maintainSum"'));
    state = await chartOk();
    check('playground: the docs example draws', state.svgs === 1 && state.stale === 0, JSON.stringify(state));

    // Type helpers must edit the field inside the table, leaving schema.tables intact.
    await page.locator('.sp-select').click();
    await page.locator('.sp-picker input').fill('A bar of link weights');
    await page.keyboard.press('Enter');
    await page.locator('.sp-editor .cm-content').getByText('"strength"', { exact: true }).first().click();
    await page.locator('.sp-chip', { hasText: 'strength: type' }).click({ timeout: 4000 });
    await page.locator('.sp-picker input').fill('quantitative');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => JSON.parse(document.querySelector('.sp-editor .cm-content').innerText)
        .schema.tables.links.strength.type === 'quantitative', null, { timeout: 4000 });
    const tables = JSON.parse(await editorText()).schema.tables;
    check('playground: a nested type helper preserves the domain and sibling tables',
        JSON.stringify(tables.links.strength.domain) === '[0,1]' && !!tables.nodes && !tables.type);

    await page.locator('.sp-select').click();
    await page.locator('.sp-picker input').fill('Weighted links');
    await page.keyboard.press('Enter');
    // Both stroke and strokeWidth bind strength. Either offers the link fields.
    await page.locator('.sp-editor .cm-line').filter({ hasText: /"field":\s*"strength"/ }).first()
        .getByText('"strength"', { exact: true }).click();
    await page.locator('.sp-chip', { hasText: /^stroke(Width)? ← field$/ }).click({ timeout: 4000 });
    const choices = await page.locator('.sp-picker-list li').allTextContents();
    check('playground: a link offers the weight from its links table',
        choices.some(text => text.includes('strength')) && !choices.some(text => text.includes('name')), JSON.stringify(choices));
});

test('Responsive sizing', async ({ page }) => {
    await open('/sizing', '#scale svg');

    const svgInfo = (sel) => page.$eval(sel, (svg) => ({
        viewBox: svg.getAttribute('viewBox'),
        widthAttr: svg.getAttribute('width'),
        heightAttr: svg.getAttribute('height'),
        renderedW: Math.round(svg.getBoundingClientRect().width)
    }));

    const fixed = await svgInfo('#fixed svg');
    check('fixed: rendered ~320px', Math.abs(fixed.renderedW - 320) <= 2, `got ${fixed.renderedW}`);

    // Resize the viewport and confirm reflow tracks it while fixed does not.
    const reflowWide = await svgInfo('#reflow svg');
    const fixedWide = await svgInfo('#fixed svg');
    await page.setViewportSize({ width: 700, height: 900 });
    await page.waitForTimeout(400); // ResizeObserver + rAF + redraw
    const reflowNarrow = await svgInfo('#reflow svg');
    const fixedNarrow = await svgInfo('#fixed svg');

    check('reflow: svg width attr changes with viewport',
        Number(reflowNarrow.widthAttr) > 0 && reflowNarrow.widthAttr !== reflowWide.widthAttr,
        `${reflowWide.widthAttr} -> ${reflowNarrow.widthAttr}`);
    check('reflow: redraws at native pixels (attr === rendered)',
        Math.abs(Number(reflowNarrow.widthAttr) - reflowNarrow.renderedW) <= 2,
        `attr ${reflowNarrow.widthAttr} vs rendered ${reflowNarrow.renderedW}`);
    check('fixed: width attr unchanged by viewport',
        fixedNarrow.widthAttr === fixedWide.widthAttr, `${fixedWide.widthAttr} -> ${fixedNarrow.widthAttr}`);

    // Layout: a responsive chart must scale to its own column and not eat the
    // page (the docs' own regression, but the chart is what does the eating).
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.waitForTimeout(300);
    for (const id of ['scale', 'reflow']) {
        const colW = await page.$eval(`#${id} .result`, (e) => Math.round(e.getBoundingClientRect().width));
        const svgW = await page.$eval(`#${id} svg`, (e) => Math.round(e.getBoundingClientRect().width));
        check(`${id}: chart scales to its column`, Math.abs(svgW - colW) <= 2, `svg ${svgW} vs col ${colW}`);
    }
});

test('Example code: typing through Enter and empty lines (/marks/point)', async ({ page }) => {
    // The JSON run shows the spec read-only: there is no editor to type in.
    test.skip(JSON_SPECS, 'no editor in JSON mode');
    // Each editor line is a <span> ending in its "\n". Chromium typed the key after
    // Enter at the end of the line above, and dropped the "\n" of an empty line it
    // typed into. Pauses past the eval debounce put the example in its error state
    // between keys, as a reader's typing does.
    await open('/marks/point', '.live-editor');
    const editor = page.locator('.live-editor').first();
    await editor.scrollIntoViewIfNeeded();
    await editor.click();
    const pre = page.locator('.live-editor-wrap pre').first();
    await pre.waitFor();
    await settled();
    // The caret just before the first `Elicit(`.
    await pre.evaluate((el) => {
        const at = el.textContent.indexOf('Elicit(');
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let left = at;
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (left < n.textContent.length) return getSelection().collapse(n, left);
            left -= n.textContent.length;
        }
    });
    const press = async (keys) => {
        for (const k of keys) {
            await page.keyboard.press(k);
            await page.waitForTimeout(350);
        }
    };
    await press(['a', 'b', 'Enter', 'c', 'd', 'Enter', 'Enter']);
    // Into the empty line that the second Enter left, as a reader would.
    const line = await pre.evaluate((el) => {
        const r = el.children[2].getBoundingClientRect();
        return { x: el.getBoundingClientRect().left + 14, y: r.top + r.height / 2 };
    });
    await page.mouse.click(line.x, line.y);
    await press(['e', 'f']);
    const text = await pre.evaluate((el) => el.textContent);
    check('editor: typing after Enter and on an empty line keeps every newline in place',
        text.includes('= ab\ncd\nef\nElicit('), JSON.stringify(text.slice(0, 60)));

    // Fast typing: a key goes down after a hesitation just under the eval
    // debounce and is still held when the eval redraws the example. That redraw
    // must not reach the editor, which would put the caret back where it was at
    // the last key-up and type the next keys in front of the held one.
    const word = 'ghijklmnopqr';
    for (const [i, ch] of [...word].entries()) {
        await page.keyboard.down(ch);
        await page.waitForTimeout(i % 4 === 3 ? 120 : 30);
        await page.keyboard.up(ch);
        await page.waitForTimeout(i % 4 === 2 ? 220 : 40);
    }
    await page.waitForTimeout(400);
    const fast = await pre.evaluate((el) => el.textContent);
    check('editor: fast typing over the eval keeps every key in order',
        fast.includes(`ef${word}\nElicit(`), JSON.stringify(fast.slice(0, 60)));
});
