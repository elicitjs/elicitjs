// Networks: two tables, link drawing, types, ports and node marks.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, PALETTE_HEAD, settled, mouseDrag, nwData, nwBodies, data, at, near, drag } from './kit.mjs';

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
    // The connection buffer: a link stops `inset` (3px) off the dot's own edge —
    // radius 11 + 3 from its centre — not `inset` px from the centre, and not
    // the dot's radius PLUS a centre-era inset.
    const bufferGaps = await page.evaluate(() => {
        const svg = document.querySelector('#draw .chart svg');
        const dots = [...svg.querySelectorAll('circle')].filter((c) => +c.getAttribute('r') === 11)
            .map((c) => [+c.getAttribute('cx'), +c.getAttribute('cy')]);
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const st = p.getAttribute('stroke');
            return st && st !== 'none' && st !== 'transparent';
        });
        return bodies.map((p) => {
            const a = p.getPointAtLength(0);
            return +Math.min(...dots.map(([x, y]) => Math.hypot(x - a.x, y - a.y))).toFixed(1);
        });
    });
    check('network: `inset` is a buffer off the node\'s shape (radius 11 + 3)',
        bufferGaps.length > 0 && bufferGaps.every((d) => Math.abs(d - 14) < 0.6), JSON.stringify(bufferGaps));
    // Node circles carry the point mark's fill; a link's endpoint handle is a
    // circle too, so index alone would not tell them apart.
    const nodeAt = (i) => page.$$eval('#draw .chart svg circle', (cs, [k, head]) => {
        const c = cs.filter((n) => (n.getAttribute('fill') || '').toLowerCase() === head)[k];
        if (!c) return null;
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, [i, PALETTE_HEAD]);
    const linkPaths = () => page.$$eval('#draw .chart svg path', (ps) => ps.map((p) => p.getAttribute('d')));

    const net0 = await netData();
    check('network: getData is keyed by the schema\'s table names',
        !!(net0 && net0.claims && net0.supports), Object.keys(net0 || {}).join(','));
    check('network: both tables seed', net0.claims.length === 3 && net0.supports.length === 2,
        `claims=${net0.claims.length} supports=${net0.supports.length}`);

    // A link's geometry lives in the OTHER table, so moving a node must move it.
    const pathsBefore = await linkPaths();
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
    check('network: its links follow on the same frame',
        JSON.stringify(await linkPaths()) !== JSON.stringify(pathsBefore));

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
    check('network: connect leaves the node table untouched',
        linked.claims.length === movedData.claims.length, `claims=${linked.claims.length}`);

    // Shift-drag into empty space must commit nothing.
    const plotBox = await page.$eval('#draw .chart svg', (svg) => {
        const r = svg.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const n1 = await nodeAt(0);
    await page.keyboard.down('Shift');
    await page.mouse.move(n1.x, n1.y);
    await page.mouse.down();
    await page.mouse.move(plotBox.x + plotBox.w - 8, plotBox.y + plotBox.h - 8, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await settled();
    check('network: a drag released on empty space appends no link',
        (await netData()).supports.length === linked.supports.length);

    // Plain `create()` mints the identity, because the node table declares a
    // `key` — there is no addNode, and this is the check that says so.
    await page.mouse.click(plotBox.x + plotBox.w * 0.12, plotBox.y + plotBox.h * 0.88);
    await settled();
    const added = await netData();
    const fresh = added.claims[added.claims.length - 1];
    check('network: create() appends a node', added.claims.length === linked.claims.length + 1,
        `claims=${added.claims.length}`);
    check('network: create() mints an identity from the key column, with no keyboard',
        !!fresh && fresh.id != null, JSON.stringify(fresh));
    check('network: create() still applies its own defaults',
        !!fresh && fresh.text === 'New claim', JSON.stringify(fresh));

    // node(): ONE mark, a dot and a label per row. The dot is the composite's
    // last part, which is what makes an x/y edit grab the dot and not the label.
    const dotCount = await page.$$eval('#draw .chart svg circle',
        (cs, head) => cs.filter((c) => (c.getAttribute('fill') || '').toLowerCase() === head).length,
        PALETTE_HEAD);
    const labelCount = await page.$$eval('#draw .chart svg text', (t) => t.length);
    check('node(): a dot per row', dotCount === added.claims.length, `dots=${dotCount}`);
    check('node(): a label per row', labelCount >= added.claims.length, `labels=${labelCount}`);

    // Deleting a node must take its links with it — the schema's `ref` says so,
    // and a dangling link is a dataset defect, not just a drawing one.
    const preDelete = await netData();
    const doomed = preDelete.claims[0].id;
    const stranded = preDelete.supports.filter((l) => l.source === doomed || l.target === doomed).length;
    check('network: the node being deleted has links to strand', stranded > 0, `n=${stranded}`);
    const victim = await nodeAt(0);
    await page.keyboard.down('Alt');
    await page.mouse.click(victim.x, victim.y);
    await page.keyboard.up('Alt');
    await settled();
    const afterDelete = await netData();
    check('network: remove deletes the node',
        afterDelete.claims.length === preDelete.claims.length - 1, `claims=${afterDelete.claims.length}`);
    check('network: remove cascades to its links',
        afterDelete.supports.length === preDelete.supports.length - stranded,
        JSON.stringify(afterDelete.supports));
    check('network: no dangling reference survives',
        afterDelete.supports.every((l) =>
            afterDelete.claims.some((c) => c.id === l.source)
            && afterDelete.claims.some((c) => c.id === l.target)),
        JSON.stringify(afterDelete.supports));

    // rewire: drag a link endpoint handle onto another node (second example).
    await open('/marks/network/editing', '#gestures .chart svg circle');
    await page.locator('#gestures .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const wireEl = '#gestures .chart > div';
    const wireData = () => page.$eval(wireEl, (el) => el.__chart.getData());
    const handleAt = (i) => page.$$eval('#gestures .chart svg circle', (cs, k) => {
        const c = cs.filter((n) => (n.getAttribute('fill') || '').toLowerCase() !== '#1f2937')[k];
        if (!c) return null;
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, i);
    const personAt = (i) => page.$$eval('#gestures .chart svg circle', (cs, k) => {
        const c = cs.filter((n) => (n.getAttribute('fill') || '').toLowerCase() === '#1f2937')[k];
        if (!c) return null;
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, i);
    const wireBefore = await wireData();
    const h0 = await handleAt(0);
    const p3 = await personAt(2);
    if (h0 && p3) {
        // The handle shows while its link is hovered; the handle sits on the link.
        await page.mouse.move(h0.x, h0.y);
        await settled();
        await page.mouse.down();
        await page.mouse.move(p3.x, p3.y, { steps: 10 });
        await page.mouse.up();
        await settled();
        const wireAfter = await wireData();
        check('network: rewire re-points the endpoint',
            wireAfter.links[0].source !== wireBefore.links[0].source,
            JSON.stringify(wireAfter.links[0]));
        check('network: rewire adds no row',
            wireAfter.links.length === wireBefore.links.length, `links=${wireAfter.links.length}`);
        check('network: rewire touches no node rows',
            JSON.stringify(wireAfter.nodes) === JSON.stringify(wireBefore.nodes));
    }

    // `table` on an ORDINARY mark. This is what makes `table` a universal option
    // rather than a link() private: a plain barY drawing, and editing, the OTHER
    // table. It only works if every factory passes `table` through (markCommon).
    await open('/schema', '#table .chart svg');
    await page.locator('#table .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const tblEl = '#table .chart > div';
    const tblData = () => page.$eval(tblEl, (el) => el.__chart.getData());
    const tbl0 = await tblData();
    const barCount = await page.$$eval('#table .chart svg rect.mark', (rs) => rs.length);
    check('table: barY({ table }) drew one bar per LINK row',
        barCount === tbl0.links.length, `bars=${barCount} links=${tbl0.links.length}`);
    const linkBar = await page.$eval('#table .chart svg rect.mark', (r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + 6 };
    });
    await page.mouse.move(linkBar.x, linkBar.y);
    await page.mouse.down();
    await page.mouse.move(linkBar.x, linkBar.y + 40, { steps: 6 });
    await page.mouse.up();
    await settled();
    const tbl1 = await tblData();
    check('table: dragging it writes the LINK table',
        tbl1.links[0].strength !== tbl0.links[0].strength, JSON.stringify(tbl1.links[0]));
    check('table: the node table is untouched',
        JSON.stringify(tbl1.nodes) === JSON.stringify(tbl0.nodes));

    // A `key` is a SCHEMA feature, not a network one: a flat single-table chart
    // gets minted identities from plain create() too.
    await page.locator('#ref .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const keyEl = '#ref .chart > div';
    const keyRows = () => page.$eval(keyEl, (el) => el.__chart.getData());
    const keyBefore = await keyRows();
    const keyBox = await page.$eval('#ref .chart svg', (svg) => {
        const r = svg.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    await page.mouse.click(keyBox.x + keyBox.w * 0.5, keyBox.y + keyBox.h * 0.5);
    await settled();
    const keyAfter = await keyRows();
    check('key: create() appends to a flat table', keyAfter.length === keyBefore.length + 1,
        `rows=${keyAfter.length}`);
    check('key: the new row carries an identity, on a chart with no network',
        keyAfter[keyAfter.length - 1] && keyAfter[keyAfter.length - 1].id != null,
        JSON.stringify(keyAfter[keyAfter.length - 1]));
    check('key: the minted identity is unique',
        new Set(keyAfter.map((/** @type {any} */ d) => d.id)).size === keyAfter.length,
        JSON.stringify(keyAfter.map((/** @type {any} */ d) => d.id)));
});

test('Diagram board: directed, curved, reversible', async ({ page }) => {
    await open('/marks/sticker', '#diagram .chart svg rect.mark');
    await page.locator('#diagram .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const dgEl = '#diagram .chart > div';
    const dgData = () => page.$eval(dgEl, (el) => el.__chart.getData());
    // A link emits a transparent HIT path plus its visible body; the arrowheads
    // are closed sub-paths with no stroke.
    const dgPaths = () => page.$$eval('#diagram .chart svg path',
        (ps) => ps.map((p) => ({ d: p.getAttribute('d'), stroke: p.getAttribute('stroke') })));

    const paths0 = await dgPaths();
    const hitPaths = paths0.filter((p) => p.stroke === 'transparent');
    check('diagram: every link gets a hit path, so its BODY is clickable',
        hitPaths.length === 3, `${hitPaths.length} hit paths`);
    const heads = paths0.filter((p) => p.stroke === 'none' && (p.d || '').endsWith('Z'));
    check('diagram: directed: true draws arrowheads with no `arrow` option set',
        heads.length === 3, `${heads.length} heads`);
    const bodies = paths0.filter((p) => p.stroke && p.stroke !== 'transparent' && p.stroke !== 'none');
    check('diagram: reciprocal links draw two distinct paths, not one on top of another',
        new Set(bodies.map((p) => p.d)).size === bodies.length,
        `${bodies.length} bodies, ${new Set(bodies.map((p) => p.d)).size} distinct`);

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

    // Click the same body without Alt: the other click edit on the mark steps
    // `kind`, which is what makes a connector switch between elbow and curve.
    const dgCycled = await (async () => {
        const pt = await page.$$eval('#diagram .chart svg path', (ps) => {
            const p = ps.filter((n) => n.getAttribute('stroke') === 'transparent')[2];
            if (!p) return null;
            const at = p.getPointAtLength(p.getTotalLength() / 2);
            const s = new DOMPoint(at.x, at.y).matrixTransform(p.getScreenCTM());
            return { x: s.x, y: s.y };
        });
        await page.mouse.click(pt.x, pt.y);
        await settled();
        return dgData();
    })();
    check('diagram: clicking a link body cycles its curve column',
        dgCycled.flows[2].kind !== dgRev.flows[2].kind,
        `${dgRev.flows[2].kind} -> ${dgCycled.flows[2].kind}`);

    // Ports: the dots on a box's edges, hidden until the box is hovered, and the
    // grab targets for `connect`. A drag from a dot writes its side on the new
    // link; a drop on a dot writes the target's; a drop on a body writes null.
    // Each is a geometry-and-data fact the page renders either way.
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
    const dgBefore = await dgData();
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
    const dgLinked = await dgData();
    const made = dgLinked.flows[dgLinked.flows.length - 1] || {};
    check('diagram: dragging dot to dot appends exactly one connector',
        dgLinked.flows.length === dgBefore.flows.length + 1,
        `${dgBefore.flows.length} -> ${dgLinked.flows.length}`);
    check('diagram: the new connector joins the two boxes it was dragged between',
        made.source === dgBefore.steps[0].id && made.target === dgBefore.steps[2].id,
        JSON.stringify(made));
    check('diagram: a dot-to-dot link records both sides',
        made.fromSide === 'right' && made.toSide === 'left', JSON.stringify(made));
    check('diagram: connect defaults fill the new row\'s own columns',
        made.kind === 'orthogonal', JSON.stringify(made));
    check('diagram: no ghost survives the drag that made the connector',
        (await page.$$eval('#diagram .chart svg path',
            // A marker at a port is inert too; a ghost is the dashed one.
            (ps) => ps.filter((p) => getComputedStyle(p).pointerEvents === 'none'
                && p.getAttribute('stroke-dasharray')).length)) === 0,
        'a parked proposal was left on screen');
    // The pinned link leaves the edge it recorded.
    const pinnedEnds = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll('#diagram .chart svg rect.mark')].map((r) => r.getBBox());
        const bodies = [...document.querySelectorAll('#diagram .chart svg path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        const p = bodies[bodies.length - 1];
        const a = p.getPointAtLength(0);
        const z = p.getPointAtLength(p.getTotalLength());
        const r0 = boxes[0];
        const r2 = boxes[2];
        // Each end stops `inset` + the arrowhead (10px) off its edge.
        return {
            leavesRight: Math.abs(a.x - (r0.x + r0.width)) < 16,
            entersLeft: Math.abs(z.x - r2.x) < 16,
            end: { x: +z.x.toFixed(1), y: +z.y.toFixed(1) }, left: +r2.x.toFixed(1),
        };
    });
    check('diagram: the pinned link leaves the right edge and enters the left one',
        pinnedEnds.leavesRight && pinnedEnds.entersLeft, JSON.stringify(pinnedEnds));

    // A drop on a BODY leaves that end sliding: from box 2's bottom dot to box
    // 0's centre. (Not box 1: the reverse check above turned s2→s3 into s3→s2,
    // and connect refuses a link that already exists.)
    await page.mouse.move(bx[2].cx, bx[2].cy);
    await settled();
    const ports3 = await dgPorts();
    const from2 = portOf(ports3, 2, 'bottom');
    await page.mouse.move(from2.cx, from2.cy);
    await settled();
    await page.mouse.down();
    await page.mouse.move(bx[0].cx, bx[0].cy, { steps: 12 });
    await settled();
    await page.mouse.up();
    await settled();
    const dgLinked2 = await dgData();
    const made2 = dgLinked2.flows[dgLinked2.flows.length - 1] || {};
    check('diagram: a drop on a box body records a null side for that end',
        dgLinked2.flows.length === dgLinked.flows.length + 1
        && made2.fromSide === 'bottom' && made2.toSide === null,
        JSON.stringify(made2));

    // A sliding end moves with the node, continuously: nudge box 1 and the
    // sliding end's anchor moves by about as much.
    const slidingEnd = () => page.evaluate(() => {
        const bodies = [...document.querySelectorAll('#diagram .chart svg path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        const p = bodies[bodies.length - 1];
        const z = p.getPointAtLength(p.getTotalLength());
        return { x: z.x, y: z.y };
    });
    const end0 = await slidingEnd();
    await page.mouse.move(bx[0].cx, bx[0].cy);
    await page.mouse.down();
    await page.mouse.move(bx[0].cx + 3, bx[0].cy, { steps: 3 });
    await page.mouse.up();
    await settled();
    const end1 = await slidingEnd();
    check('diagram: a sliding end follows a small nudge without jumping',
        Math.hypot(end1.x - end0.x, end1.y - end0.y) < 8,
        `${JSON.stringify(end0)} -> ${JSON.stringify(end1)}`);

    // -- Orthogonal routing: docked to the BOX, not to the chord ---------
    // The whole point of the kind. A `step` turns on the straight line between
    // two node POSITIONS, so it meets a sticker wherever that line crosses it —
    // usually along an edge and often inside the paper. These assert the three
    // things that stop being true the moment the router regresses to the chord.
    //
    // `#diagram`'s links dock to the box the sticker itself declares, so this also
    // proves the box rule reaches `link` — without it a link docks to a 24px
    // square at the node's centre, well inside the paper.
    const orthoEnds = () => page.evaluate(() => {
        const svg = document.querySelector('#diagram .chart svg');
        const boxes = [...svg.querySelectorAll('rect.mark')].map((r) => {
            const b = r.getBBox();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
        });
        // The visible connector bodies: stroked, not the transparent hit path.
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        return bodies.map((p) => {
            const len = p.getTotalLength();
            const a = p.getPointAtLength(0);
            const b = p.getPointAtLength(1);
            const z = p.getPointAtLength(len);
            // Distance from each endpoint to the nearest box's EDGE, and to the
            // nearest box's centre. On the chord the first is large; docked, small.
            const edge = Math.min(...boxes.map((r) => {
                const dx = Math.max(r.x - a.x, 0, a.x - (r.x + r.w));
                const dy = Math.max(r.y - a.y, 0, a.y - (r.y + r.h));
                return Math.hypot(dx, dy);
            }));
            const centre = Math.min(...boxes.map(
                (r) => Math.hypot(a.x - (r.x + r.w / 2), a.y - (r.y + r.h / 2))));
            // Is the first millimetre of travel axis-aligned? A perpendicular
            // exit leaves along x or y, never on a diagonal.
            const square = Math.abs(b.x - a.x) < 0.5 || Math.abs(b.y - a.y) < 0.5;
            return { edge, centre, square, start: { x: a.x, y: a.y }, end: { x: z.x, y: z.y } };
        });
    });
    const ends0 = await orthoEnds();
    check('orthogonal: a connector starts ON a box edge, not at the node centre',
        ends0.length > 0 && ends0.every((e) => e.edge < 12 && e.centre > 12),
        JSON.stringify(ends0.map((e) => ({ edge: +e.edge.toFixed(1), centre: +e.centre.toFixed(1) }))));
    check('orthogonal: it leaves that edge square-on, not along the chord',
        ends0.every((e) => e.square),
        JSON.stringify(ends0.map((e) => e.square)));

    // Relative position chooses the sides, so moving a box far enough to change
    // which axis separates the two must re-route the connector onto new edges.
    const dgBoxes2 = await dgBoxes();
    const routeBefore = await orthoEnds();
    await page.mouse.move(dgBoxes2[0].cx, dgBoxes2[0].cy);
    await page.mouse.down();
    await page.mouse.move(dgBoxes2[1].cx, dgBoxes2[1].cy - 150, { steps: 12 });
    await page.mouse.up();
    await settled();
    const routeAfter = await orthoEnds();
    check('orthogonal: moving a node re-routes onto the edges now facing',
        JSON.stringify(routeBefore.map((e) => e.start))
        !== JSON.stringify(routeAfter.map((e) => e.start)),
        'the anchors did not move with the node');
    check('orthogonal: the re-routed ends are still on an edge, still square-on',
        routeAfter.every((e) => e.edge < 12 && e.square),
        JSON.stringify(routeAfter.map((e) => ({ edge: +e.edge.toFixed(1), square: e.square }))));
});

test('Network: the sections that were prose-only', async ({ page }) => {
    await open('/marks/network', '#schema .chart svg');

    // A links table seeded `[]` — the "build it entirely by gesture" claim.
    await page.locator('#schema .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const emptyDots = await page.$$eval('#schema .chart svg circle.mark', (cs) => cs.map((c) => {
        const b = c.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    }));
    check('network: an empty links table starts with no connectors',
        (await nwData('schema')).links.length === 0);
    await page.keyboard.down('Shift');
    await page.mouse.move(emptyDots[0].cx, emptyDots[0].cy);
    await page.mouse.down();
    await page.mouse.move((emptyDots[0].cx + emptyDots[1].cx) / 2, (emptyDots[0].cy + emptyDots[1].cy) / 2, { steps: 8 });
    await page.mouse.move(emptyDots[1].cx, emptyDots[1].cy, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await settled();
    const emptyAfter = await nwData('schema');
    check('network: shift-drag builds the first link on a chart seeded with none',
        emptyAfter.links.length === 1, JSON.stringify(emptyAfter.links));
    check('network: the drawn connector appears with it',
        (await page.$$eval('#schema .chart svg path', (ps) => ps.length)) >= 2,
        'no path drawn for the new link');

    // directed: true — arrowheads, and reverse on the links table.
    await open('/marks/network/types', '#directed .chart svg');
    await page.locator('#directed .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const dirHeads = await page.$$eval('#directed .chart svg path',
        (ps) => ps.filter((p) => (p.getAttribute('d') || '').endsWith('Z')
            && p.getAttribute('stroke') === 'none').length);
    check('network: directed: true draws an arrowhead per link',
        dirHeads === 3, `${dirHeads} heads`);
    const dirBefore = await nwData('directed');
    const dirPts = await nwBodies('directed');
    // a→b and b→a are a pair: reversing either would double the other, so the
    // edit refuses it. b→c (the third link) is free to turn.
    await page.keyboard.down('Alt');
    await page.mouse.click(dirPts[0].x, dirPts[0].y);
    await page.keyboard.up('Alt');
    await settled();
    const dirPair = await nwData('directed');
    check('network: alt-click refuses a reversal that would double a link',
        JSON.stringify(dirPair.links) === JSON.stringify(dirBefore.links), JSON.stringify(dirPair.links));
    await page.keyboard.down('Alt');
    await page.mouse.click(dirPts[2].x, dirPts[2].y);
    await page.keyboard.up('Alt');
    await settled();
    const dirAfter = await nwData('directed');
    check('network: alt-click reverses a directed link',
        dirAfter.links[2].source === dirBefore.links[2].target && dirAfter.links[2].target === dirBefore.links[2].source,
        JSON.stringify(dirAfter.links));

    // A `kind` column driving `curve`, cycled by a click.
    await open('/marks/network/links', '#curves .chart svg');
    await page.locator('#curves .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const curveLabels = await page.$$eval('#curves .chart svg text.mark', (ts) => ts.map((t) => t.textContent));
    check('network: each connector is labelled with its own curve kind',
        curveLabels.join(',') === 'step,stepBefore,stepAfter,arc,bezier', curveLabels.join(','));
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
    // new link's target end onto review's left dot, then drag it into space.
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

    // Disconnect: the same end, dropped on nothing.
    const reBody = await page.evaluate(() => {
        const svg = document.querySelectorAll('#ports .chart svg')[0];
        const ps = [...svg.querySelectorAll('path')].filter((p) => p.getAttribute('stroke') === 'transparent');
        const p = ps[ps.length - 1];
        const at = p.getPointAtLength(p.getTotalLength() * 0.5);
        const s = new DOMPoint(at.x, at.y).matrixTransform(p.getScreenCTM());
        return { x: s.x, y: s.y };
    });
    await page.mouse.move(reBody.x, reBody.y);
    await settled();
    const reHandles = (await handles()).filter((h) => h.shown)
        .sort((a, b) => Math.hypot(a.cx - reviewLeft.cx, a.cy - reviewLeft.cy)
            - Math.hypot(b.cx - reviewLeft.cx, b.cy - reviewLeft.cy));
    if (reHandles[0]) {
        await page.mouse.move(reHandles[0].cx, reHandles[0].cy, { steps: 4 });
        await settled();
        await page.mouse.down();
        const svgBox = await page.locator('#ports .chart svg').first().boundingBox();
        await page.mouse.move(svgBox.x + svgBox.width / 2, svgBox.y + svgBox.height - 6, { steps: 10 });
        await settled();
        await page.mouse.up();
        await settled();
    }
    const pRows3 = await portsData();
    check('ports: dropping a link\'s end on empty space removes the link',
        pRows3.flows.length === pRows2.flows.length - 1
        && !pRows3.flows.some((f) => f.source === 'idea' && f.target === 'review'),
        JSON.stringify(pRows3.flows));

    // Any side to any side: the unpinned ties meet their notes AT a port — an
    // edge midpoint — with no buffer, not wherever the chord leaves the box. Two
    // ends at one port are spread `gap` (10) px apart about it, along the edge.
    await page.locator('#ports .chart svg').nth(1).scrollIntoViewIfNeeded();
    await settled();
    const anyEnds = await page.evaluate(() => {
        const svg = document.querySelectorAll('#ports .chart svg')[1];
        const rects = [...svg.querySelectorAll('rect.mark')].map((r) => r.getBBox());
        const mids = rects.flatMap((b) => [[b.x + b.width / 2, b.y], [b.x + b.width, b.y + b.height / 2],
            [b.x + b.width / 2, b.y + b.height], [b.x, b.y + b.height / 2]]);
        // How far a point is from the nearest edge of a note.
        const offEdge = (pt) => Math.min(...rects.map((b) => {
            const dx = Math.max(b.x - pt.x, 0, pt.x - (b.x + b.width));
            const dy = Math.max(b.y - pt.y, 0, pt.y - (b.y + b.height));
            const inside = !dx && !dy;
            return inside ? Math.min(pt.x - b.x, b.x + b.width - pt.x, pt.y - b.y, b.y + b.height - pt.y) : Math.hypot(dx, dy);
        }));
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const st = p.getAttribute('stroke');
            return st && st !== 'none' && st !== 'transparent';
        });
        return bodies.flatMap((p) => [p.getPointAtLength(0), p.getPointAtLength(p.getTotalLength())])
            .map((pt) => ({
                port: +Math.min(...mids.map(([x, y]) => Math.hypot(x - pt.x, y - pt.y))).toFixed(1),
                edge: +offEdge(pt).toFixed(1),
            }));
    });
    check('ports: with ports on every side, every end meets its note at a port, spread about it',
        anyEnds.length === 8 && anyEnds.every((e) => e.edge < 1 && e.port <= 5.5), JSON.stringify(anyEnds));

    // The dot network: ports sit on each dot's own radius (size 10), not on a
    // box the spec restated.
    await open('/marks/network/ports', '#recording .chart svg');
    await page.locator('#recording .chart svg').nth(0).scrollIntoViewIfNeeded();
    await settled();
    const dotGeo = await page.evaluate(() => {
        const svg = document.querySelectorAll('#recording .chart svg')[0];
        const cs = [...svg.querySelectorAll('circle')].map((c) => ({
            x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), r: +c.getAttribute('r'),
        }));
        const dots = cs.filter((c) => c.r === 10);
        const small = cs.filter((c) => c.r === 5);
        const onEdge = small.filter((p) => dots.some((d) => Math.abs(p.y - d.y) < 0.5
            && Math.abs(Math.abs(p.x - d.x) - 10) < 0.5));
        return { dots: dots.length, onEdge: onEdge.length };
    });
    check('ports: on a dot network each port sits on its dot\'s edge',
        dotGeo.dots === 3 && dotGeo.onEdge >= 6, JSON.stringify(dotGeo));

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

    // Parallel links and loops: a links table declaring `multi` and `selfLoops`
    // lets connect make a second link between one pair and a link from a state
    // to itself; a loop is drawn docked on its node, not from its centre.
    await open('/marks/network/types', '#multi .chart svg');
    await page.locator('#multi .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const smData = () => page.$eval('#multi .chart > div', (el) => el.__chart.getData());
    // The state stickers (label plates are rects too, but short).
    const smBoxes = () => page.$$eval('#multi .chart svg rect.mark', (rs) => rs
        .map((r) => r.getBoundingClientRect())
        .filter((b) => b.height > 30)
        .map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 })));
    const smStarts = await page.evaluate(() => {
        const svg = document.querySelector('#multi .chart svg');
        const boxes = [...svg.querySelectorAll('rect.mark')].map((r) => r.getBBox()).filter((b) => b.height > 30);
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const st = p.getAttribute('stroke');
            return st && st !== 'none' && st !== 'transparent' && p.getTotalLength() > 20;
        });
        // How far each body's START is from the nearest sticker outline; negative inside.
        return bodies.map((p) => {
            const pt = p.getPointAtLength(0);
            return +Math.min(...boxes.map((b) => {
                const dx = Math.max(b.x - pt.x, 0, pt.x - (b.x + b.width));
                const dy = Math.max(b.y - pt.y, 0, pt.y - (b.y + b.height));
                const inside = pt.x > b.x + 1 && pt.x < b.x + b.width - 1 && pt.y > b.y + 1 && pt.y < b.y + b.height - 1;
                return inside ? -1 : Math.hypot(dx, dy);
            })).toFixed(1);
        });
    });
    check('multi: every transition, loops included, leaves from its state\'s outline',
        smStarts.length === 7 && smStarts.every((d) => d >= 0 && d < 1), JSON.stringify(smStarts));

    const smB = await smBoxes();
    const smDrag = async (from, to, via) => {
        await page.mouse.move(from.x - 30, from.y - 30);
        await page.mouse.move(from.hoverX, from.hoverY);
        await settled();
        await page.mouse.move(from.x, from.y);
        await settled();
        await page.mouse.down();
        if (via) await page.mouse.move(via.x, via.y, { steps: 6 });
        await page.mouse.move(to.x, to.y, { steps: 10 });
        await settled();
        await page.mouse.up();
        await settled();
    };
    const [, smClosed, smOpen] = smB;
    // Closed's right port to Open: a second Closed → Open.
    await smDrag(
        { hoverX: smClosed.cx, hoverY: smClosed.cy, x: smClosed.x + smClosed.w, y: smClosed.cy },
        { x: smOpen.cx, y: smOpen.cy + 4 }
    );
    const smAfter1 = await smData();
    check('multi: connect adds a second link between a pair that already has one',
        smAfter1.transitions.length === 8
            && smAfter1.transitions[7].source === 'closed' && smAfter1.transitions[7].target === 'open',
        JSON.stringify(smAfter1.transitions.at(-1)));
    // Open's top port round to its own left port: a loop.
    await smDrag(
        { hoverX: smOpen.cx, hoverY: smOpen.cy, x: smOpen.cx, y: smOpen.y },
        { x: smOpen.x, y: smOpen.cy },
        { x: smOpen.x - 30, y: smOpen.y - 30 }
    );
    const smAfter2 = await smData();
    check('multi: connect from one port of a state to another makes a loop',
        smAfter2.transitions.length === 9
            && smAfter2.transitions[8].source === 'open' && smAfter2.transitions[8].target === 'open',
        JSON.stringify(smAfter2.transitions.at(-1)));
    // A click on a port is not a loop.
    await page.mouse.move(smClosed.cx, smClosed.cy);
    await settled();
    await page.mouse.move(smClosed.cx, smClosed.y + smClosed.h);
    await settled();
    await page.mouse.down();
    await page.mouse.move(smClosed.cx + 1, smClosed.y + smClosed.h + 1);
    await page.mouse.up();
    await settled();
    check('multi: a click on a port makes no loop', (await smData()).transitions.length === 9);
});

test('Network types: the facts decide which links connect adds (/marks/network/types)', async ({ page }) => {
    await open('/marks/network/types', '#tree .chart svg circle');
    const tData = (id) => page.$eval(`#${id} .chart > div`, (el) => el.__chart.getData());
    const tAt = (id, key) => page.$eval(`#${id} .chart > div`, (el, key) => {
        const c = el.__chart;
        const t = Object.keys(c.getData())[0];
        const i = c.getData()[t].findIndex((d) => d.id === key);
        return c.toClient(c.scene({ table: t, index: i }).find((v) => v.type === 'circle' && v.center).center);
    }, key);
    const tConnect = async (id, a, b) => {
        await page.locator(`#${id} .chart`).first().scrollIntoViewIfNeeded();
        const p = await tAt(id, a), q = await tAt(id, b);
        await page.keyboard.down('Shift');
        await page.mouse.move(p.x, p.y);
        await page.mouse.down();
        await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, { steps: 5 });
        await page.mouse.move(q.x, q.y, { steps: 5 });
        await page.mouse.up();
        await page.keyboard.up('Shift');
        await settled();
    };
    await tConnect('graph', 'ana', 'eli');
    await tConnect('graph', 'ben', 'ana');
    const ties = (await tData('graph')).ties;
    check('graph: connect adds a tie, and refuses b → a once a → b exists',
        ties.length === 4 && ties.some((r) => r.a === 'ana' && r.b === 'eli'), JSON.stringify(ties));
    await tConnect('multigraph', 'ana', 'ben');
    const papers = (await tData('multigraph')).papers;
    check('multigraph: connect adds a third link between one pair',
        papers.filter((r) => [r.a, r.b].sort().join() === 'ana,ben').length === 4, JSON.stringify(papers));
    await tConnect('tree', 'cy', 'gus');
    await tConnect('tree', 'ada', 'fay');
    await tConnect('tree', 'fay', 'ada');
    const reports = (await tData('tree')).reports;
    check('tree: connect adds a child, and refuses a second parent and a loop',
        reports.length === 6 && reports.some((r) => r.manager === 'cy' && r.person === 'gus'), JSON.stringify(reports));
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
    check('emoji nodes: four ports around each emoji', emGlyphs.length === 5 && emPorts.length === 20,
        `${emGlyphs.length} emoji, ${emPorts.length} ports`);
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

test('Faces as network nodes (/marks/network/drawing#faces)', async ({ page }) => {
    // A box-mode glyph declares its box as the node's shape, so `ports` on a
    // face sits on the head, once per face, and a connect from one face's out
    // port to another face writes a link — beside the face's own move.
    await open('/marks/network/drawing', '#faces .chart svg');
    await page.locator('#faces .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const fnData = () => page.$eval('#faces .chart > div', (el) => el.__chart.getData());
    const fnHeads = await page.$$eval('#faces .chart svg circle[data-hit]', (cs) => cs.map((c) => {
        const b = c.getBoundingClientRect();
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, r: b.width / 2 };
    }));
    const fnPorts = await page.$$eval('#faces .chart svg circle[data-channel="port"]', (cs) => cs.map((c) => {
        const b = c.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }));
    const fnOnHead = fnPorts.filter((p) => fnHeads.some((h) => Math.abs(Math.hypot(p.x - h.cx, p.y - h.cy) - h.r) < 1.5));
    check('face network: four ports per face, each on its head\'s edge',
        fnHeads.length === 3 && fnPorts.length === 12 && fnOnHead.length === 12,
        `${fnHeads.length} heads, ${fnPorts.length} ports, ${fnOnHead.length} on a head`);
    // Cy's bottom (out) port to Ana: a new cy → ana.
    const [fnAna, , fnCy] = fnHeads;
    await page.mouse.move(fnCy.cx - 8, fnCy.cy - 8);
    await settled();
    await page.mouse.move(fnCy.cx, fnCy.cy + fnCy.r);
    await settled();
    await page.mouse.down();
    await page.mouse.move(fnAna.cx + 30, fnAna.cy + 10, { steps: 8 });
    await page.mouse.move(fnAna.cx, fnAna.cy, { steps: 6 });
    await settled();
    await page.mouse.up();
    await settled();
    const fnLinks = (await fnData()).sways;
    check('face network: dragging from a face\'s port to another face adds a link',
        fnLinks.length === 3 && fnLinks[2].source === 'cy' && fnLinks[2].target === 'ana',
        JSON.stringify(fnLinks));
    const fnBefore = (await fnData()).people[0];
    await mouseDrag(fnAna.cx - fnAna.r * 0.6, fnAna.cy, fnAna.cx - fnAna.r * 0.6 + 30, fnAna.cy);
    const fnAfter = (await fnData()).people[0];
    check('face network: a face still moves by its head', fnAfter.x > fnBefore.x + 3,
        `x ${fnBefore.x} -> ${fnAfter.x}`);

    // Pinned sides. `sourceSide`/`targetSide` are PRESENTATION: read per row like
    // `curve`, held across a move, and — the half worth guarding — never written
    // back. A side that became a column would quietly add a drawing preference to
    // an elicited dataset, and the picture would look identical either way.
    await open('/marks/network/ports', '#sides .chart svg');
    await page.locator('#sides .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const sideEnds = () => page.evaluate(() => {
        const svg = document.querySelector('#sides .chart svg');
        const boxes = [...svg.querySelectorAll('rect.mark')].map((r) => {
            const b = r.getBBox();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
        });
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        // Which edge of the nearest box each endpoint sits on.
        const sideOf = (pt) => {
            let best = null;
            let bestD = Infinity;
            for (const r of boxes) {
                for (const [name, d] of [
                    ['left', Math.abs(pt.x - r.x)], ['right', Math.abs(pt.x - (r.x + r.w))],
                    ['top', Math.abs(pt.y - r.y)], ['bottom', Math.abs(pt.y - (r.y + r.h))],
                ]) {
                    const inSpan = name === 'left' || name === 'right'
                        ? pt.y > r.y - 4 && pt.y < r.y + r.h + 4
                        : pt.x > r.x - 4 && pt.x < r.x + r.w + 4;
                    if (inSpan && d < bestD) { bestD = d; best = name; }
                }
            }
            return best;
        };
        return bodies.map((p) => ({
            from: sideOf(p.getPointAtLength(0)),
            to: sideOf(p.getPointAtLength(p.getTotalLength())),
        }));
    });
    const sidesData = () => page.evaluate(() => {
        return document.querySelector('#sides .chart > div').__chart.getData();
    });
    const sides0 = await sideEnds();
    const sidesRows0 = await sidesData();
    check('network: a pinned sourceSide leaves the edge it names',
        sides0.length > 0 && sides0.every((s) => s.from === 'right' && s.to === 'left'),
        JSON.stringify(sides0));
    // Drag a stage well past its neighbour. `auto` would swap the sides; pinned
    // must not.
    const sideBoxes = await page.evaluate(() => {
        const svg = document.querySelector('#sides .chart svg');
        return [...svg.querySelectorAll('rect.mark')].map((r) => {
            const b = r.getBoundingClientRect();
            return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
        });
    });
    await page.mouse.move(sideBoxes[0].cx, sideBoxes[0].cy);
    await page.mouse.down();
    await page.mouse.move(sideBoxes[1].cx + 120, sideBoxes[1].cy, { steps: 12 });
    await page.mouse.up();
    await settled();
    const sides1 = await sideEnds();
    const sidesRows1 = await sidesData();
    check('network: a pinned side holds when the nodes swap places',
        sides1.every((s) => s.from === 'right' && s.to === 'left'), JSON.stringify(sides1));
    check('network: pinning a side writes nothing to the dataset',
        JSON.stringify(sidesRows1.flows) === JSON.stringify(sidesRows0.flows),
        `${JSON.stringify(sidesRows0.flows)} -> ${JSON.stringify(sidesRows1.flows)}`);

    // Routing. An orthogonal connector chooses its edges by score and routes
    // around other nodes; a near-aligned pair joins straight. These are geometry
    // facts the page renders either way, so each is measured off the real paths.
    await open('/marks/network/ports', '#orthogonal .chart svg');
    await page.locator('#orthogonal .chart svg').first().scrollIntoViewIfNeeded();
    await settled();
    const routingShapes = () => page.evaluate(() => {
        const svg = document.querySelector('#orthogonal .chart svg');
        const boxes = [...svg.querySelectorAll('rect.mark')].map((r) => {
            const b = r.getBBox();
            return { x: b.x, y: b.y, w: b.width, h: b.height };
        });
        const bodies = [...svg.querySelectorAll('path')].filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        });
        return bodies.map((p) => {
            const len = p.getTotalLength();
            // Every 2px along the body: is any sample INSIDE a box? The ends
            // stop `inset` px off an edge, so a clean route has none.
            let inside = 0;
            for (let t = 0; t <= len; t += 2) {
                const q = p.getPointAtLength(t);
                if (boxes.some((r) => q.x > r.x + 1 && q.x < r.x + r.w - 1
                    && q.y > r.y + 1 && q.y < r.y + r.h - 1)) inside++;
            }
            const a = p.getPointAtLength(0);
            const b = p.getPointAtLength(1);
            const y = p.getPointAtLength(len - 1);
            const z = p.getPointAtLength(len);
            const square = (Math.abs(b.x - a.x) < 0.5 || Math.abs(b.y - a.y) < 0.5)
                && (Math.abs(z.x - y.x) < 0.5 || Math.abs(z.y - y.y) < 0.5);
            // One leg: the path has a single L after its M.
            const straight = (p.getAttribute('d') || '').split('L').length === 2;
            return { len: +len.toFixed(1), inside, square, straight };
        });
    });
    const routing0 = await routingShapes();
    check('routing: three connectors drawn',
        routing0.length === 3, JSON.stringify(routing0));
    check('routing: no connector runs through a box',
        routing0.every((r) => r.inside === 0), JSON.stringify(routing0));
    check('routing: every connector leaves and arrives square-on',
        routing0.every((r) => r.square), JSON.stringify(routing0));
    check('routing: the near-aligned pair joins with one straight leg',
        routing0.some((r) => r.straight), JSON.stringify(routing0));
    // Drag the node out of the corridor: the long connector takes a shorter
    // route and still crosses nothing.
    const reviewBox = await page.evaluate(() => {
        const svg = document.querySelector('#orthogonal .chart svg');
        const rects = [...svg.querySelectorAll('rect.mark')]
            .map((r) => r.getBoundingClientRect())
            .sort((a, b) => b.height - a.height);
        const b = rects[0];
        return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    });
    await page.mouse.move(reviewBox.cx, reviewBox.cy);
    await page.mouse.down();
    await page.mouse.move(reviewBox.cx + 230, reviewBox.cy - 50, { steps: 12 });
    await page.mouse.up();
    await settled();
    const routing1 = await routingShapes();
    const longest = (rs) => Math.max(...rs.map((r) => r.len));
    check('routing: moving the obstacle away shortens the detour',
        longest(routing1) < longest(routing0),
        `${longest(routing0)} -> ${longest(routing1)}`);
    check('routing: the re-routed connectors still cross nothing, still square-on',
        routing1.every((r) => r.inside === 0 && r.square), JSON.stringify(routing1));

    // A link's own columns: width, colour, and a label you can retype.
    await open('/marks/network/links', '#attributes .chart svg');
    await page.locator('#attributes .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const tieWidths = await page.$$eval('#attributes .chart svg path',
        (ps) => ps.filter((p) => {
            const s = p.getAttribute('stroke');
            return s && s !== 'none' && s !== 'transparent';
        }).map((p) => +p.getAttribute('stroke-width')));
    check('network: a link column drives stroke width',
        new Set(tieWidths).size > 1, JSON.stringify(tieWidths));
    // The label is not the line. resolveStyle sweeps the style channels onto
    // EVERY node a mark emits, so a connector's `stroke`/`strokeWidth` used to
    // outline each glyph of its own label — legible enough to pass a text check,
    // and visibly wrong. Only `fill` reaches the label now.
    const tieLabels = await page.$$eval('#attributes .chart svg text.mark',
        (ts) => ts.map((t) => ({
            text: t.textContent,
            stroke: t.getAttribute('stroke') || getComputedStyle(t).stroke,
            strokeWidth: t.getAttribute('stroke-width'),
        })));
    const noteLabels = tieLabels.filter((t) => /worked together|met once|knew at school/.test(t.text || ''));
    check('network: a link label is filled, not stroked',
        noteLabels.length > 0
        && noteLabels.every((t) => !t.strokeWidth && (!t.stroke || t.stroke === 'none' || t.stroke === 'rgb(0, 0, 0)')),
        JSON.stringify(noteLabels));
    // And the plate under it, which is what stops the connector running through
    // the text. It has to be BEHIND the label, so it is emitted first.
    const plates = await page.$$eval('#attributes .chart svg rect.mark',
        (rs) => rs.map((r) => ({
            w: +r.getAttribute('width'), h: +r.getAttribute('height'),
            op: r.getAttribute('fill-opacity'),
        })));
    check('network: labelBackground draws one plate per labelled connector',
        plates.length === 2 && plates.every((p) => p.w > 0 && p.h > 0),
        JSON.stringify(plates));
    check('network: the plate is translucent, so the connector reads through it',
        plates.every((p) => +p.op > 0 && +p.op < 1), JSON.stringify(plates.map((p) => p.op)));
    const plateBehind = await page.$eval('#attributes .chart svg',
        (svg) => {
            const kids = [...svg.querySelectorAll('rect.mark, text.mark')];
            const rect = kids.findIndex((n) => n.tagName.toLowerCase() === 'rect');
            const text = kids.findIndex((n) => n.tagName.toLowerCase() === 'text');
            return rect < text;
        });
    check('network: the plate paints beneath its label', plateBehind);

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

test('Links meet the outline (/marks/network/ports#routing)', async ({ page }) => {
    // A link ends on the shape the node mark draws, not on the box around it: a
    // circle's arc, a triangle's slanted side. Ends that share a side are spread
    // `gap` px apart. Both are geometry the page draws either way, so they are
    // measured off the real paths.
    await open('/marks/network/ports', '#routing .chart svg');
    await page.locator('#routing .chart svg').first().scrollIntoViewIfNeeded();
    await settled();
    const geo = await page.evaluate(() => {
        const svg = document.querySelector('#routing .chart svg');
        const paths = [...svg.querySelectorAll('path')];
        const fillOf = (p) => (p.getAttribute('fill') || '').toLowerCase();
        const shapeOf = (fill) => paths.find((p) => fillOf(p) === fill);
        const numbers = (d) => (d.match(/-?\d+(\.\d+)?/g) || []).map(Number);
        // A polygon from a shape's `d` (M x,y L x,y … Z).
        const polygon = (p) => {
            const n = numbers(p.getAttribute('d'));
            const pts = [];
            for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
            return pts;
        };
        const toPolygon = (pts, q) => Math.min(...pts.map(([ax, ay], i) => {
            const [bx, by] = pts[(i + 1) % pts.length];
            const dx = bx - ax, dy = by - ay;
            const t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(q.x - (ax + t * dx), q.y - (ay + t * dy));
        }));
        const hub = shapeOf('#50aeb7').getBBox();
        const circle = { cx: hub.x + hub.width / 2, cy: hub.y + hub.height / 2, r: hub.width / 2 };
        const toCircle = (q) => Math.abs(Math.hypot(q.x - circle.cx, q.y - circle.cy) - circle.r);
        const triangle = polygon(shapeOf('#7db86b'));
        const sq = shapeOf('#9c8ade').getBBox();
        const square = [[sq.x, sq.y], [sq.x + sq.width, sq.y], [sq.x + sq.width, sq.y + sq.height], [sq.x, sq.y + sq.height]];
        const bodies = paths.filter((p) => p.getAttribute('fill') === 'none' && (p.getAttribute('stroke') || '').toLowerCase() === '#7a8b99');
        // An arrowhead is a filled path; its first point is its tip.
        const tips = paths.filter((p) => fillOf(p) === '#7a8b99').map((p) => {
            const [x, y] = numbers(p.getAttribute('d'));
            return { x, y };
        });
        const starts = bodies.map((p) => p.getPointAtLength(0));
        return {
            hubStart: Math.min(...starts.map(toCircle)),
            intoTriangle: tips.map((t) => toPolygon(triangle, t)).filter((d) => d < 4),
            intoSquare: tips.filter((t) => toPolygon(square, t) < 4).map((t) => ({ x: t.x, y: t.y, d: toPolygon(square, t) })),
        };
    });
    check('outline: a link leaves a circle node on its arc', geo.hubStart < 0.75, JSON.stringify(geo));
    check('outline: an arrowhead into a triangle lands on its slanted side',
        geo.intoTriangle.length === 1 && geo.intoTriangle[0] < 0.75, JSON.stringify(geo.intoTriangle));
    const [p, q] = geo.intoSquare;
    check('outline: two links into one side of a node end at different points, both on it',
        geo.intoSquare.length === 2 && p.d < 0.75 && q.d < 0.75 && Math.hypot(p.x - q.x, p.y - q.y) > 4,
        JSON.stringify(geo.intoSquare));
});

test('Placing ends on an edge (/marks/network/ports#placing)', async ({ page }) => {
    // A link end dropped on a node's edge records the side and the place
    // along it; on the body it records nothing and docks itself again.
    await open('/marks/network/ports', '#placing .chart svg');
    await page.locator('#placing .chart svg').scrollIntoViewIfNeeded();
    await settled();
    const hub = () => page.$eval('#placing .chart > div', (e) => {
        const c = e.__chart;
        const v = c.scene({ mark: 'sticker/body', index: 1 }).find((s) => s.box);
        const a = c.toClient({ x: v.box.x, y: v.box.y });
        const b = c.toClient({ x: v.box.x + v.box.width, y: v.box.y + v.box.height });
        return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    });
    const end = () => at('placing', { table: 'wires', index: 0, channel: 'target' });
    const wire = async () => (await data('placing')).wires[0];
    const moveEnd = async (to) => {
        const from = await end();
        await near(from);
        await drag(from, to);
    };

    let h = await hub();
    await moveEnd({ x: h.x + h.w * 0.62, y: h.y - 3 });
    let w = await wire();
    check('placing: an end dropped on an edge records that side and the place along it',
        w.toSide === 'top' && Math.abs(w.toAt - 0.12) < 0.03, JSON.stringify(w));

    const e0 = await end();
    await drag({ x: h.x + h.w / 2, y: h.y + h.h / 2 }, { x: h.x + h.w / 2 + 40, y: h.y + h.h / 2 });
    const e1 = await end();
    const w1 = await wire();
    check('placing: the end stays at its place when the node moves',
        w1.toSide === w.toSide && w1.toAt === w.toAt && Math.abs(e1.x - e0.x - 40) <= 2 && Math.abs(e1.y - e0.y) <= 2,
        JSON.stringify({ w1, e0, e1 }));

    h = await hub();
    await moveEnd({ x: h.x + h.w * 0.26, y: h.y + 2 });
    w = await wire();
    check('placing: dragging an end along its own node\'s edge places it again, snapped to the quarter',
        w.toSide === 'top' && w.toAt === -0.25, JSON.stringify(w));

    await moveEnd({ x: h.x + h.w * 0.6, y: h.y + h.h / 2 });
    w = await wire();
    check('placing: an end dropped on the body clears its side and place',
        w.target === 'hub' && w.toSide === null && w.toAt === null, JSON.stringify(w));
});

test('A link that changes shape eases into it (/marks/network/ports#orthogonal)', async ({ page }) => {
    // The routing example sets motion: true on its links. Dragging Ship from the
    // right of Publish to below it changes its link from a Z leaving right to one
    // leaving the bottom: the route passes through frames in between, and ends
    // exactly on the route the chart reports.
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
    const final = await page.$eval('#orthogonal .chart > div', (e) => {
        const c = e.__chart;
        const svg = e.querySelector('svg');
        const line = [...svg.querySelectorAll('.mark-layer path')]
            .find((q) => q.__data__ && q.__data__.rides === 'route' && !q.__data__.hit && q.__data__.index === 2);
        const route = c.scene({ table: 'flows', index: 2 }).find((v) => v.route).route;
        return { drawn: line.__data__.points, route };
    });
    check('motion: the eased link ends exactly on its route',
        JSON.stringify(final.drawn) === JSON.stringify(final.route), JSON.stringify(final));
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
