// Keep direct Node imports and the docs alias usable without a build step.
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

const { outputText } = ts.transpileModule(read('core/format.ts'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
emit('core/format.js', '// Generated from format.ts by gen:source.\n' + outputText);

// These interfaces inherit only universal options. Own members supply the
// per-factory keys. Keep literal order for the messages shown to authors.
const source = ts.createSourceFile('types.d.ts', read('types.d.ts'), ts.ScriptTarget.Latest);
const start = '// Generated from types.d.ts by gen:source';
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
const vocab = read('vocabulary.js');
const from = vocab.indexOf(start), to = vocab.indexOf(end);
if (from < 0 || to < from) throw new Error('Missing generated options block in vocabulary.js');
emit('vocabulary.js', vocab.slice(0, from) + lines.join('\n') + '\n' + vocab.slice(to));
