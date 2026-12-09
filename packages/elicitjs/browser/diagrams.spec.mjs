// The Diagrams page: flowchart, data model, architecture, node editor, statechart and
// two swimlanes. Each diagram is checked for the same tidiness, measured off the scene:
// every link end on its node's outline, no link through a node it does not end at,
// no two labels on each other. Then one gesture on each.
// Part of the browser gate: see browser/kit.mjs and CONTRIBUTING.md.
import { test, check, open, settled, data, at, drag, near, chartOf, buttons, menuRows } from './kit.mjs';

const ROUTE = '/diagrams';

/**
 * Each diagram's tables, and the outline each kind of node draws: a rounded box
 * (`r`, its corner radius), a diamond or a circle. A kind left out draws no node.
 * `shape` is the outline of every row, where the rows have no kind. `cross` names
 * the kinds a link may pass through: a lane spans the plot, so a flow between two
 * other lanes crosses it. `head` is the length of the arrowhead at each link's target: the line stops
 * there, and the head's tip is on the outline.
 */
const DIAGRAMS = {
    flowchart: { nodes: 'steps', links: 'flows', head: 8, shapes: { terminal: { r: 18 }, step: { r: 6 }, decision: { diamond: true } } },
    'data-model': { nodes: 'nodes', links: 'links', nesting: 'nesting', shapes: { table: { r: 6 }, field: { r: 0 } } },
    architecture: { nodes: 'nodes', links: 'links', nesting: 'nesting', head: 8, shapes: { group: { r: 10 }, service: { r: 6 } } },
    'node-editor': { nodes: 'nodes', links: 'wires', nesting: 'nesting', shapes: { node: { r: 8 }, in: { r: 0 }, out: { r: 0 }, param: { r: 0 } } },
    statechart: { nodes: 'nodes', links: 'transitions', nesting: 'nesting', head: 8, shapes: { group: { r: 16 }, state: { r: 14 }, initial: { circle: true }, final: { circle: true } } },
    swimlanes: { nodes: 'nodes', links: 'flows', nesting: 'nesting', head: 8, cross: ['lane'], shapes: { header: { r: 0 }, lane: { r: 0 }, step: { r: 6 } } },
    'swimlanes-band': { nodes: 'nodes', links: 'flows', head: 8, shapes: {}, shape: { r: 6 } },
};

/**
 * The drawing of one diagram, in the chart's own pixels: how far each link's ends
 * lie from their nodes' outlines, the nodes each link passes through, and the
 * labels that sit on each other.
 * @param {import('playwright').Page} page @param {string} id the section id
 */
