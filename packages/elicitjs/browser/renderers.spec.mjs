// The canvas renderer, looks and themes: what reaches the pixels.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, errors, settled, ysOf, dragPage, boxCentre, data, at, near, drag } from './kit.mjs';

test('Canvas renderer', async ({ page }) => {
    // A second renderer (CanvasRenderer) drawing to <canvas> instead of SVG.
    // The point of these checks is the interaction contract: with no DOM
    // elements to hit, direct-pick must resolve the touched mark geometrically
    // and plane gestures must route by coordinates — both invisible to
    // typecheck, both broken silently if the seam leaks. We assert BEHAVIOUR
    // (drag → data moved), and that the chart is genuinely canvas (no svg).
    await open('/renderers', '#direct .chart canvas');

    // The chart must be canvas, not SVG — proves the renderer actually swapped.
    const directCanvasCount = await page.locator('#direct .chart canvas').count();
    const directSvgCount = await page.locator('#direct .chart svg').count();
    check('canvas: direct example renders a <canvas>', directCanvasCount === 1, `canvas=${directCanvasCount}`);
    check('canvas: direct example has no <svg>', directSvgCount === 0, `svg=${directSvgCount}`);


    const barsBefore = await ysOf('#direct');
    // Bar D (4th of 4) is the tallest, so its rect is the biggest hit target.
    // Its band centre is margins.left + step*3.5 = 30 + (336/4)*3.5 = 324 css px,
    // and value 60 puts its top around inner-y 88 — a press at y≈150 lands inside.
    // Scroll into view first: mouse.move uses viewport coords, and a section below
    // the fold would put the drag off-screen (a no-op).
    await page.locator('#direct .chart canvas').scrollIntoViewIfNeeded();
    const dcBox = await page.locator('#direct .chart canvas').boundingBox();
    const colX = dcBox.x + 324;
    await page.mouse.move(colX, dcBox.y + 150);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(colX, dcBox.y + 150 - k * 9);
    await page.mouse.up();
    await settled();
    const barsAfter = await ysOf('#direct');
    check('canvas: direct-pick drag rewrites the value (hit-tested, no DOM node)',
        barsBefore.length === 4 && barsAfter.length === 4 && barsAfter[3] > barsBefore[3] + 5,
        `D: ${barsBefore[3]} -> ${barsAfter[3]}`);
    check('canvas: drag moved ONLY the grabbed bar',
        barsAfter[0] === barsBefore[0] && barsAfter[1] === barsBefore[1] && barsAfter[2] === barsBefore[2],
        `${barsBefore} -> ${barsAfter}`);

    // Only the primary button starts a gesture: a right-press is the page's
    // (a context menu), so dragging with it held moves nothing.
    await page.mouse.move(colX, dcBox.y + 150);
    await page.mouse.down({ button: 'right' });
    for (let k = 1; k <= 6; k++) await page.mouse.move(colX, dcBox.y + 150 + k * 9);
    await page.mouse.up({ button: 'right' });
    await page.keyboard.press('Escape');
    await settled();
    check('canvas: a right-press drag moves nothing', JSON.stringify(await ysOf('#direct')) === JSON.stringify(barsAfter),
        `${barsAfter} -> ${await ysOf('#direct')}`);

    // The cursor and the grab feedback are the engine's, but a canvas has no
    // element to style, so the renderer must apply both itself. Read the cursor
    // off the canvas and the feedback off its pixels (inside bar D, near the base).
    const directCanvas = '#direct .chart canvas';
    const pixelAt = (x, y) => page.$eval(directCanvas, (c, [px, py]) => {
        const k = c.width / c.clientWidth;
        return Array.from(c.getContext('2d').getImageData(Math.round(px * k), Math.round(py * k), 1, 1).data);
    }, [x, y]);
    const restPx = await pixelAt(324, 220);
    await page.mouse.move(colX, dcBox.y + 150);
    await settled();
    const barCursor = await page.$eval(directCanvas, (c) => c.style.cursor);
    check('canvas: an editable bar shows its drag cursor', barCursor === 'ns-resize', `cursor "${barCursor}"`);
    await page.mouse.down();
    await page.mouse.move(colX, dcBox.y + 145);
    await page.mouse.move(colX, dcBox.y + 140);
    await settled();
    const grabPx = await pixelAt(324, 220);
    await page.mouse.up();
    await settled();
    const releasedPx = await pixelAt(324, 220);
    check('canvas: the grabbed bar darkens (the default `grabbed` filter)',
        restPx[3] === 255 && grabPx[3] === 255 && grabPx[0] < restPx[0] - 5, `${restPx} -> ${grabPx}`);
    check('canvas: the bar returns to its own colour on release', releasedPx.join() === restPx.join(),
        `${restPx} -> ${releasedPx}`);
    await page.mouse.move(dcBox.x + 4, dcBox.y + 4);
    await settled();
    const offCursor = await page.$eval(directCanvas, (c) => c.style.cursor);
    check('canvas: the cursor resets off the bar', offCursor === 'default', `cursor "${offCursor}"`);
    const backing = await page.$eval(directCanvas, (c) => [c.width, c.clientWidth, window.devicePixelRatio]);
    check('canvas: backed at the size it is shown, in device pixels',
        Math.abs(backing[0] - backing[1] * backing[2]) <= 1, `${backing[0]}px for ${backing[1]}css @${backing[2]}x`);

    // Plane gesture: a you-draw-it sweep (planeOnTop). No node identity — the
    // driver picks each target from the pointer coordinates the canvas reports.
    const demandOf = () => page.$eval('#plane .data-body', (el) => {
        const out = [];
        const re = /demand:\s*(-?\d+(?:\.\d+)?)/g; let m;
        while ((m = re.exec(el.textContent)) !== null) out.push(Number(m[1]));
        return out;
    });
    const demandBefore = await demandOf(); // all 50
    await page.locator('#plane .chart canvas').scrollIntoViewIfNeeded();
    const swBox = await page.locator('#plane .chart canvas').boundingBox();
    // Sweep left→right along the top of the plot (low y = high value).
    await page.mouse.move(swBox.x + 44, swBox.y + 40);
    await page.mouse.down();
    for (let k = 1; k <= 18; k++) await page.mouse.move(swBox.x + 44 + k * 20, swBox.y + 40);
    await page.mouse.up();
    await settled();
    const demandAfter = await demandOf();
    check('canvas: plane sweep raises the swept values (coordinate-routed)',
        Math.max(...demandAfter) > 70 && Math.max(...demandBefore) <= 51,
        `max ${Math.max(...demandBefore)} -> ${Math.max(...demandAfter)}`);

    // A plane click on empty space must not throw (no node under the pointer).
    const errsBeforeClick = errors.length;
    await page.mouse.click(swBox.x + 10, swBox.y + 10);
    await settled();
    check('canvas: click on empty space does not error', errors.length === errsBeforeClick,
        errors.slice(errsBeforeClick).join(' | '));
});

