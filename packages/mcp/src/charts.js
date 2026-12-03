// charts.js — the charts the person and the model work on together, by chartId.
//
// A chart is one piece of work: a question, a plan, a map of places. Its spec can
// change (each version has its own specId); its chartId stays. The card sends
// the person's rows here through the app-only `card_sync` tool and picks up the
// model's from it; the model reads with `read_chart` and writes with
// `update_chart`. MCP Apps has no push into an open card, so the card polls.
//
// `rev` counts writes. The model writes against the rev it read, so a write
// made on stale rows is refused, not laid over the person's work. The person
// always wins: their card shows what they did, and when that replaced a model
// write, the next read says so.
//
// Charts are files, one per chart, because a host may run more than one server
// process: Claude Desktop sends the model's calls to one and the card's to
// another. Every call reads the file and writes it back whole (through a rename,
// so no reader sees half a file). They outlast a restart; the newest MAX stay.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

export const DISPLAY_MODES = ['inline', 'fullscreen', 'pip'];

/** The most charts kept; the oldest goes first. */
const MAX = 50;

/** Where charts live: ELICITJS_MCP_CHARTS, else ~/.elicitjs-mcp/charts. */
export function chartsDir() {
    return process.env.ELICITJS_MCP_CHARTS
        ? path.resolve(process.env.ELICITJS_MCP_CHARTS)
        : path.join(os.homedir(), '.elicitjs-mcp', 'charts');
}

/** A deep copy in JSON form, the form rows travel in: a Date becomes its ISO string on both sides. */
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * @typedef {{
 *   chartId: string, title: string | null, spec: any, specId: string | null, card: Record<string, any>, inputs: string[],
 *   seed: any, data: any, stage: number | null, rev: number,
 *   by: 'seed' | 'person' | 'model', submittedRev: number | null,
 *   modelRev: number | null, replaced: number | null,
 *   display: { mode: string, seq: number } | null, synced: boolean, updated: number,
 * }} Chart
 */

export class StaleWrite extends Error {}

/** A chartId is a file name: `c` and letters or digits only. */
const ID = /^c[a-z0-9]+$/;

/** @param {{ dir?: string }} [options] */
export function createChartStore({ dir = chartsDir() } = {}) {
    fs.mkdirSync(dir, { recursive: true });
    const file = (id) => path.join(dir, `${id}.json`);

    /** @returns {Chart[]} newest first */
    function all() {
        const out = [];
        for (const name of fs.readdirSync(dir)) {
            if (!name.endsWith('.json')) continue;
            try { out.push(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))); } catch { /* being replaced, or not ours */ }
        }
        return out.sort((a, b) => b.updated - a.updated);
    }

    /** @param {string} chartId @returns {Chart} */
    function get(chartId) {
        const id = String(chartId);
        if (ID.test(id)) {
            try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { /* none */ }
        }
        const known = all().slice(0, 10).map((c) => c.chartId);
        throw new Error(`No chart "${chartId}". ${known.length ? `Charts: ${known.join(', ')}.` : 'There are none yet: ask_with_visual draws one.'}`);
    }

    /** @param {Chart} c */
    function save(c) {
        const tmp = `${file(c.chartId)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(c));
        fs.renameSync(tmp, file(c.chartId));
        return c;
    }

    function newId() {
        for (;;) {
            const id = `c${crypto.randomBytes(3).toString('hex')}`;
            if (!fs.existsSync(file(id))) return id;
        }
    }

    return {
        dir,
        get,
        list: () => all(),

        /** The latest chart a call with these arguments opened, for a card whose host sent no result. */
        byInput(input) {
            const key = JSON.stringify(input ?? null);
            return all().find((c) => c.inputs.includes(key)) || null;
        },

        /**
         * A new chart, or a new spec for one that exists (its rows stay).
         * `card` is what the card needs to draw it again (edits, fields); `input` the
         * call's arguments, so a card whose host sent no result can find its chart.
         * @param {{ chartId?: string, spec: any, specId?: string | null, title?: string | null, seed: any, stage?: number | null, card?: Record<string, any>, input?: any }} o
         */
        open({ chartId, spec, specId = null, title = null, seed, stage = null, card = {}, input = null }) {
            const key = JSON.stringify(input);
            if (chartId) {
                const c = get(chartId);
                Object.assign(c, { spec: copy(spec), specId, title: title ?? c.title, card: copy(card), updated: Date.now() });
                c.inputs.push(key);
                return save(c);
            }
            /** @type {Chart} */
            const c = {
                chartId: newId(), title, spec: copy(spec), specId, card: copy(card), inputs: [key],
                seed: copy(seed), data: copy(seed), stage, rev: 0, by: 'seed',
                submittedRev: null, modelRev: null, replaced: null, display: null, synced: false, updated: Date.now(),
            };
            save(c);
            for (const old of all().slice(MAX)) fs.rmSync(file(old.chartId), { force: true });
            return c;
        },

        /**
         * The card's turn: store the person's rows when it sends them, and hand back
         * anything newer than the rev it is at, and a display mode it has not seen.
         * @param {string} chartId
         * @param {{ rev: number, data?: any, stage?: number | null, submitted?: boolean, seen?: number }} s
         */
        sync(chartId, { rev, data, stage, submitted = false, seen = 0 }) {
            const c = get(chartId);
            const out = {};
            // A card reached the server: the host runs its calls, so these rows are current.
            const first = !c.synced;
            c.synced = true;
            if (data !== undefined) {
                // Their edit was made on rows older than the model's last write: it replaces it.
                if (c.by === 'model' && rev < c.rev) c.replaced = c.rev;
                c.data = copy(data);
                if (stage !== undefined) c.stage = stage;
                c.rev += 1;
                c.by = 'person';
                c.updated = Date.now();
                if (submitted) c.submittedRev = c.rev;
                save(c);
            } else {
                if (rev < c.rev) Object.assign(out, { data: copy(c.data), stage: c.stage, by: c.by });
                if (first) save(c);
            }
            out.rev = c.rev;
            if (c.display && c.display.seq > seen) out.display = { ...c.display };
            return out;
        },

        /** The model read the chart: its next write is made on this rev. */
        read(chartId) {
            const c = get(chartId);
            c.modelRev = c.rev;
            return save(c);
        },

        /**
         * The model's write. `rev` is the one it read; a newer one means someone
         * changed the chart since, and the write is refused.
         * @param {string} chartId
         * @param {{ rev?: number, data?: any, display?: string }} w
         * @returns {Chart} the chart as written
         */
        write(chartId, { rev, data, display }) {
            const c = get(chartId);
            if (data !== undefined) {
                if (rev !== c.rev) throw new StaleWrite(`rev ${rev} is not the chart's rev (${c.rev})`);
                c.data = copy(data);
                c.rev += 1;
                c.by = 'model';
                c.modelRev = c.rev;
                c.replaced = null;
                c.updated = Date.now();
            }
            if (display) c.display = { mode: display, seq: (c.display ? c.display.seq : 0) + 1 };
            return save(c);
        },
    };
}
