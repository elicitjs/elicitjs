// The docs site itself: the landing page, the site shell, the intro walkthrough,
// the playground and responsive sizing.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, errors, settled, at, drag, JSON_SPECS } from './kit.mjs';

test('System colour scheme and saved overrides (/theming)', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open('/theming');
    const choose = async (name) => {
        await page.getByRole('button', { name: 'Colour theme' }).click();
        await page.getByRole('menuitemradio', { name }).click();
        await settled();
    };
    const read = async () => page.evaluate(() => {
        const style = (selector) => getComputedStyle(document.querySelector(selector));
        const text = [...document.querySelectorAll('#titles .chart svg text')];
        const fill = (prefix) => getComputedStyle(text.find((el) => el.textContent.startsWith(prefix))).fill;
        return {
            scheme: style('html').colorScheme,
            heading: style('h1').color,
            title: fill('How will'),
            subtitle: fill('Drag each'),
            caption: fill('Shares in'),
            label: fill('Left'),
        };
    });
    const dark = await read();
    check('a first visit follows a dark system', dark.scheme === 'dark');
    check('the title and caption use the dark palette',
        dark.title === 'rgb(127, 196, 203)' && dark.caption === 'rgb(147, 168, 188)', JSON.stringify(dark));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForSelector('html.light');
    await settled();
    const light = await read();
    check('the title and caption use the light palette',
        light.title === 'rgb(32, 85, 90)' && light.caption === 'rgb(88, 109, 128)', JSON.stringify(light));
    check('the heading, title, subtitle, caption and tick labels follow a system change',
        Object.keys(light).every((key) => dark[key] !== light[key]), JSON.stringify({ dark, light }));
    await choose('Dark');
    check('Dark overrides a light system', JSON.stringify(await read()) === JSON.stringify(dark));
    await choose('Light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await open('/theming');
    check('Light survives navigation on a dark system', JSON.stringify(await read()) === JSON.stringify(light));
    await choose('System');
    check('System restores the current dark scheme', JSON.stringify(await read()) === JSON.stringify(dark));

    await open('/theming/themes');
    const paper = await page.locator('#by-name .chart svg').first().evaluate((svg) => getComputedStyle(svg).backgroundColor);
    check('the named light theme keeps a light surface for its dark text', paper === 'rgb(255, 255, 255)', paper);
});

