// @vitest-environment jsdom
// Regressions from the audit pass over the public surface: the chart object,
// the JSON layer, the `ui` layer and the widgets.
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
    Elicit, plot, edit, elements, ui, widgets, format, compile, recorder, setWarnings,
} from '../src/index.js';
import { compileExpr, liftExpr } from '../src/json/expr.js';
import { flowSpec, px, steps, tick, frame, fire } from './ui-fixtures.js';

const mounted = [];
afterEach(() => {
    mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); });
    vi.unstubAllGlobals();
});
function mount(spec) {
    const el = Elicit(spec);
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}
/** The warnings `fn` logs. Resets the dedup store first. */
async function warningsOf(fn) {
    const seen = [];
    const orig = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    setWarnings(true);
    try { await fn(); } finally { console.warn = orig; }
    return seen;
}

const barSpec = (extra = {}) => ({
    width: 400, height: 300, margins: { top: 0, right: 0, bottom: 0, left: 0 }, axes: false,
    schema: {
        cat: { type: 'categorical', domain: ['a', 'b', 'c'] },
        n: { type: 'quantitative', domain: [0, 100] },
        g: { type: 'categorical', domain: ['p', 'q', 'r'] },
    },
    data: [{ cat: 'a', n: 10, g: 'p' }, { cat: 'b', n: 20, g: 'q' }, { cat: 'c', n: 30, g: 'r' }],
    marks: [plot.barY({
        id: 'bars',
        channels: {
            x: { field: 'cat' },
            y: { field: 'n', edit: edit.move({ name: 'drag' }) },
            fill: { field: 'g', edit: edit.cycle({ name: 'cyc' }) },
        },
        edits: [edit.select({ name: 'sel' }), edit.remove({ name: 'rm', gesture: 'dblclick', stage: 1 })],
    })],
    ...extra,
});

describe('margins', () => {
    it('a side left out keeps its default', async () => {
        const el = mount(barSpec({ margins: { left: 60 } }));
        await tick();
        const m = el.metrics();
        expect(m.margins).toEqual({ top: 20, right: 20, bottom: 30, left: 60 });
        expect(m.innerWidth).toBe(400 - 60 - 20);
        expect(m.innerHeight).toBe(300 - 20 - 30);
    });
});

describe('a destroyed chart is inert', () => {
    it('destroy() before the first frame cancels it', async () => {
        const el = Elicit(barSpec());
        document.body.appendChild(el.dom());
        el.destroy();
        await tick();
        expect(el.dom().querySelector('svg')).toBeNull();
        el.dom().remove();
    });

    it('draws nothing more, clears its stage listeners, and warns for a call that would drive it', async () => {
        const el = mount(barSpec());
        await tick();
        let stages = 0;
        let renders = 0;
        el.on('stage', () => { stages++; });
        el.destroy();
        el.on('render', () => { renders++; });
        const w = await warningsOf(() => {
            el.setStage(1);
            el.nextStage();
            el.control('drag', 0).set(77);
            el.emit({ type: 'click', x: 10, y: 10 });
        });
        expect(el.getStage()).toBe(0);
        expect(stages).toBe(0);
        expect(renders).toBe(0);
        expect(el.getData()[0].n).toBe(10);
        for (const call of ['setStage', 'nextStage', 'control', 'emit']) {
            expect(w.some((m) => m.includes(`chart.${call}()`) && m.includes('destroyed'))).toBe(true);
        }
        // The dataset is not the chart's to end: it still takes a write.
        expect(el.set('n', 5, { index: 1 })).toBe(true);
        expect(() => el.destroy()).not.toThrow();
    });

    it('a live chart warns for none of it', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await warningsOf(() => {
            el.setStage(1);
            el.control('drag', 0).set(77);
            el.emit({ type: 'click', x: 10, y: 10 });
        });
        expect(w).toEqual([]);
        expect(el.getData()[0].n).toBe(77);
    });

    it('cancels the pending reflow frame', async () => {
        let resized = () => {};
        vi.stubGlobal('ResizeObserver', class {
            constructor(cb) { resized = cb; }
            observe() {}
            disconnect() {}
        });
        const asked = [];
        const cancelled = [];
        vi.stubGlobal('requestAnimationFrame', () => { asked.push(asked.length + 100); return asked[asked.length - 1]; });
        vi.stubGlobal('cancelAnimationFrame', (id) => { cancelled.push(id); });
        const el = Elicit(barSpec({ responsive: 'reflow' }));
        document.body.appendChild(el.dom());
        await tick();
        // The frame the resize asks for, told apart from any the motion clock asked for.
        const before = asked.length;
        resized();
        expect(asked).toHaveLength(before + 1);
        el.destroy();
        expect(cancelled).toContain(asked[before]);
        el.dom().remove();
    });

    it('ui.attach on it warns and attaches nothing', async () => {
        const el = mount(flowSpec());
        await tick();
        el.destroy();
        let built = 0;
        const w = await warningsOf(() => { ui.attach(el, [ui.custom(() => { built++; })]); });
        expect(built).toBe(0);
        expect(el.dom().querySelector('.elicit-ui')).toBeNull();
        expect(w.some((m) => m.includes('ui.attach') && m.includes('destroyed'))).toBe(true);
    });
});

