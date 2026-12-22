// @vitest-environment jsdom
// The value of an option against its declared type (core/optionValues.ts). The sweep gives
// every option of every factory each kind of value it does not take, draws the chart, and
// wants exactly one warning: none means the check does not reach the option, two mean the
// factory reports it as well (REPORTED_BY_FACTORY).
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
    Elicit, plot, elements, guides, edit, constraints, layout, looks, widgets, ui, setWarnings, onWarning,
} from '../src/index.ts';
import { OPTION_TYPES } from '../src/optionTypes.ts';
import { optionTypes, takesValue, typesInWords } from '../src/core/optionValues.ts';
import { baseMark, baseElement } from '../src/vocabulary.ts';
import { captureWarnings } from './helpers.js';

const OF_KIND = { word: 'zz-no', digits: '5', number: 12.5, true: true, false: false, object: { zz: 1 }, array: ['zz'], function: () => 'zz' };
const about = (key) => (w) => ['invalid-value', 'ignored-option'].includes(w.code) && w.message.includes(key);
const xy = { x: { field: 'x' }, y: { field: 'y' } };
const rows = () => [
    { id: 'a', k: 'a', x: 20, y: 30, w: 30, h: 20, lon: 1, lat: 2, t: 'hi' },
    { id: 'b', k: 'b', x: 60, y: 70, w: 30, h: 20, lon: 3, lat: 4, t: 'yo' },
];
const number = { type: 'quantitative', domain: [0, 100] };
const text = { type: 'categorical', domain: ['a', 'b'] };
const spec = (more) => ({
    width: 200, height: 200, data: rows(),
    schema: { id: text, k: text, t: { type: 'text' }, x: number, y: number, w: number, h: number, lon: number, lat: number },
    ...more,
});
const points = (more) => plot.point({ channels: xy, ...more });

/** A chart that draws `make(options)`, for a factory of one namespace. */
const CHART = {
    plot(name, make, options) {
        if (name === 'link') {
            return {
                width: 200, height: 200,
                data: { nodes: rows(), links: [{ source: 'a', target: 'b' }, { source: 'a', target: 'a' }] },
                schema: { tables: {
                    nodes: { key: 'id', columns: { id: 'categorical', x: number, y: number } },
                    links: { links: 'nodes', columns: { source: 'categorical', target: 'categorical' } },
                } },
                marks: [make({ table: 'links', ...options }), plot.point({ table: 'nodes', channels: xy, size: 12 })],
            };
        }
        const own = {
            composite: { parts: [plot.point()] },
            sticker: { channels: { ...xy, text: { field: 't' } } },
            arc: { channels: { value: { field: 'x' } } },
            waffle: { channels: { x: { field: 'k' }, y: { field: 'y' } } },
            geoLine: { channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } },
            geoPolygon: { channels: { lon: { field: 'lon' }, lat: { field: 'lat' } } },
            // `probe` is read only with this grip.
            ...('probe' in options ? { trend: { grip: 'probe' }, trendBand: { grip: 'probe' } } : {}),
        }[name];
        const free = /^geo|^face$|^curve$|^trend/.test(name);
        return spec({ marks: [make({ ...(free ? {} : { channels: xy }), ...own, ...options })] });
    },
    elements: (name, make, options) => spec({
        marks: [points({ channels: { ...xy, fill: { field: 'x' } } })], elements: [make(options)],
    }),
    guides: (name, make, options) => spec({
        marks: [points()],
        guides: [name === 'annotate' ? make('note', { at: { x: 20, y: 20 }, ...options })
            : name === 'prompt' ? make('ask', options) : name === 'custom' ? make(() => [], options) : make(options)],
    }),
    edit: (name, make, options) => spec({ marks: [points({ edits: [name === 'custom' ? make(() => {}, options) : make(options)] })] }),
    constraints: (name, make, options) => spec({ marks: [points()], constraints: [name === 'custom' ? make(() => undefined, options) : make(options)] }),
    layout: (name, make, options) => spec({
        marks: [plot.rect({ channels: xy, width: 10, height: 10 })], layout: [name === 'custom' ? make(() => {}, options) : make(options)],
    }),
    looks: (name, make, options) => spec({
        marks: [points()], looks: [name === 'custom' ? make('vec4 look(vec2 uv) { return chart(uv); }', options) : make(options)],
    }),
    widgets: (name, make, options) => make(options),
    spec: (name, make, options) => spec({ marks: [points()], ...options }),
};

