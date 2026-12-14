// recipes.js — the widgets as one-call recipes, read from the library.
//
// Each line names a widget and the options it reads, with their types from the
// widget's options interface in types.d.ts, so a new option shows up in the
// server instructions with no change here. Only each widget's purpose is
// written by hand.
import fs from 'node:fs';
import path from 'node:path';
import * as A from 'elicitjs/authoring';
import { widgets } from 'elicitjs';
import { LIB_DIR } from './config.js';
import { extractType } from './catalog.js';

/**
 * What each widget asks, in the words a person uses. The one hand-written part:
 * test/server.test.js fails when a widget has no line here.
 */
export const WIDGET_PURPOSE = {
    likert: 'agreement or a rating on a labelled scale',
    multipleChoice: 'pick one option, or up to maxChoices',
    slider: 'one number: how likely, how much',
    matrix: 'rate several items on the same scale',
    lineCone: 'a trend and how unsure they are',
    ranking: 'put a list in order',
    allocation: 'split a total: a budget, points, time',
    probabilityTokens: 'how likely each outcome is, with tokens',
    interval: 'a best guess with a range around it',
    histogram: 'how values spread across bins',
    region: 'an x range and a y range',
    thermometer: 'one number on a vertical scale',
    labeledValue: 'type a number or a short answer',
    kanban: 'cards in columns',
    dataModel: 'database tables and keys',
    flowchart: 'steps and decisions',
    conceptMap: 'concepts and links',
    causalMap: 'causes and effects',
    decisionTree: 'decisions, chances, outcomes',
    stateMachine: 'states and transitions',
    architecture: 'system architecture',
    swimlanes: 'steps in lanes',
    classDiagram: 'UML classes',
    sequence: 'messages in order',
    phases: 'plan in phases',
    cardSort: 'cards into categories',
    whiteboard: 'stickies and arrows',
};

/**
 * The board widgets: what the person builds. The instructions name them by purpose;
 * elicitjs_docs "<name>" gives this shape and the answer's rows (`boardDetail`).
 */
export const BOARD_DATA = {
    kanban: '{ columns: [{ name, cards: [string] }] }',
    dataModel: '{ tables: [{ name, fields: [{ name, type, key: "PK"|"FK" }] }], relationships: [{ source: "table.field", target, label }] }',
    flowchart: '{ steps: [{ id, label, kind: "terminal"|"step"|"decision" }], links: [{ source, target, label }] }',
    conceptMap: '{ concepts: [string], links: [{ source, target, label }] }',
    causalMap: '{ factors: [string], links: [{ source, target, sign: "+"|"-" }] }',
    decisionTree: '{ tree: { label, kind: "decision"|"chance"|"outcome", branch, children } }',
    stateMachine: '{ states: [string | { id, label, kind: "state"|"final"|"choice", states }], transitions: [{ source, target, event }] }',
    architecture: '{ nodes: [{ id, label, kind: "person"|"system"|"container"|"component"|"database"|"queue", technology, description, external, nodes }], relationships: [{ source, target, label }] }',
    swimlanes: '{ lanes: [string], steps: [{ id, label, lane, kind: "step"|"decision"|"terminal" }], links: [{ source, target, label }] }',
    classDiagram: '{ classes: [{ id, label, stereotype: ""|"interface"|"abstract"|"enum", attributes: [string], methods: [string] }], relations: [{ source, target, kind: "association"|"inheritance"|"realization"|"composition"|"aggregation"|"dependency", sourceMultiplicity, targetMultiplicity }] }',
    sequence: '{ participants: [string | { name, kind: "participant"|"actor"|"database"|"queue" }], messages: [{ source, target, label, kind: "sync"|"async"|"reply" }], autonumber, showActivations }',
    phases: '{ phases: [string | { name, color }], tasks: [{ id, label, phase, section, after: [id], status: "todo"|"doing"|"done", color }], links: [{ source, target }] }',
    cardSort: '{ cards: [string], categories: [string], open: boolean }',
    whiteboard: '{ notes: [{ id, label, kind: "sticky"|"box"|"text", color: "yellow"|"pink"|"blue"|… }], links: [{ source, target }] }',
};