describe('chart.setStage', () => {
    it('refuses a stage that is not a whole number, 0 or more', async () => {
        const el = mount(barSpec());
        await tick();
        let fired = 0;
        el.on('stage', () => { fired++; });
        const w = await warningsOf(() => { el.setStage('1'); el.setStage(NaN); el.setStage(-3); el.setStage(1.5); });
        expect(el.getStage()).toBe(0);
        expect(fired).toBe(0);
        expect(w.some((m) => m.includes('setStage("1")') && m.includes('whole number'))).toBe(true);
        el.setStage(1);
        expect(el.getStage()).toBe(1);
        expect(fired).toBe(1);
    });
});

describe('chart.theme', () => {
    it('is readable when the theme holds a function, and a copy on every read', async () => {
        const color = (c) => c;
        const el = mount(flowSpec({ extra: { theme: { effects: { hovered: { outline: { color } } } } } }));
        await tick();
        expect(el.theme.effects.hovered.outline.color).toBe(color);
        el.theme.ui.accent = 'hotpink';
        expect(el.theme.ui.accent).not.toBe('hotpink');
        ui.attach(el, [ui.contextMenu()]);
        expect(el.dom().querySelector('.elicit-ui')).not.toBeNull();
    });
});

describe('chart.emit', () => {
    it('warns for an event with no type, and does not throw', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await warningsOf(() => {
            expect(() => el.emit(undefined)).not.toThrow();
            el.emit({});
            el.control('drag', 0).emit(null);
        });
        expect(w.some((m) => m.includes('chart.emit(event)') && m.includes('`type`'))).toBe(true);
    });

    it('takes a view from scene() as the node', async () => {
        const el = mount(barSpec());
        await tick();
        const view = el.scene({ mark: 'bars', index: 1 })[0];
        const w = await warningsOf(() => { el.emit({ type: 'click', node: view }); });
        expect(w).toEqual([]);
        expect(el.getSelectionAll()).toEqual([1]);
    });

    it('warns for a view that is no longer drawn', async () => {
        const el = mount(barSpec());
        await tick();
        const view = el.scene({ mark: 'bars', index: 2 })[0];
        el.setData([{ cat: 'a', n: 10, g: 'p' }]);
        await tick();
        const w = await warningsOf(() => { el.emit({ type: 'click', node: view }); });
        expect(w.some((m) => m.includes('drawn in this frame'))).toBe(true);
        expect(el.getSelectionAll()).toEqual([]);
    });
});

describe('chart.control warnings name the cause', () => {
    it('a click edit takes no value: .set() says to .fire()', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await warningsOf(() => { el.control('cyc', 0).set('r'); el.control('sel', 1).set(1); });
        expect(el.getData()[0].g).toBe('p');
        expect(w.filter((m) => m.includes('.fire()') && m.includes('takes no value'))).toHaveLength(2);
        expect(w.some((m) => m.includes('begin()'))).toBe(false);
    });

    it('a value the scale has no place for is named, and nothing is written', async () => {
        const el = mount(barSpec());
        await tick();
        for (const bad of ['abc', NaN, null]) {
            const w = await warningsOf(() => { el.control('drag', 2).set(bad); });
            expect(el.getData()[2].n).toBe(30);
            expect(w).toHaveLength(1);
            expect(w[0]).toContain('has no place for');
            expect(w[0]).toContain('[0, 100]');
        }
        const none = await warningsOf(() => { el.control('drag', 2).set(); });
        expect(none[0]).toContain('no value was given');
        // A good value still writes, and one past the domain still clamps.
        const ok = await warningsOf(() => { el.control('drag', 2).set(55); el.control('drag', 1).set(500); });
        expect(ok).toEqual([]);
        const n = el.getData().map((d) => d.n);
        expect(n[1]).toBe(100);
        expect(n[2]).toBeCloseTo(55, 6);
    });

    it('a string index is called a string, not a missing row', async () => {
        const el = mount(barSpec());
        await tick();
        const w = await warningsOf(() => { el.control('drag', '1').set(5); });
        expect(el.getData()[1].n).toBe(20);
        expect(w).toHaveLength(1);
        expect(w[0]).toContain('the string "1"');
        expect(w[0]).not.toContain('there is no row');
    });
});

