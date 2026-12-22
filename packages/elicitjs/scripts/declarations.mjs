// declarations.mjs — src/api.ts, the declared public API, read through the TypeScript
// compiler for the scripts that hold the runtime to it (check-exports, gen-spec-schema).
import ts from 'typescript';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const API_PATH = path.join(ROOT, 'src/api.ts');

/**
 * Compile src/api.ts and return its checker and exports.
 * Throws when the file cannot be read or declares no module.
 */
export function readDeclarations() {
    const program = ts.createProgram([API_PATH], {
        noEmit: true,
        strict: true,
        allowImportingTsExtensions: true,
        resolveJsonModule: true,
        skipLibCheck: true,
        target: ts.ScriptTarget.ESNext,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
    });
    const checker = program.getTypeChecker();
    const source = program.getSourceFile(API_PATH);
    if (!source) throw new Error(`cannot read ${API_PATH}`);
    const moduleSymbol = checker.getSymbolAtLocation(source);
    if (!moduleSymbol) throw new Error('src/api.ts declares no module exports.');
    const exported = new Map(checker.getExportsOfModule(moduleSymbol).map((s) => [s.getName(), s]));
    return { program, checker, source, moduleSymbol, exported };
}
