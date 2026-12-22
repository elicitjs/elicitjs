// @vitest-environment jsdom
// An option an edit factory does not read is reported, not swallowed. `makeEdit`
// stamps what its factory's vocabulary cannot account for; the engine subtracts the
// knobs the edit's DRIVER declares (`Driver.options`) and warns on the rest.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Elicit, plot, edit, setWarnings } from '../src/index.js';
import { UNVERIFIED } from '../src/edit/shared.js';
import { driverFor } from '../src/edit/drivers/index.js';
import { createScale } from '../src/core/scales.js';
import { slideDriver } from '../src/edit/drivers/slide.js';
import { moveDriver } from '../src/edit/drivers/move.js';
import { tick, attach, captureWarnings } from './helpers.js';

let warned;
beforeEach(() => { setWarnings(true); warned = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { warned.mockRestore(); setWarnings(false); });

const messages = () => warned.mock.calls.map((c) => c.join(' ')).filter((m) => m.includes('[elicit]'));

async function mount(edits) {
    const el = Elicit({
        width: 200, height: 100,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 5, y: 5 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits })],
    });
    attach(el);
    await tick();
    return el;
}

describe('edit option validation', () => {
    it('makeEdit stamps keys neither the universal set nor the factory vocabulary knows', () => {
        expect(edit.slide({ exent: 200 })[UNVERIFIED]).toEqual(['exent']);
        expect(edit.slide({ extent: 200, axis: 'y' })[UNVERIFIED]).toBeUndefined();
        expect(edit.move({ mode: 'relative', stage: 1, guide: true })[UNVERIFIED]).toBeUndefined();
    });

    it('reports a typo on a mark, once', async () => {
        await mount([edit.rotate({ pivot: 'mark', fold: false, pviot: 'plot' })]);
        const hits = messages().filter((m) => m.includes('pviot'));
        expect(hits.length).toBe(1);
        expect(hits[0]).toMatch(/rotate\(\)/);
    });

    it("does not report a knob the edit's driver declares", async () => {
        await mount([edit.brushRect({ resize: 'x', edgeInset: 6 })]);
        expect(messages().filter((m) => m.includes('editopt'))).toEqual([]);
        // The same knob on an edit that reaches the driver by pick alone is fine too.
        await mount([edit.custom(() => undefined, { pick: 'brush', channels: ['x1', 'x2'], edgeInset: 4 })]);
        expect(messages().filter((m) => m.includes('editopt'))).toEqual([]);
    });
});

// A 400 x 400 plot with no margins: a value of v sits at pixel 4v, y flipped.
function scatter(edits, extra = {}, channels = {}, data) {
    const changes = [];
    const el = Elicit({
        width: 400, height: 400, axes: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 100] },
            y: { type: 'quantitative', domain: [0, 100] },
            s: { type: 'quantitative', domain: [2, 30] },
        },
        data: data || [{ x: 50, y: 50, s: 12 }, { x: 10, y: 10, s: 12 }, { x: 90, y: 90, s: 12 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 's' }, ...channels }, edits })],
        onChange: (d) => changes.push(JSON.parse(JSON.stringify(d))),
        ...extra,
    });
    attach(el);
    return { el, changes };
}

describe('per-edit options warn on an edit that ignores them', () => {
    /** Mount each edit on its own chart, let it render, and return the warnings. */
    async function warnedFor(edits) {
        setWarnings(true);
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            for (const e of edits) scatter([e]);
            await tick();
        } finally { setWarnings(false); }
        const out = spy.mock.calls.map((c) => String(c[0]));
        spy.mockRestore();
        return out;
    }
    it('defaults, into, inline, multiline and spans are not universal', async () => {
        const w = await warnedFor([
            edit.move({ defaults: { s: 3 } }),
            edit.resize({ channels: ['size'], into: 'new' }),
            edit.set({ channels: ['x'], inline: true }),
            edit.remove({ multiline: true }),
            edit.slide({ channels: ['x'], spans: true }),
        ]);
        for (const [type, key] of [['move', 'defaults'], ['resize', 'into'], ['set', 'inline'], ['remove', 'multiline'], ['slide', 'spans']]) {
            expect(w.some((m) => m.includes(`${type}()`) && m.includes(`\`${key}\``) && m.includes('not an option')), key).toBe(true);
        }
    });
    it('the edits that read them take them silently', async () => {
        const w = await warnedFor([
            edit.create({ defaults: { s: 3 } }),
            edit.toggle({ defaults: { s: 3 } }),
            edit.editText({ channels: ['x'], multiline: true, inline: true }),
            edit.brushSpan({ spans: true }),
            edit.custom(() => undefined, { inline: true, into: 'new', defaults: {}, spans: true, multiline: true }),
        ]);
        expect(w.filter((m) => m.includes('not an option'))).toEqual([]);
    });
    it('no built-in factory trips its own vocabulary', () => {
        const families = Object.entries(edit).filter(([k, v]) => k !== 'when' && v && typeof v === 'object');
        const all = [
            ...Object.entries(edit).filter(([k, v]) => typeof v === 'function' && k !== 'custom').map(([, f]) => f),
            ...families.flatMap(([, fam]) => Object.values(fam)),
        ];
        for (const f of all) {
            for (const e of [f({})].flat()) {
                const driver = driverFor(e);
                const known = new Set((driver && driver.options) || []);
                const stamped = (e[UNVERIFIED] || []).filter((k) => !known.has(k));
                expect(stamped, e.type).toEqual([]);
            }
        }
    });
});