describe('compile', () => {
    it('reads its grammar tables by own key only', () => {
        for (const json of [{ constructor: 1 }, { toString: 1 }, { marks: [{ type: 'bar', toString: 1 }] }]) {
            expect(() => compile(json)).not.toThrow();
        }
        expect(compile({ marks: [{ type: 'bar', valueOf: 3 }] }).marks).toHaveLength(1);
        expect(() => compile({ marks: [{ type: 'bar', toString: { expr: '1' } }] }))
            .toThrow('[elicit] compile: marks[0].toString: this option takes no function');
        expect(() => compile({ renderer: 'constructor' })).toThrow('[elicit] compile: renderer: unknown renderer "constructor"');
    });

    it('takes null for its options', () => {
        expect(compile({ width: 300 }, null)).toEqual({ width: 300 });
    });

    it('refuses a number or `true` in a slot, with the path', () => {
        expect(() => compile({ marks: 5 })).toThrow('[elicit] compile: marks: expected { "type": … }');
        expect(() => compile({ marks: [{ type: 'bar' }, true] })).toThrow('[elicit] compile: marks[1]:');
        // Unset stays unset.
        expect(compile({ marks: [null, false] }).marks).toEqual([null, false]);
    });

    it('refuses a `__proto__` key instead of setting a prototype', () => {
        const json = JSON.parse('{ "marks": [{ "type": "bar", "__proto__": { "channels": {} } }] }');
        expect(() => compile(json)).toThrow('[elicit] compile: marks[0]: "__proto__" is not an option.');
    });
});

describe('expressions read own names only', () => {
    it('refuses a name that lives on Object.prototype', () => {
        for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
            expect(() => compileExpr(name, ['datum'])).toThrow('unknown variable');
        }
        expect(() => compileExpr('constructor', 'ctx')).toThrow('cannot be read');
        expect(compileExpr('toString', 'ctx')({})).toBeUndefined();
        expect(compileExpr('true ? null : undefined', ['datum'])()).toBeNull();
    });

    it('does not lift an arrow that reads such a name from outside', () => {
        // eslint-disable-next-line no-undef
        expect(liftExpr((d) => d.x > valueOf, ['datum', 'index', 'data'])).toBeNull();
        expect(liftExpr((d) => d.x > 1, ['datum', 'index', 'data'])).toBe('datum.x > 1');
    });

    it('keeps the parentheses of a unary under a member', () => {
        const text = liftExpr((d) => (-d.a).b, ['datum']);
        expect(text).toBe('(-datum.a).b');
        expect(liftExpr((d) => -d.a.b, ['datum'])).toBe('-datum.a.b');
        expect(liftExpr((d) => - -d.a, ['datum'])).toBe('--datum.a');
    });
});

describe('a formatter inside format.prefix / format.suffix', () => {
    const js = format.prefix('$', format.number('.1f'));

    it('compiles from a descriptor', () => {
        const inner = { type: 'number', specifier: '.1f' };
        const spec = compile({ axes: { x: { tickFormat: { type: 'prefix', prefix: '$', inner } }, y: { tickFormat: { type: 'suffix', suffix: ' km', inner } } } });
        expect(spec.axes.x.tickFormat(3.14159)).toBe(js(3.14159));
        expect(spec.axes.y.tickFormat(3.14159)).toBe('3.1 km');
        // A specifier string still works, and so does an expression.
        expect(compile({ axes: { x: { tickFormat: { type: 'prefix', prefix: '$', inner: '.2f' } } } }).axes.x.tickFormat(3.14159)).toBe('$3.14');
        expect(compile({ axes: { x: { tickFormat: { type: 'prefix', prefix: '$', inner: { expr: 'value * 2' } } } } }).axes.x.tickFormat(2)).toBe('$4');
    });

    it('records as JSON and comes back the same', () => {
        const rec = recorder();
        const { json } = rec.toJSON({ axes: { x: { tickFormat: rec.format.prefix('$', rec.format.number('.1f')) } } });
        expect(json.axes.x.tickFormat).toEqual({ type: 'prefix', prefix: '$', inner: { type: 'number', specifier: '.1f' } });
        const back = compile(JSON.parse(JSON.stringify(json)));
        expect(back.axes.x.tickFormat(3.14159)).toBe('$3.1');
    });
});

