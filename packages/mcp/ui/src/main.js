// main.js — the `ask_with_visual` card: draws the chart live and keeps it in step
// with the server, where the model reads and writes it.
//
// The spec comes from the tool call. The server checks it first; a spec with
// something to fix comes back as an error, and the card waits for the next call.
//
// The server holds the chart's rows by chartId (src/charts.js). The card sends
// the person's changes with the app-only `card_sync` tool, and polls it for the
// model's: MCP Apps has no push into an open card. The model reads with
// `read_chart` and writes with `update_chart`. Each change also goes to the
// model's context, for hosts that deliver it.
import { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { Elicit, compile, setTheme, ui, widgets } from 'elicitjs';
import { exchange } from 'elicitjs/agent';
import { readback, keyFields, answerText } from './readback.js';

const root = document.getElementById('chart');
const actionsBar = document.getElementById('actions');
const status = document.getElementById('status');
const buttons = {
    undo: document.getElementById('undo'),
    redo: document.getElementById('redo'),
    reset: document.getElementById('reset'),
    fullscreen: document.getElementById('fullscreen'),
    pip: document.getElementById('pip'),
    submit: document.getElementById('submit'),
};

const app = new App({ name: 'elicitjs-card', version: '0.2.0' }, {});
let input = null;      // the tool call's arguments
let drawn = null;      // { chart, start, spec, initial }
let resultSeen = false;

const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const say = (text) => { status.textContent = text; };

// ── Theme ────────────────────────────────────────────────────────────────────

// The chart follows the host's light or dark mode, or the system's when the
// host says nothing. Dark is the library's `dark` theme on a clear backdrop, so
// the chart sits on the host's own surface. A spec's own `theme` layers on top.
const DARK = { extends: 'dark', background: null };
const systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let hostMode = null;   // 'light' | 'dark' from the host, once it says
let mode = null;       // the mode the chart was drawn in
const modeNow = () => hostMode || (systemDark && systemDark.matches ? 'dark' : 'light');

function hostContext(ctx) {
    if (!ctx) return;
    if (ctx.theme) { hostMode = ctx.theme; applyDocumentTheme(ctx.theme); }
    if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
    if (ctx.availableDisplayModes) available = ctx.availableDisplayModes;
    if (ctx.displayMode) display = ctx.displayMode;
    displayButtons();
    if (drawn && modeNow() !== mode) redraw();
}
if (systemDark) systemDark.addEventListener('change', () => { if (drawn && !hostMode) redraw(); });

// ── Display mode ─────────────────────────────────────────────────────────────

// Inline in the chat, fullscreen, or pip (a floating window that stays while the
// chat scrolls). The person picks with the buttons; the model asks with
// update_chart or ask_with_visual's `display`. The host decides.
let available = [];    // the modes this host offers
let display = 'inline';
const LABELS = { fullscreen: ['Full screen', 'Exit full screen'], pip: ['Float', 'Dock'] };

function displayButtons() {
    for (const m of ['fullscreen', 'pip']) {
        const b = buttons[m];
        b.hidden = !available.includes(m) || !available.includes('inline');
        b.textContent = LABELS[m][display === m ? 1 : 0];
    }
}

async function showAs(want, byModel = false) {
    if (want === display) return;
    if (!available.includes(want)) {
        if (byModel) say(`The assistant asked to show this ${want === 'pip' ? 'as a floating window' : want}, which this app can't.`);
        return;
    }
    try {
        const r = await app.requestDisplayMode({ mode: want });
        display = (r && r.mode) || display;
    } catch { /* the host refused */ }
    displayButtons();
}
for (const m of ['fullscreen', 'pip']) buttons[m].onclick = () => showAs(display === m ? 'inline' : m);

// ── Sync with the server ─────────────────────────────────────────────────────

const POLL_MS = 2000;
let chartId = null;    // the server's handle for this chart
let rev = 0;           // the rev the card's rows are at
let seen = 0;          // the last display request acted on
// Hosts differ on whether they list `serverTools` and still run the card's calls,
// so the card tries, and says so on the card when a call fails.
let syncBroken = false; // the last call failed: polling stops until a change goes through
let syncedOnce = false; // a call reached the server
let pressing = false;  // a gesture is under way: don't swap the rows under it
let queue = Promise.resolve();
/** Rows before each of the model's writes, newest last: Undo takes them back. */
let theirs = [];

root.addEventListener('pointerdown', () => { pressing = true; }, true);
window.addEventListener('pointerup', () => { pressing = false; }, true);
window.addEventListener('pointercancel', () => { pressing = false; }, true);

/** One call at a time, in order. */
const serial = (fn) => (queue = queue.then(fn, fn));

async function sync(args) {
    if (!chartId) return null;
    try {
        // A host that never answers counts as a refusal, not a card that hangs.
        const r = await app.callServerTool({ name: 'card_sync', arguments: { chartId, rev, seen, ...args } }, { timeout: 10000 });
        if (r.isError) throw new Error((r.content || []).map((c) => c.text).join(' ') || 'the server refused');
        const out = r.structuredContent || {};
        syncedOnce = true;
        if (syncBroken) { syncBroken = false; startPolling(); }
        if (out.display && out.display.seq > seen) {
            seen = out.display.seq;
            showAs(out.display.mode, true);
        }
        return out;
    } catch (e) {
        // The host didn't run the call. The next change tries again; context updates
        // still carry the rows where the host takes those.
        const why = e && e.message ? e.message : String(e);
        if (!syncBroken) {
            syncBroken = true;
            stopPolling();
            say(`The assistant can't read this card here (${why}). Press Submit or say your answer.`);
            app.sendLog({ level: 'error', logger: 'elicitjs-card', data: { call: 'card_sync', chartId, error: why, capabilities: Object.keys(app.getHostCapabilities() || {}) } }).catch(() => {});
        }
        return null;
    }
}

/** Send the person's rows now. */
function push(submitted = false) {
    if (!drawn) return Promise.resolve();
    const { chart, spec } = drawn;
    return serial(async () => {
        const out = await sync({
            data: clone(chart.getData()),
            ...(staged(spec) ? { stage: chart.getStage() } : {}),
            ...(submitted ? { submitted: true } : {}),
        });
        if (!out) return;
        rev = out.rev;
        say(submitted ? status.textContent : 'Saved. The assistant reads it when you next write or press Submit.');
    });
}

/** Ask for anything newer: the model's rows, or the person's from another copy of the card. */
function poll() {
    if (!drawn || pending || pressing || document.hidden) return;
    serial(async () => {
        const out = await sync({});
        if (!out || out.rev <= rev || out.data === undefined || pending || pressing) return;
        apply(out);
    });
}

function apply(out) {
    const { chart, spec } = drawn;
    if (out.by === 'model') theirs.push(clone(chart.getData()));
    chart.setData(out.data);
    if (staged(spec) && out.stage != null) chart.setStage(out.stage);
    rev = out.rev;
    buttonsFor(chart);
    renderActions();
    edited();
    say(out.by === 'model' ? 'The assistant changed the chart. Undo takes it back.' : 'Updated from another copy of this chart.');
    context();
}

let timer = null;
function startPolling() {
    stopPolling();
    if (!syncBroken) timer = setInterval(poll, POLL_MS);
}
function stopPolling() { clearInterval(timer); timer = null; }

// ── The model's context ──────────────────────────────────────────────────────

let specId = null;     // the result's handle for this spec, named in the readback
let library = null;    // `elicitjs@<version>` the server drew it with, stored with the rows
let fields = [];       // the fields the card's edits write, from the result's _meta
const titleOf = (spec) => spec.title
    || (Array.isArray(spec.charts) && (spec.charts.find((c) => c && c.title) || {}).title)
    || (spec.widget && spec.widget.question);
const staged = (spec) => !!(spec.stageLabels || spec.stages || (drawn && drawn.ex && drawn.ex.describe().stages));

/** The readback, for hosts that deliver context with the next message. `submitted`: they pressed Submit. */
function context(submitted = false) {
    if (!drawn) return Promise.resolve();
    const { chart, start, spec } = drawn;
    const params = readback({
        submitted,
        start,
        now: clone(chart.getData()),
        keys: keyFields(chart.getSchema()),
        stage: staged(spec) && typeof chart.getStage === 'function' ? chart.getStage() : undefined,
        stageLabel: typeof chart.getStageLabel === 'function' ? chart.getStageLabel() : null,
        title: titleOf(spec),
        specId,
        chartId,
        synced: syncedOnce && !syncBroken,
        library,
    });
    return app.updateModelContext(params).catch(() => { /* a host without model context still draws */ });
}

let pending = null;
/** The person changed the chart: send it at most every 400 ms while they work. */
function report() {
    clearTimeout(pending);
    pending = setTimeout(() => { pending = null; push(); context(); }, 400);
}
/** Send what is waiting now. */
function flush() {
    if (!pending) return Promise.resolve();
    clearTimeout(pending);
    pending = null;
    return Promise.all([push(), context()]);
}

// ── Buttons ──────────────────────────────────────────────────────────────────

function buttonsFor(chart) {
    buttons.undo.disabled = !chart.canUndo() && !theirs.length;
    buttons.redo.disabled = !chart.canRedo();
}

// Submit: carry on without typing. The rows go to the server and the context
// first, then a message in the person's words starts the model's turn. A click
// is the only thing that sends one. The card stays editable.
async function submit() {
    if (!drawn) return;
    buttons.submit.disabled = true;
    clearTimeout(pending);
    pending = null;
    const { chart, spec } = drawn;
    await Promise.all([push(true), context(true)]);
    const text = answerText({ now: chart.getData(), keys: keyFields(chart.getSchema()), fields, title: titleOf(spec), chartId });
    let ok = false;
    try {
        const r = await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });
        ok = !(r && r.isError);
    } catch { /* the host refused */ }
    if (ok) {
        buttons.submit.textContent = 'Submitted';
        say('Sent. You can still change it and submit again.');
    } else {
        buttons.submit.disabled = false;
        say('That did not send. Type your answer in the chat, or try again.');
    }
}
function edited() {
    buttons.submit.disabled = false;
    buttons.submit.textContent = 'Submit';
}

