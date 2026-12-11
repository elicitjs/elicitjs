// @ts-check
// conceptMap.js: concepts joined by links that say how they relate.
// Plain-chart twin: a network of concepts drawn as rounded boxes, and a
// directed links table drawn as straight arrows, each carrying its linking
// phrase ("plants —need→ sunlight"). `layout.network.force` places a concept
// that has no position. Its UI preset is `conceptMap.ui(chart)`.

import { move, create, remove, editText, network } from '../edit/index.js';
import { sticker, link } from '../plot/index.js';
import * as layout from '../layout/index.js';
import * as ui from '../ui/index.js';
import { measureText } from '../core/measure.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';

/** A concept box's least width, and the room an arrow and a phrase's plate take on a link, in px. */
const BOX = 96;
const ENDS = 48;

/** @type {(opts?: import('../types').ConceptMapOptions) => import('../types').ElicitSpec} */
const build = defineWidget('conceptMap', (opts, look) => {
    const {
        question = '',
        concepts = [],
        links = [],
        onChange,
        width = 600,
        height,
    } = opts;
    const { t } = look;

    const given = concepts.map((c) => (typeof c === 'string' ? { label: c } : c));
    const ids = uniqueIds(given.map((c, i) => (c.id != null ? String(c.id) : slug(String(c.label ?? '')) || `concept-${i + 1}`)));
    const rows = given.map((c, i) => ({
        id: ids[i],
        label: String(c.label ?? ''),
        x: c.x ?? null,
        y: c.y ?? null,
    }));
    const relations = links.map((l) => ({ source: String(l.source), target: String(l.target), label: l.label ?? '' }));

    // Linked concepts sit far enough apart for the longest phrase to fit between
    // them, and close enough that a ring of every concept fits across the plot.
    const margins = boardMargins();
    const inner = width - margins.left - margins.right;
    const n = Math.max(1, rows.length);
    const phrase = Math.max(0, ...relations.map((l) => measureText(l.label, { fontSize: 11 })));
    const wanted = Math.max(160, Math.min(220, BOX + ENDS + phrase));
    const length = Math.max(130, Math.min(wanted, ((inner - BOX) * Math.PI) / n));
    // The plot is as tall as that ring.
    const H = height ?? Math.max(300, Math.min(1000, 40 + (n * length) / Math.PI)) + margins.top + margins.bottom;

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
                concepts: {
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
                        label: { type: 'categorical', open: true },
                    },
                },
            },
        },
        data: { concepts: rows, links: relations },
        // A concept with no x and y is placed by its links; one you move stays.
        layout: [layout.network.force({ table: 'links', length, gap: 24 })],
        guides: question ? [prompt(question, { y: -18 })] : [],
        marks: [
            // A link: a straight arrow with its linking phrase on it.
            link({
                id: 'link',
                table: 'links',
                stroke: t.grip,
                strokeWidth: 1.5,
                fill: t.label,
                fontSize: 11,
                labelBackground: t.soft,
                labelRadius: 6,
                labelPadding: 4,
                labelOpacity: 1,
                channels: { text: { field: 'label' } },
                edits: [
                    network.rewire({ name: 'rewire' }),
                    editText(),
                    // gesture: 'commit' answers no pointer: only the UI fires these.
                    network.reverse({ name: 'reverse', gesture: 'commit' }),
                    remove({ name: 'unlink', gesture: 'commit' }),
                ],
            }),
            // A concept: a rounded box you type in.
            sticker({
                id: 'concept',
                table: 'concepts',
                fill: t.surface,
                stroke: t.accent,
                fontSize: 12,
                padding: 10,
                cornerRadius: 14,
                minWidth: 96,
                maxWidth: 140,
                edits: [
                    editText({ multiline: true }),
                    create({ name: 'addConcept', gesture: 'commit', defaults: { label: 'New concept' } }),
                    remove({ name: 'removeConcept', gesture: 'commit' }),
                ],
                channels: {
                    x: { field: 'x', edit: move({ channels: ['x', 'y'], mode: 'relative' }) },
                    y: { field: 'y' },
                    text: { field: 'label' },
                    ports: { value: true, edit: network.connect({ name: 'link', table: 'links', defaults: { label: '' } }) },
                },
            }),
        ],
    };
});

/**
 * The concept map's controls: + at a concept's side adds a linked concept, icons
 * on a link reverse or remove it, and a right-click menu adds a concept.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function conceptMapUi(chart) {
    return [
        ui.network({ edits: { connect: 'link', create: 'addConcept', remove: 'removeConcept' }, menu: false }),
        ui.contextMenu({
            items: [
                { edit: 'addConcept', label: 'Add a concept' },
                { edit: 'reverse', label: 'Reverse', icon: 'swap' },
                { edit: 'unlink', label: 'Remove link' },
                { edit: 'removeConcept', label: 'Remove concept' },
            ],
        }),
    ];
}

export const conceptMap = Object.assign(build, { ui: conceptMapUi });
