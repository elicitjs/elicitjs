import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { catalog } from './index.js';

test('the catalog accepts row bindings and table snapshots', () => {
    const valid = rows => catalog.validate({
        root: 'a',
        elements: { a: { type: 'ElicitChart', props: { spec: {}, rows }, children: [] } },
    }).success;
    assert.ok(valid({ $bindState: '/answer' }));
    assert.ok(valid([{ n: 2 }]));
    assert.ok(valid({ nodes: [{ id: 'a' }], links: [] }));
    assert.equal(valid({ $bindState: 'answer' }), false);
    assert.equal(valid([42]), false);
});

test('a bound chart seeds once, accepts store updates and writes constrained gestures', async t => {
    const { outputFiles } = await build({
        stdin: { resolveDir: process.cwd(), loader: 'jsx', contents: `
            import React from 'react';
            import { createRoot } from 'react-dom/client';
            import { createStateStore } from '@json-render/core';
            import { JSONUIProvider, Renderer } from '@json-render/react';
            import { registry } from './index.js';

            const store = window.store = createStateStore({});
            window.writes = 0;
            store.subscribe(() => window.writes++);
            const spec = {
                width: 380, height: 240,
                data: ['A','B','C','D'].map(cat => ({ cat, n: 25 })),
                schema: {
                    cat: { type: 'categorical', domain: ['A','B','C','D'] },
                    n: { type: 'quantitative', domain: [0,100] },
                },
                constraints: [{ type: 'maintainSum', total: 100, strategy: 'redistribute' }],
                marks: [{ type: 'barY', channels: {
                    x: { field: 'cat' }, y: { field: 'n', edit: { type: 'move' } },
                } }],
            };
            const tree = { root: 'chart', elements: { chart: {
                type: 'ElicitChart', props: { spec, rows: { $bindState: '/answer' } }, children: [],
            } } };
            const root = window.root = createRoot(document.body.appendChild(document.createElement('div')));
            root.render(<React.StrictMode><JSONUIProvider store={store} registry={registry}>
                <Renderer registry={registry} spec={tree} />
            </JSONUIProvider></React.StrictMode>);
        ` },
        bundle: true, write: false,
    });
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.waitForFunction(() => window.store?.get('/answer')?.length === 4);
    assert.equal(await page.evaluate(() => window.writes), 1);
    const firstBar = () => Array.from(document.querySelectorAll('svg rect'))
        .map(rect => rect.getBoundingClientRect())
        .filter(box => box.width > 30 && box.width < 150 && box.height > 20)
        .sort((a, b) => a.x - b.x)[0].toJSON();
    const before = await page.evaluate(firstBar);
    await page.evaluate(() => {
        window.svg = document.querySelector('svg');
        window.store.set('/answer', window.store.get('/answer').map((row, i) =>
            ({ ...row, n: i === 0 ? 40 : 20 })));
    });
    await page.waitForFunction(height => Array.from(document.querySelectorAll('svg rect'))
        .some(rect => rect.width.baseVal.value > 30 && rect.width.baseVal.value < 150
            && rect.height.baseVal.value > height + 10), before.height);
    const bar = await page.evaluate(firstBar);
    assert.ok(bar.height > before.height);
    assert.equal(await page.evaluate(() => window.writes), 2);
    const x = bar.x + bar.width / 2;
    await page.mouse.move(x, bar.y + 2);
    await page.mouse.down();
    await page.mouse.move(x, bar.y - 35, { steps: 6 });
    await page.mouse.up();
    const rows = await page.evaluate(() => window.store.get('/answer'));
    assert.ok(rows[0].n > 40);
    assert.ok(Math.abs(rows.reduce((total, row) => total + row.n, 0) - 100) < 1e-6);
    assert.ok(await page.evaluate(() => window.svg === document.querySelector('svg')));
    await page.evaluate(() => window.root.unmount());
    assert.equal(await page.locator('svg').count(), 0);
    assert.deepEqual(errors, []);
});