/** The factories of a namespace by name, one for each set of variants. */
function factoriesOf(space, from, path = []) {
    return Object.entries(from).flatMap(([key, value]) => {
        const name = [...path, key].join('.');
        if (typeof value !== 'function') return value && typeof value === 'object' ? factoriesOf(space, value, [...path, key]) : [];
        // `edit.when` holds predicates, `register*` and `define*` make keywords.
        if (/^(when\.|register|define)/.test(name) || name === 'attach') return [];
        const base = space === 'plot' ? baseMark(name) : space === 'elements' ? baseElement(name) : name;
        return base === name || !base ? [[name, value]] : [];
    });
}

/** The warnings of a call, as records. */
function made(build) {
    const got = [];
    setWarnings(true);
    const off = onWarning((w) => { got.push(w); return false; });
    try { build(); } catch { /* the factory */ }
    off();
    return got;
}

/** The warnings of a chart drawn once. A wrong value may stop the draw: it has warned by then. */
const drawn = (chartSpec) => made(() => {
    vi.useFakeTimers();
    let chart;
    try {
        chart = Elicit(chartSpec());
        vi.runOnlyPendingTimers();
        draws += 1;
    } finally {
        chart?.destroy();
        vi.useRealTimers();
    }
});
/** Charts whose first frame drew to its end. */
let draws = 0;

afterEach(() => setWarnings(true));

/**
 * The options of a factory that did not warn exactly once, as `name.key given kind: count`.
 * An option every factory of the namespace takes gets one wrong value, and a chart only
 * when making it says nothing. A factory's own options get each kind, in a chart.
 */
function sweep(space, name, make) {
    const own = OPTION_TYPES[`${space}.${name}`] || {};
    const wrong = [];
    for (const key of new Set([...Object.keys(own), ...(space === 'spec' ? [] : Object.keys(OPTION_TYPES[space] || {})), ...(space === 'spec' ? Object.keys(OPTION_TYPES.spec) : [])])) {
        const types = optionTypes(space, name, key);
        if (!types) continue;
        const shared = space !== 'spec' && !(key in own);
        let kinds = Object.entries(OF_KIND).filter(([, value]) => !takesValue(types, value));
        if (shared) kinds = kinds.slice(0, 1);
        for (const [kind, value] of kinds) {
            const options = { [key]: value };
            let got = shared || space === 'ui' ? made(() => (space === 'ui' ? make(options) : CHART[space](name, make, options))) : [];
            if (space !== 'ui' && !got.some((w) => w.code === 'unknown-option' || about(key)(w))) {
                got = drawn(() => CHART[space](name, make, options));
            }
            // The namespace's shared entry can name an option this factory lacks.
            if (got.some((w) => w.code === 'unknown-option' && w.message.includes(`({ ${key}: `))) continue;
            const said = got.filter(about(key));
            if (said.length !== 1) wrong.push(`${name}.${key} given ${kind}: ${said.length} ${said.map((w) => w.message).join(' / ')}`);
        }
    }
    return wrong;
}

describe('a value of the wrong type warns once', () => {
    const spaces = { plot, elements, guides, edit, constraints, layout, looks, widgets, ui };
    for (const [space, from] of Object.entries(spaces)) {
        it.each(factoriesOf(space, from))(`${space}.%s`, (name, make) => {
            expect(sweep(space, name, make)).toEqual([]);
        });
    }
    it('the keys of a chart spec', () => {
        expect(sweep('spec', '', null)).toEqual([]);
    });
});

it('the sweep drew its charts', () => {
    expect(draws).toBeGreaterThan(1000);
});