// An option given a value it does not take warns `invalid-value`, and the edit does
// what it did before with that value.
/** The edit `make()` returns, and the warnings it gave. */
const made = (make) => {
    let e;
    const lines = captureWarnings(() => { e = make(); });
    return { e, lines };
};

/** The one invalid-value line, checked to hold every part of `text`. */
const expectInvalid = (lines, ...text) => {
    const hits = lines.filter((l) => l.includes('invalid-value'));
    expect(hits.length, lines.join('\n')).toBe(1);
    for (const t of text) expect(hits[0]).toContain(t);
};

// A slide over a [0, 10] domain on a mark centred at (100, 100); with no other
// extent a track is 120 px each side.
const slideCtx = (pointer, session = {}) => ({
    channels: [{ name: 'size', field: 's', scale: { domainConfig: [0, 10] } }],
    node: { cx: 100, cy: 100 },
    datum: { s: 0 },
    pointer,
    session,
});

describe('edit.slide', () => {
    it('warns on a mode it does not take and acts as an absolute slide', () => {
        const { e, lines } = made(() => edit.slide({ mode: 'Absolute' }));
        expectInvalid(lines, 'edit.slide({ mode }) is "relative" or "absolute", got "Absolute"', 'Using "absolute"');
        expect(e.mode).toBe('Absolute');
        expect(slideDriver.wants(e)).toBe(false);
        // No anchor needed: the pointer's place on the track is the value.
        expect(e.apply(slideCtx({ x: 220, y: 100 }))).toEqual({ s: 10 });
    });

    it('warns on an axis it does not take; a relative slide then writes nothing', () => {
        const { e, lines } = made(() => edit.slide({ axis: 'z' }));
        expectInvalid(lines, 'edit.slide({ axis }) is "x" or "y", got "z"', 'writes nothing');
        // The driver anchors it under "x"; the edit looks under "z".
        expect(e.apply(slideCtx({ x: 160, y: 100 }, { slide: { 'x:s': { startPx: 100, startValue: 5 } } }))).toBeUndefined();
    });

    it('an absolute slide on a bad axis reads y', () => {
        const { e, lines } = made(() => edit.slide({ axis: 'z', mode: 'absolute' }));
        expectInvalid(lines, 'got "z"', 'Using "y"');
        expect(e.apply(slideCtx({ x: 100, y: -20 }))).toEqual({ s: 10 });
    });

    it('warns on an increase it does not take and grows right on x, down on y', () => {
        const x = made(() => edit.slide({ increase: 'top', mode: 'absolute' }));
        expectInvalid(x.lines, 'edit.slide({ increase }) is "left", "right", "up" or "down", got "top"', 'Using "right"');
        expect(x.e.apply(slideCtx({ x: 220, y: 100 }))).toEqual({ s: 10 });
        const y = made(() => edit.slide({ axis: 'y', increase: 'top', mode: 'absolute' }));
        expectInvalid(y.lines, 'Using "down"');
        expect(y.e.apply(slideCtx({ x: 100, y: 220 }))).toEqual({ s: 10 });
    });

    it('warns on an extent that is not a positive number and keeps the default', () => {
        const { e, lines } = made(() => edit.slide({ extent: -5, mode: 'absolute' }));
        expectInvalid(lines, 'edit.slide({ extent }) is a positive number of pixels, got -5');
        expect(e.apply(slideCtx({ x: 220, y: 100 }))).toEqual({ s: 10 });
    });

    it('takes its valid values silently', () => {
        for (const o of [{}, { mode: 'relative' }, { mode: 'absolute' }, { axis: 'y', increase: 'down' }, { increase: 'left' }, { extent: 40 }]) {
            expect(made(() => edit.slide(o)).lines).toEqual([]);
        }
    });
});

