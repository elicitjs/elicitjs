// Networks: two tables, link drawing, types, ports and node marks.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, PALETTE_HEAD, settled, nwData, nwBodies, at } from './kit.mjs';

test('Network: two tables, one dataset', async ({ page }) => {
    // Nothing here is provable by typecheck: the join, the cross-table
    // proposal (a drag on a NODE mark that appends a LINK row), and the
    // delete cascade are all pointer/state-machine behaviour.
    await open('/marks/network', '#draw .chart svg circle');
    // Off-screen elements still report a bounding box, but page.mouse works in
    // VIEWPORT coordinates — so a gesture computed from one lands nowhere.
    await page.locator('#draw .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const netEl = '#draw .chart > div';
    const netData = () => page.$eval(netEl, (el) => el.__chart.getData());
    // Node circles carry the point mark's fill; a link's endpoint handle is a
    // circle too, so index alone would not tell them apart.
    const nodeAt = (i) => page.$$eval('#draw .chart svg circle', (cs, [k, head]) => {
        const c = cs.filter((n) => (n.getAttribute('fill') || '').toLowerCase() === head)[k];
        if (!c) return null;
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, [i, PALETTE_HEAD]);

    const net0 = await netData();

    // A link's geometry lives in the OTHER table, so moving a node must move it.
    const n0 = await nodeAt(0);
    await page.mouse.move(n0.x, n0.y);
    await page.mouse.down();
    await page.mouse.move(n0.x + 40, n0.y - 30, { steps: 8 });
    await page.mouse.up();
    await settled();
    const movedData = await netData();
    check('network: dragging a node writes only the node table',
        movedData.claims[0].x !== net0.claims[0].x
        && JSON.stringify(movedData.supports) === JSON.stringify(net0.supports),
        JSON.stringify(movedData.claims[0]));

    // connect: a drag on the NODE mark appends to the LINK table.
    const a = await nodeAt(1);
    const b2 = await nodeAt(2);
    await page.keyboard.down('Shift');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b2.x, b2.y, { steps: 10 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await settled();
    const linked = await netData();
    check('network: connect appends exactly one link',
        linked.supports.length === movedData.supports.length + 1, JSON.stringify(linked.supports));

    const plotBox = await page.$eval('#draw .chart svg', (svg) => {
        const r = svg.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    });

    await page.mouse.click(plotBox.x + plotBox.w * 0.12, plotBox.y + plotBox.h * 0.88);
    await settled();
    const added = await netData();
    check('network: create() appends a node', added.claims.length === linked.claims.length + 1,
        `claims=${added.claims.length}`);

    // Deleting a node must take its links with it — the schema's `ref` says so,
    // and a dangling link is a dataset defect, not just a drawing one.
    const preDelete = await netData();
    const doomed = preDelete.claims[0].id;
    const stranded = preDelete.supports.filter((l) => l.source === doomed || l.target === doomed).length;
    const victim = await nodeAt(0);
    await page.keyboard.down('Alt');
    await page.mouse.click(victim.x, victim.y);
    await page.keyboard.up('Alt');
    await settled();
    const afterDelete = await netData();
    check('network: remove cascades to its links',
        afterDelete.supports.length === preDelete.supports.length - stranded,
        JSON.stringify(afterDelete.supports));
});

test('Diagram board: directed, curved, reversible', async ({ page }) => {
    await open('/marks/sticker', '#diagram .chart svg rect.mark');
    await page.locator('#diagram .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const dgEl = '#diagram .chart > div';
    const dgData = () => page.$eval(dgEl, (el) => el.__chart.getData());

    // Alt-click a link BODY to reverse it — the point of the hit path.
    const dg0 = await dgData();
    const linkPt = await page.$$eval('#diagram .chart svg path', (ps) => {
        const p = ps.filter((n) => n.getAttribute('stroke') === 'transparent')[2];
        if (!p) return null;
        const at = p.getPointAtLength(p.getTotalLength() / 2);
        const sp = p.ownerSVGElement.createSVGPoint();
        sp.x = at.x; sp.y = at.y;
        const s = sp.matrixTransform(p.getScreenCTM());
        return { x: s.x, y: s.y };
    });
    await page.keyboard.down('Alt');
    await page.mouse.click(linkPt.x, linkPt.y);
    await page.keyboard.up('Alt');
    await settled();
    const dgRev = await dgData();
    check('diagram: alt-clicking a link body reverses it',
        dgRev.flows[2].source === dg0.flows[2].target
        && dgRev.flows[2].target === dg0.flows[2].source,
        `${dg0.flows[2].source}->${dg0.flows[2].target} became ${dgRev.flows[2].source}->${dgRev.flows[2].target}`);

    // Ports: the dots on a box's edges, hidden until the box is hovered, and the
    // grab targets for `connect`. What they write is in test/network-gestures.test.js.
    const dgBoxes = () => page.$$eval('#diagram .chart svg rect.mark', (rs) => rs.map((r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    }));
    // Every port circle: screen position, opacity, and which box edge it sits on.
    const dgPorts = () => page.evaluate(() => {
        const boxes = [...document.querySelectorAll('#diagram .chart svg rect.mark')]
            .map((r) => r.getBoundingClientRect());
        return [...document.querySelectorAll('#diagram .chart svg circle[data-channel="port"]')].map((c) => {
            const b = c.getBoundingClientRect();
            const cx = b.x + b.width / 2;
            const cy = b.y + b.height / 2;
            let box = -1;
            let side = null;
            boxes.forEach((r, i) => {
                const mid = { top: [r.x + r.width / 2, r.y], bottom: [r.x + r.width / 2, r.y + r.height],
                    left: [r.x, r.y + r.height / 2], right: [r.x + r.width, r.y + r.height / 2] };
                for (const [name, [mx, my]] of Object.entries(mid)) {
                    if (Math.hypot(mx - cx, my - cy) < 3) { box = i; side = name; }
                }
            });
            return { cx, cy, box, side, opacity: +getComputedStyle(c).opacity };
        }).filter((p) => p.box >= 0);
    });
    const ports0 = await dgPorts();
    check('diagram: `ports: true` puts four dots per box, each on an edge midpoint',
        ports0.length === 12 && ports0.every((p) => p.box >= 0 && p.side),
        JSON.stringify(ports0.map((p) => [p.box, p.side])));
    check('diagram: the dots are hidden until a box is hovered',
        ports0.every((p) => p.opacity === 0), JSON.stringify(ports0.map((p) => p.opacity)));
    const bx = await dgBoxes();
    await page.mouse.move(bx[0].cx, bx[0].cy);
    await settled();
    const ports1 = await dgPorts();
    check('diagram: hovering a box shows its four dots and no others',
        ports1.filter((p) => p.box === 0).every((p) => p.opacity === 1)
        && ports1.filter((p) => p.box !== 0).every((p) => p.opacity === 0),
        JSON.stringify(ports1.map((p) => [p.box, p.opacity])));

    // Hovering a dot rings THAT dot. The hovered outline used to land on the
    // first node of the row — the top dot, whichever one the pointer was on —
    // which read as "only the top port is live".
    const rightDot = ports1.find((p) => p.box === 0 && p.side === 'right');
    await page.mouse.move(rightDot.cx, rightDot.cy);
    await settled();
    const ring = await page.evaluate(([rx, ry]) => {
        const rings = [...document.querySelectorAll('#diagram .chart svg circle')]
            .filter((c) => c.getAttribute('fill') === 'none' || getComputedStyle(c).fill === 'none')
            .map((c) => { const b = c.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
        return rings.map((r) => +Math.hypot(r.x - rx, r.y - ry).toFixed(1));
    }, [rightDot.cx, rightDot.cy]);
    check('diagram: hovering the right dot rings the right dot, not the top one',
        ring.some((d) => d < 2), JSON.stringify(ring));

    // Drag from box 0's right dot, out into empty space (a dashed band must
    // already be there), then onto box 2's left dot.
    const portOf = (ports, box, side) => ports.find((p) => p.box === box && p.side === side);
    const from = portOf(ports1, 0, 'right');
    await page.mouse.move(from.cx, from.cy);
    await settled();
    await page.mouse.down();
    const midX = (bx[0].cx + bx[2].cx) / 2;
    const midY = Math.min(bx[0].y, bx[2].y) - 40; // above both boxes: nothing to land on
    await page.mouse.move(midX, midY, { steps: 8 });
    await settled();
    const band = await page.$$eval('#diagram .chart svg path', (ps) => ps
        .filter((p) => getComputedStyle(p).pointerEvents === 'none' && p.getAttribute('stroke-dasharray'))
        .map((p) => ({ len: +p.getTotalLength().toFixed(0) })));
    check('diagram: a dashed band follows the pointer before any target is near',
        band.length === 1 && band[0].len > 40, JSON.stringify(band));
    const ports2 = await dgPorts();
    const to = portOf(ports2, 2, 'left');
    await page.mouse.move(to.cx, to.cy, { steps: 8 });
    await settled();
    await page.mouse.up();
    await settled();
});

test('Network: the sections that were prose-only', async ({ page }) => {
    // A `kind` column driving `curve`, cycled by a click.
    await open('/marks/network/links', '#curves .chart svg');
    await page.locator('#curves .chart svg').scrollIntoViewIfNeeded();
    await settled();
    // The GEOMETRY, not the labels. A shape gallery whose rows all render as the
    // same straight line labels itself perfectly and reads as broken — which is
    // what a level chord (every step is degenerate on one) plus `curvature: "auto"`
    // (a lone arc has no bow) produced. Measure each body's departure from its own
    // chord, and that no two bodies trace the same path.
    const curveGeom = await page.evaluate(() => {
        const ps = [...document.querySelectorAll('#curves .chart svg path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        return ps.map((p) => {
            const L = p.getTotalLength();
            const a = p.getPointAtLength(0);
            const b = p.getPointAtLength(L);
            const vx = b.x - a.x, vy = b.y - a.y;
            const len = Math.hypot(vx, vy) || 1;
            let bow = 0;
            for (let i = 1; i < 20; i++) {
                const q = p.getPointAtLength((L * i) / 20);
                const dist = Math.abs((q.x - a.x) * vy - (q.y - a.y) * vx) / len;
                if (dist > bow) bow = dist;
            }
            return { d: p.getAttribute('d'), bow };
        });
    });
    check('network: the gallery draws five connectors',
        curveGeom.length === 5, `${curveGeom.length} bodies`);
    check('network: no two connector kinds trace the same path',
        new Set(curveGeom.map((g) => g.d)).size === curveGeom.length,
        `${new Set(curveGeom.map((g) => g.d)).size} distinct of ${curveGeom.length}`);
    check('network: every kind departs from its own chord, so none reads as a straight line',
        curveGeom.every((g) => g.bow > 2),
        JSON.stringify(curveGeom.map((g) => +g.bow.toFixed(1))));
    const curvePts = await nwBodies('curves');
    const curves0 = await nwData('curves');
    await page.mouse.click(curvePts[0].x, curvePts[0].y);
    await settled();
    const curves1 = await nwData('curves');
    check('network: clicking a connector steps it to the next curve kind',
        curves1.links[0].kind !== curves0.links[0].kind,
        `${curves0.links[0].kind} -> ${curves1.links[0].kind}`);

    // Ports on the network page. Three charts: a sticker board whose links leave
    // by the right and arrive by the left; a dot network you reconnect by the
    // ends; and a board whose ports a constraint and a per-row value limit.
    // What is checked is what only a browser shows: which dots are VISIBLE at
    // each moment, where they sit, and the rows a drag writes.
    await open('/marks/network/ports', '#ports .chart svg');
    await page.locator('#ports .chart svg').first().scrollIntoViewIfNeeded();
    await settled();
    const portsData = (k = 0) => page.evaluate((i) => document.querySelectorAll('#ports .chart > div')[i].__chart.getData(), k);
    // Every port (`data-channel="port"`), and which note edge it sits on. A link's
    // end handle sits on the same spot, so geometry alone cannot tell them apart.
    const portDots = (k = 0, sec = '#ports') => page.evaluate(([i, sel]) => {
        const svg = document.querySelectorAll(`${sel} .chart svg`)[i];
        const boxes = [...svg.querySelectorAll('rect.mark')].map((r) => r.getBoundingClientRect());
        return [...svg.querySelectorAll('circle[data-channel="port"]')].map((c) => {
            const b = c.getBoundingClientRect();
            const cx = b.x + b.width / 2;
            const cy = b.y + b.height / 2;
            let box = -1;
            let side = null;
            boxes.forEach((r, j) => {
                const mid = { top: [r.x + r.width / 2, r.y], bottom: [r.x + r.width / 2, r.y + r.height],
                    left: [r.x, r.y + r.height / 2], right: [r.x + r.width, r.y + r.height / 2] };
                for (const [name, [mx, my]] of Object.entries(mid)) {
                    if (Math.hypot(mx - cx, my - cy) < 3) { box = j; side = name; }
                }
            });
            return { cx, cy, box, side, shown: +getComputedStyle(c).opacity > 0.5 };
        }).filter((p) => p.box >= 0);
    }, [k, sec]);
    const noteCentres = (k = 0, sec = '#ports') => page.evaluate(([i, sel]) => [...document.querySelectorAll(`${sel} .chart svg`)[i]
        .querySelectorAll('rect.mark')].map((r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }), [k, sec]);
    const shownOf = (dots) => dots.filter((p) => p.shown).map((p) => `${p.box}:${p.side}`).sort();

    const pd0 = await portDots();
    check('ports: `{ out: right, in: left }` puts a dot on the right and left of every note',
        pd0.length === 8 && pd0.every((p) => p.side === 'right' || p.side === 'left'),
        JSON.stringify(pd0.map((p) => [p.box, p.side])));
    check('ports: every dot is hidden at rest', pd0.every((p) => !p.shown), JSON.stringify(shownOf(pd0)));
    const nc = await noteCentres();
    await page.mouse.move(nc[0].x, nc[0].y);
    await settled();
    const pd1 = await portDots();
    check('ports: hovering a note shows only the dot a link can LEAVE by',
        JSON.stringify(shownOf(pd1)) === JSON.stringify(['0:right']), JSON.stringify(shownOf(pd1)));

    // The pinned link idea→draft leaves exactly at idea's right dot (less inset).
    const pinGap = await page.evaluate(([dx, dy]) => {
        const svg = document.querySelectorAll('#ports .chart svg')[0];
        const p = [...svg.querySelectorAll('path')].filter((n) => {
            const s = n.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        })[0];
        const a = p.getPointAtLength(0);
        const s = new DOMPoint(a.x, a.y).matrixTransform(p.getScreenCTM());
        return Math.hypot(s.x - dx, s.y - dy);
    }, [pd1.find((p) => p.box === 0 && p.side === 'right').cx, pd1.find((p) => p.box === 0 && p.side === 'right').cy]);
    check('ports: a link pinned to an edge leaves from that edge\'s dot',
        pinGap < 6, `${pinGap.toFixed(1)}px from the dot (inset 4)`);

    // Drag from idea's right dot. idea→draft exists, so only review's and ship's
    // left dots may light — and the hidden end handle of idea→draft, sitting on
    // that same dot, must not take the press.
    const pRows0 = await portsData();
    const pFrom = pd1.find((p) => p.box === 0 && p.side === 'right');
    await page.mouse.move(pFrom.cx, pFrom.cy);
    await settled();
    await page.mouse.down();
    await page.mouse.move(pFrom.cx + 30, pFrom.cy - 40, { steps: 6 });
    await settled();
    const pdDrag = await portDots();
    check('ports: during a drag only the dots a release would accept show',
        JSON.stringify(shownOf(pdDrag).filter((k) => k !== '0:right')) === JSON.stringify(['2:left', '3:left']),
        JSON.stringify(shownOf(pdDrag)));
    const pTo = pdDrag.find((p) => p.box === 3 && p.side === 'left');
    await page.mouse.move(pTo.cx, pTo.cy, { steps: 8 });
    await settled();
    await page.mouse.up();
    await settled();
    const pRows1 = await portsData();
    const pMade = pRows1.flows[pRows1.flows.length - 1] || {};
    check('ports: a dot-to-dot drag appends one link, writing the columns the link names',
        pRows1.flows.length === pRows0.flows.length + 1
        && pMade.source === 'idea' && pMade.target === 'ship'
        && pMade.fromSide === 'right' && pMade.toSide === 'left',
        JSON.stringify(pMade));
    check('ports: a press on a dot under a hidden end handle connects, not rewires',
        JSON.stringify(pRows1.flows.slice(0, pRows0.flows.length)) === JSON.stringify(pRows0.flows),
        JSON.stringify(pRows1.flows));

    // Rewire. The end handles show only while the connector is hovered; drag the
    // new link's target end onto review's left dot.
    const handles = () => page.evaluate(() => {
        const svg = document.querySelectorAll('#ports .chart svg')[0];
        return [...svg.querySelectorAll('circle[data-channel="source"], circle[data-channel="target"]')].map((c) => {
            const b = c.getBoundingClientRect();
            return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, shown: +getComputedStyle(c).opacity > 0.5 };
        });
    });
    const hidden0 = await handles();
    check('ports: a connector\'s end handles are hidden until it is hovered',
        hidden0.length >= 2 && hidden0.every((h) => !h.shown), JSON.stringify(hidden0.map((h) => h.shown)));
    const newBody = await page.evaluate(() => {
        const svg = document.querySelectorAll('#ports .chart svg')[0];
        const ps = [...svg.querySelectorAll('path')].filter((p) => p.getAttribute('stroke') === 'transparent');
        const p = ps[ps.length - 1];
        const at = p.getPointAtLength(p.getTotalLength() / 2);
        const s = new DOMPoint(at.x, at.y).matrixTransform(p.getScreenCTM());
        return { x: s.x, y: s.y };
    });
    await page.mouse.move(newBody.x, newBody.y);
    await settled();
    const shownHandles = (await handles()).filter((h) => h.shown);
    check('ports: hovering a connector shows a handle at each end',
        shownHandles.length === 2, JSON.stringify(shownHandles));
    // The target end is the one nearer ship.
    const shipLeft = pTo;
    const newEnd = shownHandles.sort((a, b) => Math.hypot(a.cx - shipLeft.cx, a.cy - shipLeft.cy)
        - Math.hypot(b.cx - shipLeft.cx, b.cy - shipLeft.cy))[0];
    await page.mouse.move(newEnd.cx, newEnd.cy, { steps: 4 });
    await settled();
    await page.mouse.down();
    await page.mouse.move(newEnd.cx - 20, newEnd.cy - 60, { steps: 6 });
    await settled();
    const pdRewire = await portDots();
    const reviewLeft = pdRewire.find((p) => p.box === 2 && p.side === 'left');
    check('ports: dragging a link\'s end lights the dots it could land on',
        shownOf(pdRewire).includes('2:left') && !shownOf(pdRewire).some((k) => k.endsWith('right')),
        JSON.stringify(shownOf(pdRewire)));
    await page.mouse.move(reviewLeft.cx, reviewLeft.cy, { steps: 8 });
    await settled();
    await page.mouse.up();
    await settled();
    const pRows2 = await portsData();
    const pRe = pRows2.flows[pRows2.flows.length - 1] || {};
    check('ports: dropping a link\'s end on another note\'s dot re-points it',
        pRows2.flows.length === pRows1.flows.length && pRe.source === 'idea' && pRe.target === 'review'
        && pRe.toSide === 'left', JSON.stringify(pRe));

    // Limits: a node already at its constraint's limit, and an end step whose
    // value has no `out`, show no dot at all.
    await page.locator('#recording .chart svg').nth(1).scrollIntoViewIfNeeded();
    await settled();
    const lc = await noteCentres(1, '#recording');
    await page.mouse.move(lc[0].x, lc[0].y);
    await settled();
    const askDots = shownOf(await portDots(1, '#recording'));
    check('ports: a node at its constraint\'s limit shows no dot', askDots.length === 0, JSON.stringify(askDots));
    await page.mouse.move(lc[3].x, lc[3].y);
    await settled();
    const doneDots = shownOf(await portDots(1, '#recording'));
    check('ports: an end step with no `out` side shows no dot', doneDots.length === 0, JSON.stringify(doneDots));
    await page.mouse.move(lc[1].x, lc[1].y);
    await settled();
    const checkDots = shownOf(await portDots(1, '#recording'));
    check('ports: a step with a link still to make shows its out dot',
        JSON.stringify(checkDots) === JSON.stringify(['1:right']), JSON.stringify(checkDots));
});

test('Emoji as nodes (/marks/network/drawing#node-marks)', async ({ page }) => {
    // A plain text mark declares the box of its measured text, so it can draw
    // a network's nodes: four ports per emoji, and a drag between two links them.
    await open('/marks/network/drawing', '#node-marks .chart svg');
    await page.locator('#node-marks .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const emData = () => page.$eval('#node-marks .chart > div', (el) => el.__chart.getData());
    const emGlyphs = await page.$$eval('#node-marks .chart svg text.mark', (ts) => ts.map((t) => {
        const b = t.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    }));
    const emPorts = await page.$$eval('#node-marks .chart svg circle[data-channel="port"]', (cs) => cs.map((c) => {
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }));
    // happy's left port to angry: a new happy → angry.
    const [, , emAngry, , emHappy] = emGlyphs;
    const emHappyLeft = emPorts.filter((p) => Math.abs(p.y - emHappy.cy) < 6 && p.x < emHappy.cx)
        .sort((p, q) => q.x - p.x)[0];
    await page.mouse.move(emHappy.cx, emHappy.cy);
    await settled();
    await page.mouse.move(emHappyLeft.x, emHappyLeft.y);
    await settled();
    await page.mouse.down();
    await page.mouse.move(emAngry.cx + 20, emAngry.cy - 20, { steps: 8 });
    await page.mouse.move(emAngry.cx, emAngry.cy, { steps: 6 });
    await settled();
    await page.mouse.up();
    await settled();
    const emLinks = (await emData()).leadsTo;
    check('emoji nodes: dragging from one emoji\'s port to another adds a link',
        emLinks.length === 5 && emLinks[4].source === 'happy' && emLinks[4].target === 'angry',
        JSON.stringify(emLinks.at(-1)));
});

test('Retyping a link label (/marks/network/links#attributes)', async ({ page }) => {
    // A link label, retyped in place.
    await open('/marks/network/links', '#attributes .chart svg');
    await page.locator('#attributes .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const tiePts = await nwBodies('attributes');
    await page.mouse.dblclick(tiePts[0].x, tiePts[0].y);
    await settled();
    check('network: double-clicking a connector opens its label editor',
        !!(await page.$('#attributes .chart svg foreignObject.text-editor')));
    // WHERE it opened. A path node carries no x/y, so the renderer's label-shaped
    // fallback produced x="NaN" and the editor was unplaceable — the page still
    // rendered and the typing still committed, so only reading the attribute sees
    // it. `link` states an `editBox` at the label's midpoint instead.
    const tieEditor = await page.$eval('#attributes .chart svg foreignObject.text-editor',
        (n) => ({ x: +n.getAttribute('x'), y: +n.getAttribute('y'), w: +n.getAttribute('width') }))
        .catch(() => null);
    check('network: the editor is placed on the connector, not at NaN',
        !!tieEditor && Number.isFinite(tieEditor.x) && Number.isFinite(tieEditor.y) && tieEditor.w > 0,
        JSON.stringify(tieEditor));
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('knew at school');
    await page.keyboard.press('Enter');
    await settled();
    const tiesTyped = await nwData('attributes');
    check('network: the typed label lands in the link row',
        tiesTyped.ties[0].note === 'knew at school', JSON.stringify(tiesTyped.ties[0]));
});

test('A link that changes shape eases into it (/marks/network/ports#orthogonal)', async ({ page }) => {
    // The routing example sets motion: true on its links. Dragging Ship from the
    // right of Publish to below it changes its link from a Z leaving right to one
    // leaving the bottom: the route passes through frames in between.
    await open('/marks/network/ports', '#orthogonal .chart svg');
    await page.locator('#orthogonal .chart svg').first().scrollIntoViewIfNeeded();
    await settled();
    const ship = await at('orthogonal', { table: 'steps', index: 4 });
    await page.$eval('#orthogonal .chart svg', (svg) => {
        const w = /** @type {any} */ (window);
        w.__routes = [];
        const loop = () => {
            const line = [...svg.querySelectorAll('.mark-layer path')]
                .find((q) => q.__data__ && q.__data__.rides === 'route' && !q.__data__.hit && q.__data__.index === 2);
            w.__routes.push(line ? line.getAttribute('d') : null);
            if (w.__routes.length < 120) requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
    });
    await page.mouse.move(ship.x, ship.y);
    await page.mouse.down();
    await page.mouse.move(ship.x + 4, ship.y + 4, { steps: 2 });
    await settled();
    // One pointer event: without motion the route would change once.
    const before = await page.evaluate(() => /** @type {any} */ (window).__routes.length);
    await page.mouse.move(ship.x - 60, ship.y + 140);
    await page.waitForTimeout(400);
    await page.mouse.up();
    const routes = (await page.evaluate(() => /** @type {any} */ (window).__routes)).slice(before);
    const distinct = routes.filter((d, i) => d && d !== routes[i - 1]);
    check('motion: a link that changes shape passes through frames in between',
        distinct.length >= 4, String(distinct.length));
});

test('A press on a port that holds a link end (/marks/network/ports#recording)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const C = '#recording .chart > div';
    // Client points: node centres, the link's end at c's left port, and a point along it.
    const read = () => page.$eval(C, (e) => {
        const c = e.__chart;
        const cl = (p) => c.toClient(p);
        const centre = (i) => {
            const v = c.scene({ table: 'nodes', index: i }).filter((s) => s.box && s.channel == null && s.type !== 'text')
                .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
            return cl({ x: v.box.x + v.box.width / 2, y: v.box.y + v.box.height / 2 });
        };
        const route = c.scene({ table: 'links', index: 0 }).find((s) => s.route).route;
        const n = route.length;
        const [ex, ey] = route[n - 1], [px, py] = route[n - 2];
        const len = Math.hypot(px - ex, py - ey);
        return {
            links: c.getData().links.map((l) => `${l.source}>${l.target}`),
            nodes: c.getData().nodes.map((d) => [d.x, d.y]),
            a: centre(0), b: centre(1), c: centre(2),
            end: cl({ x: ex, y: ey }),
            along: cl({ x: ex + ((px - ex) / len) * 40, y: ey + ((py - ey) / len) * 40 }),
        };
    });
    const pressTo = async (to) => {
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 10 });
        await page.mouse.up();
        await settled();
    };
    await open('/marks/network/ports', '#recording .chart svg');
    await page.locator('#recording .chart').first().scrollIntoViewIfNeeded();
    const r0 = await read();
    check('ports: the seeded link a>c ends at c', r0.links[0] === 'a>c', JSON.stringify(r0.links));
    // -- From the node's body, slowly, onto the dot: a new link
    await page.mouse.move(r0.c.x, r0.c.y);
    await page.mouse.move(r0.end.x, r0.end.y, { steps: 30 });
    await settled();
    await pressTo(r0.a);
    const r1 = await read();
    check('ports: from the body, a press on the dot starts a new link and leaves the old one',
        r1.links.length === r0.links.length + 1 && r1.links[0] === 'a>c' && JSON.stringify(r1.nodes) === JSON.stringify(r0.nodes),
        JSON.stringify(r1.links));
    // -- Along the link onto its end: the end moves
    await page.mouse.move(r1.c.x, r1.c.y + 80);
    await settled();
    await page.mouse.move(r1.along.x, r1.along.y);
    await page.mouse.move(r1.end.x, r1.end.y, { steps: 12 });
    await settled();
    await pressTo(r1.b);
    const r2 = await read();
    check('ports: along the link, a press on its end re-points that end',
        r2.links.length === r1.links.length && r2.links[0] === 'a>b', JSON.stringify(r2.links));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
});
