// @ts-check
// causalMap.js: factors joined by links that say how one drives another.
// Plain-chart twin: a network of factors drawn as boxes, and a directed links
// table whose `sign` is '+' (more cause, more effect) or '-' (more cause, less
// effect). A link is a curved arrow in its sign's colour, with the sign in a disc
// by its head. `layout.network.force` places a factor that has no position, so
// feedback loops draw as loops. Its UI preset is `causalMap.ui(chart)`.

import { move, create, remove, editText, network, set } from '../edit/index.js';
import { sticker, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { custom } from '../guides/custom.js';
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';

const SIGNS = ['+', '-'];
const drag = move({ channels: ['x', 'y'], mode: 'relative' });

/** How far apart two linked factors sit, centre to centre, in px. */
const LENGTH = 190;
/** The sign's disc: its radius, and how far its centre sits back from the arrow's base, in px. */
const DISC = 7;
const BACK = 15;

/**
 * The point `back` px from the end of a polyline, and the line's direction there.
 * @param {[number, number][]} pts
 * @param {number} back
 */
function nearEnd(pts, back) {
    let left = back;
    for (let i = pts.length - 1; i > 0; i--) {
        const [x2, y2] = pts[i], [x1, y1] = pts[i - 1];
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (!len) continue;
        const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
        if (len >= left) return { x: x2 - ux * left, y: y2 - uy * left, ux, uy };
        left -= len;
    }
    return null;
}

/**
 * Each link's sign in a disc just behind its arrowhead, in the link's colour.
 * Read from the drawn link, so it follows a drag and a rewire.
 * @param {string} backdrop the disc's fill
 */
function signs(backdrop) {
    return custom((/** @type {any} */ ctx) => {
        const drawn = (ctx.featureNodes && ctx.featureNodes.link) || [];
        /** @type {any[]} */
        const out = [];
        for (const n of drawn) {
            // The visible line of each row (the hit path carries no routeForm).
            if (!n.routeForm || !Array.isArray(n.linkRoute) || !n.data) continue;
            const at = nearEnd(n.linkRoute, BACK);
            if (!at) continue;
            const ink = n.stroke;
            const arm = DISC * 0.55;
            out.push({ type: 'circle', cx: at.x, cy: at.y, r: DISC, fill: backdrop, stroke: ink, strokeWidth: 1.25 });
            out.push({ type: 'line', x1: at.x - arm, y1: at.y, x2: at.x + arm, y2: at.y, stroke: ink, strokeWidth: 1.75, strokeLinecap: 'round' });
            if (n.data.sign !== '-') {
                out.push({ type: 'line', x1: at.x, y1: at.y - arm, x2: at.x, y2: at.y + arm, stroke: ink, strokeWidth: 1.75, strokeLinecap: 'round' });
            }
        }
        return out;
    });
}

/** @type {(opts?: import('../types').CausalMapOptions) => import('../types').ElicitSpec} */
const build = defineWidget('causalMap', (opts, look) => {
    const {
        question = '',
        factors = [],
        links = [],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;
    // + in the accent, - in the theme's danger red: both read on light and dark.
    const { ui: chrome, background } = resolveTheme(opts.theme);
    const colours = [t.accent, chrome.danger];

    const given = factors.map((f) => (typeof f === 'string' ? { label: f } : f));
    const ids = uniqueIds(given.map((f, i) => (f.id != null ? String(f.id) : slug(String(f.label ?? '')) || `factor-${i + 1}`)));
    const rows = given.map((f, i) => ({
        id: ids[i],
        label: String(f.label ?? ''),
        x: f.x ?? null,
        y: f.y ?? null,
    }));
    const arrows = links.map((l) => ({
        source: String(l.source),
        target: String(l.target),
        sign: l.sign === '-' ? '-' : '+',
        label: l.label ?? '',
    }));

    const margins = boardMargins();
    // Room for the factors to spread: more factors, a taller plot.
    const H = height ?? Math.max(360, Math.min(900, 160 + rows.length * 40)) + margins.top + margins.bottom;

    return {
        width,
        height: H,
        margins,
        theme: look.theme,
        axes: false,
        onChange,
        schema: {
            structure: 'network',
            tables: {
                factors: {
                    role: 'nodes',
                    fields: {
                        id: { type: 'categorical', key: true, open: true },
                        label: { type: 'categorical', open: true },
                        x: { type: 'quantitative', domain: [0, 100] },
                        y: { type: 'quantitative', domain: [0, 100] },
                    },
                },
                links: {
                    role: 'links',
                    directed: true,
                    fields: {
                        source: { type: 'source' },
                        target: { type: 'target' },
                        sign: { type: 'categorical', domain: SIGNS },
                        label: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { factors: rows, links: arrows },
        // A factor with no x and y is placed by its links; one you move stays.
        layout: [layout.network.force({ table: 'links', length: LENGTH, gap: 28 })],
        guides: [
            ...(question ? [prompt(question, { y: -18 })] : []),
            signs(background || t.surface),
        ],
        marks: [
            // A link: an arc, so a pair of opposite links bow apart, in its sign's colour.
            link({
                id: 'link',
                table: 'links',
                curve: 'arc',
                curvature: 0.12,
                strokeWidth: 1.75,
                fontSize: 11,
                fill: t.label,
                labelBackground: t.soft,
                labelRadius: 6,
                labelPadding: 4,
                labelOpacity: 1,
                channels: {
                    stroke: { field: 'sign', scale: { range: colours }, edit: set({ name: 'sign' }) },
                    text: { field: 'label' },
                },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // A factor: a box you type in.
            sticker({
                id: 'factor',
                fill: t.surface,
                stroke: t.grip,
                fontSize: 12,
                padding: 10,
                cornerRadius: 8,
                minWidth: 100,
                maxWidth: 150,
                edits: [
                    editText(),
                    create({ name: 'addFactor', gesture: 'commit', defaults: { label: 'New factor' } }),
                    remove({ name: 'removeFactor', gesture: 'commit' }),
                ],
                channels: {
                    x: { field: 'x', edit: drag },
                    y: { field: 'y' },
                    text: { field: 'label' },
                    ports: { value: true, edit: network.connect({ name: 'link', table: 'links', defaults: { sign: '+', label: '' } }) },
                },
            }),
        ],
    };
});

/**
 * The causal map's controls: + at a factor's side adds a linked factor, icons on
 * a link flip its sign, reverse it or remove it, and a right-click menu adds a
 * factor and sets a link's sign.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function causalMapUi(chart) {
    const signOf = (/** @type {import('../types').SceneView} */ v) => {
        const data = /** @type {any} */ (chart.getData());
        const row = v.index != null && data && data.links ? data.links[v.index] : v.datum;
        return row ? row.sign : undefined;
    };
    const setSign = (/** @type {string} */ sign) => (/** @type {import('../types').SceneView} */ v) => {
        if (v.index != null) chart.control('sign', v.index).set(sign);
    };
    return [
        // The link's own icons come from `ui.actions` below, beside the sign's.
        ui.network({ edits: { connect: 'link', create: 'addFactor', remove: 'removeFactor' }, links: false, menu: false }),
        ui.actions({
            on: { mark: 'link' },
            items: [
                { icon: 'minus', label: 'Make it −', show: (v) => signOf(v) !== '-', onClick: setSign('-') },
                { icon: 'plus', label: 'Make it +', show: (v) => signOf(v) === '-', onClick: setSign('+') },
                { edit: 'reverse', icon: 'swap', label: 'Reverse link' },
                { edit: 'unlink', icon: 'trash', label: 'Remove link', tone: 'danger' },
            ],
        }),
        ui.contextMenu({
            items: [
                { edit: 'addFactor', label: 'Add a factor' },
                { channel: 'stroke', mark: 'link', label: 'Sign', values: SIGNS },
                { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                { edit: 'unlink', label: 'Remove link' },
                { edit: 'removeFactor', label: 'Remove factor' },
            ],
        }),
    ];
}

export const causalMap = Object.assign(build, { ui: causalMapUi });