describe('edit.move', () => {
    it('warns on a mode it does not take and stays absolute, on a track too', () => {
        const { e, lines } = made(() => edit.move({ mode: 'Relative' }));
        expectInvalid(lines, 'edit.move({ mode }) is "absolute" or "relative", got "Relative"', 'Using "absolute"');
        expect(e.mode).toBe('Relative');
        expect(moveDriver.wants({ ...e, channels: ['length'] })).toBe(false);
    });

    it('reports a second argument, on its presets too', () => {
        edit.move(['x'], { pick: 'nearest' });
        edit.line.sweep(['y'], { threshold: 4 });
        edit.geo.move(['lon', 'lat'], {});
        expect(messages().filter((m) => m.includes('takes one argument'))).toHaveLength(3);
    });

    it('reports a channel the mark does not have', async () => {
        await mount([edit.move({ channels: ['x', 'z'] })]);
        expect(messages().join()).toMatch(/move\(\) on point\(\) edits "z", which the mark does not have.*"x", "y"/);
    });

    it('says nothing when the mark has every channel it names', async () => {
        await mount([edit.move(['x', 'y'])]);
        expect(messages()).toEqual([]);
    });

    it('names the preset it was called through', () => {
        expectInvalid(made(() => edit.line.sweep({ mode: 'drag' })).lines, 'edit.line.sweep({ mode })');
        expectInvalid(made(() => edit.geo.move({ mode: 'drag' })).lines, 'edit.geo.move({ mode })');
    });

    it('an unstated mode is valid and stays unset', () => {
        for (const o of [{}, { mode: undefined }, { mode: null }, { mode: 'absolute' }, { mode: 'relative' }]) {
            const { e, lines } = made(() => edit.move(o));
            expect(lines).toEqual([]);
            if (o.mode == null) expect(e.mode == null).toBe(true);
        }
    });
});

describe('edit.axis.scale', () => {
    const scale = () => {
        const s = createScale({ type: 'linear', domain: [0, 100] }, [0, 100]);
        s.fields = ['v'];
        return s;
    };
    const drag = (options) => {
        const s = scale();
        return edit.axis.scale(options).apply({
            session: { axis: 'x', grabEnd: 'max', anchorPixel: 0, anchorValue: 0, grabPixel: 100, grabValue: 100 },
            channels: [{ name: 'x', field: 'v', scale: s }],
            pointer: { x: 50, y: 0 },
        });
    };

    it('warns on a mode it does not take and rescales', () => {
        const { lines } = made(() => edit.axis.scale({ mode: 'Grow' }));
        expectInvalid(lines, 'edit.axis.scale({ mode }) is "rescale" or "grow", got "Grow"', 'Using "rescale"');
        expect(drag({ mode: 'Grow' })).toEqual(drag({ mode: 'rescale' }));
        expect(drag({ mode: 'Grow' }).resize).toBeUndefined();
        expect(drag({ mode: 'grow' }).resize).toBeDefined();
    });

    it('takes its valid values silently', () => {
        for (const o of [{}, { mode: 'rescale' }, { mode: 'grow' }]) expect(made(() => edit.axis.scale(o)).lines).toEqual([]);
    });
});

describe('edit.scale.categories', () => {
    it('warns on a mode it does not take', () => {
        expectInvalid(made(() => edit.scale.categories({ mode: 'resize' })).lines,
            'edit.scale.categories({ mode }) is "rescale" or "grow", got "resize"', 'Using "rescale"');
        for (const o of [{}, { mode: 'rescale' }, { mode: 'grow' }]) expect(made(() => edit.scale.categories(o)).lines).toEqual([]);
    });
});

describe('edit.rotate', () => {
    it('warns on a pivot it does not take and turns about the plot centre', () => {
        const { e, lines } = made(() => edit.rotate({ pivot: 'node', fold: false }));
        expectInvalid(lines, 'edit.rotate({ pivot }) is "plot" or "mark", got "node"', 'Using "plot"');
        const s = createScale({ type: 'linear', domain: [-180, 180] }, [-180, 180]);
        const ctx = (pivotEdit) => pivotEdit.apply({
            channels: [{ name: 'angle', field: 'a', scale: s }],
            node: { cx: 0, cy: 0 }, width: 200, height: 200, pointer: { x: 200, y: 100 },
            index: 0, datum: { a: 0 }, data: [{ a: 0 }],
        });
        expect(ctx(e)).toEqual(ctx(edit.rotate({ pivot: 'plot', fold: false })));
        for (const o of [{}, { pivot: 'plot' }, { pivot: 'mark' }]) expect(made(() => edit.rotate(o)).lines).toEqual([]);
    });
});

