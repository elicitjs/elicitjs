// check-any.mjs: hold the number of `any` types in src/ so it only falls.
//
//   node scripts/check-any.mjs            fails when the count differs from any-count.json
//   node scripts/check-any.mjs --write    lowers the recorded count; never raises it
//   node scripts/check-any.mjs --list     prints the count of each file, most first
//
// It counts the `any` keyword as a type, so a comment or a string does not count.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(fileURLToPath(import.meta.url), '../..');
const record = join(root, 'scripts/any-count.json');

const counts = readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.ts'))
    .map((f) => {
        const file = join(f.parentPath, f.name);
        let n = 0;
        const visit = (node) => {
            if (node.kind === ts.SyntaxKind.AnyKeyword) n += 1;
            ts.forEachChild(node, visit);
        };
        visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest));
        return [relative(root, file), n];
    });
const total = counts.reduce((sum, [, n]) => sum + n, 0);
const { any: allowed } = JSON.parse(readFileSync(record, 'utf8'));

if (process.argv.includes('--list')) {
    for (const [file, n] of counts.sort((a, b) => b[1] - a[1])) if (n) console.log(String(n).padStart(5), file);
}
if (total > allowed) {
    console.error(`check-any: src/ has ${total} \`any\` types, and any-count.json allows ${allowed}. Write the type, or \`unknown\` and a check. \`npm run check:any -w elicitjs -- --list\` prints the count of each file.`);
    process.exit(1);
}
if (total < allowed) {
    if (!process.argv.includes('--write')) {
        console.error(`check-any: src/ has ${total} \`any\` types, down from ${allowed}. Record it: npm run check:any -w elicitjs -- --write`);
        process.exit(1);
    }
    writeFileSync(record, `${JSON.stringify({ any: total })}\n`);
}
console.log(`check-any: ${total} \`any\` types in src/`);
