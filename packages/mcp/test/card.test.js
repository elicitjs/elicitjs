// card.test.js — the `ask_with_visual` card in Chromium, under a host built on ext-apps' AppBridge.
// Skips when Playwright's Chromium is not installed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'esbuild';
import { getBrowser, closeBrowser } from '../src/browser.js';
import { VIEW_FILE } from '../src/tools/show.js';
import { connect, call, SHARES } from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** A host page: the card in an iframe, connected through AppBridge. */
const HOST = `
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
window.__contexts = [];
const iframe = document.createElement('iframe');
iframe.style.cssText = 'width:700px;height:420px;border:0';
iframe.srcdoc = window.__VIEW;
document.body.append(iframe);
await new Promise((r) => { iframe.onload = r; });
const caps = { updateModelContext: { text: {} }, ...(window.__HOST.listsServerTools === false ? {} : { serverTools: {} }), ...(window.__MESSAGES ? { message: { text: {} } } : {}) };
const hostContext = { availableDisplayModes: ['inline', 'fullscreen', 'pip'], displayMode: 'inline', ...(window.__HOST_CONTEXT || {}) };
const bridge = new AppBridge(null, { name: 'test-host', version: '0' }, caps, { hostContext });
window.__bridge = bridge;
window.__messages = [];
window.__called = [];
window.__modes = [];
bridge.onmessage = async (p) => { window.__messages.push(p); return {}; };
bridge.onupdatemodelcontext = async (p) => { window.__contexts.push(p); return {}; };
// The card's calls go to the real server, through the test's MCP client.
bridge.oncalltool = async (p) => {
  window.__called.push(p.name);
  if (window.__HOST.refusesCalls) throw new Error('Tool not available');
  return window.__callServer(p.name, p.arguments);
};
bridge.onrequestdisplaymode = async ({ mode }) => { window.__modes.push(mode); bridge.setHostContext({ ...hostContext, displayMode: mode }); return { mode }; };
bridge.oninitialized = async () => {
  if (window.__HOST.stream) {
    await bridge.sendToolInputPartial({ arguments: {} });
    window.__sent = true;
    return;
  }
  await bridge.sendToolInput({ arguments: window.__INPUT });
  if (window.__RESULT) await bridge.sendToolResult(window.__RESULT);
  window.__sent = true;
};
await bridge.connect(new PostMessageTransport(iframe.contentWindow, iframe.contentWindow));
`;

const scriptSafe = (s) => s.replace(/<\/script/gi, '<\\/script');

async function hostPage(input, result, hostContext = null, messages = false, host = {}) {
    const bundle = await build({
        stdin: { contents: HOST, resolveDir: here, loader: 'js' },
        bundle: true, format: 'esm', platform: 'browser', target: 'es2022', write: false, logLevel: 'silent',
    });
    const view = fs.readFileSync(VIEW_FILE, 'utf8');
    return `<!doctype html><html><body>
<script>window.__VIEW = ${scriptSafe(JSON.stringify(view))}; window.__INPUT = ${JSON.stringify(input)}; window.__RESULT = ${JSON.stringify(result)}; window.__HOST_CONTEXT = ${JSON.stringify(hostContext)}; window.__MESSAGES = ${messages}; window.__HOST = ${JSON.stringify(host)};</script>
<script type="module">${scriptSafe(bundle.outputFiles[0].text)}</script>
</body></html>`;
}