function drawing(page, id) {
    return page.$eval(chartOf(id), (e, cfg) => {
        const c = e.__chart;
        const rows = c.getData();
        const nodes = rows[cfg.nodes];
        const parent = new Map((cfg.nesting ? rows[cfg.nesting] : []).map((r) => [r.child, r.parent]));
        const ancestors = (key) => {
            const out = [];
            for (let p = parent.get(key); p != null; p = parent.get(p)) out.push(p);
            return out;
        };
        // Each node's drawn body: its largest shape that is not a label or a port.
        const boxes = nodes.map((d, i) => {
            const shape = cfg.shapes[d.kind] || cfg.shape;
            if (!shape) return null;
            const views = c.scene({ table: cfg.nodes, index: i })
                .filter((v) => v.box && v.type !== 'text' && v.channel !== 'port' && v.visible);
            const v = views.sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
            return v ? { key: d.id, kind: d.kind, ...shape, x: v.box.x, y: v.box.y, w: v.box.width, h: v.box.height } : null;
        });
        const byKey = new Map(boxes.filter(Boolean).map((b) => [b.key, b]));
        // How far a point is from a node's outline (0 on it).
        const off = (b, p) => {
            const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
            if (b.circle) return Math.abs(Math.hypot(p.x - cx, p.y - cy) - b.w / 2);
            if (b.diamond) {
                const pts = [[cx, b.y], [b.x + b.w, cy], [cx, b.y + b.h], [b.x, cy]];
                return Math.min(...pts.map(([ax, ay], k) => {
                    const [bx, by] = pts[(k + 1) % 4];
                    const dx = bx - ax, dy = by - ay;
                    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy)));
                    return Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy);
                }));
            }
            const r = Math.min(b.r || 0, b.w / 2, b.h / 2);
            const qx = Math.abs(p.x - cx) - (b.w / 2 - r), qy = Math.abs(p.y - cy) - (b.h / 2 - r);
            return Math.abs(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
        };
        const inside = (b, p) => p.x > b.x + 1 && p.x < b.x + b.w - 1 && p.y > b.y + 1 && p.y < b.y + b.h - 1;
        const links = rows[cfg.links].map((l, j) => {
            const views = c.scene({ table: cfg.links, index: j });
            const line = views.find((v) => v.route);
            const route = line ? line.route.map(([x, y]) => ({ x, y })) : [];
            const label = views.find((v) => v.type === 'text' && v.box && v.box.width > 0);
            const s = byKey.get(l.source), t = byKey.get(l.target);
            // The nodes this link may not pass through: all but its ends and the
            // containers that hold them.
            const own = new Set([l.source, l.target, ...ancestors(l.source), ...ancestors(l.target)]);
            const through = [];
            for (let k = 1; k < route.length; k++) {
                const a = route[k - 1], b = route[k];
                const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
                for (let q = 0; q <= n; q++) {
                    const p = { x: a.x + (b.x - a.x) * q / n, y: a.y + (b.y - a.y) * q / n };
                    for (const box of byKey.values()) {
                        if (own.has(box.key) || (cfg.cross || []).includes(box.kind)) continue;
                        if (inside(box, p) && !through.includes(box.key)) through.push(box.key);
                    }
                }
            }
            // The arrowhead's tip: on from the line's end along its last leg.
            const tip = () => {
                const a = route[route.length - 2], b = route[route.length - 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                const k = (cfg.head || 0) / len;
                return { x: b.x + (b.x - a.x) * k, y: b.y + (b.y - a.y) * k };
            };
            return {
                row: `${l.source} -> ${l.target}`,
                from: route.length > 1 && s ? +off(s, route[0]).toFixed(2) : null,
                to: route.length > 1 && t ? +off(t, tip()).toFixed(2) : null,
                through,
                label: label ? label.box : null,
            };
        });
        const labels = links.filter((l) => l.label).map((l) => ({ row: l.row, ...l.label }));
        const overlaps = [];
        labels.forEach((a, i) => labels.slice(i + 1).forEach((b) => {
            if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) overlaps.push(`${a.row} | ${b.row}`);
        }));
        // The links that leave the plot.
        const outside = rows[cfg.links].map((l, j) => {
            const line = c.scene({ table: cfg.links, index: j }).find((v) => v.route);
            const out = line && line.route.some(([x, y]) => x < -1 || y < -1 || x > c.innerWidth + 1 || y > c.innerHeight + 1);
            return out ? `${l.source} -> ${l.target}` : null;
        }).filter(Boolean);
        return { links, overlaps, outside, count: links.length };
    }, DIAGRAMS[id]);
}

/** The tidiness checks, on the drawing as it is now. @param {import('playwright').Page} page @param {string} id @param {string} when */
async function tidy(page, id, when) {
    const d = await drawing(page, id);
    const off = d.links.filter((l) => !(l.from <= 1.5 && l.to <= 1.5));
    check(`${id}${when}: every link end lies on its node's outline`, d.count > 0 && off.length === 0,
        JSON.stringify(off.map((l) => [l.row, l.from, l.to])));
    const through = d.links.filter((l) => l.through.length);
    check(`${id}${when}: no link passes through a node it does not end at`, through.length === 0,
        JSON.stringify(through.map((l) => [l.row, l.through])));
    check(`${id}${when}: no two labels overlap`, d.overlaps.length === 0, JSON.stringify(d.overlaps));
    return d;
}

/** Open the page with motion off, so each gesture draws its end state at once. @param {import('playwright').Page} page @param {string} id */
async function openDiagram(page, id) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(ROUTE, `#${id} .chart svg`);
    await page.locator(`#${id} .chart`).first().scrollIntoViewIfNeeded();
    await settled();
}

/** A node's drawn centre on the page. @param {string} id @param {string} table @param {number} index */
const centre = (id, table, index) => at(id, { table, index });

