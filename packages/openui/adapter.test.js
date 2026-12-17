import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createLibrary, createParser } from '@openuidev/react-lang';
import { createElicitChart } from './index.js';

const spec = { widget: { type: 'likert', options: ['Low', 'High'], value: 'Low' } };
const program = 'root = ElicitChart("rating", $answer, "Submit")';

test('the library advertises only registered chart names', () => {
    assert.throws(() => createElicitChart({}), /at least one/);
    const library = createLibrary({ components: [createElicitChart({ rating: spec })], root: 'ElicitChart' });
    assert.match(library.prompt(), /ElicitChart\(chart: "rating", rows: \$binding/);
    const parser = createParser(library.toJSONSchema(), library.root);
    assert.deepEqual(parser.parse(program).meta.errors, []);
});

test('streaming, restoration under StrictMode, submission and invalid calls', async t => {
    const { outputFiles } = await build({
        bundle: true, write: false, jsx: 'automatic',
        stdin: { loader: 'jsx', resolveDir: process.cwd(), contents: `
            import { StrictMode } from 'react';
            import { createRoot } from 'react-dom/client';
            import { createLibrary, Renderer } from '@openuidev/react-lang';
            import { createElicitChart } from './index.js';

            const library = createLibrary({
                components: [createElicitChart({ rating: ${JSON.stringify(spec)} })],
                root: 'ElicitChart',
            });
            const root = createRoot(document.getElementById('host'));
            window.draw = props => root.render(<StrictMode>
                <Renderer library={library} {...props} onAction={event => window.action = event} />
            </StrictMode>);
            window.closeChart = () => root.unmount();
        ` },
    });
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent('<div id="host"></div>');
    await page.addScriptTag({ content: outputFiles[0].text });
    const draw = props => page.evaluate(async props => {
        window.draw(props);
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, props);
    const chart = page.locator('#host [data-elicit-chart]');
    await draw({ response: program, isStreaming: true });
    assert.equal(await chart.count(), 0);
    const rows = [{ choice: 'High' }];
    await draw({ response: program, initialState: { $answer: rows } });
    await page.getByRole('button', { name: 'Submit' }).click();
    const action = await page.evaluate(() => window.action);
    assert.equal(action.type, 'elicit.submit');
    assert.deepEqual(action.params, { chart: 'rating', rows });
    assert.deepEqual(action.formState.$answer, rows);
    await draw({ response: 'root = ElicitChart("rating", $answer)' });
    assert.equal(await page.locator('#host button').count(), 0);
    for (const response of ['root = ElicitChart("other", $answer)', 'root = ElicitChart("rating", "bad")']) {
        await draw({ response });
        assert.equal(await chart.count(), 0);
    }
    await page.evaluate(() => window.closeChart());
    assert.deepEqual(errors, []);
});
