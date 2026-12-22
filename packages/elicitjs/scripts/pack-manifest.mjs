// pack-manifest.mjs — the entry points npm serves, in place while a tarball is made.
//
// In the repo, `elicitjs` resolves to the TypeScript source, so the docs, the MCP server
// and the adapters run what you edit without a build. Node will not run TypeScript from
// node_modules, so the published package resolves to the compiled lib/ instead. npm runs
// this as `prepack` and, with --restore, as `postpack`; check:bundle tests the result.
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './declarations.mjs';

const file = path.join(ROOT, 'package.json');
const saved = path.join(ROOT, '.package.json.source');

/** './src/agent/api.ts' -> './lib/agent/api.d.ts' under `types`, './lib/….js' elsewhere. */
function published(value, key) {
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, published(v, k)]));
    return value.replace(/^\.\/src\/(.+)\.ts$/, (_, name) => `./lib/${name}${key === 'types' ? '.d.ts' : '.js'}`);
}

if (process.argv.includes('--restore')) {
    if (existsSync(saved)) renameSync(saved, file);
} else {
    // An earlier pack that stopped half way left the published manifest in place.
    if (existsSync(saved)) renameSync(saved, file);
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    for (const key of ['main', 'module', 'types', 'exports']) pkg[key] = published(pkg[key], key);
    for (const { import: entry, types } of Object.values(pkg.exports).filter((e) => typeof e === 'object')) {
        for (const f of [entry, types]) if (!existsSync(path.join(ROOT, f))) throw new Error(`pack-manifest: ${f} is missing. Run npm run build:lib -w elicitjs`);
    }
    copyFileSync(file, saved);
    writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}
