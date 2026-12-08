// An edit option given a value it does not take warns `invalid-value`, and the
// edit does what it did before with that value.
import { describe, it, expect } from 'vitest';
import { edit } from '../src/index.js';
import { createScale } from '../src/core/scales.js';
import { slideDriver } from '../src/edit/drivers/slide.js';
import { moveDriver } from '../src/edit/drivers/move.js';
import { captureWarnings } from './helpers.js';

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