describe('ui.handles', () => {
    const S = steps();
    const grips = (el) => [...el.dom().querySelectorAll('.elicit-ui-handle:not([hidden])')];

    it('Escape after a stroke that committed nothing leaves earlier edits alone', async () => {
        const el = mount(flowSpec());
        await tick();
        ui.attach(el, [ui.handles({ on: { mark: 'note' } })]);
        el.set('w', 200, { index: 0, table: 'steps' });   // the top of the width range
        el.set('label', 'Changed', { index: 2, table: 'steps' });
        await tick();
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        const right = grips(el)[1];
        const box = el.scene({ mark: 'note/body', index: 0 })[0].box;
        const edge = box.x + box.width;
        fire(right, 'pointerdown', { x: edge, y: 60 });
        fire(right, 'pointermove', { x: edge + 30, y: 60 });   // nothing left to widen
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(el.getData().steps[2].label).toBe('Changed');
        expect(el.getData().steps[0].w).toBe(200);
    });

    it('reads every key of its `on` query without a warning', async () => {
        expect(await warningsOf(() => { ui.handles({ on: { mark: 'note', index: 1 } }); ui.handles({ on: { mark: 'note' } }); ui.handles(); })).toEqual([]);
    });
});

describe('ui.actions', () => {
    it('warns for a placement it does not have and uses the default', async () => {
        const el = mount(flowSpec());
        await tick();
        const item = { icon: 'trash', label: 'Remove', edit: 'delete' };
        const w = await warningsOf(() => { ui.attach(el, [ui.actions({ on: { mark: 'note' }, placement: 'topright', items: [item] })]); });
        expect(w).toHaveLength(1);
        expect(w[0]).toContain('"topright"');
        fire(el.dom(), 'pointermove', px(steps()[0]));
        await frame();
        // Off the top-right corner, not centred on the mark.
        expect(el.dom().querySelector('.elicit-ui-group').style.transform).toContain('translate(0, -100%)');
        expect(await warningsOf(() => { ui.actions({ placement: 'bottom-left' }); ui.actions(); })).toEqual([]);
    });
});