describe('edit.brushRect', () => {
    it('warns on a resize it does not take; the driver then resizes nothing', () => {
        const { e, lines } = made(() => edit.brushRect({ resize: 'xy' }));
        expectInvalid(lines, 'edit.brushRect({ resize }) is "both", "x", "y" or "none", got "xy"', 'Using "none"');
        expect(e.resize).toBe('xy');
    });

    it('false resizes both, as before', () => {
        const { e, lines } = made(() => edit.geo.brush({ resize: false }));
        expectInvalid(lines, 'edit.geo.brush({ resize })', 'got false', 'Using "both"');
        expect(e.resize).toBe(false);
    });

    it('takes its valid values silently', () => {
        for (const o of [{}, { resize: 'both' }, { resize: 'x' }, { resize: 'y' }, { resize: 'none' }]) {
            expect(made(() => edit.brushRect(o)).lines).toEqual([]);
        }
    });
});

describe('into', () => {
    it('line.anchor starts a new line on an into it does not take', () => {
        const { e, lines } = made(() => edit.line.anchor({ into: 'closest' }));
        expectInvalid(lines, 'edit.line.anchor({ into }) is "nearest" or "new", got "closest"', 'Using "new"');
        expect(e.into).toBe('closest');
    });

    it('line.draw and geo.draw act as "nearest"', () => {
        expectInvalid(made(() => edit.line.draw({ into: 'closest' })).lines, 'edit.line.draw({ into })', 'Using "nearest"');
        expectInvalid(made(() => edit.geo.draw({ into: 'closest' })).lines, 'edit.geo.draw({ into })', 'Using "nearest"');
    });

    it('takes its valid values silently', () => {
        for (const into of [undefined, 'nearest', 'new']) {
            expect(made(() => edit.line.anchor({ into })).lines).toEqual([]);
            expect(made(() => edit.line.draw({ into })).lines).toEqual([]);
            expect(made(() => edit.geo.draw({ into })).lines).toEqual([]);
        }
    });
});

describe('edit.view.zoom and pan', () => {
    it('warns on a limit it does not take; there is then no limit', () => {
        expectInvalid(made(() => edit.view.zoom({ limit: true })).lines,
            'edit.view.zoom({ limit }) is "declared", [lo, hi] or false, got true', 'no limit');
        expectInvalid(made(() => edit.view.pan({ limit: 'none' })).lines, 'edit.view.pan({ limit })', 'got "none"');
    });

    it('warns on zoom levels and spans that are not positive numbers, and ignores them', () => {
        for (const key of ['min', 'max', 'minSpan']) {
            expectInvalid(made(() => edit.view.zoom({ [key]: 0 })).lines, `edit.view.zoom({ ${key} }) is a positive number, got 0`, 'Ignoring it');
        }
        expectInvalid(made(() => edit.view.zoom({ factor: -2 })).lines, 'edit.view.zoom({ factor }) is a positive number, got -2');
    });

    it('takes its valid values silently', () => {
        for (const o of [{}, { limit: 'declared' }, { limit: [0, 10] }, { limit: false }, { limit: null },
            { factor: 1.5, min: 0.5, max: 8, minSpan: 2 }, { min: null }]) {
            expect(made(() => edit.view.zoom(o)).lines).toEqual([]);
        }
        expect(made(() => edit.view.pan({ limit: [0, 10] })).lines).toEqual([]);
    });
});