test('Looks', async ({ page }) => {
    // A look restyles the drawing and nothing else. Two things only a browser
    // shows: the look really drew (paths under SVG, shaded pixels under canvas),
    // and a drag still lands on the mark it now draws differently.
    await open('/looks', '#order .chart canvas');

    // rough, under SVG: the bars are drawn as paths, and each true bar stays in
    // the scene, unseen, as what the pointer hits.
    const roughPaths = await page.locator('#rough .chart svg path').count();
    const hiddenBar = await page.$eval('#rough .chart svg rect.mark', (e) => e.getAttribute('fill'));
    check('looks: rough draws the bars as paths', roughPaths >= 8, `${roughPaths} paths`);
    check('looks: rough keeps the true bar, unseen', hiddenBar === 'transparent', `fill "${hiddenBar}"`);
    const roughBefore = await ysOf('#rough');
    await page.locator('#rough .chart svg').scrollIntoViewIfNeeded();
    const lastBar = await page.locator('#rough .chart svg rect.mark').nth(3).boundingBox();
    await page.mouse.move(lastBar.x + lastBar.width / 2, lastBar.y + lastBar.height / 2);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(lastBar.x + lastBar.width / 2, lastBar.y + lastBar.height / 2 - k * 9);
    await page.mouse.up();
    await settled();
    const roughAfter = await ysOf('#rough');
    check('looks: a drag under rough rewrites the value', roughAfter[3] > roughBefore[3] + 5, `D: ${roughBefore[3]} -> ${roughAfter[3]}`);

    // Shader looks, under canvas. Read a row of pixels inside bar D (opaque and
    // one flat colour when unshaded).
    const rowOf = (nth) => page.locator('#shaders .chart canvas').nth(nth).evaluate((c) => {
        const k = c.width / c.clientWidth;
        const px = c.getContext('2d').getImageData(Math.round(300 * k), Math.round(215 * k), Math.round(48 * k), 1).data;
        const colours = new Set();
        let clear = 0, solid = 0;
        for (let i = 0; i < px.length; i += 4) {
            colours.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
            if (px[i + 3] === 0) clear++;
            else if (px[i + 3] === 255) solid++;
        }
        return { colours: colours.size, clear, solid };
    });
    const sketchRow = await rowOf(0);
    check('looks: the sketch shader grains the fill', sketchRow.colours > 8, JSON.stringify(sketchRow));
    const halftoneRow = await rowOf(2);
    check('looks: the halftone shader breaks the fill into dots', halftoneRow.clear > 0 && halftoneRow.solid > 0, JSON.stringify(halftoneRow));

    const sketchBefore = await ysOf('#shaders');
    await page.locator('#shaders .chart canvas').first().scrollIntoViewIfNeeded();
    const skBox = await page.locator('#shaders .chart canvas').first().boundingBox();
    await page.mouse.move(skBox.x + 324, skBox.y + 150);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(skBox.x + 324, skBox.y + 150 - k * 9);
    await page.mouse.up();
    await settled();
    const sketchAfter = await ysOf('#shaders');
    check('looks: a drag under a shader rewrites the value', sketchAfter[3] > sketchBefore[3] + 5, `D: ${sketchBefore[3]} -> ${sketchAfter[3]}`);

    // A glyph under rough: every part is redrawn, and a part still takes its own
    // drag. The plant is the fifth example; its flower moves `energy`. The flower
    // is the one circle kept as an unseen hit target (the glyph's box is inert).
    const plant = page.locator('#glyphs .chart').nth(4);
    const energyOf = async () => {
        const text = await page.locator('#glyphs .data-body').nth(4).textContent();
        const m = /energy:\s*(-?\d+(?:\.\d+)?)/.exec(text || '');
        return m ? Number(m[1]) : NaN;
    };
    await plant.scrollIntoViewIfNeeded();
    const energyBefore = await energyOf();
    const flower = await plant.locator('svg circle.mark[fill="transparent"]').first().boundingBox();
    const fx = flower.x + flower.width / 2, fy = flower.y + flower.height / 2;
    await page.mouse.move(fx, fy);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(fx, fy - k * 5);
    await page.mouse.up();
    await settled();
    const energyAfter = await energyOf();
    check('looks: a glyph part under rough still takes its drag', energyAfter > energyBefore + 0.05, `energy ${energyBefore} -> ${energyAfter}`);
});

