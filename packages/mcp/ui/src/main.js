// main.js — the `ask_with_visual` card: draws the chart live and tells the model what the person did.
//
// The spec comes from the tool call. The server checks it first; a spec with
// something to fix comes back as an error, and the card waits for the next call.
import { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { Elicit, compile, setTheme } from 'elicitjs';
import { readback, keyFields } from './readback.js';

const root = document.getElementById('chart');
const status = document.getElementById('status');
const buttons = {
    undo: document.getElementById('undo'),
    redo: document.getElementById('redo'),
    reset: document.getElementById('reset'),
};

const app = new App({ name: 'elicitjs-card', version: '0.1.0' }, {});
let input = null;      // the tool call's arguments
let drawn = null;      // { chart, start, spec }
let resultSeen = false;

const clone = (v) => JSON.parse(JSON.stringify(v));
const say = (text) => { status.textContent = text; };

// The chart follows the host's light or dark mode, or the system's when the
// host says nothing. Dark is the library's `dark` theme on a clear backdrop, so
// the chart sits on the host's own surface. A spec's own `theme` layers on top.
const DARK = { extends: 'dark', background: null };
const systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let hostMode = null;   // 'light' | 'dark' from the host, once it says
let mode = null;       // the mode the chart was drawn in
const modeNow = () => hostMode || (systemDark && systemDark.matches ? 'dark' : 'light');

function theme(ctx) {
    if (!ctx) return;
    if (ctx.theme) { hostMode = ctx.theme; applyDocumentTheme(ctx.theme); }
    if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
    if (drawn && modeNow() !== mode) redraw();
}
if (systemDark) systemDark.addEventListener('change', () => { if (drawn && !hostMode) redraw(); });

let pending = null;
let specId = null;     // the result's handle for this spec, named in the readback
/** Send the person's answer so far now. */
function send() {
    clearTimeout(pending);
    pending = null;
    if (!drawn) return Promise.resolve();
    const { chart, start, spec } = drawn;
    const params = readback({
        start,
        now: clone(chart.getData()),
        keys: keyFields(chart.getSchema()),
        stage: spec.stageLabels || spec.stages ? chart.getStage() : undefined,
        stageLabel: chart.getStageLabel(),
        title: spec.title || (spec.widget && spec.widget.question),
        specId,
    });
    return app.updateModelContext(params).catch(() => { /* a host without model context still draws */ });
}
/** Send it at most every 400 ms while the person works. */
function report() {
    clearTimeout(pending);
    pending = setTimeout(send, 400);
}

function buttonsFor(chart) {
    buttons.undo.disabled = !chart.canUndo();
    buttons.redo.disabled = !chart.canRedo();
}

/** Draw `spec`. `keep` carries the first draw's seed and the person's rows across a redraw. */
function draw(spec, keep = null) {
    if (drawn) { drawn.chart.destroy(); root.replaceChildren(); }
    mode = modeNow();
    setTheme(mode === 'dark' ? DARK : null);
    let chart;
    try {
        chart = Elicit(compile(spec));
    } catch (e) {
        say(`This chart could not be drawn: ${e.message}`);
        return;
    }
    root.append(chart.dom());
    if (keep) {
        chart.setData(keep.now);
        if (keep.stage) chart.setStage(keep.stage);
    }
    drawn = { chart, spec, start: keep ? keep.start : clone(chart.getData()), initial: spec };
    const changed = () => { buttonsFor(chart); report(); };
    chart.on('change', changed);
    chart.on('stage', changed);
    buttonsFor(chart);
    say('Your changes go back to the assistant.');
}

/** The same chart in the current mode, with the person's rows as they are. The undo history starts again. */
function redraw() {
    const { chart, spec, start } = drawn;
    draw(spec, { start, now: clone(chart.getData()), stage: chart.getStage() });
}

buttons.undo.onclick = () => drawn && drawn.chart.undo();
buttons.redo.onclick = () => drawn && drawn.chart.redo();
buttons.reset.onclick = () => drawn && draw(drawn.initial);

app.ontoolinput = (params) => {
    input = params.arguments || null;
    say('Checking the chart…');
    // A host that reopens a card may not send the result again: ask the server.
    setTimeout(async () => {
        if (resultSeen || !input) return;
        try {
            onResult(await app.callServerTool({ name: 'ask_with_visual', arguments: input }));
        } catch { /* keep waiting for the host */ }
    }, 4000);
};

function onResult(result) {
    resultSeen = true;
    if (result.isError) {
        say('The assistant is revising this chart.');
        return;
    }
    specId = (result.structuredContent && result.structuredContent.specId) || null;
    const spec = (result._meta && result._meta['elicitjs/spec'])
        || (result.structuredContent && result.structuredContent.spec)
        || (input && input.spec);
    if (spec) draw(spec);
}
app.ontoolresult = onResult;
app.onhostcontextchanged = theme;
// A change still waiting on the debounce goes out before the card is torn down.
app.onteardown = async () => {
    if (pending) await send();
    return {};
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
theme(app.getHostContext());
app.setupSizeChangedNotifications();
