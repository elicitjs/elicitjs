// Dataset-only timings. Keep setup, assertions and reads outside the timed calls.
import assert from 'node:assert/strict';
import { Elicit, constraints } from '../src/index.ts';

const schema = { id: { type: 'quantitative', key: true }, x: [0, 100] };
const rows = n => Array.from({ length: n }, (_, id) => ({ id, x: 0 }));
const samples = new Map();
function time(label, run) {
    const start = performance.now();
    const result = run();
    const elapsed = performance.now() - start;
    if (!samples.has(label)) samples.set(label, []);
    samples.get(label).push(elapsed);
    return result;
}

function writes(label, spec, listeners = 0, count = 1) {
    const ds = Elicit.dataset(spec);
    const before = ds.getData();
    let calls = 0;
    for (let i = 0; i < listeners; i++) ds.on('change', () => { calls++; });
    time(label, () => ds.transaction(() => {
        for (let index = 0; index < count; index++) {
            if (!ds.set('x', 1, { index })) throw Error('Write refused');
        }
    }));
    assert.equal(calls, listeners * count);
    const after = ds.getData();
    assert.ok((after.nodes ?? after).slice(0, count).every(d => d.x === 1));
    assert.ok(time(label + ' undo', () => ds.undo()));
    assert.deepEqual(ds.getData(), before);
    assert.ok(!ds.canUndo());
    assert.ok(ds.redo());
    assert.deepEqual(ds.getData(), after);
    assert.equal(calls, listeners * (count + 2));
}

// A custom constraint provides a structural edit without rendering a chart.
function structural(n, kind, keyed) {
    const data = rows(n);
    const extra = rows(n / 4).map(d => ({ ...d, id: n + d.id }));
    const change = old => kind === 'insert' ? extra.concat(old)
        : kind === 'delete' ? old.slice(extra.length)
        : old.map(d => ({ ...d })).reverse();
    const ds = Elicit.dataset({
        schema: keyed ? schema : { id: 'quantitative', x: [0, 100] }, data,
        constraints: [constraints.custom(({ oldData }) => change(oldData))],
    });
    const label = (keyed ? 'keyed ' : 'unkeyed ') + kind;
    // Select alternating rows so a reorder that leaves stale indices fails.
    ds.selectWhere(d => d.id % 2 === 0, { all: true });
    const expected = data.filter(d => d.id % 2 === 0 && (kind !== 'delete' || d.id >= extra.length)).map(d => d.id);
    function check() {
        const current = ds.getData();
        const ids = ds.getSelectionAll().map(i => current[i].id).sort((a, b) => a - b);
        assert.deepEqual(ids, expected);
    }
    assert.ok(time(label, () => ds.set('x', 1)));
    assert.deepEqual(ds.getData(), change(data));
    check();
    assert.ok(time(label + ' undo', () => ds.undo()));
    assert.deepEqual(ds.getData(), data);
    check();
    assert.ok(time(label + ' redo', () => ds.redo()));
    check();
}

for (const n of [1000, 4000]) {
    samples.clear();
    const data = rows(n);
    const flat = { schema, data };
    const network = {
        schema: { structure: 'network', tables: {
            nodes: { id: { type: 'categorical', key: true }, x: [0, 100] },
            links: { source: { type: 'source' }, target: { type: 'target' } },
        } },
        data: {
            nodes: data.map(d => ({ ...d, id: String(d.id) })),
            links: data.slice(1).map(d => ({ source: String(d.id - 1), target: String(d.id) })),
        },
    };
    for (let trial = 0; trial < 6; trial++) {
        writes('single', flat);
        writes('single + listener', flat, 1);
        writes('32 writes', flat, 0, 32);
        writes('32 writes + listener', flat, 1, 32);
        writes('32 writes + 4 listeners', flat, 4, 32);
        writes('network', network);
        writes('network + listener', network, 1);
        writes('75% context + listener', { ...flat, context: (_, i) => i < n * 0.75 }, 1);
        writes('predicate lock', { ...flat, lock: d => { d.x = 99; return false; } });
        const ds = Elicit.dataset(flat);
        time('field scan', () => ds.selectWhere('x', 1, { all: true }));
        time('predicate scan', () => ds.selectWhere(d => { d.x = 99; return false; }, { all: true }));
        assert.deepEqual(ds.getData(), data);
        for (const keyed of [true, false]) {
            for (const kind of ['insert', 'delete']) structural(n, kind, keyed);
        }
        structural(n, 'reverse', true);
    }
    console.log(n + ' rows, median ms (5 trials after warmup)');
    for (const [label, times] of samples) {
        console.log(label.padEnd(32), times.slice(1).sort((a, b) => a - b)[2].toFixed(3));
    }
}
