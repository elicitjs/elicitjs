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
const caps = { updateModelContext: { text: {} }, serverTools: {}, ...(window.__MESSAGES ? { message: { text: {} } } : {}) };
const bridge = new AppBridge(null, { name: 'test-host', version: '0' }, caps, window.__HOST_CONTEXT ? { hostContext: window.__HOST_CONTEXT } : {});
window.__bridge = bridge;
window.__messages = [];
bridge.onmessage = async (p) => { window.__messages.push(p); return {}; };
bridge.onupdatemodelcontext = async (p) => { window.__contexts.push(p); return {}; };
// A host that kept no result answers the card's own call to show.
bridge.oncalltool = async (p) => { window.__called = p.name; return window.__FALLBACK; };
bridge.oninitialized = async () => {
  await bridge.sendToolInput({ arguments: window.__INPUT });
  if (window.__RESULT) await bridge.sendToolResult(window.__RESULT);
  window.__sent = true;
};
await bridge.connect(new PostMessageTransport(iframe.contentWindow, iframe.contentWindow));
`;

const scriptSafe = (s) => s.replace(/<\/script/gi, '<\\/script');

async function hostPage(input, result, fallback = null, hostContext = null, messages = false) {
    const bundle = await build({
        stdin: { contents: HOST, resolveDir: here, loader: 'js' },
        bundle: true, format: 'esm', platform: 'browser', target: 'es2022', write: false, logLevel: 'silent',
    });
    const view = fs.readFileSync(VIEW_FILE, 'utf8');
    return `<!doctype html><html><body>
<script>window.__VIEW = ${scriptSafe(JSON.stringify(view))}; window.__INPUT = ${JSON.stringify(input)}; window.__RESULT = ${JSON.stringify(result)}; window.__FALLBACK = ${JSON.stringify(fallback)}; window.__HOST_CONTEXT = ${JSON.stringify(hostContext)}; window.__MESSAGES = ${messages};</script>
<script type="module">${scriptSafe(bundle.outputFiles[0].text)}</script>
</body></html>`;
}

describe('the show card', () => {
    let browser = null;
    let client;
    beforeAll(async () => {
        client = await connect({ local: false });
        try { browser = await getBrowser(); } catch { browser = null; }
    });
    afterAll(async () => { await closeBrowser(); });

    async function open(spec, { withResult = true, hostContext = null, messages = false } = {}) {
        const { result } = await call(client, 'ask_with_visual', { spec });
        const page = await (await browser.newContext()).newPage();
        const html = withResult ? await hostPage({ spec }, result, null, hostContext, messages) : await hostPage({ spec }, null, result, hostContext, messages);
        await page.setContent(html, { waitUntil: 'load' });
        await page.waitForFunction(() => window.__sent === true, null, { timeout: 15000 });
        const frame = page.frames().find((f) => f !== page.mainFrame());
        return { page, frame };
    }

    it('draws the chart, and a drag reaches the model as context', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES);
        await frame.waitForSelector('#chart svg');
        expect(await frame.textContent('#status')).toMatch(/go back to the assistant/);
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
        expect(last.content[0].text).toMatch(/\(specId s\d+\)/);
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
        expect(message.content[0].text).toBe('My answer to "Split the shares": A 25; B 25; C 25; D 25.');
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
        expect((await page.evaluate(() => window.__messages[0])).content[0].text).toBe('My answer to "Remote work helps.": Agree.');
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
        const bars = () => frame.$$eval('#chart svg rect', (rects) => rects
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
        const { result } = await call(client, 'ask_with_visual', input);
        const page = await (await browser.newContext()).newPage();
        await page.setContent(await hostPage(input, result), { waitUntil: 'load' });
        await page.waitForFunction(() => window.__sent === true, null, { timeout: 15000 });
        const frame = page.frames().find((f) => f !== page.mainFrame());
        await frame.waitForSelector('#chart svg');
        expect(Number(await frame.getAttribute('#chart svg', 'width'))).toBe(500);
        await page.context().close();
    });

    it('asks the server itself when the host sends no result', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open(SHARES, { withResult: false });
        await frame.waitForSelector('#chart svg', { timeout: 10000 });
        expect(await page.evaluate(() => window.__called)).toBe('ask_with_visual');
        await page.context().close();
    });

    it('waits for a fixed spec when show returns an error', async (ctx) => {
        if (!browser) ctx.skip();
        const { page, frame } = await open({ ...SHARES, marks: [{ ...SHARES.marks[0], colour: 'red' }] });
        await frame.waitForFunction(() => /revising/.test(document.getElementById('status').textContent), null, { timeout: 5000 });
        expect(await frame.$('#chart svg')).toBeNull();
        await page.context().close();
    });
});
