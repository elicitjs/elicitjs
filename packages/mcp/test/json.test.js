import { describe, it, expect, beforeAll } from 'vitest';
import { connect, call, SHARES, SHARES_CODE } from './helpers.js';

const sum = (rows) => rows.reduce((a, r) => a + r.n, 0);

describe('JSON specs', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('validates a clean spec, and names the edits a simulation can drive', async () => {
        const { result, text } = await call(client, 'elicit_validate', { spec: SHARES });
        expect(text.split('\n')[0]).toMatch(/^Nothing to fix/);
        expect(text).toMatch(/m0\.y\.move \(writes n\)/);
        expect(result.structuredContent.ok).toBe(true);
        expect(result.structuredContent.charts[0].data).toHaveLength(4);
    });

    it('lists a compile error under Fix, with its path', async () => {
        const bad = { ...SHARES, marks: [{ type: 'notAMark', channels: {} }] };
        const { result, text } = await call(client, 'elicit_validate', { spec: bad });
        expect(text.split('\n')[0]).toMatch(/^Fix these/);
        expect(text).toMatch(/✗ .*notAMark/);
        expect(result.structuredContent.ok).toBe(false);
    });

    it('lists an [elicit] warning under Fix', async () => {
        const warned = { ...SHARES, marks: [{ ...SHARES.marks[0], notAnOption: 1 }] };
        const { text } = await call(client, 'elicit_validate', { spec: warned });
        expect(text).toMatch(/✗ \[elicit\].*notAnOption/);
    });

    it('simulates an answer through the constraints', async () => {
        const { text } = await call(client, 'elicit_simulate', {
            spec: SHARES,
            steps: [{ control: 'm0.y.move', index: 0, set: 55 }],
        });
        const details = JSON.parse(text.slice(text.indexOf('{')));
        expect(details.final[0].n).toBeCloseTo(55, 0);
        expect(sum(details.final)).toBeCloseTo(100, 6);
    });

    it('draws a line through a stroke in data units', async () => {
        const spec = {
            width: 420, height: 300,
            data: [],
            schema: { s: { type: 'categorical' }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            marks: [{ type: 'path', channels: { series: { field: 's' }, x: { field: 'x' }, y: { field: 'y' } }, edits: [{ type: 'line.draw', series: 's', minDist: 10 }] }],
        };
        const { text } = await call(client, 'elicit_simulate', { spec, steps: [{ stroke: [[10, 10], [90, 80]] }] });
        const details = JSON.parse(text.slice(text.indexOf('{')));
        expect(details.final.length).toBeGreaterThan(2);
    });

    it('builds a widget and a layout', async () => {
        const widget = { widget: { type: 'slider', question: 'How likely is rain?', domain: [0, 100], value: 40, width: 420 } };
        expect((await call(client, 'elicit_validate', { spec: widget })).text).toMatch(/^Nothing to fix/);
        const laid = {
            width: 300, height: 200,
            schema: { id: { type: 'categorical', key: true }, x: { type: 'quantitative', domain: [0, 100] }, y: { type: 'quantitative', domain: [0, 100] } },
            data: [{ id: 'a', x: 50, y: 50 }, { id: 'b', x: 51, y: 50 }],
            layout: [{ type: 'dodge', gap: 4 }],
            marks: [{ type: 'point', size: 10, channels: { x: { field: 'x' }, y: { field: 'y' } } }],
        };
        expect((await call(client, 'elicit_validate', { spec: laid })).text).toMatch(/^Nothing to fix/);
    });

    it('renders SVG', async () => {
        const { text } = await call(client, 'elicit_render', { spec: SHARES, format: 'svg' });
        expect(text).toMatch(/<svg/);
    });
});

describe('code', () => {
    let client;
    beforeAll(async () => { client = await connect(); });

    it('gives the JSON form, and the same rows as the JSON spec', async () => {
        const { result } = await call(client, 'elicit_validate', { code: SHARES_CODE });
        const { json } = result.structuredContent;
        expect(json.marks[0]).toEqual(SHARES.marks[0]);
        expect(json.constraints).toEqual(SHARES.constraints);

        const steps = [{ control: 'm0.y.move', index: 2, set: 70 }];
        const fromCode = await call(client, 'elicit_simulate', { code: SHARES_CODE, steps });
        const fromJson = await call(client, 'elicit_simulate', { spec: SHARES, steps });
        const rows = (t) => JSON.parse(t.text.slice(t.text.indexOf('{'))).final;
        expect(rows(fromCode)).toEqual(rows(fromJson));
    });

    it('says why code has no JSON form, and still validates it', async () => {
        const code = SHARES_CODE.replace('barY({', 'barY({ fill: (d) => { const c = d.n > 30 ? "red" : "grey"; return c; },');
        const { result, text } = await call(client, 'elicit_validate', { code });
        expect(result.structuredContent.ok).toBe(true);
        expect(text).toMatch(/JSON form/);
    });

    it('explains mount(chart) without .dom()', async () => {
        const { text } = await call(client, 'elicit_validate', { code: SHARES_CODE.replace('chart.dom()', 'chart') });
        expect(text).toMatch(/✗ .*Pass chart\.dom\(\)/);
    });
});