describe('the show card', () => {
    let browser = null;
    let client;
    // The card talks to a server of its own, as in Claude Desktop, which runs two:
    // they share only the charts folder.
    let cardClient;
    beforeAll(async () => {
        client = await connect({ local: false });
        cardClient = await connect({ local: false });
        try { browser = await getBrowser(); } catch { browser = null; }
    });
    afterAll(async () => { await closeBrowser(); });

    /** A host page for the card a call opened. `withResult: false` is a host that kept no result; 'text' one that passes only its text. */
    /** `host`: `{ listsServerTools: false }` leaves serverTools out of the capabilities; `{ refusesCalls: true }` fails the card's calls. */
    async function open(spec, { withResult = true, hostContext = null, messages = false, input = { spec }, host = {} } = {}) {
        const { result } = await call(client, 'ask_with_visual', input);
        const page = await (await browser.newContext()).newPage();
        await page.exposeFunction('__callServer', async (name, args) => (await cardClient.callTool({ name, arguments: args })));
        await page.setContent(await hostPage(input, withResult === 'text' ? { content: result.content } : withResult ? result : null, hostContext, messages, host), { waitUntil: 'load' });
        await page.waitForFunction(() => window.__sent === true, null, { timeout: 15000 });
        const frame = page.frames().find((f) => f !== page.mainFrame());
        return { page, frame, result };
    }

    /** The bars, left to right: the bar-sized rects (the plot background is far wider). */
    const barsOf = (frame) => frame.$$eval('#chart svg rect.mark', (rects) => rects
        .map((r) => r.getBoundingClientRect())
        .filter((b) => b.width > 30 && b.width < 150 && b.height > 20)
        .sort((a, b) => a.left - b.left)
        .map((b) => ({ x: b.left, y: b.top, w: b.width, h: Math.round(b.height) })));

    /** Drag the first bar up by 60 px. */
    async function dragFirstBar(page, frame) {
        const [bar] = await barsOf(frame);
        const box = await (await page.$('iframe')).boundingBox();
        await page.mouse.move(box.x + bar.x + bar.w / 2, box.y + bar.y + 2);
        await page.mouse.down();
        await page.mouse.move(box.x + bar.x + bar.w / 2, box.y + bar.y - 60, { steps: 8 });
        await page.mouse.up();
    }

    it('previews partial input as text, then mounts only the checked result', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { host: { stream: true }, messages: true });
        await frame.waitForSelector('#preview');
        await page.evaluate(() => window.__bridge.sendToolInputPartial({
            arguments: { spec: { widget: { question: '<b>Budget</b>', options: ['Rent', null, 'Food'] } } },
        }));
        await frame.locator('#preview').filter({ hasText: 'Rent · Food' }).waitFor();
        expect(await frame.textContent('#preview strong')).toBe('<b>Budget</b>');
        expect(await frame.locator('#preview b, #chart svg').count()).toBe(0);
        expect(await frame.isDisabled('#submit')).toBe(true);
        expect(await page.evaluate(() => [window.__called, window.__contexts])).toEqual([[], []]);
        await page.evaluate(() => window.__bridge.sendToolInput({ arguments: window.__INPUT }));
        await frame.locator('#status').filter({ hasText: 'Checking' }).waitFor();
        expect(await frame.isVisible('#preview')).toBe(true);
        expect(await frame.locator('#chart svg').count()).toBe(0);
        await page.evaluate(async () => {
            await window.__bridge.sendToolResult(window.__RESULT);
            await window.__bridge.sendToolInputPartial({ arguments: {} });
        });
        await frame.waitForSelector('#chart svg');
        expect(await frame.isHidden('#preview')).toBe(true);
        expect(await frame.getAttribute('#status', 'title')).toMatch(/Partial inputs: 2.*duration: \d+ ms/);
        expect(await barsOf(frame)).toHaveLength(4);
        await page.close();
    });

    it('discards a cancelled preview and ignores a late result', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { host: { stream: true } });
        await frame.waitForSelector('#preview');
        await page.evaluate(async () => {
            await window.__bridge.sendToolCancelled({ reason: 'Stopped' });
            await window.__bridge.sendToolResult(window.__RESULT);
        });
        await frame.locator('#status').filter({ hasText: 'cancelled' }).waitFor();
        expect(await frame.isHidden('#preview')).toBe(true);
        expect(await frame.locator('#chart svg').count()).toBe(0);
        await page.close();
    });

    it('draws the chart, and a drag reaches the model as context', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES);
        await frame.waitForSelector('#chart svg');
        expect(await frame.textContent('#status')).toMatch(/go back to the assistant/);
        expect(await frame.getAttribute('#status', 'title')).toMatch(/no partial input/);
        // This host takes no message from the card, so there is no Submit.
        expect(await frame.isHidden('#submit')).toBe(true);

        // The bars are the bar-sized rects (the plot background is far wider). Drag the first one up.
        const bars = await frame.$$eval('#chart svg rect', (rects) => rects
            .map((r, i) => ({ i, box: r.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 30 && box.width < 150 && box.height > 20)
            .sort((a, b) => a.box.left - b.box.left)
            .map(({ i }) => i));
        const bar = frame.locator('#chart svg rect').nth(bars[0]);
        const box = await bar.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2, box.y - 60, { steps: 8 });
        await page.mouse.up();

        await page.waitForFunction(() => window.__contexts.length > 0, null, { timeout: 5000 });
        const last = await page.evaluate(() => window.__contexts[window.__contexts.length - 1]);
        expect(last.content[0].text).toMatch(/row 0: n 25 → \d/);
        const rows = last.structuredContent.rows;
        expect(rows[0].n).toBeGreaterThan(25);
        expect(rows.reduce((a, r) => a + r.n, 0)).toBeCloseTo(100, 6);
        // The readback names the card, and counts the rows still at their seed.
        expect(last.content[0].text).toMatch(/\(chart c[0-9a-f]+, specId s\d+\)/);
        expect(last.structuredContent.unchanged).toBe(rows.filter((r) => r.n === 25).length);

        // Undo puts the rows back, and says so.
        await frame.click('#undo');
        await page.waitForFunction(() => /not changed anything/.test(window.__contexts[window.__contexts.length - 1].content[0].text), null, { timeout: 5000 });
        await page.context().close();
    });

    it('sends the answer as the person when they press Submit', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open({ ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' }, { messages: true });
        await frame.waitForSelector('#chart svg');
        expect(await frame.isVisible('#submit')).toBe(true);
        expect(await frame.textContent('#status')).toMatch(/Submit when it shows your answer/);

        await frame.click('#submit');
        await page.waitForFunction(() => window.__messages.length === 1, null, { timeout: 5000 });
        const [message] = await page.evaluate(() => window.__messages);
        expect(message.role).toBe('user');
        expect(message.content[0].text).toMatch(/^My answer to "Split the shares" \(chart c[0-9a-f]+\): A 25; B 25; C 25; D 25\.$/);
        // The rows went to the context first, marked as submitted.
        const last = await page.evaluate(() => window.__contexts[window.__contexts.length - 1]);
        expect(last.structuredContent.submitted).toBe(true);
        expect(last.content[0].text).toMatch(/pressed Submit/);
        expect(await frame.textContent('#submit')).toBe('Submitted');
        expect(await frame.isDisabled('#submit')).toBe(true);

        // A change after that can be submitted again.
        await frame.click('#reset');
        await frame.waitForFunction(() => !document.getElementById('submit').disabled, null, { timeout: 5000 });
        expect(await frame.textContent('#submit')).toBe('Submit');
        await page.context().close();
    });

    it("names a widget's pick in the Submit message", async (ctx) => {
        if (!browser) ctx.skip();
        const likert = { widget: { type: 'likert', question: 'Remote work helps.', options: ['Disagree', 'Neutral', 'Agree'], value: 'Agree' } };
        const { page, frame } = await open(likert, { messages: true });
        await frame.waitForSelector('#chart svg');
        await frame.click('#submit');
        await page.waitForFunction(() => window.__messages.length === 1, null, { timeout: 5000 });
        expect((await page.evaluate(() => window.__messages[0])).content[0].text).toMatch(/^My answer to "Remote work helps\." \(chart c[0-9a-f]+\): Agree\.$/);
        await page.context().close();
    });

    it("follows the host's light or dark mode, and keeps the person's rows when it changes", async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { hostContext: { theme: 'dark' } });
        await frame.waitForSelector('#chart svg');
        const look = () => frame.evaluate(() => ({
            theme: document.documentElement.dataset.theme,
            label: getComputedStyle(document.querySelector('#chart svg text')).fill,
        }));
        const dark = await look();
        expect(dark.theme).toBe('dark');

        // The bars, left to right: the bar-sized rects.
        // The bars are the mark rects: a selection outline on the dragged bar is a rect too.
        const bars = () => frame.$$eval('#chart svg rect.mark', (rects) => rects
            .map((r) => r.getBoundingClientRect())
            .filter((b) => b.width > 30 && b.width < 150 && b.height > 20)
            .sort((a, b) => a.left - b.left)
            .map((b) => ({ x: b.left, y: b.top, w: b.width, h: Math.round(b.height) })));
        const seeded = await bars();
        const [bar] = seeded;
        const box = await (await page.$('iframe')).boundingBox();
        await page.mouse.move(box.x + bar.x + bar.w / 2, box.y + bar.y + 2);
        await page.mouse.down();
        await page.mouse.move(box.x + bar.x + bar.w / 2, box.y + bar.y - 60, { steps: 8 });
        await page.mouse.up();
        await page.waitForFunction(() => window.__contexts.length > 0, null, { timeout: 5000 });
        const before = (await bars()).map((b) => b.h);
        expect(before).not.toEqual(seeded.map((b) => b.h));

        await page.evaluate(() => window.__bridge.setHostContext({ theme: 'light' }));
        await frame.waitForFunction((was) => getComputedStyle(document.querySelector('#chart svg text')).fill !== was, dark.label, { timeout: 5000 });
        expect((await look()).theme).toBe('light');
        expect((await bars()).map((b) => b.h)).toEqual(before);
        await page.context().close();
    });

    it('draws a patched spec, which only the result carries', async (ctx) => {
        if (!browser) ctx.skip();
        const first = await call(client, 'ask_with_visual', { spec: SHARES });
        const input = { specId: first.result.structuredContent.specId, patch: [{ op: 'replace', path: '/width', value: 500 }] };
        const { page, frame } = await open(null, { input });
        await frame.waitForSelector('#chart svg');
        expect(Number(await frame.getAttribute('#chart svg', 'width'))).toBe(500);
        await page.context().close();
    });

    it('asks the server itself when the host sends no result', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { withResult: false });
        await frame.waitForSelector('#chart svg', { timeout: 10000 });
        expect(await page.evaluate(() => window.__called[0])).toBe('card_sync');
        await page.context().close();
    });

    it('waits for a fixed spec when show returns an error', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open({ ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] });
        await frame.waitForFunction(() => /revising/.test(document.getElementById('status').textContent), null, { timeout: 5000 });
        expect(await frame.$('#chart svg')).toBeNull();
        await page.context().close();
    });

    it("saves the person's rows on the server, where read_chart finds them", async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open({ ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        await dragFirstBar(page, frame);
        await expect.poll(async () => (await call(client, 'read_chart', { chartId })).result.structuredContent.rev, { timeout: 5000 }).toBeGreaterThan(0);
        const read = await call(client, 'read_chart', { chartId });
        expect(read.text).toMatch(/last changed by the person/);
        expect(read.text).toMatch(/row 0: n 25 → \d/);
        expect(read.result.structuredContent.data[0].n).toBeGreaterThan(25);
        await page.context().close();
    });

    it("shows the model's rows, and Undo takes them back", async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open({ ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        const seeded = (await barsOf(frame)).map((b) => b.h);

        const data = [{ cat: 'A', n: 70 }, { cat: 'B', n: 10 }, { cat: 'C', n: 10 }, { cat: 'D', n: 10 }];
        const wrote = await call(client, 'update_chart', { chartId, rev: 0, data });
        expect(wrote.result.isError).toBeFalsy();
        await frame.waitForFunction(() => /assistant changed the chart/.test(document.getElementById('status').textContent), null, { timeout: 6000 });
        const theirs = (await barsOf(frame)).map((b) => b.h);
        expect(theirs[0]).toBeGreaterThan(seeded[0] * 2);
        expect(await frame.isDisabled('#undo')).toBe(false);

        // Undo puts back the rows from before the model's write, and that is the person's change.
        await frame.click('#undo');
        expect((await barsOf(frame)).map((b) => b.h)).toEqual(seeded);
        await expect.poll(async () => (await call(client, 'read_chart', { chartId })).result.structuredContent.by, { timeout: 5000 }).toBe('person');
        expect((await call(client, 'read_chart', { chartId })).result.structuredContent.data).toEqual(SHARES.data);

        // A write made on an old read is refused, with the rows to start from.
        const stale = await call(client, 'update_chart', { chartId, rev: 1, data });
        expect(stale.result.isError).toBe(true);
        expect(stale.text).toMatch(/Nothing was written: the chart changed since rev 1/);
        await page.context().close();
    });

    it('marks a submitted answer on the server', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open({ ...SHARES, title: 'Split the shares', caption: 'Drag a bar.' }, { messages: true });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        await frame.click('#submit');
        await page.waitForFunction(() => window.__messages.length === 1, null, { timeout: 5000 });
        const read = await call(client, 'read_chart', { chartId });
        expect(read.result.structuredContent.submitted).toBe(true);
        expect(read.text).toMatch(/pressed Submit on these rows/);
        await page.context().close();
    });

    it('shows fullscreen or pip when the person or the model asks', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open(SHARES, { input: { spec: SHARES, display: 'fullscreen' } });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        await page.waitForFunction(() => window.__modes.includes('fullscreen'), null, { timeout: 5000 });
        expect(await frame.textContent('#fullscreen')).toBe('Exit full screen');

        // The person floats it.
        await frame.click('#pip');
        await page.waitForFunction(() => window.__modes.at(-1) === 'pip', null, { timeout: 5000 });
        expect(await frame.textContent('#pip')).toBe('Dock');

        // The model puts it back inline.
        await call(client, 'update_chart', { chartId, display: 'inline' });
        await page.waitForFunction(() => window.__modes.at(-1) === 'inline', null, { timeout: 6000 });
        expect(await frame.textContent('#pip')).toBe('Float');
        await page.context().close();
    });

    it('draws a chart again with its rows as they are', async (ctx) => {
        if (!browser) ctx.skip();
        const first = await call(client, 'ask_with_visual', { spec: SHARES });
        const { chartId } = first.result.structuredContent;
        await call(client, 'update_chart', { chartId, rev: 0, data: [{ cat: 'A', n: 40 }, { cat: 'B', n: 20 }, { cat: 'C', n: 20 }, { cat: 'D', n: 20 }] });
        const { page, frame, result } = await open(null, { input: { chartId } });
        expect(result.structuredContent.chartId).toBe(chartId);
        await frame.waitForSelector('#chart svg');
        const [a, b] = (await barsOf(frame)).map((x) => x.h);
        expect(Math.abs(a - b * 2)).toBeLessThanOrEqual(2);
        expect(await frame.textContent('#status')).toMatch(/as it is now/);
        await page.context().close();
    });

    it("syncs with a host that runs the card's calls without listing serverTools", async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open(SHARES, { host: { listsServerTools: false } });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        await dragFirstBar(page, frame);
        await expect.poll(async () => (await call(client, 'read_chart', { chartId })).result.structuredContent.rev, { timeout: 5000 }).toBeGreaterThan(0);
        expect(await frame.textContent('#status')).toMatch(/^Saved\./);
        await page.context().close();
    });

    it("says on the card when the host won't run its calls", async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { host: { refusesCalls: true } });
        await frame.waitForSelector('#chart svg');
        await dragFirstBar(page, frame);
        await frame.waitForFunction(() => /can't read this card here \(.*Tool not available.*\)/.test(document.getElementById('status').textContent), null, { timeout: 5000 });
        await page.context().close();
    });

    it('finds its chart when the host passes only the result text', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame, result } = await open(SHARES, { withResult: 'text' });
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');
        await dragFirstBar(page, frame);
        await expect.poll(async () => (await call(client, 'read_chart', { chartId })).result.structuredContent.rev, { timeout: 5000 }).toBeGreaterThan(0);
        await page.context().close();
    });

    it('renders host action toolbar buttons for custom mark specs (create, set choice, remove)', async (ctx) => {
        if (!browser) ctx.skip();
        const customSpec = {
            width: 480,
            height: 280,
            title: 'Project risks',
            caption: 'Add or select risks and set severity.',
            schema: {
                id: { type: 'categorical', key: true, open: true },
                label: { type: 'categorical', open: true },
                likelihood: [0, 100],
                impact: [0, 100],
                severity: { type: 'categorical', domain: ['low', 'medium', 'high'] },
            },
            data: [
                { id: 'r1', label: 'Vendor delay', likelihood: 40, impact: 60, severity: 'low' },
            ],
            marks: [{
                type: 'point',
                channels: {
                    x: { field: 'likelihood', edit: { type: 'move' } },
                    y: { field: 'impact', edit: { type: 'move' } },
                    fill: { field: 'severity', edit: { type: 'set', name: 'setSeverity', gesture: 'commit' } },
                },
                edits: [
                    { type: 'select' },
                    { type: 'create', name: 'addRisk', gesture: 'commit', defaults: { label: 'New risk', severity: 'medium' } },
                    { type: 'remove', name: 'removeRisk', gesture: 'commit' },
                ],
            }],
        };

        const { page, frame, result } = await open(customSpec);
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');

        expect(await frame.isVisible('#actions')).toBe(true);
        expect(await frame.textContent('#actions [data-action="addRisk"]')).toBe('+ Add risk');
        expect(await frame.isDisabled('#actions [data-action="addRisk"]')).toBe(false);
        expect(await frame.isDisabled('#actions [data-action="removeRisk"]')).toBe(true);
        expect(await frame.isDisabled('#actions [data-action="setSeverity"]')).toBe(true);

        // Clicking + Add risk appends a row and selects it, enabling setSeverity and removeRisk.
        await frame.click('#actions [data-action="addRisk"]');
        await frame.waitForFunction(() => !document.querySelector('#actions [data-action="removeRisk"]').disabled, null, { timeout: 5000 });
        expect(await frame.isDisabled('#actions [data-action="setSeverity"]')).toBe(false);

        // Change severity via the rendered select control.
        await frame.selectOption('#actions [data-action="setSeverity"]', 'high');
        await expect.poll(async () => {
            const read = await call(client, 'read_chart', { chartId });
            const rows = read.result.structuredContent.data;
            return Array.isArray(rows) && rows.length === 2 ? rows[1].severity : null;
        }, { timeout: 5000 }).toBe('high');

        // Remove the selected row via the host toolbar button.
        await frame.click('#actions [data-action="removeRisk"]');
        await expect.poll(async () => {
            const read = await call(client, 'read_chart', { chartId });
            const rows = read.result.structuredContent.data;
            return Array.isArray(rows) ? rows.length : null;
        }, { timeout: 5000 }).toBe(1);

        await page.context().close();
    });

    it('renders stage navigation in the host toolbar and skips duplicate buttons for widgets with .ui', async (ctx) => {
        if (!browser) ctx.skip();
        const stagedSpec = {
            ...SHARES,
            title: 'Two-step shares',
            caption: 'Step through stages.',
            stageLabels: ['Draft split', 'Final review'],
        };
        const { page, frame, result } = await open(stagedSpec);
        const { chartId } = result.structuredContent;
        await frame.waitForSelector('#chart svg');

        expect(await frame.isVisible('#actions')).toBe(true);
        expect(await frame.textContent('#actions .stage-status')).toBe('Step 1 of 2 · Draft split');
        expect(await frame.isDisabled('#actions [data-action="stage:prev"]')).toBe(true);
        expect(await frame.isDisabled('#actions [data-action="stage:next"]')).toBe(false);

        await frame.click('#actions [data-action="stage:next"]');
        await frame.waitForFunction(() => /Step 2 of 2/.test(document.querySelector('#actions .stage-status').textContent), null, { timeout: 5000 });
        expect(await frame.isDisabled('#actions [data-action="stage:prev"]')).toBe(false);
        expect(await frame.isDisabled('#actions [data-action="stage:next"]')).toBe(true);
        await expect.poll(async () => (await call(client, 'read_chart', { chartId })).result.structuredContent.stage, { timeout: 5000 }).toBe(1);
        await page.context().close();

        // A widget with its own ui preset (causalMap) keeps #actions hidden so buttons are not duplicated.
        const widgetOpen = await open({ widget: { type: 'causalMap', question: 'Causes', factors: ['A', 'B'], links: [] } });
        await widgetOpen.frame.waitForSelector('#chart svg');
        expect(await widgetOpen.frame.isHidden('#actions')).toBe(true);
        await widgetOpen.page.context().close();
    });
});