describe('what the warning says', () => {
    /** The one warning `make` gives. */
    const only = (make) => {
        const got = made(make);
        expect(got).toHaveLength(1);
        return got[0];
    };

    it('names the option, what it takes and what it got', () => {
        const w = only(() => plot.point({ opacity: 'half' }));
        expect(w.code).toBe('invalid-value');
        expect(w.message).toBe('point({ opacity }) takes a number or a function, got "half".');
        expect(w.hint).toBe('Use a number or a function.');
        expect(only(() => elements.axisX({ ticks: 'lots' })).message).toBe('axis({ ticks }) takes a number or a function, got "lots".');
        expect(only(() => guides.crosshair({ x: 'yes' })).message).toBe('guides.crosshair({ x }) takes true or false, got "yes".');
    });

    it('gives the place of an option in a chart spec', () => {
        const got = drawn(() => spec({ marks: [points()], responsive: 'grow' }));
        expect(got.map((w) => [w.path, w.message])).toEqual([
            ['responsive', 'Elicit({ responsive }) takes "fixed", "scale", "reflow", true or false, got "grow".'],
        ]);
    });

    it('checks a constant in a style channel', () => {
        const w = only(() => plot.point({ channels: { ...xy, size: { value: 'big' } } }));
        expect(w.message).toBe('point({ channels.size.value }) takes a number or a function, got "big".');
    });

    it('sends a field to the channels', () => {
        const w = only(() => plot.point({ channels: xy, size: { field: 'x' } }));
        expect(w.message).toBe('point({ size }) takes a number or a function, got {"field":"x"}.');
        expect(w.hint).toBe('Write the encoding in `channels`: channels: { size: {"field":"x"} }.');
    });

    it('cuts a long value short', () => {
        expect(only(() => plot.point({ opacity: 'x'.repeat(200) })).message.length).toBeLessThan(140);
    });
});

describe('a value the option takes is silent', () => {
    const silent = (make) => expect(captureWarnings(make)).toEqual([]);

    it('unset', () => {
        silent(() => plot.point({ size: undefined, opacity: null, where: null }));
        silent(() => widgets.slider({ step: undefined, format: null }));
        silent(() => Elicit(spec({ marks: [points()], title: null, axes: undefined })));
    });

    it('a number where text goes', () => {
        silent(() => plot.point({ id: 3, fontFamily: 0 }));
        silent(() => elements.axisX({ title: 2026 }));
    });

    it('Dates as the bounds and origin of a rule', () => {
        silent(() => constraints.clamp({ field: 't', min: new Date(2020, 0), max: new Date(2021, 0) }));
        silent(() => constraints.snap({ field: 't', step: 1000, origin: new Date(2020, 0) }));
    });

    it('a format, as text or a function', () => {
        silent(() => widgets.slider({ format: '.0%' }));
        silent(() => widgets.slider({ format: (v) => `${v}` }));
    });

    it('any value where the option takes anything', () => {
        for (const value of Object.values(OF_KIND)) silent(() => plot.point({ fill: value }));
    });

    it('with warnings off', () => {
        const lines = [];
        const off = onWarning((w) => { lines.push(w); });
        setWarnings(false);
        plot.point({ opacity: 'half' });
        off();
        expect(lines).toEqual([]);
    });
});

describe('a factory made of others', () => {
    it('leaves the parts checked after it', () => {
        const got = made(() => {
            plot.sticker({ padding: 'wide' });
            plot.point({ opacity: 'half' });
        });
        expect(got.map((w) => w.message.split(' takes ')[0])).toEqual(['sticker({ padding })', 'point({ opacity })']);
    });

    it('does not hide a second mistake in the spec of a widget', () => {
        const got = drawn(() => ({ ...widgets.slider({ width: 'wide' }), height: 'tall' }));
        expect(got.map((w) => w.message.split(' takes ')[0])).toContain('Elicit({ height })');
    });
});

describe('the notation', () => {
    it('takes a list by its items', () => {
        expect(takesValue('[number, number]', [0, 1])).toBe(true);
        expect(takesValue('[number, number]', [0])).toBe(false);
        expect(takesValue('[number, number]', [0, 'x'])).toBe(false);
        expect(takesValue('[any, any]', ['a', new Date()])).toBe(true);
    });

    it('reads in words', () => {
        expect(typesInWords("boolean | 'hit'")).toBe('"hit", true or false');
        expect(typesInWords('string | false')).toBe('a string or false');
        expect(typesInWords('number')).toBe('a number');
    });
});
