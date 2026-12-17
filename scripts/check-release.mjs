// Test the published entry points and the guides without workspace links.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const release = mkdtempSync(join(tmpdir(), 'elicitjs-release-'));
const packages = ['elicitjs', 'elicitjs-json-render', 'elicitjs-a2ui', 'elicitjs-openui'];
execFileSync('npm', ['run', 'prepublishOnly', '-w', 'elicitjs'], { stdio: 'inherit' });
const files = JSON.parse(execFileSync('npm', [
  'pack', ...packages.flatMap(name => ['-w', name]), '--json', '--pack-destination', release,
]));
const packed = new Map(files.map(p => [p.name + '@alpha', join(release, p.filename)]));
assert.equal(packed.size, packages.length);

const guide = route => readFileSync(`apps/docs/app/agents/${route}/page.mdx`, 'utf8');
const browser = await chromium.launch();
try {
  for (const slug of ['actions', 'json-render', 'a2ui', 'openui']) {
    const mdx = guide('co-authoring/' + slug);
    const install = slug === 'actions' ? guide('sdk') : mdx;
    const deps = install.match(/^npm install (.+)$/m)[1].split(/\s+/).map(dep => packed.get(dep) ?? dep);
    assert(deps.includes(packed.get('elicitjs@alpha')));
    if (slug !== 'actions') assert(deps.includes(packed.get('elicitjs-' + slug + '@alpha')));
    const jsx = mdx.split('```jsx\n')[1].split('```')[0];
    for (const react of slug === 'openui' ? [19] : [18, 19]) {
      const cwd = mkdtempSync(join(release, slug + '-'));
      try {
        writeFileSync(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
        execFileSync('npm', [
          'install', '--ignore-scripts', '--no-audit', '--no-fund', ...deps,
          'react@' + react, 'react-dom@' + react,
        ], { cwd, stdio: 'inherit' });
        execFileSync(process.execPath, ['--input-type=module', '-e',
          'import { createCatalog, exchange } from "elicitjs/agent";',
        ], { cwd });
        const result = await build({
          stdin: {
            contents: jsx + '\nimport { createRoot } from "react-dom/client"; createRoot(document.querySelector("main")).render(<Mood />);',
            loader: 'jsx', resolveDir: cwd,
          },
          jsx: 'automatic', bundle: true, write: false,
        });
        await checkExample(slug, result.outputFiles[0].text);
        console.log(`Passed ${slug} on React ${react}`);
      } finally {
        rmSync(cwd, { recursive: true, force: true });
      }
    }
  }
} finally {
  await browser.close();
}
console.log('Verified packages in', release);

async function checkExample(slug, script) {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent('<main></main>');
  await page.addScriptTag({ content: script });
  await page.locator('svg circle[data-hit]').first().waitFor();
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const output = page.locator('output');
  if (slug === 'actions') {
    await click('Add face');
    assert.equal(JSON.parse(await output.innerText()).length, 2);
    await click('Remove face');
    assert.equal(JSON.parse(await output.innerText()).length, 1);
  } else {
    if (slug !== 'json-render') {
      await click('Submit');
      await output.last().filter({ hasText: '"valence":0.52' }).waitFor();
      if (slug === 'a2ui') assert.match(await output.last().innerText(), /submitted/);
    }
    await click({
      'json-render': 'Set Excited from the store',
      a2ui: 'Set Excited from the model',
      openui: 'Restore Excited',
    }[slug]);
    await output.first().filter({ hasText: '"valence":0.7,"arousal":0.7' }).waitFor();
    if (slug !== 'json-render') assert.match(await output.last().innerText(), /"valence":0.52/);
  }
  assert.deepEqual(errors, []);
  await page.close();
}
