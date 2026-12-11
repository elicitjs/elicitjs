// recipes.js — the widgets as one-call recipes, read from the library.
//
// Each line names a widget and the options it reads, with their types from the
// widget's options interface in types.d.ts, so a new option shows up in the
// server instructions with no change here. Only each widget's purpose is
// written by hand.
import fs from 'node:fs';
import path from 'node:path';
import * as A from 'elicitjs/authoring';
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
    kanban: 'cards in columns, with + and remove',
    dataModel: 'tables, fields, relationships',
    flowchart: 'steps, decisions, links',
    conceptMap: 'concepts and linking phrases',
    causalMap: 'causes, effects, + or - links',
    decisionTree: 'decisions, chances, outcomes',
    cardSort: 'sort cards into categories',
    whiteboard: 'coloured stickies and arrows',
};

/**
 * A widget whose full option types are too long for the instructions: its
 * options as a short example shape instead.
 */
const WIDGET_SHAPE = {
    kanban: '{ columns: [{ name, cards: [string] }] }',
    dataModel: '{ tables: [{ name, fields: [{ name, type, key: "PK"|"FK" }] }], relationships: [{ source: "table.field", target, label }] }',
    flowchart: '{ steps: [{ id, label, kind: "terminal"|"step"|"decision" }], links: [{ source, target, label }] }',
    conceptMap: '{ concepts: [string], links: [{ source, target, label }] }',
    causalMap: '{ factors: [string], links: [{ source, target, sign: "+"|"-" }] }',
    decisionTree: '{ tree: { label, kind: "decision"|"chance"|"outcome", branch, children } }',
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
 * One line per widget: `slider: one number on a scale… { domain: [number, number], step: number, value: number }`.
 * @returns {string[]}
 */
export function widgetRecipes() {
    const dts = fs.readFileSync(path.join(LIB_DIR, 'src', 'types.d.ts'), 'utf8');
    const types = optionsTypes();
    return Object.entries(A.WIDGET_OPTIONS).map(([name, opts]) => {
        const iface = types[name] && extractType(dts, types[name]);
        const known = iface ? members(iface) : {};
        const parts = opts
            .filter((o) => o !== 'stage')
            .map((o) => {
                const t = known[o] ? jsonType(o, known[o]) : null;
                return t ? `${o}: ${t}` : o;
            });
        const shape = WIDGET_SHAPE[name] || `{ ${parts.join(', ')} }`;
        return `${name}: ${WIDGET_PURPOSE[name] || name}. ${shape}`;
    });
}

/** The options every widget takes, minus the ones JSON can't carry. */
export const WIDGET_COMMON = A.WIDGET_UNIVERSAL_OPTIONS.filter((o) => o !== 'onChange');