describe('ui.network', () => {
    it('names the other end of a link by the link\'s own ref columns', async () => {
        const spec = flowSpec();
        const flows = spec.schema.tables.flows.fields;
        spec.schema.tables.flows.fields = { from: flows.source, to: flows.target, fromSide: flows.fromSide, toSide: flows.toSide };
        spec.data.flows = [
            { from: 's1', to: 's2', fromSide: 'right', toSide: 'left' },
            { from: 's3', to: 's2', fromSide: 'right', toSide: 'left' },
        ];
        spec.marks[0] = plot.link({
            id: 'flow',
            channels: { source: { field: 'from' }, target: { field: 'to' }, sourceSide: { field: 'fromSide' }, targetSide: { field: 'toSide' } },
            edits: [edit.network.rewire({ name: 'rewire' }), edit.remove({ name: 'unlink', gesture: 'commit' })],
        });
        const el = mount(spec);
        await tick();
        ui.attach(el, [ui.network()]);
        const left = el.scene({ table: 'steps', index: 1, channel: 'port' }).find((p) => p.side === 'left');
        fire(el.dom(), 'pointermove', left.center);
        await frame();
        const detach = [...el.dom().querySelectorAll('.elicit-ui-group button')].find((b) => /Detach/.test(b.getAttribute('aria-label') || ''));
        detach.click();
        const rows = [...el.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')].map((r) => r.textContent);
        expect(rows).toEqual(['Remove link from s1', 'Remove link from s3']);
    });
});

describe('widgets', () => {
    it('interval and region seed inside the domain they are given', async () => {
        expect(widgets.interval().data).toEqual([{ cat: 'estimate', mean: 50, lo: 30, hi: 70 }]);
        expect(widgets.region().data).toEqual([{ x1: 3, x2: 7, y1: 3, y2: 7 }]);
        const w = await warningsOf(async () => {
            const a = mount(widgets.interval({ domain: [0, 1] }));
            const b = mount(widgets.region({ domain: { x: [0, 1], y: [100, 200] } }));
            await tick();
            expect(a.getData()[0]).toMatchObject({ mean: 0.5, lo: 0.3, hi: 0.7 });
            expect(b.getData()[0]).toEqual({ x1: 0.3, x2: 0.7, y1: 130, y2: 170 });
        });
        expect(w).toEqual([]);
        // A value the author states is kept.
        expect(widgets.interval({ domain: [0, 10], value: { mean: 4 } }).data[0]).toMatchObject({ mean: 4, lo: 3, hi: 7 });
    });

    it('labeledValue gates retyping with the same stage as dragging', async () => {
        const el = mount(widgets.labeledValue({ input: 'text', stage: 1 }));
        await tick();
        expect(el.edits().map((e) => [e.type, e.available])).toEqual([['editText', false], ['move', false]]);
        el.setStage(1);
        expect(el.edits().every((e) => e.available)).toBe(true);
    });
});

// ── Breaking round: one widget contract, the public surface ─────────────────
describe('widgets take one vocabulary', () => {
    it('seed every widget with `value` and bound it with `domain`', () => {
        expect(widgets.allocation({ categories: ['a', 'b'], value: [70, 30] }).data.map((d) => d.share)).toEqual([70, 30]);
        const hist = widgets.histogram({ bins: ['x', 'y'], domain: [0, 10], value: [4] });
        expect(hist.data.map((d) => d.n)).toEqual([4, 0]);
        expect(hist.schema.n.domain).toEqual([0, 10]);
        expect(widgets.region({ value: { x1: 1 } }).data[0]).toEqual({ x1: 1, x2: 7, y1: 3, y2: 7 });
        expect(widgets.lineCone({ value: { r: 0.5 } }).data).toEqual([{ r: 0.5, spread: 0 }]);
        expect(widgets.slider().schema.value.domain).toEqual([0, 100]);
    });

    it('multipleChoice caps the picks with maxChoices', () => {
        const spec = widgets.multipleChoice({ options: ['a', 'b', 'c'], maxChoices: 1 });
        expect(spec.constraints.map((c) => c.type)).toEqual(['unique', 'count']);
    });

    it('warns once for an option a widget does not read, naming the ones it does', async () => {
        const w = await warningsOf(() => {
            widgets.multipleChoice({ max: 2 });
            widgets.histogram({ values: [1], max: 10 });
            widgets.region({ xDomain: [0, 1] });
            widgets.lineCone({ stage: 1 });
        });
        expect(w).toHaveLength(5);
        expect(w[0]).toContain('widgets.multipleChoice({ max: … })');
        expect(w[0]).toContain('maxChoices');
        expect(w.some((m) => m.includes('widgets.lineCone({ stage: … })'))).toBe(true);
        expect(await warningsOf(() => { widgets.likert({ options: ['a'], value: 'a', stage: 0 }); })).toEqual([]);
    });

    it('probabilityTokens removes a token on Alt-click only', () => {
        const remove = widgets.probabilityTokens().marks[0].edits.find((e) => e.type === 'remove');
        expect(remove.when({ event: { altKey: true } })).toBe(true);
        expect(remove.when({ event: {} })).toBe(false);
        // An Alt-click must not also drop a new token.
        const create = widgets.probabilityTokens().marks[0].edits.find((e) => e.type === 'create');
        expect(create.when({ event: { altKey: true } })).toBe(false);
        expect(create.when({ event: {} })).toBe(true);
    });
});

describe('renderer by name', () => {
    it('takes "canvas" in a JavaScript spec and warns for an unknown name', async () => {
        const el = mount({ ...barSpec(), renderer: 'canvas' });
        await tick();
        expect(el.dom().querySelector('canvas')).not.toBeNull();
        const w = await warningsOf(() => { mount({ ...barSpec(), renderer: 'webgl' }); });
        expect(w.some((m) => m.includes('"webgl"') && m.includes('"svg", "canvas"'))).toBe(true);
    });
    it('records a name as the same name', () => {
        const rec = recorder();
        expect(rec.toJSON({ renderer: 'canvas' }).json.renderer).toBe('canvas');
    });
});

describe('hover names a row as the selection does', () => {
    it('a primary-table row is a bare index, another table\'s is { table, index }', async () => {
        const el = mount(flowSpec());
        await tick();
        const heard = [];
        el.on('hover', (h) => heard.push(h));
        expect(el.hover(1)).toBe(true);
        expect(el.getHover()).toBe(1);
        expect(el.hover({ table: 'flows', index: 0 })).toBe(true);
        expect(el.getHover()).toEqual({ table: 'flows', index: 0 });
        expect(el.hover({ table: 'steps', index: 2 })).toBe(true);
        expect(el.getHover()).toBe(2);
        expect(heard).toEqual([1, { table: 'flows', index: 0 }, 2]);
        const w = await warningsOf(() => { el.hover({ table: 'nope', index: 0 }); });
        expect(el.getHover()).toBe(null);
        expect(w.some((m) => m.includes('no table "nope"'))).toBe(true);
    });
});

describe('chart.edits() reports an edit\'s action', () => {
    it('scale.categories edits carry add / rename / remove; others carry none', async () => {
        const spec = barSpec();
        spec.marks = [...spec.marks, elements.axisX({ id: 'xaxis', edits: edit.scale.categories() })];
        const el = mount(spec);
        await tick();
        const cats = el.edits({ mark: 'xaxis' }).filter((e) => e.type === 'scale.categories');
        expect(cats.map((e) => e.action)).toEqual(['add', 'rename', 'remove']);
        expect(el.edits({ mark: 'bars' }).every((e) => !('action' in e))).toBe(true);
    });
});

describe('chart.destroyed', () => {
    it('is false until destroy() runs, and read-only', async () => {
        const el = mount(barSpec());
        expect(el.destroyed).toBe(false);
        el.destroy();
        expect(el.destroyed).toBe(true);
        expect(el.dom().hasAttribute('data-elicit-destroyed')).toBe(false);
        expect(() => { 'use strict'; el.destroyed = false; }).toThrow();
    });
});

describe('ui.network finds an edit whatever its table is called', () => {
    // flowSpec's tables are named steps / flows, with the roles nodes / links.
    for (const table of ['steps', 'nodes']) {
        it(`offers Remove for a node edit with table: "${table}"`, async () => {
            const spec = flowSpec();
            spec.marks[1] = plot.sticker({
                id: 'note',
                edits: [edit.remove({ name: 'delete', gesture: 'commit', table })],
                channels: {
                    x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' },
                    width: { field: 'w', scale: { range: [60, 200] } },
                },
            });
            const el = mount(spec);
            await tick();
            ui.attach(el, [ui.network()]);
            fire(el.dom(), 'contextmenu', px(steps()[1]));
            const rows = [...el.dom().querySelectorAll('.elicit-ui-menu [role^=menuitem]')].map((r) => r.textContent);
            expect(rows).toContain('Remove');
        });
    }
});

describe('ui `on` is a SceneQuery everywhere', () => {
    const S = steps();
    const grips = (el) => [...el.dom().querySelectorAll('.elicit-ui-handle:not([hidden])')];

    it('ui.handles puts grips only on the rows its query picks', async () => {
        const el = mount(flowSpec());
        await tick();
        ui.attach(el, [ui.handles({ on: { mark: 'note', index: 1 } })]);
        fire(el.dom(), 'pointermove', px(S[0]));
        await frame();
        expect(grips(el)).toHaveLength(0);
        fire(el.dom(), 'pointermove', px(S[1]));
        await frame();
        expect(grips(el).length).toBeGreaterThan(0);
    });

    it('a contextMenu item takes a SceneQuery, and a bare string warns', async () => {
        const menuLabels = (el) => [...document.querySelectorAll('.elicit-ui-menu [role="menuitem"]')].map((b) => b.textContent);
        const el = mount(flowSpec());
        await tick();
        ui.attach(el, [ui.contextMenu({ items: [
            { label: 'On the second', on: { mark: 'note', index: 1 }, onSelect: () => {} },
            { label: 'On any note', on: { mark: 'note' }, onSelect: () => {} },
        ] })]);
        fire(el.dom(), 'contextmenu', px(S[0]));
        expect(menuLabels(el)).toEqual(['On any note']);
        const w = await warningsOf(() => {
            const items = [{ label: 'Old', on: 'note', onSelect: () => {} }];
            const b = mount(flowSpec());
            ui.attach(b, [ui.contextMenu({ items })]);
            return tick().then(() => fire(b.dom(), 'contextmenu', px(S[0])));
        });
        expect(w.some((m) => m.includes('on: { mark: "note" }'))).toBe(true);
    });
});
