// main.js — the `ask_with_visual` card: draws the chart live and tells the model what the person did.
//
// The spec comes from the tool call. The server checks it first; a spec with
// something to fix comes back as an error, and the card waits for the next call.
import { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { Elicit, compile, setTheme } from 'elicitjs';
import { readback, keyFields, answerText } from './readback.js';

const root = document.getElementById('chart');
const status = document.getElementById('status');
const buttons = {
    undo: document.getElementById('undo'),
    redo: document.getElementById('redo'),
    reset: document.getElementById('reset'),
    submit: document.getElementById('submit'),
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
let library = null;    // `elicitjs@<version>` the server drew it with, stored with the rows
let fields = [];       // the fields the card's edits write, from the result's _meta
const titleOf = (spec) => spec.title || (spec.widget && spec.widget.question);
/** Send the person's answer so far now. `submitted`: they pressed Submit. */
function send(submitted = false) {
    clearTimeout(pending);
    pending = null;
    if (!drawn) return Promise.resolve();
    const { chart, start, spec } = drawn;
    const params = readback({
        submitted,
        start,
        now: clone(chart.getData()),
        keys: keyFields(chart.getSchema()),
        stage: spec.stageLabels || spec.stages ? chart.getStage() : undefined,
        stageLabel: chart.getStageLabel(),
        title: titleOf(spec),
        specId,
        library,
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

// Submit: the answer is final. The rows go to the model's context first, then
// a message in the person's words starts its turn. A click is the only thing
// that sends one. The card stays editable: a later change can be submitted again.
async function submit() {
    if (!drawn) return;
    buttons.submit.disabled = true;
    const { chart, spec } = drawn;
    await send(true);
    const text = answerText({ now: chart.getData(), keys: keyFields(chart.getSchema()), fields, title: titleOf(spec) });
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
    const changed = () => { buttonsFor(chart); edited(); report(); };
    chart.on('change', changed);
    chart.on('stage', changed);
    buttonsFor(chart);
    if (!keep) edited();
    if (!keep) say(buttons.submit.hidden ? 'Your changes go back to the assistant.' : 'Submit when it shows your answer.');
}

/** The same chart in the current mode, with the person's rows as they are. The undo history starts again. */
function redraw() {
    const { chart, spec, start } = drawn;
    draw(spec, { start, now: clone(chart.getData()), stage: chart.getStage() });
}

buttons.undo.onclick = () => drawn && drawn.chart.undo();
buttons.redo.onclick = () => drawn && drawn.chart.redo();
buttons.reset.onclick = () => drawn && draw(drawn.initial);
buttons.submit.onclick = submit;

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
    library = (result.structuredContent && result.structuredContent.library) || null;
    fields = (result._meta && result._meta['elicitjs/fields']) || [];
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
// Submit shows only where the host takes a message from the card.
buttons.submit.hidden = !(app.getHostCapabilities() || {}).message;
theme(app.getHostContext());
app.setupSizeChangedNotifications();
