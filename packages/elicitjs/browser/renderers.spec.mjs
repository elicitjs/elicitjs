// The canvas renderer, looks, an axis's layout and renderer parity: what reaches the pixels.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, errors, settled, ysOf, data, at, near, drag } from './kit.mjs';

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

test('Canvas keyboard and typing (/renderers)', async ({ page }) => {
    // Real focus, keys and layout: Tab reaches a hidden stop inside the canvas, the
    // focus is painted, and the text field sits where the note is drawn.
    await open('/renderers', '#keyboard .chart canvas');
    const canvas = page.locator('#keyboard .chart canvas');
    await canvas.scrollIntoViewIfNeeded();
    const stops = canvas.locator('[tabindex="0"]');
    check('canvas: each note has a Tab stop with a name', await stops.count() === 2
        && (await stops.first().getAttribute('aria-label')).includes('Ask the nurses'), String(await stops.count()));

    const drawing = () => canvas.evaluate((c) => c.toDataURL());
    const atRest = await drawing();
    // Tab in from the element before the canvas's first stop.
    await stops.first().focus();
    await page.keyboard.press('Tab');
    await settled();
    check('canvas: Tab goes on to the next note', await stops.nth(1).evaluate((el) => el === document.activeElement));
    check('canvas: the focus is painted', await drawing() !== atRest);
    const before = await data('keyboard');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await settled();
    const nudged = await data('keyboard');
    check('canvas: the arrow keys move the focused note only', nudged[1].x > before[1].x && nudged[0].x === before[0].x, JSON.stringify(nudged));

    // The first note: x 25 and y 50 of a 360 x 200 plot inside 10px margins.
    const box = await canvas.boundingBox();
    const note = { x: box.x + 100, y: box.y + 110 };
    await page.mouse.dblclick(note.x, note.y);
    const field = page.locator('#keyboard .text-editor').locator('textarea, input');
    await field.waitFor();
    const f = await field.boundingBox();
    check('canvas: the text field opens over the note', Math.abs(f.x + f.width / 2 - note.x) < 4 && Math.abs(f.y + f.height / 2 - note.y) < 4, JSON.stringify({ f, note }));
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Ask everyone');
    check('canvas: nothing is written while typing', (await data('keyboard'))[0].note === 'Ask the nurses');
    await page.mouse.click(box.x + 190, box.y + 205);
    await settled();
    check('canvas: a click outside commits the text', (await data('keyboard'))[0].note === 'Ask everyone' && await field.count() === 0,
        JSON.stringify(await data('keyboard')));
});

test('Looks', async ({ page }) => {
    // A look restyles the drawing and nothing else. Two things only a browser
    // shows: the look really drew (paths under SVG, shaded pixels under canvas),
    // and a drag still lands on the mark it now draws differently.
    await open('/looks', '#order .chart canvas');

    // rough, under SVG: each true bar stays in the scene, unseen, as what the
    // pointer hits, under the paths rough draws.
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

    // Cartoon rounds colours to quarters. The custom shader shifts each scanline.
    const cartoon = await barPixel(page, '#shaders', 1);
    check('looks: cartoon quantises the bar colour', cartoon[3] === 255 &&
        cartoon.slice(0, 3).every(c => Math.abs(c - Math.round(c * 4 / 255) * 255 / 4) <= 1), String(cartoon));
    const edges = await page.locator('#custom .chart canvas').evaluate(c => {
        const k = c.width / c.clientWidth;
        const { data, width } = c.getContext('2d').getImageData(275 * k, 130 * k, 50 * k, 75 * k);
        const offsets = new Set();
        for (let i = 0; i < data.length; i += width * 4) {
            for (let j = 0; j < width; j++) {
                if (data[i + j * 4 + 3] > 128) { offsets.add(j); break; }
            }
        }
        return offsets.size;
    });
    check('looks: the custom shader bends the bar edge', edges >= 3, String(edges));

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

// Inside bar D, away from the edge and the custom shader's displacement.
function barPixel(page, section, index) {
    return page.locator(section + ' .chart canvas').nth(index).evaluate(c => {
        const k = c.width / c.clientWidth;
        return [...c.getContext('2d').getImageData(Math.round(320 * k), Math.round(190 * k), 1, 1).data];
    });
}

test('Looks keep the canvas editable without WebGL', async ({ page }) => {
    await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            return kind === 'webgl' ? null : original.call(this, kind, ...args);
        };
    });
    const warnings = [];
    page.on('console', m => { if (m.text().includes('looks: this browser gave no WebGL')) warnings.push(m.text()); });
    await open('/looks', '#order .chart canvas');
    check('looks: missing WebGL warns once', warnings.length === 1, warnings.join(' | '));
    const plain = await barPixel(page, '#shaders', 0);
    check('looks: fallback paints an opaque bar', plain[3] === 255 && plain[0] !== plain[1], String(plain));
    for (const [section, index] of [['#shaders', 1], ['#shaders', 2], ['#custom', 0]]) {
        const pixel = await barPixel(page, section, index);
        check(`looks: fallback ${section} ${index} matches the unshaded bar`, String(pixel) === String(plain), String(pixel));
    }
    const canvas = page.locator('#shaders .chart canvas').first();
    await canvas.evaluate(c => c.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await settled();
    const box = await canvas.boundingBox();
    const before = await ysOf('#shaders');
    await page.mouse.move(box.x + 324, box.y + 150);
    await page.mouse.down();
    await page.mouse.move(box.x + 324, box.y + 60, { steps: 10 });
    await page.mouse.up();
    await settled();
    const after = await ysOf('#shaders');
    check('looks: fallback edits the original bar', after[3] > before[3] + 5, JSON.stringify({ before, after, box }));
});

test('The space-saving axis puts its labels inside the plot (/marks/axes)', async ({ page }) => {
    // The labels left-anchored INSIDE the plot (past the first band-edge
    // gridline), above their bars: where they land needs layout.
    await open('/marks/axes', '#styling svg');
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
