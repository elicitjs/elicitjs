// The link mark's markers and labels, through `link.build`: each end draws the
// marker its option or column names, at the shape's own end along its tangent,
// sized by `arrowSize`; labels are placed clear of nodes, markers and each other.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { normalizeSchema } from '../src/core/schema.js';
import { markerShape, placeMarker, LINK_MARKER_NAMES } from '../src/plot/linkMarkers.js';
import { captureWarnings } from './helpers.js';

const schema = normalizeSchema({
    structure: 'network',
    tables: {
        nodes: {
            id: { type: 'categorical', key: true },
            x: { type: 'quantitative', domain: [0, 600] },
            y: { type: 'quantitative', domain: [0, 300] },
        },
        links: {
            role: 'links',
            directed: true,
            fields: {
                source: { type: 'source' },
                target: { type: 'target' },
                end: { type: 'categorical', domain: LINK_MARKER_NAMES },
                size: { type: 'quantitative', domain: [0, 20] },
                note: { type: 'categorical', open: true },
            },
        },
    },
});
const identity = { encode: (v, fallback) => (typeof v === 'number' ? v : fallback) };
const scales = { x: identity, y: identity };
// An 80×40 box about each node, as a rect drawing the nodes would declare.
const nodeBox = (row) => ({ cx: row.x, cy: row.y, hw: row.hw ?? 40, hh: row.hh ?? 20 });

const NODES = [{ id: 'a', x: 100, y: 150 }, { id: 'b', x: 300, y: 150 }];
const build = (opts, links = [{ source: 'a', target: 'b' }], nodes = NODES) =>
    plot.link({ strokeWidth: 2, ...opts }).build(links, scales, 600, 300,
        { tables: { nodes, links }, schema, table: 'links', nodeBox });

// The drawn line, and the marker parts after it, for one row.
const rowOf = (out, index = 0) => {
    const paths = out.filter((n) => n.index === index && n.type === 'path' && !n.hit);
    return { body: paths[0], markers: paths.slice(1) };
};
const close = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 1e-6);

describe('link markers', () => {
    it('draws every marker by name at the target, its tip on the outline, the line stopping at its inset', () => {
        for (const name of LINK_MARKER_NAMES) {
            const out = build({ arrow: 'target', targetArrow: name, arrowSize: 10 });
            const { body, markers } = rowOf(out);
            const shape = markerShape(name, 10, 2);
            // b's left side is at x 260; the link runs along +x into it.
            const want = placeMarker(shape, { x: 260, y: 150 }, { x: 1, y: 0 });
            expect(markers.length, name).toBe(want.parts.length);
            markers.forEach((m, k) => {
                expect(m.points.length, name).toBe(want.parts[k].points.length);
                m.points.forEach((p, j) => expect(close(p, want.parts[k].points[j]), name).toBe(true));
            });
            const last = body.points[body.points.length - 1];
            expect(last[0], name).toBeCloseTo(260 - shape.inset, 6);
        }
    });

    it('a source marker points into the source node', () => {
        const { markers } = rowOf(build({ arrow: 'source', sourceArrow: 'bar' }));
        const want = placeMarker(markerShape('bar', 8, 2), { x: 140, y: 150 }, { x: -1, y: 0 });
        expect(markers.length).toBe(want.parts.length);
        markers.forEach((m, k) => m.points.forEach((p, j) => expect(close(p, want.parts[k].points[j])).toBe(true)));
    });

    it('reads the marker and its size per row from columns', () => {
        const nodes = [...NODES, { id: 'c', x: 100, y: 250 }, { id: 'd', x: 300, y: 250 }];
        const links = [
            { source: 'a', target: 'b', end: 'many', size: 6 },
            { source: 'c', target: 'd', end: 'onlyOne', size: 12 },
        ];
        const out = build({
            arrow: 'target',
            channels: { targetArrow: { field: 'end' }, arrowSize: { field: 'size' } },
        }, links, nodes);
        expect(rowOf(out, 0).markers.length).toBe(markerShape('many', 6, 2).parts.length);
        const two = rowOf(out, 1).markers;
        const want = placeMarker(markerShape('onlyOne', 12, 2), { x: 260, y: 250 }, { x: 1, y: 0 });
        two.forEach((m, k) => m.points.forEach((p, j) => expect(close(p, want.parts[k].points[j])).toBe(true)));
    });

    it('defaults to an 8px triangle', () => {
        const { markers } = rowOf(build({ arrow: 'target' }));
        const want = placeMarker(markerShape('triangle', 8, 2), { x: 260, y: 150 }, { x: 1, y: 0 });
        expect(markers.length).toBe(1);
        markers[0].points.forEach((p, j) => expect(close(p, want.parts[0].points[j])).toBe(true));
    });

    it('an unknown name warns and draws the triangle', () => {
        let out;
        const lines = captureWarnings(() => { out = build({ arrow: 'target', targetArrow: 'arrowhead' }); });
        expect(lines.some((l) => /invalid-value/.test(l) && /arrowhead/.test(l))).toBe(true);
        const { markers } = rowOf(out);
        const want = placeMarker(markerShape('triangle', 8, 2), { x: 260, y: 150 }, { x: 1, y: 0 });
        markers[0].points.forEach((p, j) => expect(close(p, want.parts[0].points[j])).toBe(true));
    });

    it('warns when a marker is named for an end no row draws', () => {
        const lines = captureWarnings(() => build({ arrow: 'none', targetArrow: 'many' }));
        expect(lines.some((l) => /ignored-option/.test(l) && /targetArrow/.test(l))).toBe(true);
    });

    it('stays quiet when `arrow` is read per row, as another row may carry the marker', () => {
        const lines = captureWarnings(() => build({ channels: { arrow: { fn: () => 'target' }, sourceArrow: { fn: () => 'diamond' } } }));
        expect(lines.some((l) => /ignored-option/.test(l))).toBe(false);
    });

    it('an arrowSize that is not a positive number warns and draws 8px', () => {
        let out;
        const lines = captureWarnings(() => { out = build({ arrow: 'target', arrowSize: -3 }); });
        expect(lines.some((l) => /invalid-value/.test(l) && /arrowSize/.test(l))).toBe(true);
        const want = placeMarker(markerShape('triangle', 8, 2), { x: 260, y: 150 }, { x: 1, y: 0 });
        rowOf(out).markers[0].points.forEach((p, j) => expect(close(p, want.parts[0].points[j])).toBe(true));
    });

    it('on a curve, the marker lies along the shape\'s own end', () => {
        const nodes = [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 300, y: 220 }];
        const { body, markers } = rowOf(build({ arrow: 'target', curve: 'arc', curvature: 0.3 }, undefined, nodes));
        const pts = body.hit || body.points;
        // The tip is the triangle's first point; the line's last point lies behind it on its axis.
        const tip = markers[0].points[0];
        const base = [(markers[0].points[1][0] + markers[0].points[2][0]) / 2, (markers[0].points[1][1] + markers[0].points[2][1]) / 2];
        const axis = [tip[0] - base[0], tip[1] - base[1]];
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        const along = [last[0] - prev[0], last[1] - prev[1]];
        const cos = (axis[0] * along[0] + axis[1] * along[1]) / Math.hypot(...axis) / Math.hypot(...along);
        expect(cos).toBeGreaterThan(0.99);
    });
});