/** Top-level members of an interface body: name -> type text. */
function members(text) {
    const body = text.slice(text.indexOf('{') + 1, text.lastIndexOf('}'))
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');
    const out = {};
    let depth = 0, cur = '';
    for (const ch of body) {
        if ('{[(<'.includes(ch)) depth++;
        if ('}])>'.includes(ch)) depth--;
        if (ch === ';' && depth === 0) { push(cur); cur = ''; continue; }
        cur += ch;
    }
    push(cur);
    function push(s) {
        const m = /^\s*(\w+)\??\s*:\s*([\s\S]+?)\s*$/.exec(s);
        if (m) out[m[1]] = m[2].replace(/\s+/g, ' ');
    }
    return out;
}

/** A type as a JSON spec writes it. Functions become what JSON takes instead. */
function jsonType(name, type) {
    if (/=>/.test(type)) return name === 'format' ? '"d3 format"' : null;
    return type.replace(/\bany\b/g, '…');
}

/** The options interface a widget's factory takes, from index.d.ts. */
function optionsTypes() {
    const index = fs.readFileSync(path.join(LIB_DIR, 'src', 'index.d.ts'), 'utf8');
    const block = /export const widgets: \{([\s\S]*?)\n\};/.exec(index);
    const out = {};
    if (block) {
        for (const m of block[1].matchAll(/(\w+)\(options\?: (\w+)\)/g)) out[m[1]] = m[2];
        // A widget with a UI preset: `kanban: WidgetWithUi<KanbanOptions>`.
        for (const m of block[1].matchAll(/(\w+): WidgetWithUi<(\w+)>/g)) out[m[1]] = m[2];
    }
    return out;
}

/**
 * One line per question widget (a board is `boardRecipes`): `slider: one number on a scale… { domain: [number, number], step: number, value: number }`.
 * @returns {string[]}
 */
export function widgetRecipes() {
    const dts = fs.readFileSync(path.join(LIB_DIR, 'src', 'types.d.ts'), 'utf8');
    const types = optionsTypes();
    return Object.entries(A.WIDGET_OPTIONS).filter(([name]) => !BOARD_DATA[name]).map(([name, opts]) => {
        const iface = types[name] && extractType(dts, types[name]);
        const known = iface ? members(iface) : {};
        const parts = opts
            .filter((o) => o !== 'stage')
            .map((o) => {
                const t = known[o] ? jsonType(o, known[o]) : null;
                return t ? `${o}: ${t}` : o;
            });
        return `${name}: ${WIDGET_PURPOSE[name] || name}. { ${parts.join(', ')} }`;
    });
}

/** One line per board widget: its name and purpose. @returns {string[]} */
export function boardRecipes() {
    return Object.keys(BOARD_DATA).map((name) => `${name}: ${WIDGET_PURPOSE[name] || name}`);
}

const POSITION = new Set(['x', 'y', 'w', 'h']);

/**
 * A board widget's data and the rows its answer comes back as. The rows are read
 * from the spec the widget builds, so they follow the library.
 * @param {string} name
 * @returns {string[]}
 */
export function boardDetail(name) {
    if (!BOARD_DATA[name]) return [];
    const lines = ['', `Data: ${BOARD_DATA[name]}`];
    let tables = {};
    try { tables = widgets[name]({}).schema.tables || {}; } catch { return lines; }
    const rows = Object.entries(tables).map(([table, entry]) => {
        // A table entry is { fields } or, bare, the fields themselves.
        const fields = Object.entries(entry.fields || entry).filter(([, f]) => f && typeof f === 'object' && !Array.isArray(f));
        if (fields.some(([, f]) => f.type === 'child')) return `- ${table}: child, parent (which row is inside which)`;
        const cols = fields.filter(([f]) => !POSITION.has(f)).map(([f, spec]) => {
            const d = spec.domain;
            const fixed = Array.isArray(d) && d.length && d.length <= 8 && !spec.open && d.every((v) => typeof v === 'string');
            return fixed ? `${f} (${d.map((v) => `"${v}"`).join('|')})` : f;
        });
        const placed = fields.some(([f]) => POSITION.has(f)) ? ', and its position' : '';
        return `- ${table}: ${cols.join(', ')}${placed}`;
    });
    if (rows.length) lines.push('', 'Answer: read_chart returns these tables:', ...rows);
    return lines;
}

/** The options every widget takes, minus the ones JSON can't carry. */
export const WIDGET_COMMON = A.WIDGET_UNIVERSAL_OPTIONS.filter((o) => o !== 'onChange');
