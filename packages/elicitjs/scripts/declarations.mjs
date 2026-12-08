// declarations.mjs — src/index.d.ts read through the TypeScript compiler, for the
// scripts that hold the runtime to its declarations (check-exports, gen-spec-schema).
//
// `allowJs` is check-exports' choice: the authoring kit is declared as
// `typeof import('./authoring/index.js')`, so its members come from the JSDoc on
// the JS itself, and without allowJs that type resolves to nothing. The schema
// reads without it, because the JS types change some option types it converts.
import ts from 'typescript';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DTS_PATH = path.join(ROOT, 'src/index.d.ts');

/**
 * Compile src/index.d.ts and return its checker and exports.
 * Throws when the file cannot be read or declares no module.
 * @param {{ allowJs?: boolean }} [options]
 */
export function readDeclarations({ allowJs = false } = {}) {
    const program = ts.createProgram([DTS_PATH], {
        noEmit: true,
        strict: true,
        allowJs,
        checkJs: false,
        skipLibCheck: true,
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
    });
    const checker = program.getTypeChecker();
    const source = program.getSourceFile(DTS_PATH);
    if (!source) throw new Error(`cannot read ${DTS_PATH}`);
    const moduleSymbol = checker.getSymbolAtLocation(source);
    if (!moduleSymbol) throw new Error('src/index.d.ts declares no module exports.');
    const exported = new Map(checker.getExportsOfModule(moduleSymbol).map((s) => [s.getName(), s]));
    return { program, checker, source, moduleSymbol, exported };
}