describe('link labels', () => {
    const labelsOf = (out) => out.filter((n) => n.type === 'text');
    const platesOf = (out) => out.filter((n) => n.type === 'rect' && n.fill && !n.hit);
    const overlap = (p, q) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;

    it('has a plate by default, centred on the placed label, and none with labelBackground: false', () => {
        const links = [{ source: 'a', target: 'b', note: 'ships' }];
        const out = build({ channels: { text: { field: 'note' } } }, links);
        const [plate] = platesOf(out);
        const [text] = labelsOf(out);
        expect(plate).toBeTruthy();
        expect(text.linkLabel).toBeTruthy();
        expect(plate.x + plate.width / 2).toBeCloseTo(text.linkLabel.x, 6);
        expect(plate.y + plate.height / 2).toBeCloseTo(text.linkLabel.y, 6);
        expect(text.editBox.x + text.editBox.width / 2).toBeCloseTo(text.linkLabel.x, 6);
        const bare = build({ labelBackground: false, channels: { text: { field: 'note' } } }, links);
        expect(platesOf(bare).length).toBe(0);
        expect(labelsOf(bare).length).toBe(1);
    });

    it('keeps a label off a node its link passes over, and off its markers', () => {
        // A small node sits on the line's middle.
        const nodes = [NODES[0], { id: 'b', x: 500, y: 150 }, { id: 'm', x: 300, y: 150, hw: 10, hh: 10 }];
        const links = [{ source: 'a', target: 'b', note: 'a long label' }];
        const out = build({ arrow: 'both', channels: { text: { field: 'note' } } }, links, nodes);
        const [plate] = platesOf(out);
        const [text] = labelsOf(out);
        expect(text.linkLabel.y).toBeCloseTo(150, 6);
        expect(overlap(plate, { x: 290, y: 140, width: 20, height: 20 })).toBe(false);
        const { markers } = rowOf(out);
        for (const m of markers) {
            for (const [x, y] of m.points) {
                expect(x > plate.x && x < plate.x + plate.width && y > plate.y && y < plate.y + plate.height).toBe(false);
            }
        }
    });

    it('two labels on parallel links stay apart', () => {
        const nodes = [
            { id: 'a', x: 100, y: 150 }, { id: 'b', x: 400, y: 150 },
            { id: 'c', x: 100, y: 158, hw: 2, hh: 2 }, { id: 'd', x: 400, y: 158, hw: 2, hh: 2 },
        ];
        const links = [{ source: 'a', target: 'b', note: 'first' }, { source: 'c', target: 'd', note: 'second' }];
        const out = build({ channels: { text: { field: 'note' } } }, links, nodes);
        const [p, q] = platesOf(out);
        expect(overlap(p, q)).toBe(false);
    });

    it('a label with no room still draws, at the link\'s middle', () => {
        const nodes = [{ id: 'a', x: 100, y: 150 }, { id: 'b', x: 190, y: 150 }];
        const links = [{ source: 'a', target: 'b', note: 'far too long a label for this link' }];
        const out = build({ arrow: 'none', channels: { text: { field: 'note' } } }, links, nodes);
        const [text] = labelsOf(out);
        expect(text.linkLabel.x).toBeCloseTo(145, 6);
        expect(text.linkLabel.y).toBeCloseTo(150, 6);
    });
});
