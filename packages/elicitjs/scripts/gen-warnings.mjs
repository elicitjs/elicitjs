#!/usr/bin/env node
// gen-warnings.mjs — write skills/elicit/references/warnings.md from WARNINGS
// (src/core/dev.js). `--check` fails when the file is stale instead.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WARNINGS } from '../src/core/dev.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'skills/elicit/references/warnings.md');

export function warningsMarkdown() {
    const rows = Object.entries(WARNINGS).map(([code, { means, fix }]) => `| \`${code}\` | ${means} | ${fix} |`);
    return [
        '# Warnings',
        '',
        'Each prints `[elicit] <code>: <message>` once. `onWarning(cb)` gets `{ code, message, path, hint, key }`;',
        '`path` locates it in the spec (`marks[0].channels.y.edit`) when known. The message names the exact fix.',
        '',
        '| code | means | fix |',
        '| --- | --- | --- |',
        ...rows,
        '',
    ].join('\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const text = warningsMarkdown();
    if (process.argv.includes('--check')) {
        const now = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
        if (now !== text) {
            console.error('gen-warnings: skills/elicit/references/warnings.md is stale. Run npm run gen:warnings -w elicitjs.');
            process.exit(1);
        }
    } else {
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, text);
        console.log(`gen-warnings: wrote ${path.relative(root, out)} (${text.length} chars)`);
    }
}