buttons.undo.onclick = () => {
    if (!drawn) return;
    const { chart } = drawn;
    if (chart.canUndo()) return chart.undo();
    // The model's write cleared the history (setData starts it again): put back the rows before it.
    if (!theirs.length) return;
    chart.setData(theirs.pop());
    changed();
    say('Undid the assistant\'s change.');
};
buttons.redo.onclick = () => drawn && drawn.chart.redo();
buttons.reset.onclick = () => {
    if (!drawn) return;
    draw(drawn.initial, { start: drawn.start });
    report();
};
buttons.submit.onclick = submit;

// ── Host action toolbar (4.2) ────────────────────────────────────────────────

/** Count rows in a chart table (array data or named table map). */
function tableRowsOf(data, table) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
        if (table && Array.isArray(data[table])) return data[table];
        const first = Object.values(data).find((v) => Array.isArray(v));
        return Array.isArray(first) ? first : [];
    }
    return [];
}

/** Render `exchange(chart).describe()` actions for custom mark specs and staged charts. */
function renderActions() {
    if (!actionsBar) return;
    if (!drawn || !drawn.ex) {
        actionsBar.hidden = true;
        actionsBar.replaceChildren();
        return;
    }
    const { ex, group, hasWidgetUi } = drawn;
    const desc = ex.describe();
    const visible = (desc.actions || []).filter((a) => {
        // Built-in widgets with their own `ui` overlay already draw add/remove controls;
        // still render stage navigation if the spec is staged.
        if (hasWidgetUi && a.kind !== 'stage') return false;
        // Only render `set` controls when the channel exposes discrete choices.
        if (a.kind === 'set' && (!Array.isArray(a.choices) || !a.choices.length)) return false;
        return true;
    });

    if (!visible.length && !desc.stages) {
        actionsBar.hidden = true;
        actionsBar.replaceChildren();
        return;
    }

    actionsBar.hidden = false;
    actionsBar.replaceChildren();

    if (desc.stages) {
        const s = desc.stages;
        const label = s.labels[s.current];
        const badge = document.createElement('span');
        badge.className = 'stage-status';
        badge.textContent = `Step ${s.current + 1} of ${s.count}${label ? ` · ${label}` : ''}`;
        actionsBar.append(badge);
    }

    // Render edit actions first, stage navigation last so Back/Next sit together.
    const ordered = [
        ...visible.filter((a) => a.kind !== 'stage'),
        ...visible.filter((a) => a.kind === 'stage'),
    ];

    for (const a of ordered) {
        if (a.kind === 'set' && Array.isArray(a.choices) && a.choices.length) {
            const wrap = document.createElement('label');
            wrap.className = 'action-group';
            const span = document.createElement('span');
            span.textContent = a.label;
            const sel = document.createElement('select');
            sel.dataset.action = a.id;
            sel.dataset.kind = a.kind;
            sel.setAttribute('aria-label', a.label);
            sel.disabled = !a.enabled;
            if (a.reason) sel.title = a.reason;
            if (!a.enabled) {
                const ph = document.createElement('option');
                ph.value = '';
                ph.textContent = '—';
                sel.append(ph);
            }
            for (const choice of a.choices) {
                const opt = document.createElement('option');
                opt.value = String(choice);
                opt.textContent = String(choice);
                if (a.enabled && String(a.value) === String(choice)) opt.selected = true;
                sel.append(opt);
            }
            sel.onchange = () => {
                if (!a.enabled || !a.op) return;
                const matched = a.choices.find((c) => String(c) === sel.value);
                ex.apply({ ...a.op, set: matched !== undefined ? matched : sel.value }, { actor: 'person' });
            };
            wrap.append(span, sel);
            actionsBar.append(wrap);
            continue;
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.action = a.id;
        btn.dataset.kind = a.kind;
        btn.textContent = a.kind === 'create' && !a.label.startsWith('+') ? `+ ${a.label}` : a.label;
        if (a.tone === 'primary') btn.classList.add('primary');
        if (a.tone === 'danger') btn.classList.add('danger');
        btn.disabled = !a.enabled;
        btn.title = a.reason || a.label;
        btn.onclick = () => {
            if (!a.enabled || !a.op) return;
            if (a.kind === 'create') {
                const beforeData = group.dataset.getData();
                const beforeLen = tableRowsOf(beforeData, a.table).length;
                ex.apply(a.op, { actor: 'person' });
                const afterData = group.dataset.getData();
                const afterLen = tableRowsOf(afterData, a.table).length;
                // Select the newly created row so follow-up remove/set actions activate immediately.
                if (afterLen === beforeLen + 1 && typeof group.dataset.select === 'function') {
                    const idx = afterLen - 1;
                    const ref = !Array.isArray(afterData) && a.table ? { table: a.table, index: idx } : idx;
                    group.dataset.select(ref);
                }
                return;
            }
            ex.apply(a.op, { actor: 'person' });
        };
        actionsBar.append(btn);
    }
}

// ── Drawing ──────────────────────────────────────────────────────────────────

function changed() {
    if (!drawn) return;
    buttonsFor(drawn.chart);
    renderActions();
    edited();
    report();
}

/**
 * Draw `spec`. `keep.now` and `keep.stage` are rows to draw instead of the
 * spec's; `keep.start` the rows the readback counts changes from.
 */
function draw(spec, keep = null) {
    if (drawn) {
        if (drawn.ex) drawn.ex.destroy();
        drawn.destroy();
        root.replaceChildren();
    }
    mode = modeNow();
    setTheme(mode === 'dark' ? DARK : null);
    let group;
    try {
        group = Elicit.charts(compile(spec));
    } catch (e) {
        say(`This chart could not be drawn: ${e.message}`);
        return;
    }
    const list = Object.values(group.charts);
    let hasWidgetUi = false;
    if (list.length === 1) {
        root.append(list[0].dom());
        // A widget that needs controls (a kanban's +, a flowchart's menu) brings them.
        const preset = spec.widget && widgets[spec.widget.type] && widgets[spec.widget.type].ui;
        if (preset) {
            ui.attach(list[0], preset(list[0]), { motion: true });
            hasWidgetUi = true;
        }
    } else {
        const wrap = document.createElement('div');
        wrap.className = 'elicit-multi-charts';
        wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;';
        for (const c of list) wrap.append(c.dom());
        root.append(wrap);
    }
    const chart = list[0] || group.dataset;
    const seed = clone(group.dataset.getData());
    if (keep && keep.now !== undefined) group.dataset.setData(keep.now);
    if (keep && keep.stage != null && typeof chart.setStage === 'function') chart.setStage(keep.stage);
    const ex = exchange(group, { spec, title: titleOf(spec), specId, chartId, library });
    drawn = { chart, group, ex, hasWidgetUi, destroy: group.destroy, spec, start: keep && keep.start ? keep.start : seed, initial: spec };
    theirs = [];
    group.dataset.on('change', changed);
    ex.on('select', renderActions);
    for (const c of list) c.on('stage', changed);
    buttonsFor(chart);
    renderActions();
    edited();
}

/** The same chart in the current mode, with the person's rows as they are. The undo history starts again. */
function redraw() {
    const { chart, spec, start } = drawn;
    const submitted = { text: buttons.submit.textContent, disabled: buttons.submit.disabled };
    const kept = theirs;
    draw(spec, { start, now: clone(chart.getData()), stage: typeof chart.getStage === 'function' ? chart.getStage() : undefined });
    theirs = kept;
    buttonsFor(drawn.chart);
    Object.assign(buttons.submit, { textContent: submitted.text, disabled: submitted.disabled });
}

// Partial arguments can contain incomplete or invalid specs. Only show text
// until the server has checked the final call. Never mount a draft exchange.
const preview = document.getElementById('preview');
let inputComplete = false;
let cancelled = false;
let partialCount = 0;
let firstPartial;
let previewFrame = false;
function finishPreview() {
    if (!status.title) {
        status.title = partialCount
            ? `Partial inputs: ${partialCount}. Preview duration: ${Math.round(performance.now() - firstPartial)} ms. Animation frame during preview: ${previewFrame ? 'yes' : 'no'}.`
            : 'The card received no partial input before the result.';
    }
    inputComplete = true;
    preview.hidden = true;
    buttons.reset.disabled = false;
}
app.ontoolinputpartial = ({ arguments: args }) => {
    if (inputComplete || resultSeen || drawn) return;
    if (++partialCount === 1) {
        firstPartial = performance.now();
        requestAnimationFrame(() => { previewFrame = !preview.hidden; });
    }
    const spec = args?.spec ?? {};
    const title = titleOf(spec);
    const options = spec.widget?.options;
    const labels = Array.isArray(options)
        ? options.slice(0, 6).filter(v => typeof v === 'string').map(v => v.slice(0, 40)) : [];
    preview.querySelector('strong').textContent = typeof title === 'string' ? title.slice(0, 240) : '';
    preview.querySelector('span').textContent = labels.join(' · ') ||
        (Array.isArray(spec.data) ? `Rows received: ${spec.data.length}` : '');
    preview.hidden = false;
    buttons.reset.disabled = true;
    say('Receiving the chart…');
};
app.ontoolcancelled = () => {
    if (resultSeen || drawn) return;
    cancelled = true;
    input = null;
    finishPreview();
    say('Chart cancelled.');
};
app.ontoolinput = (params) => {
    if (cancelled || resultSeen) return;
    // Keep the preview in place while the server checks the complete input.
    inputComplete = true;
    input = params.arguments || null;
    say('Checking the chart…');
    // A host that reopens a card may not send the result again: ask the server.
    setTimeout(async () => {
        if (resultSeen || !input) return;
        const found = await lookUp();
        if (found && !resultSeen) onResult(found);
    }, 4000);
};

/** The chart a call opened, from the server: for a host that sent no result, or a result without the card's parts. */
async function lookUp() {
    if (!input) return null;
    try {
        const r = await app.callServerTool({ name: 'card_sync', arguments: { input } }, { timeout: 10000 });
        return r && !r.isError ? r : null;
    } catch {
        return null;
    }
}

let lookedUp = false;
async function onResult(result) {
    if (cancelled) return;
    finishPreview();
    resultSeen = true;
    if (result.isError) {
        say('The assistant is revising this chart.');
        return;
    }
    const sc = result.structuredContent || {};
    const meta = result._meta || {};
    // A host may pass the card only the result's text, which names the chartId too.
    const text = (result.content || []).map((c) => c.text || '').join('\n');
    const named = (/^chartId: (\S+)/m.exec(text) || [])[1];
    const state = meta['elicitjs/chart'] || {};
    const spec = meta['elicitjs/spec'] || sc.spec || (input && input.spec);
    // Without the spec or the chartId, ask the server for the chart this call opened.
    if ((!spec || !(state.chartId || sc.chartId || named)) && !lookedUp) {
        lookedUp = true;
        const found = await lookUp();
        if (found) return onResult(found);
    }
    specId = sc.specId || null;
    library = sc.library || null;
    fields = meta['elicitjs/fields'] || [];
    chartId = state.chartId || sc.chartId || named || null;
    rev = state.rev || 0;
    if (!spec) {
        say('This chart could not be drawn: the host sent no spec.');
        return;
    }
    // A chart drawn again shows its rows as they are, not the spec's seed.
    draw(spec, state.data !== undefined ? { now: state.data, stage: state.stage } : null);
    say(!chartId
        ? 'The assistant can\'t read this card here (no chart id). Press Submit or say your answer.'
        : state.data !== undefined ? 'This is the chart as it is now.' : buttons.submit.hidden ? 'Your changes go back to the assistant.' : 'Submit when it shows your answer, or keep talking.');
    if (state.display && state.display.seq > seen) {
        seen = state.display.seq;
        showAs(state.display.mode, true);
    }
    startPolling();
}
app.ontoolresult = onResult;
app.onhostcontextchanged = hostContext;
// What is still waiting goes out before the card is torn down.
app.onteardown = async () => {
    cancelled = true;
    input = null;
    finishPreview();
    stopPolling();
    await flush();
    return {};
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
const caps = app.getHostCapabilities() || {};
// Submit shows only where the host takes a message from the card.
buttons.submit.hidden = !caps.message;
hostContext(app.getHostContext());
if (drawn) startPolling();
app.setupSizeChangedNotifications();
