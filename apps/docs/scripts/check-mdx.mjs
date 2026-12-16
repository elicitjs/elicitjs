// Compiles docs pages (MDX) and their api.tsx files to catch syntax errors
// without a dev server.
// Usage: node apps/docs/scripts/check-mdx.mjs <route> [<route> …]   e.g. marks/bar editing/axis
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const root = new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
const require = createRequire(root + '/apps/docs/package.json');
const { compile } = await import(require.resolve('@mdx-js/mdx'));
const gfm = (await import(require.resolve('remark-gfm'))).default;
const esbuild = require('esbuild');
let bad = 0;
for (const route of process.argv.slice(2)) {
  const dir = `${root}/apps/docs/app/${route.replace(/^\//, '')}`;
  const page = `${dir}/page.mdx`;
  if (existsSync(page)) {
    try { await compile(readFileSync(page, 'utf8'), { remarkPlugins: [gfm] }); }
    catch (e) { bad++; console.log(`FAIL ${page}: ${e.message}`); }
  }
  for (const f of ['api.tsx', 'page.tsx']) {
    const p = `${dir}/${f}`;
    if (!existsSync(p)) continue;
    try { esbuild.transformSync(readFileSync(p, 'utf8'), { loader: 'tsx' }); }
    catch (e) { bad++; console.log(`FAIL ${p}: ${e.message.split('\n').slice(0, 3).join(' ')}`); }
  }
}
console.log(bad ? `${bad} file(s) failed` : 'syntax OK');
process.exit(bad ? 1 : 0);
