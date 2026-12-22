// gen-source.mjs — write the option keys and choices of `point`, `move` and `count` into
// src/vocabulary.ts, and the types every option takes into src/optionTypes.ts, from the
// interfaces in src/types.ts.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url);
const read = file => readFileSync(new URL(file, src), 'utf8');
function emit(file, text) {
    if (existsSync(new URL(file, src)) && read(file) === text) return;
    if (process.argv.includes('--check')) {
        throw new Error(`Stale src/${file}. Run npm run gen:source -w elicitjs`);
    }
    writeFileSync(new URL(file, src), text);
}

// These interfaces inherit only universal options. Own members supply the
// per-factory keys. Keep literal order for the messages shown to authors.
const source = ts.createSourceFile('types.ts', read('types.ts'), ts.ScriptTarget.Latest);
const start = '// Generated from types.ts by gen:source';
const end = '// End generated options';
const lines = [start];
for (const [name, option] of [['Point', 'shape'], ['Move', 'mode'], ['Count', 'strategy']]) {
    const type = source.statements.find(s => ts.isInterfaceDeclaration(s) && s.name.text === name + 'Options');
    const members = type?.members;
    if (!members?.every(m => ts.isPropertySignature(m) && ts.isIdentifier(m.name))) {
        throw new Error(`Expected ${name}Options with named properties`);
    }
    const union = members.find(m => m.name.text === option)?.type;
    if (!union || !ts.isUnionTypeNode(union) ||
        !union.types.every(t => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal))) {
        throw new Error(`Expected a string union for ${name}Options.${option}`);
    }
    const prefix = name.toUpperCase();
    lines.push(`const ${prefix}_KEYS = [${members.map(m => "'" + m.name.text + "'").join(', ')}];`);
    lines.push(`export const ${prefix}_${option.toUpperCase()} = [${union.types.map(t => t.getText(source)).join(', ')}];`);
}
const vocab = read('vocabulary.ts');
const from = vocab.indexOf(start), to = vocab.indexOf(end);
if (from < 0 || to < from) throw new Error('Missing generated options block in vocabulary.ts');
emit('vocabulary.ts', vocab.slice(0, from) + lines.join('\n') + '\n' + vocab.slice(to));

const { optionTypes } = await import('./option-types.mjs');
const quoted = s => (s.includes("'") ? JSON.stringify(s) : `'${s}'`);
const entry = ([key, types]) => `${/^\w+$/.test(key) ? key : `'${key}'`}: ${quoted(types)}`;
emit('optionTypes.ts', [
    '// Generated from types.ts by gen:source. Do not edit.',
    '//',
    '// What each option takes, in the notation core/optionValues.ts reads. An entry named for a',
    '// namespace holds for each of its factories, unless the factory\'s own entry says otherwise.',
    "// '' takes anything.",
    'export const OPTION_TYPES: Record<string, Record<string, string>> = {',
    ...Object.entries(optionTypes()).flatMap(([name, types]) => [
        `    ${/^\w+$/.test(name) ? name : `'${name}'`}: {`,
        ...Object.entries(types).map((e) => `        ${entry(e)},`),
        '    },',
    ]),
    '};',
    '',
].join('\n'));
