// A temporal domain written as ISO strings (the only form JSON has) is read as
// Dates where the schema is normalised, so clamping, the seed check and
// setDomain all see one form. A string that is not a date is reported.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, compile, onWarning } from '../src/index.js';

/** @type {any[]} */
let seen = [];
const stop = onWarning((w) => seen.push(w));
afterEach(() => { seen = []; });
void stop;

const at = (s) => new Date(s).getTime();
const mk = (domain, t = '2020-06-01') => Elicit.dataset({
    schema: { t: { type: 'temporal', domain } },
    data: [{ t: new Date(t) }],
});

describe('a temporal domain written as ISO strings', () => {
    it('clamps ds.set like a domain of Dates', () => {
        const ds = mk(['2020-01-01', '2021-01-01']);
        ds.set('t', new Date('2030-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(at('2021-01-01'));
        ds.set('t', new Date('2000-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(at('2020-01-01'));
    });

    it('reports a seed row outside it', () => {
        mk(['2020-01-01', '2021-01-01'], '2030-01-01');
        expect(seen.some((w) => w.code === 'out-of-domain' && /"t"/.test(w.message))).toBe(true);
    });

    it('is stored as Dates', () => {
        const d = mk(['2020-01-01', '2021-01-01']).getSchema().t.domain;
        expect(d.every((v) => v instanceof Date)).toBe(true);
        expect(d.map((v) => v.getTime())).toEqual([at('2020-01-01'), at('2021-01-01')]);
    });

    it('is taken by setDomain', () => {
        const ds = mk([new Date('2020-01-01'), new Date('2021-01-01')]);
        expect(ds.setDomain('t', ['2020-01-01', '2020-03-01'])).toBe(true);
        expect(ds.getSchema().t.domain.every((v) => v instanceof Date)).toBe(true);
        expect(ds.getSchema().t.domain.map((v) => v.getTime())).toEqual([at('2020-01-01'), at('2020-03-01')]);
        // A narrower domain is a zoom: the declared domain still bounds a value.
        ds.set('t', new Date('2030-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(at('2021-01-01'));
        expect(seen.filter((w) => w.code === 'bad-call')).toEqual([]);
    });

    it('works from a JSON spec', () => {
        const ds = Elicit.dataset(compile({
            schema: { t: { type: 'temporal', domain: ['2020-01-01', '2021-01-01'] } },
            data: [{ t: '2020-06-01' }],
        }));
        ds.set('t', new Date('2030-01-01'), { index: 0 });
        expect(ds.getData()[0].t.getTime()).toBe(at('2021-01-01'));
    });

    it('reports a string that is not a date, and ignores the domain', () => {
        const ds = mk(['2020-01-01', 'soon']);
        expect(seen.some((w) => w.code === 'invalid-value' && /soon/.test(w.message))).toBe(true);
        expect(ds.getSchema().t.domain).toBeUndefined();
    });

    it('refuses a setDomain string that is not a date', () => {
        const ds = mk([new Date('2020-01-01'), new Date('2021-01-01')]);
        expect(ds.setDomain('t', ['2020-01-01', 'soon'])).toBe(false);
        expect(seen.some((w) => w.code === 'bad-call')).toBe(true);
    });
});
