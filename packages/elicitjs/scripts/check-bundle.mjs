// check-bundle — the built library must still carry its diagnostics, and the
// package must ship it.
//
// Every guard reports through core/dev.ts's `warn`, which prefixes `[elicit]`.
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

// Resolve only the shipped files. In the workspace `elicitjs` is the TypeScript
// source; the tarball holds the compiled lib/ and the entry points pack-manifest.mjs writes.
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
    // Execute the packed JS with its peer installed, outside the workspace.
    symlinkSync(dirname(dirname(resolve('d3'))), join(dir, 'node_modules/d3'), 'junction');
    execFileSync(process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict';
        import { authoring } from 'elicitjs';
        import * as kit from 'elicitjs/authoring';
        import * as agent from 'elicitjs/agent';
        import { authoring as bundled } from 'elicitjs/dist';
        const cat = agent.createCatalog({ preset: 'questions' });
        assert.equal(typeof cat.prompt(), 'string');
        assert.equal(cat.validate({ widget: { type: 'slider', question: 'Q', domain: [0, 10] } }).valid, true);
        assert.equal(agent.repairSpec({ mark: { type: 'bary', color: 'teal' } }).spec.marks[0].type, 'barY');
        const { resolveFormat } = kit;
        for (const key of ['LINK_SHAPES', 'hitTest', 'stackLayout', 'tileCover']) {
            assert.equal(key in kit, false, key);
        }
        assert.deepEqual(Object.keys(bundled).sort(), Object.keys(kit).sort());
        assert.deepEqual(Object.keys(authoring), Object.keys(kit));
        for (const key of Object.keys(kit)) {
            assert.equal(authoring[key], kit[key], key);
            assert.equal(typeof bundled[key], typeof kit[key], key);
        }
        for (const format of [resolveFormat, bundled.resolveFormat]) {
            assert.equal(format('.2f')(1.2), '1.20');
            assert.equal(format('.2f')(''), '');
            assert.equal(format(null)(null), '');
            const callback = value => String(value);
            assert.equal(format(callback), callback);
        }
    `], { cwd: dir });
    const fixture = join(dir, 'consumer.mts');
    writeFileSync(fixture, `
        import { Elicit, plot, edit, compile, type Chart, type DatasetSpec, type JsonSpec } from 'elicitjs';
        import { authoring } from 'elicitjs';
        import * as kit from 'elicitjs/authoring';
        import { authoring as bundledKit } from 'elicitjs/dist';
        // @ts-expect-error The renderer's private picker is not an authoring helper.
        kit.hitTest;
        // @ts-expect-error Link implementation types are private.
        type PrivateLink = import('elicitjs/authoring').LinkShape;
        const rootKit: typeof kit = authoring;
        const subpathKit: typeof authoring = kit;
        const distKit: typeof kit = bundledKit;
        import { encodeChannel, resolveFormat } from 'elicitjs/authoring';
        import { createCatalog, validateSpec, repairSpec, patchSpec, readback, exchange, type AgentCatalog } from 'elicitjs/agent';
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
        const widened: Chart = chart;
        chart.getData().map(row => row.x);
        chart.on('change', rows => rows.map(row => row.x));
        chart.on('select', (first, all) => all.includes(first ?? 0));
        chart.on('stage', (index, label) => label?.slice(index));
        chart.on('hover', row => typeof row === 'object' && row?.table);
        chart.on('render', () => {});
        chart.on('destroy', () => {});
        // @ts-expect-error A row can be null or a named table reference.
        chart.on('hover', row => row.toFixed());
        // @ts-expect-error The label may be null.
        chart.on('stage', (i, label) => label.toUpperCase());
        // @ts-expect-error Selection reports references, not rows.
        chart.on('select', (first, all) => all[0].x);
        // @ts-expect-error Render has no payload.
        chart.on('render', frame => frame);
        // @ts-expect-error Destroy has no payload.
        chart.on('destroy', chart => chart);
        // @ts-expect-error A single table has no nodes key.
        chart.on('change', data => data.nodes);
        // @ts-expect-error Dataset listeners cannot observe chart frames.
        chart.dataset.on('render', () => {});
        chart.transaction(() => chart.set('x', 2));
        chart.transaction(() => { throw new Error(); });
        // @ts-expect-error Transactions are synchronous.
        chart.transaction(async () => {});
        chart.selectWhere((row, i) => row.x > i, { all: true });
        chart.selectWhere(row => !!row.x, undefined, { all: true });
        chart.selectWhere('x', 1, { all: true });
        // @ts-expect-error Predicate options are checked.
        chart.selectWhere(row => !!row.x, { every: true });
        const network = Elicit.dataset({ schema: { structure: 'network', tables: {
            nodes: { id: 'categorical' }, links: { source: 'categorical', target: 'categorical' }
        } } });
        network.chart({}).dataset.getData().nodes.map(row => row.id);
        network.on('change', data => data.links.map(link => link.target));
        Elicit({ schema: { structure: 'table', tables: { data: { x: [0, 1] } } } }).getData().map(d => d.x);
        Elicit({ schema: { structure: 'table', tables: { scores: { role: 'data', fields: { x: [0, 1] } } } } }).getData().scores.map(d => d.x);
        const view = compile({ marks: [] });
        const ds = compile({ schema: { x: [0, 10] } });
        Elicit.dataset(ds).chart(view);
        // @ts-expect-error Chart-only specs have no schema.
        Elicit(view);
        // @ts-expect-error Dataset-only specs don't declare marks.
        ds.marks;
        Elicit(compile({ schema: {}, marks: [] }));
        Elicit(compile({ widget: { type: 'slider' } }));
        declare const json: JsonSpec;
        const dynamic = compile(json);
        // @ts-expect-error Arbitrary JSON may describe only a view.
        Elicit(dynamic);
        if (dynamic.schema) Elicit({ ...dynamic, schema: dynamic.schema });
        declare const input: DatasetSpec;
        const data = Elicit.dataset(input).getData();
        if (Array.isArray(data)) data.map(row => row.x);
        else data.nodes.map(row => row.id);
        // @ts-expect-error Keep the top-level spec closed.
        Elicit({ schema: {}, markz: [] });
        const same: typeof Elicit = bundled;
        const formatted: string = resolveFormat('.1f')(2);
        // @ts-expect-error A format is a specifier or a callback.
        resolveFormat(2);
        void encodeChannel;
        const cat: AgentCatalog = createCatalog({ preset: 'questions' });
        const promptText: string = cat.prompt();
        const schemaObj: Record<string, unknown> = cat.schema({ target: 'structured' });
        const valOk: boolean = validateSpec({ widget: { type: 'slider' } }).valid;
        const rep = repairSpec({ width: 400 });
        const patched = patchSpec(rep.spec, [{ op: 'replace', path: '/width', value: 500 }]);
        const rb = readback({ start: [], now: [] });
        const ex = exchange(chart, { readiness: { requireTouched: true } });
        const snap = ex.snapshot();
        const exRes = ex.apply({ op: 'set', index: 0, values: { x: 4 } }, { actor: 'agent', baseRev: snap.rev });
        ex.destroy();
        void promptText; void schemaObj; void valOk; void patched; void rb; void exRes;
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
