// recipes.js — the widgets as one-call recipes, read from the library.
//
// Each line names a widget and the options it reads, with their types from the
// widget's options interface in types.d.ts, so a new option shows up in the
// server instructions with no change here. Only each widget's purpose is
// written by hand.
import fs from 'node:fs';
import path from 'node:path';
import * as A from 'elicitjs/authoring';
import { WIDGET_PURPOSE, BOARD_DATA, WIDGET_JSON_COMMON } from 'elicitjs/agent';
import { widgets } from 'elicitjs';
import { LIB_DIR } from './config.js';
import { extractType } from './catalog.js';

export { WIDGET_PURPOSE, BOARD_DATA };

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
export const WIDGET_COMMON = WIDGET_JSON_COMMON;