test('Intro walkthrough and mark gallery (/intro)', async ({ page }) => {
    // The intro page drives its charts with external control: scrolling moves
    // a drawn pointer that emits drag events on each step, and scrolling back
    // runs the drag in reverse. Your own pointer over the chart must send it
    // away, and a real drag must edit.
    {
    await open('/intro', '.walk-chart svg');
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

// The story's steps, in order (apps/docs/components/landing/story-steps.tsx).
const STORY_STEPS = ['schema', 'bars', 'stack', 'move', 'change', 'create', 'remove', 'sum', 'count', 'jars', 'faces', 'chat', 'app', 'diagram', 'gallery'];

test('Landing page and site shell (/)', async ({ page }) => {
    // The landing page: a tagline whose two words are reels, beside one large
    // live interface and a grid of small ones. The second reel and the large
    // interface follow each other. Selectors track apps/docs/components/landing.
    await open('/', '.landing-feature[data-ready] svg');
    const what = page.locator('.reel[data-reel="what"]');
    const who = page.locator('.reel[data-reel="who"]');
    const featured = () => page.locator('.landing-feature').getAttribute('data-tile');
    check('landing: the reels start on "you" and "anything"',
        (await who.getAttribute('aria-valuetext')) === 'you' && (await what.getAttribute('aria-valuetext')) === 'anything');
    const thumbs = await page.locator('.landing-thumb').count();
    check('landing: every small interface is drawn', thumbs === 16
        && (await page.locator('.landing-thumb .landing-fit > div > svg').count()) === thumbs, String(thumbs));
    // The reel holds "anything" and one word for each interface.
    check('landing: every interface has a word on the reel',
        Number(await what.getAttribute('aria-valuemax')) === thumbs, await what.getAttribute('aria-valuemax'));
    // Each chart fits its box: the library's viewBox scales it, and no box scrolls.
    const scrolls = await page.locator('.landing-fit').evaluateAll((bs) => bs
        .filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).length);
    check('landing: no chart box scrolls', scrolls === 0, `${scrolls} scroll`);

    // -- A reel's word shows its interface large
    await what.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    check('landing: turning the second reel to "kanban boards" shows the kanban large',
        (await what.getAttribute('aria-valuetext')) === 'kanban boards' && (await featured()) === 'kanban'
        && (await page.locator('.landing-thumb.is-active').getAttribute('data-tile')) === 'kanban',
        `${await what.getAttribute('aria-valuetext')} ${await featured()}`);

    // -- Picking an interface turns the reel (a diagram's board must not swallow the click)
    await page.locator('.landing-thumb[data-tile="cards"]').click();
    await page.waitForTimeout(700);
    check('landing: picking the card sort turns the reel to "card sorts"',
        (await featured()) === 'cards' && (await what.getAttribute('aria-valuetext')) === 'card sorts',
        `${await featured()} ${await what.getAttribute('aria-valuetext')}`);
    await page.locator('.landing-thumb[data-tile="map"]').click();
    await page.waitForTimeout(700);
    check('landing: picking the map turns the reel to "maps"',
        (await featured()) === 'map' && (await what.getAttribute('aria-valuetext')) === 'maps',
        `${await featured()} ${await what.getAttribute('aria-valuetext')}`);

    // -- Dragging a reel up by a line turns it to the next word
    const box = await who.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - box.height, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    check('landing: dragging a reel up turns it to the word below', (await who.getAttribute('aria-valuetext')) === 'your app',
        await who.getAttribute('aria-valuetext'));

    // -- The large interface and its small copy share one dataset
    await page.waitForSelector('.landing-feature[data-tile="map"][data-ready] svg');
    const pins = (sel) => page.locator(sel).evaluate((el) => el.__chart.getData().length);
    const big = '.landing-feature-chart > div', small = '.landing-thumb[data-tile="map"] .landing-fit > div';
    const before = await pins(big);
    // -- Notes beside the large interface: outside its drawing, each with a line to its piece
    await page.mouse.move(2, 2);
    const outside = await page.locator(big).evaluate((host) => {
        const d = host.querySelector(':scope > svg').getBoundingClientRect();
        return [...host.querySelectorAll('.landing-note')].map((n) => {
            const r = n.getBoundingClientRect();
            return !n.hidden && r.width > 0
                && (r.right <= d.left + 1 || r.left >= d.right - 1 || r.bottom <= d.top + 1 || r.top >= d.bottom - 1);
        });
    });
    check('landing: the notes sit outside the drawing', outside.length === 2 && outside.every(Boolean), JSON.stringify(outside));
    const map = await page.locator(`${big} > svg`).boundingBox();
    const click = { x: map.x + map.width * 0.42, y: map.y + map.height * 0.6 };
    await page.mouse.click(click.x, click.y);
    await settled();
    check('landing: a pin dropped on the large map shows on its small copy too',
        (await pins(big)) === before + 1 && (await pins(small)) === before + 1, `${before} -> ${await pins(big)} / ${await pins(small)}`);
    // The svg keeps its drawing's shape in the box, so the pointer maps true.
    const pin = await page.locator(big).evaluate((el) => {
        const c = el.__chart;
        const v = c.scene().filter((p) => p.type === 'circle').sort((a, b) => b.index - a.index)[0];
        return c.toClient(v.center);
    });
    check('landing: a pin lands where it was clicked', Math.hypot(pin.x - click.x, pin.y - click.y) < 3,
        `${Math.round(pin.x - click.x)}, ${Math.round(pin.y - click.y)}`);
    // The notes step aside on something to act on (the pin), and come back off it.
    const acting = () => page.locator(big).evaluate((el) => el.hasAttribute('data-acting'));
    await page.mouse.move(pin.x, pin.y);
    await page.waitForTimeout(150);
    const onPin = await acting();
    const card = await page.locator('.landing-feature-chart').boundingBox();
    await page.mouse.move(card.x + 4, card.y + card.height - 4);
    await page.waitForTimeout(150);
    const offPin = await acting();
    check('landing: the notes step aside on a mark to act on, and come back off it', onPin && !offPin, `${onPin} ${offPin}`);

    // -- Every answer changes something on the page (components/landing/showcase.ts)
    const dots = await page.locator('.landing-pins > i').count();
    check('landing: each pin puts a dot behind the tagline', dots === before + 1, `${dots} dots`);
    await page.evaluate(() => {
        const c = (id) => document.querySelector(`.landing-thumb[data-tile="${id}"] .landing-fit > div`).__chart;
        c('dial').set('n', 1, { index: 0 });
        const k = c('kanban'), d = k.getData();
        const card = d.nodes.find((n) => n.label === 'Subtitle');
        const off = d.nodes.find((n) => n.label === 'Off the page');
        k.set('parent', off.id, { index: d.nesting.findIndex((l) => l.child === card.id), table: 'nesting' });
    });
    await page.waitForTimeout(300);
    const weight = await page.locator('.landing-tagline').evaluate((e) => getComputedStyle(e).fontWeight);
    check('landing: the dial sets the tagline\'s weight', weight === '900', weight);
    check('landing: a kanban card moved off the page takes its part off',
        (await page.locator('.landing-sub').count()) === 0);
    // The spiral's length sets the tagline's letter spacing; the card sort orders the grid.
    await page.evaluate(() => {
        const c = (id) => document.querySelector(`.landing-thumb[data-tile="${id}"] .landing-fit > div`).__chart;
        c('spiral').set('v', 100, { index: 0 });
        const s = c('cards'), d = s.getData();
        const card = d.nodes.find((n) => n.label === 'Surveys');
        const first = d.nodes.find((n) => n.label === 'Show first');
        s.set('parent', first.id, { index: d.nesting.findIndex((l) => l.child === card.id), table: 'nesting' });
    });
    await page.waitForTimeout(300);
    const spacing = await page.locator('.landing-tagline').evaluate((e) => parseFloat(getComputedStyle(e).letterSpacing) / parseFloat(getComputedStyle(e).fontSize));
    check('landing: the spiral sets the tagline\'s letter spacing', Math.abs(spacing - 0.1) < 0.005, spacing.toFixed(3));
    const firstKind = await page.locator('.landing-thumbs').evaluate((g) => {
        const shown = [...g.children].filter((b) => !b.hidden);
        return shown.sort((a, b) => getComputedStyle(a).order - getComputedStyle(b).order)[0].dataset.kind;
    });
    check('landing: a kind sorted into "Show first" leads the grid', firstKind === 'Surveys', firstKind);

    // -- The story under the hero (components/landing/Story.tsx): a pinned stage
    // with the code each step needs and the interface it builds.
    check('story: eight chapters on the rail', (await page.locator('.story-rail-item').count()) === 8);
    const step = (id) => page.locator('.story-step').nth(STORY_STEPS.indexOf(id));
    await step('move').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForSelector('.story-view[data-ready] .story-chart svg');
    await page.waitForTimeout(400);
    check('story: the "move" step shows its code', (await page.locator('.story-code-pane .story-code').innerText()).includes('edit: move()'));
    const hours = () => page.locator('.story-rows tbody tr').nth(1).locator('td').nth(1).innerText();
    const was = await hours();
    const bar = await page.locator('.story-chart svg rect').evaluateAll((els) => {
        const r = els.filter((e) => e.__data__?.editable && e.__data__.index === 1).map((e) => e.getBoundingClientRect())[0];
        return r && { x: r.x + r.width / 2, y: r.y + 3 };
    });
    await page.mouse.move(bar.x, bar.y);
    await page.mouse.down();
    await page.mouse.move(bar.x, bar.y - 60, { steps: 8 });
    await page.mouse.up();
    await settled();
    check('story: dragging a bar changes its row in the table', Number(await hours()) > Number(was), `${was} -> ${await hours()}`);
    await page.locator('.story-rail-item', { hasText: 'Widgets' }).click();
    await page.waitForTimeout(1200);
    check('story: the rail jumps to a chapter', (await page.locator('.story-rail-item.is-active').innerText()).includes('Widgets'));

    // -- The sidebar is a column 0 wide off the docs, which opens on them
    const sidebarWidth = () => page.locator('.site-sidebar').evaluate((e) => e.getBoundingClientRect().width);
    check('shell: no sidebar on the landing page', (await sidebarWidth()) === 0, String(await sidebarWidth()));
    await page.locator('.site-header nav a', { hasText: 'Docs' }).click();
    await page.waitForURL(/\/start\/?$/);
    await page.waitForTimeout(700);
    check('shell: the sidebar opens on the docs', (await sidebarWidth()) > 250, String(await sidebarWidth()));
});

test('Landing showcase: a label shows the cursor beneath it, and a hover lights only its rows (/)', async ({ page }) => {
    // The large interface and its small copy draw one dataset, so the hover is
    // row-wide and every label answers it. A label takes no press: the cursor over
    // it is the one of the bubble a press there drags.
    await open('/', '.landing-feature[data-ready] svg');
    const pick = async (word) => {
        await page.click(`.landing-thumb[aria-label="${word}"]`);
        await page.waitForSelector(`.landing-feature[data-ready]`);
        await settled();
    };
    await pick('sets');
    const label = await page.evaluate(() => {
        const t = [...document.querySelectorAll('.landing-feature svg text.mark')].find((e) => e.textContent === 'your team');
        const r = t.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(label.x - 2, label.y);
    await page.mouse.move(label.x, label.y);
    await settled();
    const over = await page.evaluate(({ x, y }) => {
        const e = document.elementFromPoint(x, y);
        return { tag: e.tagName.toLowerCase(), cursor: getComputedStyle(e).cursor };
    }, label);
    check('landing: a bubble\'s label shows the bubble\'s drag cursor', over.tag === 'text' && over.cursor !== 'default', JSON.stringify(over));

    // -- A card sort draws its pile, categories and cards as marks filtered by
    // `where`. Hovering the pile outlines the pile and its cards, and no other box.
    await pick('card sorts');
    const pile = await page.evaluate(() => {
        const c = document.querySelector('.landing-feature-chart > *').__chart;
        const b = c.scene().find((n) => n.mark === 'pile/box').box;
        return c.toClient({ x: b.x + b.width - 20, y: b.y + b.height - 8 });
    });
    await page.mouse.move(pile.x, pile.y);
    await settled();
    const lit = await page.evaluate(() => {
        const svg = document.querySelector('.landing-feature-chart svg');
        const sr = svg.getBoundingClientRect();
        const c = document.querySelector('.landing-feature-chart > *').__chart;
        const cats = c.scene().filter((n) => n.mark === 'category/box').map((n) => c.toClient({ x: n.box.x, y: n.box.y }));
        // An outline overlay whose left edge sits on a category box.
        return [...svg.querySelectorAll('rect.effect')].filter((e) => {
            const r = e.getBoundingClientRect();
            return cats.some((p) => Math.abs(r.x - p.x) < 12 && Math.abs(r.y - p.y) < 12);
        }).length;
    });
    check('landing: hovering the pile outlines no category', lit === 0, String(lit));
});

test('Playground: spec editor', async ({ page }) => {
    // The playground builds a chart from the JSON in its editor. Its
    // helpers write JSON into the editor, so this checks the path from a
    // helper, through compile(), to a redrawn chart. Selectors track
    // apps/docs/components/playground/*.
    await open('/playground', '.sp-chart svg');
    // The whole document, from CodeMirror's view: the DOM holds only the lines
    // near the editor's viewport, so innerText loses the rest of a long spec.
    const docOf = () => {
        const el = document.querySelector('.sp-editor .cm-content');
        return el.cmTile?.view?.state.doc.toString() ?? el.innerText;
    };
    const editorText = () => page.evaluate(docOf);
    /** Scroll the editor to the first match of `source` (a RegExp source), so its line is drawn. */
    const reveal = async (source) => {
        await page.evaluate((src) => {
            const view = document.querySelector('.sp-editor .cm-content').cmTile?.view;
            const at = view?.state.doc.toString().search(new RegExp(src));
            if (view && at >= 0) view.dispatch({ effects: view.constructor.scrollIntoView(at, { y: 'center' }) });
        }, source);
        await settled();
    };
    /** Wait until the editor's JSON passes `pred` (4 s at most). */
    const waitDoc = async (pred) => {
        for (let i = 0; i < 40; i++) {
            try { if (pred(JSON.parse(await editorText()))) return; } catch { /* mid-edit */ }
            await page.waitForTimeout(100);
        }
        throw new Error('the editor never reached the expected spec');
    };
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
    await waitDoc((spec) => spec.marks.at(-1).channels.y?.edit);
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
    await page.locator('.sp-picker input').fill('Bars drawn from the links table');
    await page.keyboard.press('Enter');
    await reveal('"strength"');
    await page.locator('.sp-editor .cm-content').getByText('"strength"', { exact: true }).first().click();
    await page.locator('.sp-chip', { hasText: 'strength: type' }).click({ timeout: 4000 });
    await page.locator('.sp-picker input').fill('quantitative');
    await page.keyboard.press('Enter');
    await waitDoc((spec) => spec.schema.tables.links.strength.type === 'quantitative');
    const tables = JSON.parse(await editorText()).schema.tables;
    check('playground: a nested type helper preserves the domain and sibling tables',
        JSON.stringify(tables.links.strength.domain) === '[0,1]' && !!tables.nodes && !tables.type);

    await page.locator('.sp-select').click();
    await page.locator('.sp-picker input').fill('Links whose width and colour encode strength');
    await page.keyboard.press('Enter');
    // Both stroke and strokeWidth bind strength. Either offers the link fields.
    await reveal('"field":\\s*"strength"');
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
        // The panel may have scrolled with the caret; bring the line into view first.
        el.children[2].scrollIntoView({ block: 'center' });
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

test('MCP demos: stepping through recorded conversations (/agents/mcp, /agents/mcp/updates, /agents/mcp/build)', async ({ page }) => {
    // The MCP pages step through conversations recorded from the server
    // (apps/docs/app/agents/mcp/_demos). Next reveals one step at a time, and the
    // card beside the log redraws the rows that the step left.
    await open('/agents/mcp', '[data-demo="agent-decides"]');
    const demo = page.locator('[data-demo="agent-decides"]');
    const count = async () => (await demo.locator('.mcp-demo-count').innerText()).trim();
    check('mcp: a demo starts at its first step', (await count()) === 'Step 1 of 7', await count());
    check('mcp: the card waits for ask_with_visual', (await demo.locator('.mcp-card svg').count()) === 0);
    await demo.locator('[data-next]').click();
    await demo.locator('.mcp-card svg').first().waitFor();
    check('mcp: Next shows the ask_with_visual call', (await demo.locator('.mcp-event code').first().innerText()) === 'ask_with_visual');
    // Step 4 is the drag: the card draws the dragged rows and says so.
    await demo.locator('[data-next]').click();
    await demo.locator('[data-next]').click();
    await settled();
    check('mcp: the card says the drag was saved', (await demo.locator('.mcp-status').innerText()).startsWith('Saved.'));
    check('mcp: the card and the server share a rev after a save', (await demo.locator('.mcp-revs').innerText()) === 'card at rev 1 · server at rev 1');
    await demo.locator('[data-next]').click();
    check('mcp: Submit sends the answer as a message', (await demo.locator('.agent-msg-person').last().innerText()).includes('Hiring 40; Marketing 30; Tools 20; Travel 10'));
    await demo.getByRole('button', { name: 'Restart' }).click();
    check('mcp: Restart goes back to the first step', (await count()) === 'Step 1 of 7', await count());

    // On the shared board, the person's notes and the agent's notes both reach the card.
    const board = page.locator('[data-demo="plan-together"]');
    for (let i = 0; i < 3; i++) await board.locator('[data-next]').click();
    check('mcp: the person\'s notes are on the board', (await board.locator('.mcp-card').innerText()).includes('Portfolio'));
    for (let i = 0; i < 3; i++) await board.locator('[data-next]').click();
    check('mcp: the agent\'s write waits for the card\'s poll', (await board.locator('.mcp-revs').innerText()) === 'card at rev 1 · server at rev 2');
    await board.locator('[data-next]').click();
    await settled();
    check('mcp: the agent\'s notes are on the board after the poll', (await board.locator('.mcp-card').innerText()).includes('Writing sample'));

    // A write from the agent moves the server ahead of the card until the card polls.
    await open('/agents/mcp/updates', '[data-demo="agent-writes"]');
    const writes = page.locator('[data-demo="agent-writes"]');
    await writes.locator('[data-next]').click();
    check('mcp: a refused write shows an error result', (await writes.locator('.mcp-event-error').count()) === 1);
    await writes.locator('[data-next]').click();
    check('mcp: the server is ahead of the card after a write', (await writes.locator('.mcp-revs').innerText()) === 'card at rev 1 · server at rev 2');
    await writes.locator('[data-next]').click();
    check('mcp: the card catches up on its poll', (await writes.locator('.mcp-revs').innerText()) === 'card at rev 2 · server at rev 2');

    // A build-mode demo shows the SVG that check_spec returned.
    await open('/agents/mcp/build', '[data-demo="steps-and-render"]');
    const render = page.locator('[data-demo="steps-and-render"]');
    for (let i = 0; i < 2; i++) await render.locator('[data-next]').click();
    check('mcp: the check panel shows the returned SVG', (await render.locator('.mcp-svg svg').count()) === 1);
});