/** A port's centre on the page. @param {string} id @param {string} table @param {number} index @param {string} side */
const port = (id, table, index, side) => at(id, { table, index, channel: 'port', side });

/** A node's drawn box on the page: its largest shape. */
const boxOf = (page, id, table, index) => page.$eval(chartOf(id), (e, [table, index]) => {
    const c = e.__chart;
    const v = c.scene({ table, index }).filter((s) => s.box && s.type !== 'text' && s.channel !== 'port')
        .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
    const a = c.toClient({ x: v.box.x, y: v.box.y });
    const b = c.toClient({ x: v.box.x + v.box.width, y: v.box.y + v.box.height });
    return { left: a.x, top: a.y, right: b.x, bottom: b.y, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}, [table, index]);

/** Drag a node by an offset, from its centre. */
async function dragBy(id, table, index, dx, dy) {
    const from = await centre(id, table, index);
    await drag(from, { x: from.x + dx, y: from.y + dy });
}

/** Where a row's last text sits on the page: the value of a field. */
const valueOf = (page, id, index) => page.$eval(chartOf(id), (e, index) => {
    const c = e.__chart;
    const v = c.scene({ table: 'nodes', index }).filter((s) => s.type === 'text').pop();
    return c.toClient(v.center);
}, index);

/** Drag from a node's port to a point. */
async function connect(id, table, index, side, to) {
    const from = await port(id, table, index, side);
    await near(from);
    await drag(from, to);
}

/** Double-click a point, type over what is there, and press Enter. */
async function retype(page, point, value) {
    await page.mouse.dblclick(point.x, point.y);
    await settled();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(value);
    // Enter commits a single line; a note that wraps takes Cmd/Ctrl+Enter.
    await page.keyboard.press('ControlOrMeta+Enter');
    await settled();
}

/**
 * Bring the pointer to `point`, then click the UI icon labelled `label` once it shows.
 * @param {import('playwright').Page} page @param {string} id @param {{ x: number, y: number }} point @param {string} label
 */
async function clickIcon(page, id, point, label) {
    await near(point);
    let icon = null;
    for (let k = 0; k < 20 && !icon; k++) {
        icon = (await buttons(id)).find((b) => b.label === label) || null;
        if (!icon) await page.waitForTimeout(50);
    }
    check(`${id}: hovering shows the "${label}" icon`, !!icon, JSON.stringify(await buttons(id)));
    if (!icon) return;
    await page.mouse.move(icon.x, icon.y, { steps: 4 });
    await page.mouse.click(icon.x, icon.y);
    await settled();
    await page.mouse.move(1, 1);
}

/**
 * Right-click `point` and choose the menu row named `label`.
 * @param {import('playwright').Page} page @param {string} id @param {{ x: number, y: number }} point @param {string} label
 */
async function menuPick(page, id, point, label) {
    await page.mouse.click(point.x, point.y, { button: 'right' });
    await settled();
    const rows = await menuRows(id);
    check(`${id}: the menu offers "${label}"`, rows.includes(label), JSON.stringify(rows));
    if (!rows.includes(label)) { await page.keyboard.press('Escape'); return; }
    await page.locator(`#${id} .elicit-ui-menu [role^=menuitem]`, { hasText: label }).first().click();
    await settled();
}

/** A node row's drawn box in the chart's own pixels: its largest shape. */
const sizeOf = (page, id, table, index) => page.$eval(chartOf(id), (e, [table, index]) => {
    const v = e.__chart.scene({ table, index }).filter((s) => s.box && s.type !== 'text' && s.channel !== 'port')
        .sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
    return v.box;
}, [table, index]);

/** The row index of a key, and the parent the nesting table gives it. */
const rowOf = (rows, key) => rows.nodes.findIndex((r) => r.id === key);
const parentOf = (rows, key) => (rows.nesting.find((r) => r.child === key) || {}).parent;

test('Diagrams: a flowchart', async ({ page }) => {
    await openDiagram(page, 'flowchart');
    await tidy(page, 'flowchart', '');
    // -- Drag a step: its links follow, still tidy
    const pack0 = await boxOf(page, 'flowchart', 'steps', 3);
    await drag({ x: pack0.x, y: pack0.y }, { x: pack0.x + 40, y: pack0.y });
    const pack1 = await boxOf(page, 'flowchart', 'steps', 3);
    check('flowchart: a dragged step moves', Math.abs(pack1.x - pack0.x - 40) < 2, JSON.stringify([pack0, pack1]));
    await tidy(page, 'flowchart', ' after a drag');
    // -- Connect from a port, then type in a step
    const n0 = (await data('flowchart')).flows.length;
    await connect('flowchart', 'steps', 6, 'right', await centre('flowchart', 'steps', 5));
    const flows = (await data('flowchart')).flows;
    check('flowchart: dragging from a port to a step adds a flow', flows.length === n0 + 1
        && flows[n0].source === 'ship' && flows[n0].target === 'contact', JSON.stringify(flows.slice(n0)));
    await tidy(page, 'flowchart', ' after a connect');
    await retype(page, await centre('flowchart', 'steps', 6), 'Ship the parcel');
    const ship = (await data('flowchart')).steps[6];
    check('flowchart: typing in a step writes its label', ship.label === 'Ship the parcel', JSON.stringify(ship));
    // -- + at a step's port adds a step linked to it; the menu removes it with its link
    const f0 = await data('flowchart');
    await clickIcon(page, 'flowchart', await port('flowchart', 'steps', 6, 'right'), 'Add a linked node');
    const f1 = await data('flowchart');
    const added = f1.steps[f1.steps.length - 1];
    check('flowchart: + at a port adds a step and a flow to it',
        f1.steps.length === f0.steps.length + 1 && added.kind === 'step'
        && f1.flows.length === f0.flows.length + 1 && f1.flows.some((l) => l.source === 'ship' && l.target === added.id),
        JSON.stringify({ added, flows: f1.flows.slice(f0.flows.length) }));
    await tidy(page, 'flowchart', ' after adding a step');
    await menuPick(page, 'flowchart', await centre('flowchart', 'steps', f1.steps.length - 1), 'Remove step');
    const f2 = await data('flowchart');
    check('flowchart: Remove step takes the step and its flow', f2.steps.length === f0.steps.length
        && !f2.flows.some((l) => l.source === added.id || l.target === added.id), JSON.stringify(f2.flows.slice(f0.flows.length)));
});

test('Diagrams: a data model', async ({ page }) => {
    await openDiagram(page, 'data-model');
    await tidy(page, 'data-model', '');
    // -- Drag a table by its name, then connect two fields
    const orders = await boxOf(page, 'data-model', 'nodes', 4);
    await drag({ x: orders.x, y: orders.top + 10 }, { x: orders.x + 30, y: orders.top + 30 });
    await tidy(page, 'data-model', ' after a drag');
    const n0 = (await data('data-model')).links.length;
    await connect('data-model', 'nodes', 2, 'right', await centre('data-model', 'nodes', 13));
    const links = (await data('data-model')).links;
    check('data model: dragging from a field\'s side to another field adds a relationship',
        links.length === n0 + 1 && links[n0].source === 'users.email' && links[n0].target === 'products.sku',
        JSON.stringify(links.slice(n0)));
    await tidy(page, 'data-model', ' after a connect');
    // -- + under a table adds a field as its last row; the table grows by one row
    const d0 = await data('data-model');
    const users0 = await sizeOf(page, 'data-model', 'nodes', 0);
    const foot = await boxOf(page, 'data-model', 'nodes', 0);
    await clickIcon(page, 'data-model', { x: foot.x, y: foot.bottom - 6 }, 'Add a field');
    const d1 = await data('data-model');
    const field = d1.nodes[d1.nodes.length - 1];
    const users1 = await sizeOf(page, 'data-model', 'nodes', 0);
    const row = await sizeOf(page, 'data-model', 'nodes', d1.nodes.length - 1);
    check('data model: + adds a field row in that table', d1.nodes.length === d0.nodes.length + 1
        && field.kind === 'field' && parentOf(d1, field.id) === 'users', JSON.stringify({ field, parent: parentOf(d1, field.id) }));
    check('data model: the table grows by one row, and the field is its last row',
        Math.abs(users1.height - users0.height - 22) < 1 && Math.abs(row.y + row.height - (users1.y + users1.height)) < 1
        && Math.abs(row.x - users1.x) < 1 && Math.abs(row.width - users1.width) < 1,
        JSON.stringify({ users0, users1, row }));
    await tidy(page, 'data-model', ' after adding a field');
    // One undo takes the field and its nesting row back; redo puts them again.
    await page.$eval(chartOf('data-model'), (e) => e.__chart.undo());
    check('data model: one undo takes the new field back exactly', JSON.stringify(await data('data-model')) === JSON.stringify(d0));
    await page.$eval(chartOf('data-model'), (e) => e.__chart.redo());
    await settled();
    // -- Remove it from the menu: the table takes its old height
    await menuPick(page, 'data-model', await centre('data-model', 'nodes', d1.nodes.length - 1), 'Remove field');
    const d2 = await data('data-model');
    const users2 = await sizeOf(page, 'data-model', 'nodes', 0);
    check('data model: Remove field takes the row out, and the table its height', d2.nodes.length === d0.nodes.length
        && !d2.nesting.some((r) => r.child === field.id) && Math.abs(users2.height - users0.height) < 1,
        JSON.stringify({ users0, users2 }));
    await tidy(page, 'data-model', ' after removing a field');
    // -- The bin beside a table removes it, its fields and their relationships
    const products = await boxOf(page, 'data-model', 'nodes', rowOf(d2, 'products'));
    await clickIcon(page, 'data-model', { x: products.x, y: products.top + 10 }, 'Remove table');
    const d3 = await data('data-model');
    check('data model: the bin removes a table with its fields and relationships',
        rowOf(d3, 'products') < 0 && !d3.nodes.some((r) => r.id.startsWith('products.'))
        && !d3.links.some((l) => l.source.startsWith('products.') || l.target.startsWith('products.')),
        JSON.stringify({ nodes: d3.nodes.map((r) => r.id), links: d3.links }));
    await tidy(page, 'data-model', ' after removing a table');
    await page.$eval(chartOf('data-model'), (e) => e.__chart.undo());
    check('data model: one undo brings the table back with its fields and relationships',
        JSON.stringify(await data('data-model')) === JSON.stringify(d2));
});

test('Diagrams: an architecture diagram', async ({ page }) => {
    await openDiagram(page, 'architecture');
    await tidy(page, 'architecture', '');
    // -- Drag a group by its name: its services come with it
    const group0 = await boxOf(page, 'architecture', 'nodes', 7);
    const kafka0 = await boxOf(page, 'architecture', 'nodes', 10);
    await drag({ x: group0.left + 30, y: group0.top + 10 }, { x: group0.left + 30, y: group0.top + 30 });
    const group1 = await boxOf(page, 'architecture', 'nodes', 7);
    const kafka1 = await boxOf(page, 'architecture', 'nodes', 10);
    check('architecture: a dragged group carries its services',
        Math.abs(group1.top - group0.top - 20) < 2 && Math.abs(kafka1.top - kafka0.top - 20) < 2,
        JSON.stringify({ group: group1.top - group0.top, kafka: kafka1.top - kafka0.top }));
    await tidy(page, 'architecture', ' after a drag');
    // -- Drag a service into another group
    const backend = await boxOf(page, 'architecture', 'nodes', 3);
    await drag({ x: kafka1.x, y: kafka1.y }, { x: backend.x, y: backend.bottom - 10 });
    const nest = (await data('architecture')).nesting.find((r) => r.child === 'kafka');
    check('architecture: a service dropped in another group moves into it', nest && nest.parent === 'backend', JSON.stringify(nest));
    await tidy(page, 'architecture', ' after a move between groups');
    // -- + under a group adds a service at its foot; the menu removes it
    const a0 = await data('architecture');
    const clients = rowOf(a0, 'clients');
    const g0 = await sizeOf(page, 'architecture', 'nodes', clients);
    const gb = await boxOf(page, 'architecture', 'nodes', clients);
    await clickIcon(page, 'architecture', { x: gb.x, y: gb.bottom - 6 }, 'Add a service');
    const a1 = await data('architecture');
    const service = a1.nodes[a1.nodes.length - 1];
    const g1 = await sizeOf(page, 'architecture', 'nodes', clients);
    const card = await sizeOf(page, 'architecture', 'nodes', a1.nodes.length - 1);
    check('architecture: + adds a service in that group, at its foot', a1.nodes.length === a0.nodes.length + 1
        && parentOf(a1, service.id) === 'clients' && g1.height > g0.height && card.y + card.height <= g1.y + g1.height
        && card.y > g0.y + g0.height - 30, JSON.stringify({ service, g0, g1, card }));
    await tidy(page, 'architecture', ' after adding a service');
    await menuPick(page, 'architecture', await centre('architecture', 'nodes', a1.nodes.length - 1), 'Remove service');
    const a2 = await data('architecture');
    const g2 = await sizeOf(page, 'architecture', 'nodes', clients);
    check('architecture: Remove service takes it out, and the group its height',
        a2.nodes.length === a0.nodes.length && Math.abs(g2.height - g0.height) < 1, JSON.stringify({ g0, g2 }));
    // -- The bin beside a group removes it with its services and their calls, as one undo step
    const inside = a2.nesting.filter((r) => r.parent === 'backend').map((r) => r.child);
    const backendBox = await boxOf(page, 'architecture', 'nodes', rowOf(a2, 'backend'));
    await clickIcon(page, 'architecture', { x: backendBox.left + 30, y: backendBox.top + 10 }, 'Remove group');
    const a3 = await data('architecture');
    check('architecture: the bin removes a group with its services and their calls',
        rowOf(a3, 'backend') < 0 && inside.length > 0 && inside.every((k) => rowOf(a3, k) < 0)
        && !a3.links.some((l) => [...inside, 'backend'].includes(l.source) || [...inside, 'backend'].includes(l.target)),
        JSON.stringify({ inside, nodes: a3.nodes.map((r) => r.id), links: a3.links }));
    await page.$eval(chartOf('architecture'), (e) => e.__chart.undo());
    check('architecture: one undo brings the group back with its services', JSON.stringify(await data('architecture')) === JSON.stringify(a2));
});

test('Diagrams: a node editor', async ({ page }) => {
    await openDiagram(page, 'node-editor');
    await tidy(page, 'node-editor', '');
    // -- Unplug a wire, then plug it back in from the output's socket
    const end = await at('node-editor', { table: 'wires', index: 3, channel: 'target' });
    await near(end);
    await drag(end, { x: end.x + 20, y: end.y + 120 });
    check('node editor: a wire dropped on nothing is removed', (await data('node-editor')).wires.length === 3);
    await connect('node-editor', 'nodes', 9, 'right', await centre('node-editor', 'nodes', 12));
    const wires = (await data('node-editor')).wires;
    check('node editor: dragging from an output to an input adds a wire',
        wires.length === 4 && wires[3].source === 'mean.out' && wires[3].target === 'plot.rule', JSON.stringify(wires));
    // -- An input takes one wire
    await connect('node-editor', 'nodes', 2, 'right', await centre('node-editor', 'nodes', 12));
    const kept = (await data('node-editor')).wires;
    check('node editor: an input that has a wire takes no second one', kept.length === 4, JSON.stringify(kept));
    // -- Type a value, then drag a node
    await retype(page, await valueOf(page, 'node-editor', 1), 'eu.csv');
    check('node editor: typing in a field writes its value', (await data('node-editor')).nodes[1].value === 'eu.csv');
    const mean = await boxOf(page, 'node-editor', 'nodes', 7);
    await drag({ x: mean.x, y: mean.top + 10 }, { x: mean.x + 10, y: mean.top + 20 });
    await tidy(page, 'node-editor', ' after a drag');
    // -- + under a node adds an input above its other rows; the menu removes it
    const e0 = await data('node-editor');
    const csv = await boxOf(page, 'node-editor', 'nodes', 0);
    const c0 = await sizeOf(page, 'node-editor', 'nodes', 0);
    await clickIcon(page, 'node-editor', { x: csv.x, y: csv.bottom - 6 }, 'Add an input');
    const e1 = await data('node-editor');
    const input = e1.nodes[e1.nodes.length - 1];
    const c1 = await sizeOf(page, 'node-editor', 'nodes', 0);
    const first = await sizeOf(page, 'node-editor', 'nodes', e1.nodes.length - 1);
    const file = await sizeOf(page, 'node-editor', 'nodes', 1);
    check('node editor: + adds an input row in that node, above its other rows', e1.nodes.length === e0.nodes.length + 1
        && input.kind === 'in' && parentOf(e1, input.id) === 'csv' && Math.abs(c1.height - c0.height - 26) < 1 && first.y < file.y,
        JSON.stringify({ input, c0, c1, first, file }));
    await tidy(page, 'node-editor', ' after adding an input');
    await menuPick(page, 'node-editor', await centre('node-editor', 'nodes', e1.nodes.length - 1), 'Remove input');
    const e2 = await data('node-editor');
    check('node editor: Remove input takes the row out, and the node its height', e2.nodes.length === e0.nodes.length
        && Math.abs((await sizeOf(page, 'node-editor', 'nodes', 0)).height - c0.height) < 1);
    // -- The palette: a Filter node comes with its three rows
    const plane = await page.locator('#node-editor .chart > div > svg').boundingBox();
    await menuPick(page, 'node-editor', { x: plane.x + plane.width * 0.3, y: plane.y + plane.height - 40 }, 'Filter');
    const e3 = await data('node-editor');
    const node = e3.nodes[e2.nodes.length];
    const rows = e3.nesting.filter((r) => r.parent === node.id).map((r) => e3.nodes[rowOf(e3, r.child)].name);
    check('node editor: Filter from the menu adds a node with its rows', e3.nodes.length === e2.nodes.length + 4
        && node.name === 'Filter' && JSON.stringify(rows) === '["table","where","rows"]', JSON.stringify({ node, rows }));
});

test('Diagrams: a statechart', async ({ page }) => {
    await openDiagram(page, 'statechart');
    await tidy(page, 'statechart', '');
    // -- Drag a state, then connect two
    await dragBy('statechart', 'nodes', 1, 0, 16);
    await tidy(page, 'statechart', ' after a drag');
    const n0 = (await data('statechart')).transitions.length;
    await connect('statechart', 'nodes', 5, 'right', await centre('statechart', 'nodes', 6));
    const ts = (await data('statechart')).transitions;
    check('statechart: dragging from a port to a state adds a transition',
        ts.length === n0 + 1 && ts[n0].source === 'paused' && ts[n0].target === 'buffering', JSON.stringify(ts.slice(n0)));
    await tidy(page, 'statechart', ' after a connect');
    // -- + under the composite adds a state inside it; the menu removes it
    const s0 = await data('statechart');
    const active = rowOf(s0, 'active');
    const box = await boxOf(page, 'statechart', 'nodes', active);
    await clickIcon(page, 'statechart', { x: box.x, y: box.bottom - 8 }, 'Add a state inside');
    const s1 = await data('statechart');
    const state = s1.nodes[s1.nodes.length - 1];
    check('statechart: + adds a state inside the composite', s1.nodes.length === s0.nodes.length + 1
        && state.kind === 'state' && parentOf(s1, state.id) === 'active', JSON.stringify({ state, parent: parentOf(s1, state.id) }));
    await tidy(page, 'statechart', ' after adding a state');
    await menuPick(page, 'statechart', await centre('statechart', 'nodes', s1.nodes.length - 1), 'Remove state');
    const s2 = await data('statechart');
    check('statechart: Remove state takes it out', s2.nodes.length === s0.nodes.length && !s2.nesting.some((r) => r.child === state.id));
});

test('Diagrams: swimlanes', async ({ page }) => {
    await openDiagram(page, 'swimlanes');
    await tidy(page, 'swimlanes', '');
    // -- Hand a step to another lane
    const fix = await boxOf(page, 'swimlanes', 'nodes', 8);
    const support = await boxOf(page, 'swimlanes', 'nodes', 4);
    await drag({ x: fix.x, y: fix.y }, { x: fix.x, y: support.y });
    const nest = (await data('swimlanes')).nesting.find((r) => r.child === 'fix');
    check('swimlanes: a step dropped in another lane moves into it', nest && nest.parent === 'support', JSON.stringify(nest));
    await tidy(page, 'swimlanes', ' after a move between lanes');
    // -- + beside a lane adds a step in it; the menu removes it
    const l0 = await data('swimlanes');
    const lane = await boxOf(page, 'swimlanes', 'nodes', rowOf(l0, 'customer'));
    await clickIcon(page, 'swimlanes', { x: lane.left + 30, y: lane.y }, 'Add a step');
    const l1 = await data('swimlanes');
    const step = l1.nodes[l1.nodes.length - 1];
    check('swimlanes: + adds a step in that lane', l1.nodes.length === l0.nodes.length + 1
        && step.kind === 'step' && parentOf(l1, step.id) === 'customer', JSON.stringify({ step, parent: parentOf(l1, step.id) }));
    await tidy(page, 'swimlanes', ' after adding a step');
    await menuPick(page, 'swimlanes', await centre('swimlanes', 'nodes', l1.nodes.length - 1), 'Remove step');
    const l2 = await data('swimlanes');
    check('swimlanes: Remove step takes it out', l2.nodes.length === l0.nodes.length && !l2.nesting.some((r) => r.child === step.id));
    // -- An empty lane is crossed, not gone round
    // Support's steps go to Engineering, so each flow joins Customer and Engineering.
    const eng = await boxOf(page, 'swimlanes', 'nodes', rowOf(l2, 'eng'));
    for (const key of ['triage', 'fix', 'tell']) {
        const from = await centre('swimlanes', 'nodes', rowOf(l2, key));
        await drag(from, { x: from.x, y: eng.y });
    }
    const l3 = await data('swimlanes');
    check('swimlanes: the Support lane is empty', !l3.nesting.some((r) => r.parent === 'support'), JSON.stringify(l3.nesting));
    const crossed = await tidy(page, 'swimlanes', ' across an empty lane');
    check('swimlanes: a flow across an empty lane stays in the plot', crossed.outside.length === 0, JSON.stringify(crossed.outside));
});

test('Diagrams: swimlanes on a band scale', async ({ page }) => {
    const id = 'swimlanes-band';
    await openDiagram(page, id);
    const d0 = await tidy(page, id, '');
    check(`${id}: every flow stays in the plot`, d0.outside.length === 0, JSON.stringify(d0.outside));
    // -- Hand a step to another lane: the lane column takes the band it is dropped on
    const fix = await centre(id, 'nodes', 2);
    const triage = await centre(id, 'nodes', 1);
    await drag(fix, { x: triage.x + 20, y: triage.y + 6 });
    const b1 = (await data(id)).nodes;
    check(`${id}: a step dropped on another lane takes that lane`, b1[2].lane === 'Support', JSON.stringify(b1[2]));
    const settledY = await centre(id, 'nodes', 2);
    check(`${id}: it sits on the lane's line`, Math.abs(settledY.y - triage.y) < 1.5, JSON.stringify([settledY, triage]));
    check(`${id}: steps in one lane keep apart`, Math.abs(b1[2].x - b1[1].x) >= 20 - 1e-6 && Math.abs(b1[2].x - b1[3].x) >= 20 - 1e-6,
        JSON.stringify(b1.map((r) => [r.id, r.lane, r.x])));
    const d1 = await tidy(page, id, ' after a move between lanes');
    check(`${id}: every flow stays in the plot after the move`, d1.outside.length === 0, JSON.stringify(d1.outside));
    // -- The menu adds a step in the lane under the pointer, and removes it
    const report = await boxOf(page, id, 'nodes', 0);
    await menuPick(page, id, { x: report.right + 60, y: report.y }, 'Add a step here');
    const b2 = (await data(id)).nodes;
    const made = b2[b2.length - 1];
    check(`${id}: Add a step here makes a step in that lane`, b2.length === b1.length + 1 && made.lane === 'Customer' && made.label === 'New step',
        JSON.stringify(made));
    await menuPick(page, id, await centre(id, 'nodes', b2.length - 1), 'Remove step');
    check(`${id}: Remove step takes it out`, (await data(id)).nodes.length === b1.length);
    // -- Connect from a port
    const n0 = (await data(id)).flows.length;
    await connect(id, 'nodes', 0, 'right', await centre(id, 'nodes', 4));
    const flows = (await data(id)).flows;
    check(`${id}: dragging from a port to a step adds a flow`, flows.length === n0 + 1
        && flows[n0].source === 'report' && flows[n0].target === 'confirm', JSON.stringify(flows.slice(n0)));
    await tidy(page, id, ' after a connect');
});