test('Theming: tokens reach the pixels', async ({ page }) => {
    // The theme's `ink` recolours unstyled marks, and theme.marks[name]
    // overrides one mark — resolved on the node, so it lands as an SVG attr.
    await open('/theming', '#tokens .chart svg rect');
    const inkFill = await page.$eval('#tokens .chart svg rect:not(.plane)', (r) => r.getAttribute('fill'));
    check('theme: ink recolours the bars', inkFill === '#EE7B5E', `fill=${inkFill}`);
    // Per-mark override: bars read `ink`, dots read theme.marks.point.
    const barFill = await page.$eval('#precedence .chart svg rect:not(.plane)', (r) => r.getAttribute('fill'));
    const dotFill = await page.$eval('#precedence .chart svg circle', (c) => c.getAttribute('fill'));
    check('theme: ink colours the bars', barFill === '#2B5D87', `fill=${barFill}`);
    check('theme: marks.point overrides just the dots', dotFill === '#F2B94B', `fill=${dotFill}`);
    // Dark mode: the `background` token paints the svg, and light ink recolours marks.
    const darkBg = await page.$eval('#dark .chart svg', (s) => s.style.background || getComputedStyle(s).backgroundColor);
    const darkBar = await page.$eval('#dark .chart svg rect:not(.plane)', (r) => r.getAttribute('fill'));
    check('theme: dark background paints the chart', /rgb\(15,\s*23,\s*42\)|#0f172a/i.test(darkBg), `bg=${darkBg}`);
    check('theme: dark ink recolours the bars', darkBar === '#38bdf8', `fill=${darkBar}`);
});

test('Named themes and chrome tokens reach the pixels', async ({ page }) => {
    // A theme is resolved per chart, so every check reads an SVG attribute
    // the theme put there — a token that never reached a node is invisible
    // to typecheck and to the warnings gate alike.
    await open('/theming/themes', '#newsroom svg');
    const thmHeadFont = await page.$$eval('#newsroom svg text', (ts) => {
        const t = ts.find((n) => n.textContent === 'nyt');
        return t ? t.getAttribute('font-family') : null;
    });
    check('themes: nyt sets its headline in Georgia', thmHeadFont === 'Georgia, serif', `font-family=${thmHeadFont}`);
    const thmMatRx = await page.$$eval('#product svg:not(.lucide)', (svgs) => {
        const bar = svgs[svgs.length - 1].querySelector('rect.mark');
        return bar ? bar.getAttribute('rx') : null;
    });
    check('themes: material rounds its bars', thmMatRx === '4', `rx=${thmMatRx}`);
    const thmPbBg = await page.$$eval('#business svg:not(.lucide)', (svgs) => svgs[svgs.length - 1].style.background);
    check('themes: powerbi paints its own canvas', /rgb\(27,\s*26,\s*25\)|#1b1a19/i.test(thmPbBg), `bg=${thmPbBg}`);
    const thmNytGrid = await page.$$eval('#newsroom svg', (svgs) => {
        const lines = [...svgs[0].querySelectorAll('line')];
        const horizontal = lines.filter((l) => l.getAttribute('y1') === l.getAttribute('y2') && +l.getAttribute('x2') - +l.getAttribute('x1') > 100);
        return { grid: horizontal.filter((l) => l.getAttribute('stroke') === '#e4e4e4').length, zero: horizontal.filter((l) => l.getAttribute('stroke') === '#121212').length };
    });
    check('themes: nyt grids its value axis and rules zero', thmNytGrid.grid >= 3 && thmNytGrid.zero >= 1, JSON.stringify(thmNytGrid));
    // A theme is paint only: the same drag still writes the row.
    await page.locator('#extends .chart svg').scrollIntoViewIfNeeded();
    const thmExEl = '#extends .chart > div';
    const thmExBefore = await page.$eval(thmExEl, (e) => e.__chart.getData()[0].v);
    const thmExBar = await boxCentre(page.locator('#extends svg rect.mark').first());
    await dragPage(thmExBar.x, thmExBar.y, thmExBar.x, thmExBar.y - 30);
    const thmExAfter = await page.$eval(thmExEl, (e) => e.__chart.getData()[0].v);
    // `move()` is absolute: the value becomes the pointer's height, so only "it changed" is asserted.
    check('themes: a drag on a themed (extends) chart writes its row', Math.abs(thmExAfter - thmExBefore) > 1, `${thmExBefore} -> ${thmExAfter}`);

    await open('/theming', '#chrome svg');
    const thmPanelFill = await page.$eval('#chrome svg rect.bg-rect', (r) => r.getAttribute('fill'));
    check('theme.panel paints the plot area first', thmPanelFill === '#EAF0F4', `fill=${thmPanelFill}`);
    await open('/marks/axes', '#styling svg');
    const thmTurned = await page.$$eval('#styling svg text', (ts) => ts.filter((t) => /rotate\(-40/.test(t.getAttribute('transform') || '')).length);
    check('axis: labelAngle turns the tick labels', thmTurned === 5, `thmTurned=${thmTurned}`);
    const thmTwoLine = await page.$$eval('#styling svg text', (ts) => ts.filter((t) => t.querySelectorAll('tspan').length === 2).length);
    check('axis: a "\\n" in a tick label paints two lines', thmTwoLine >= 2, `two-line labels=${thmTwoLine}`);
    // The space-saving axis: labels left-anchored INSIDE the plot (past the
    // first band-edge gridline), above their bars.
    const thmInside = await page.$$eval('#styling svg:not(.lucide)', (svgs) => {
        const svg = svgs[svgs.length - 1];
        const label = [...svg.querySelectorAll('text')].find((t) => t.textContent === 'Engineering');
        const bars = [...svg.querySelectorAll('rect.mark')].map((r) => r.getBoundingClientRect());
        if (!label || !bars.length) return null;
        const lb = label.getBoundingClientRect();
        const left = Math.min(...bars.map((b) => b.left));
        return { anchor: label.getAttribute('text-anchor'), inside: lb.left >= left, above: bars.some((b) => lb.bottom <= b.top + 1 && b.top - lb.bottom < 12) };
    });
    check('axis: labelAlign + negative tickPadding put labels inside the plot, above their bars',
        !!thmInside && thmInside.anchor === 'start' && thmInside.inside && thmInside.above, JSON.stringify(thmInside));
});

test('Renderer parity: a crow\'s foot and a label plate (/playground)', async ({ page }) => {
    // One link drawn by each renderer from the playground's JSON: a zeroOrMany end
    // (a hollow ring over the line) and a label on a plate. Canvas must draw what
    // SVG draws: the plate and the ring's fill hide the line under them.
    const spec = (renderer) => ({
        renderer, width: 360, height: 160, axes: false, theme: { background: '#ffffff' },
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            structure: 'network',
            tables: {
                nodes: { id: { type: 'categorical', key: true }, x: { type: 'quantitative' }, y: { type: 'quantitative' } },
                links: { fields: { source: { type: 'source' }, target: { type: 'target' }, label: { type: 'categorical', open: true } } },
            },
        },
        data: { nodes: [{ id: 'a', x: 60, y: 80 }, { id: 'b', x: 300, y: 80 }], links: [{ source: 'a', target: 'b', label: 'appears in' }] },
        marks: [
            { type: 'link', arrow: 'target', targetArrow: 'zeroOrMany', arrowSize: 12, stroke: '#7C3AED', strokeWidth: 2, labelBackground: '#FDE68A', channels: { text: { field: 'label' } } },
            { type: 'rect', fill: '#E2E8F0', channels: { x: { field: 'x', scale: null }, y: { field: 'y', scale: null }, width: { value: 60 }, height: { value: 40 } } },
        ],
    });
    const encode = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const shots = {};
    for (const renderer of ['svg', 'canvas']) {
        const el = renderer === 'svg' ? '.sp-chart svg:not(.lucide)' : '.sp-chart canvas';
        await open(`/playground?r=${renderer}#spec=${encode(spec(renderer))}`, el);
        await page.waitForTimeout(500);
        shots[renderer] = (await page.locator(el).first().screenshot()).toString('base64');
    }
    const cmp = await page.evaluate(async ({ a, b }) => {
        const load = (s) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.src = `data:image/png;base64,${s}`; });
        const [ia, ib] = await Promise.all([load(a), load(b)]);
        const read = (im) => { const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0, ia.width, ia.height); return g.getImageData(0, 0, c.width, c.height).data; };
        const pa = read(ia), pb = read(ib);
        let inked = 0, differ = 0;
        const count = (p, test) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (test(p[i], p[i + 1], p[i + 2])) n++; return n; };
        for (let i = 0; i < pa.length; i += 4) {
            const white = (p) => p[i] > 245 && p[i + 1] > 245 && p[i + 2] > 245;
            if (white(pa) && white(pb)) continue;
            inked++;
            if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > 90) differ++;
        }
        // The plate's yellow, over white (a plate is drawn a little translucent).
        const plate = (r, g, b) => r > 240 && g > 215 && g < 242 && b > 120 && b < 175;
        const line = (r, g, b) => Math.abs(r - 0x7C) < 24 && Math.abs(g - 0x3A) < 24 && Math.abs(b - 0xED) < 24;
        return { inked, differ, plate: [count(pa, plate), count(pb, plate)], line: [count(pa, line), count(pb, line)] };
    }, { a: shots.svg, b: shots.canvas });
    check('parity: both renderers draw the plate', cmp.plate[0] > 200 && cmp.plate[1] > 0.9 * cmp.plate[0], JSON.stringify(cmp));
    check('parity: both draw the line and the crow\'s foot in its colour', cmp.line[0] > 100 && Math.abs(cmp.line[1] - cmp.line[0]) < 0.25 * cmp.line[0], JSON.stringify(cmp));
    check('parity: the drawings agree pixel for pixel, within antialiasing', cmp.differ < 0.06 * cmp.inked, JSON.stringify(cmp));
});
