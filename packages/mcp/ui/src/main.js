// main.js — the `ask_with_visual` card: draws the chart live and tells the model what the person did.
//
// The spec comes from the tool call. The server checks it first; a spec with
// something to fix comes back as an error, and the card waits for the next call.
import { App, PostMessageTransport, applyDocumentTheme, applyHostStyleVariables } from '@modelcontextprotocol/ext-apps';
import { Elicit, compile } from 'elicitjs';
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

function theme(ctx) {
    if (!ctx) return;
    if (ctx.theme) applyDocumentTheme(ctx.theme);
    if (ctx.styles && ctx.styles.variables) applyHostStyleVariables(ctx.styles.variables);
}

let pending = null;
/** Send the person's answer so far, at most every 400 ms. */
function report() {
    clearTimeout(pending);
    pending = setTimeout(() => {
        if (!drawn) return;
        const { chart, start, spec } = drawn;
        const params = readback({
            start,
            now: clone(chart.getData()),
            keys: keyFields(chart.getSchema()),
            stage: spec.stageLabels || spec.stages ? chart.getStage() : undefined,
            stageLabel: chart.getStageLabel(),
            title: spec.title,
        });
        app.updateModelContext(params).catch(() => { /* a host without model context still draws */ });
    }, 400);
}

function buttonsFor(chart) {
    buttons.undo.disabled = !chart.canUndo();
    buttons.redo.disabled = !chart.canRedo();
}

function draw(spec) {
    if (drawn) { drawn.chart.destroy(); root.replaceChildren(); }
    let chart;
    try {
        chart = Elicit(compile(spec));
    } catch (e) {
        say(`This chart could not be drawn: ${e.message}`);
        return;
    }
    root.append(chart.dom());
    drawn = { chart, spec, start: clone(chart.getData()), initial: spec };
    const changed = () => { buttonsFor(chart); report(); };
    chart.on('change', changed);
    chart.on('stage', changed);
    buttonsFor(chart);
    say('Your changes go back to the assistant.');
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
    const spec = (result._meta && result._meta['elicitjs/spec'])
        || (result.structuredContent && result.structuredContent.spec)
        || (input && input.spec);
    if (spec) draw(spec);
}
app.ontoolresult = onResult;
app.onhostcontextchanged = theme;

await app.connect(new PostMessageTransport(window.parent, window.parent));
theme(app.getHostContext());
app.setupSizeChangedNotifications();