describe('protected fields, bad options, and gesture validation', () => {
    it('strips and warns when a caller overrides internal descriptor keys on built-in edits', () => {
        const { e, lines } = made(() => edit.move(/** @type {any} */ ({ type: 'fake', target: 'domain', inverts: false })));
        expect(e.type).toBe('move');
        expect(e.target).toBeUndefined();
        expect(e.inverts).toBe(true);
        expect(lines.filter((l) => l.includes('ignored-option')).length).toBe(3);
        // edit.custom() still accepts internal descriptor keys without warning.
        const custom = made(() => edit.custom(() => undefined, { target: 'domain', inverts: true, cardinality: 'append' }));
        expect(custom.lines).toEqual([]);
        expect(custom.e.target).toBe('domain');
        expect(custom.e.inverts).toBe(true);
    });

    it('handles null or non-object options safely and validates custom apply()', () => {
        expect(made(() => edit.move(/** @type {any} */ (null))).lines).toEqual([]);
        expect(made(() => edit.slide(/** @type {any} */ (null))).lines).toEqual([]);
        const badOpt = made(() => edit.rotate(/** @type {any} */ ('bad')));
        expectInvalid(badOpt.lines, 'edit.rotate({ options })');
        const badFn = made(() => edit.custom(/** @type {any} */ ('not-a-fn')));
        expectInvalid(badFn.lines, 'edit.custom({ apply })');
        expect(badFn.e.apply(/** @type {any} */ ({}))).toBeUndefined();
    });

    it('enforces gestures consistently on drag, wheel, fill, commit-only, and scale edits', () => {
        const dragBad = made(() => edit.move({ gesture: 'click' }));
        expect(dragBad.e.gesture).toBe('drag');
        expect(dragBad.lines.some((l) => l.includes('ignored-option') && l.includes('"click"'))).toBe(true);
        // External control (`gesture: 'commit'`) is still valid on drag and wheel edits.
        expect(made(() => edit.move({ gesture: 'commit' })).lines).toEqual([]);
        expect(made(() => edit.view.zoom({ gesture: 'commit' })).lines).toEqual([]);
        const zoomBad = made(() => edit.view.zoom({ gesture: 'drag' }));
        expect(zoomBad.e.gesture).toBe('wheel');
        expect(zoomBad.lines.some((l) => l.includes('ignored-option'))).toBe(true);
        // waffle.fill allows drag, click, or commit, and rejects wheel.
        expect(made(() => edit.waffle.fill({ gesture: 'click' })).lines).toEqual([]);
        expect(made(() => edit.waffle.fill({ gesture: 'wheel' })).e.gesture).toBe('drag');
        // sets.toggle / union / intersect are commit-only.
        for (const fn of [edit.sets.toggle, edit.sets.union, edit.sets.intersect]) {
            const res = made(() => fn({ gesture: 'click' }));
            expect(res.e.gesture).toBe('commit');
            expect(res.lines.some((l) => l.includes('ignored-option'))).toBe(true);
        }
        // scale.categories ignores gesture override and preserves commit/commit/click.
        const cats = made(() => edit.scale.categories({ gesture: 'drag' }));
        expect(cats.e.map((x) => x.gesture)).toEqual(['commit', 'commit', 'click']);
        expect(cats.lines.some((l) => l.includes('ignored-option'))).toBe(true);
    });

    it('validates edgeInset, geo.createRect dimensions, line draw/newSeries axes and minDist, and slide axis/increase match', () => {
        expectInvalid(made(() => edit.brushSpan({ edgeInset: -2 })).lines, 'edit.brushSpan({ edgeInset })');
        expectInvalid(made(() => edit.brushRect({ edgeInset: 0 })).lines, 'edit.brushRect({ edgeInset })');
        expectInvalid(made(() => edit.geo.createRect({ width: 0 })).lines, 'edit.geo.createRect({ width })');
        expectInvalid(made(() => edit.geo.createRect({ height: -3 })).lines, 'edit.geo.createRect({ height })');
        expectInvalid(made(() => edit.line.draw({ minDist: -1 })).lines, 'edit.line.draw({ minDist })');
        expectInvalid(made(() => edit.line.newSeries({ along: 'z' })).lines, 'edit.line.newSeries({ along })');
        // Slide: axis mismatch on increase warns and falls back to the axis default.
        const mismatch = made(() => edit.slide({ axis: 'x', increase: 'up', mode: 'absolute' }));
        expectInvalid(mismatch.lines, '"left" or "right" for axis: "x"', 'Using "right"');
        expect(mismatch.e.apply(slideCtx({ x: 220, y: 100 }))).toEqual({ s: 10 });
        // Slide: invalid mode falling back to absolute also vets pick as absolute and attaches pointerAt.
        const fallback = made(() => edit.slide({ mode: 'Absolute', pick: 'nearest' }));
        expect(fallback.e.pick).toBe('nearest');
        expect(typeof /** @type {any} */ (fallback.e).pointerAt).toBe('function');
    });

    it('supports move channel shorthand on geo.move and line.sweep, and flattens/filters mark.edits', async () => {
        expect(edit.geo.move(/** @type {any} */ ('lon')).channels).toEqual(['lon']);
        expect(edit.line.sweep(/** @type {any} */ ('y')).channels).toEqual(['y']);
        // Falsy entries and nested arrays in mark.edits do not throw.
        const el = await mount([false, null, [edit.move('y')]]);
        expect(el.edits().length).toBe(1);
        expect(el.edits()[0].type).toBe('move');
    });
});
