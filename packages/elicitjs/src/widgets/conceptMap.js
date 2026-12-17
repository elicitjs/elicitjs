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
import { resolveTheme } from '../core/theme.js';
import { prompt } from './theme.js';
import { defineWidget, boardMargins, slug, uniqueIds } from './shared.js';
import { addBar, ADD_BAR } from './addBar.js';
import { DIAGRAM } from './palette.js';

/** A concept box's least width, the room an arrow takes on a link, and a usual phrase's width, in px. */
const BOX = 96;
const ENDS = 48;
const PHRASE = 40;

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
    const resolved = resolveTheme(opts.theme);
    const backdrop = resolved.background || resolved.handleStroke || t.surface;

    const given = concepts.map((c) => (typeof c === 'string' ? { label: c } : c));
    const ids = uniqueIds(given.map((c, i) => (c.id != null ? String(c.id) : slug(String(c.label ?? '')) || `concept-${i + 1}`)));
    const rows = given.map((c, i) => ({
        id: ids[i],
        label: String(c.label ?? ''),
        x: c.x ?? null,
        y: c.y ?? null,
    }));
    const relations = links.map((l) => ({ source: String(l.source), target: String(l.target), label: l.label ?? '' }));

    // Linked concepts sit an arrow's room apart, and the layout makes room for
    // each phrase. The plot is as tall as a ring of the concepts.
    // The bottom margin holds the preset's Add buttons.
    const margins = { ...boardMargins(), bottom: ADD_BAR };
    const n = Math.max(1, rows.length);
    const length = BOX + ENDS;
    const H = height ?? Math.max(300, Math.min(1000, 40 + (n * (length + PHRASE)) / Math.PI)) + margins.top + margins.bottom;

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
                strokeWidth: DIAGRAM.connectorWidth,
                fill: t.label,
                fontSize: 11,
                labelBackground: backdrop,
                labelRadius: DIAGRAM.labelRadius,
                labelPadding: DIAGRAM.labelPadding,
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
                strokeWidth: DIAGRAM.borderWidth,
                fontSize: 12,
                padding: 10,
                cornerRadius: DIAGRAM.cardRadius,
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
 * The concept map's controls: an "Add a concept" button under the map, + at a
 * concept's side adds a linked concept, icons on a link reverse or remove it, and
 * a right-click menu adds a concept.
 * @param {import('../types').Chart} chart
 * @returns {import('../types').UiPart[]}
 */
function conceptMapUi(chart) {
    return [
        addBar(chart, { table: 'concepts', label: 'Add', size: { width: 120, height: 36 }, items: [{ label: 'Add a concept', edit: 'addConcept' }] }),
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
