// build-lib.mjs — compile src/ to lib/, the JavaScript and declarations npm serves.
//
// tsc drops `//` comments from a declaration file. api.ts and types.ts hold only
// declarations, and their comments document the API (the MCP server reads the group
// headings in api.ts), so their .d.ts files are the source text itself.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './declarations.mjs';

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
rmSync(path.join(ROOT, 'lib'), { recursive: true, force: true });
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { cwd: ROOT, stdio: 'inherit' });
for (const file of ['api', 'types', 'agent/api']) {
    const out = path.join(ROOT, 'lib', `${file}.d.ts`);
    if (!existsSync(out)) throw new Error(`build-lib: tsc wrote no lib/${file}.d.ts`);
    writeFileSync(out, readFileSync(path.join(ROOT, 'src', `${file}.ts`), 'utf8'));
    rmSync(path.join(ROOT, 'lib', `${file}.js`)); // no code, and nothing imports it
}
