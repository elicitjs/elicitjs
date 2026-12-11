// check-bundle — the built library must still carry its diagnostics, and the
// package must ship it.
//
// Every guard reports through core/dev.js's `warn`, which prefixes `[elicit]`.
// A build that stripped them (which happened once, when they were gated on a
// Vite-only constant that Rollup folded to `false`) is silent in every consumer,
// and `check:warnings` would report that silence as a PASS. grep cannot search
// dist/elicit.js — it is one 350KB line — so count with node.
//
// Run after `npm run build:lib`: npm run check:bundle
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import ts from 'typescript';

const bundle = readFileSync(new URL('../dist/elicit.js', import.meta.url), 'utf8');
const n = bundle.split('[elicit]').length - 1;
const MIN = 15;
if (n < MIN) {
    console.error(`check-bundle: dist/elicit.js carries ${n} "[elicit]" diagnostics; expected at least ${MIN}. Were the guards stripped?`);
    process.exit(1);
}

// Resolve only the shipped files. The workspace uses allowJs, which can
// hide declarations that depend on private, untyped JavaScript modules.
const dir = mkdtempSync(join(tmpdir(), 'elicit-consumer-'));
try {
    const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', dir], { encoding: 'utf8' }));
    if (!pack.files.some(f => f.path === 'dist/elicit.js')) {
        throw new Error('The tarball is missing dist/elicit.js. Check package.json#files.');
    }
    const pkg = join(dir, 'node_modules', 'elicitjs');
    mkdirSync(pkg, { recursive: true });
    execFileSync('tar', ['-xzf', join(dir, pack.filename), '-C', pkg, '--strip-components=1']);
    // Link only declared dependencies, using the installed lockfile versions.
    const resolve = createRequire(import.meta.url).resolve;
    for (const name of Object.keys(JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).dependencies || {})) {
        const dest = join(dir, 'node_modules', name);
        mkdirSync(dirname(dest), { recursive: true });
        symlinkSync(dirname(resolve(name + '/package.json')), dest, 'junction');
    }
    const fixture = join(dir, 'consumer.mts');
    writeFileSync(fixture, `
        import { Elicit, plot, edit } from 'elicitjs';
        import { encodeChannel } from 'elicitjs/authoring';
        import { Elicit as bundled } from 'elicitjs/dist';
        const chart = Elicit({
            schema: { x: [0, 10], y: 'quantitative', g: ['A', 'B', 'C'] },
            marks: [plot.point({ channels: { x: 'x', y: 'y', fill: { value: 'red' } },
                edits: [edit.move('x'), edit.move(['x', 'y'])] })],
        });
        const point = plot.point({ channels: { x: 'x' } });
        const field: string | undefined = point.channels?.x?.field;
        // @ts-expect-error A visual constant must use { value }.
        plot.point({ channels: { x: 20 } });
        const same: typeof Elicit = bundled;
        void encodeChannel;
        chart.destroy();
    `);
    for (const resolution of ['NodeNext', 'Bundler']) {
        const program = ts.createProgram([fixture], {
            strict: true, noEmit: true, allowJs: false, skipLibCheck: false, types: [],
            target: ts.ScriptTarget.ESNext,
            module: resolution === 'NodeNext' ? ts.ModuleKind.NodeNext : ts.ModuleKind.ESNext,
            moduleResolution: ts.ModuleResolutionKind[resolution],
        });
        const diagnostics = ts.getPreEmitDiagnostics(program);
        if (diagnostics.length) throw new Error(resolution + '\n' + ts.formatDiagnostics(diagnostics, {
            getCurrentDirectory: () => dir, getCanonicalFileName: f => f, getNewLine: () => '\n',
        }));
    }
    console.log(`check-bundle: OK — ${n} diagnostics, ${pack.files.length} files, strict NodeNext and Bundler imports passed`);
} finally {
    rmSync(dir, { recursive: true, force: true });
}
