// @vitest-environment jsdom
// D1: `ticks` is a tick count and `tickValues` the exact values, on axis, grid,
// axisRadial and legend. An array on `ticks` warns and draws the default count.
import { describe, it, expect, afterEach } from 'vitest';
import { plot, elements, compile, onWarning } from '../src/index.js';
import * as d3 from 'd3';
import { mount, tick, captureWarnings } from './helpers.js';

const Y2020 = new Date(2020, 0, 1);
const Y2024 = new Date(2024, 0, 1);
const base = (extra) => ({
    width: 300, height: 200, axes: false, motion: false,
    schema: {
        v: { type: 'quantitative', domain: [0, 100] },
        t: { type: 'temporal', domain: [Y2020, Y2024] },
    },
    data: [{ v: 40, t: new Date(2021, 6, 1) }],
    ...extra,
});
const point = (channels = {}) => plot.point({ channels: { x: { field: 'v' }, y: { field: 'v' }, ...channels } });
const timePoint = (channels = {}) => plot.point({ channels: { x: { field: 't' }, y: { field: 'v' }, ...channels } });

/** Every tick label on the chart: the text that starts with a digit. */
const labels = (c) => [...c.dom().querySelectorAll('text')].map((t) => t.textContent).filter((s) => /^\d/.test(s));
/** The grid's lines: horizontal lines across the plot (a gridY), not an axis's short ticks. */
const gridLines = (c) => [...c.dom().querySelectorAll('line')].map((n) => /** @type {any} */ (n).__data__)
    .filter((d) => d && d.y1 === d.y2 && Math.abs(d.x2 - d.x1) > 100);

const FIVE = ['0', '20', '40', '60', '80', '100'];   // d3's 5 (and 4) ticks over [0, 100]
const TWO = ['0', '50', '100'];

const arrayWarned = (lines) => lines.some((m) => /invalid-value: `ticks` is a tick count/.test(m));

describe('a count on `ticks`', () => {
    it('axis', async () => {
        const c = mount(base({ marks: [point()], elements: [elements.axisY({ ticks: 2 })] }));
        await tick();
        expect(labels(c)).toEqual(TWO);
    });

    it('grid', async () => {
        const c = mount(base({ marks: [point()], elements: [elements.gridY({ ticks: 2 })] }));
        await tick();
        expect(gridLines(c)).toHaveLength(3);
    });

    it('axisRadial', async () => {
        const c = mount(base({
            marks: [plot.needle({ channels: { theta: { field: 'v' } } })],
            elements: [elements.axisRadial({ ticks: 2 })],
        }));
        await tick();
        expect(labels(c)).toEqual(TWO);
    });

    it('legend', async () => {
        const c = mount(base({ marks: [point({ fill: { field: 'v' } })], elements: [elements.legendColor({ ticks: 2 })] }));
        await tick();
        expect(labels(c)).toEqual(TWO);
    });
});

describe('a d3 time interval on `ticks`', () => {
    it('still sets the cadence on a temporal axis and legend', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            c = mount(base({
                marks: [timePoint({ fill: { field: 't' } })],
                elements: [
                    elements.axisX({ ticks: d3.timeYear.every(2), tickFormat: '%Y' }),
                    elements.legendColor({ ticks: d3.timeYear.every(2), tickFormat: '%Y' }),
                ],
            }));
            await tick();
        });
        expect(lines).toEqual([]);
        expect(labels(c)).toEqual(['2020', '2022', '2024', '2020', '2022', '2024']);
    });
});

describe('exact values through `tickValues`', () => {
    it('axis', async () => {
        const c = mount(base({ marks: [point()], elements: [elements.axisY({ tickValues: [10, 35, 90] })] }));
        await tick();
        expect(labels(c)).toEqual(['10', '35', '90']);
    });

    it('grid', async () => {
        const c = mount(base({ marks: [point()], elements: [elements.gridY({ tickValues: [10, 90] })] }));
        await tick();
        expect(gridLines(c)).toHaveLength(2);
    });

    it('axisRadial', async () => {
        const c = mount(base({
            marks: [plot.needle({ channels: { theta: { field: 'v' } } })],
            elements: [elements.axisRadial({ tickValues: [10, 90] })],
        }));
        await tick();
        expect(labels(c)).toEqual(['10', '90']);
    });

    it('legend', async () => {
        const c = mount(base({ marks: [point({ fill: { field: 'v' } })], elements: [elements.legendColor({ tickValues: [10, 35, 90] })] }));
        await tick();
        expect(labels(c)).toEqual(['10', '35', '90']);
    });

    it('Dates or timestamps on a temporal axis', async () => {
        const c = mount(base({
            marks: [timePoint()],
            elements: [elements.axisX({ tickFormat: '%Y', tickValues: [new Date(2021, 0, 1), new Date(2023, 0, 1).getTime()] })],
        }));
        await tick();
        expect(labels(c)).toEqual(['2021', '2023']);
    });

    it('Dates on a temporal grid and radial axis', async () => {
        const values = [new Date(2021, 0, 1), new Date(2022, 0, 1), new Date(2023, 0, 1)];
        const g = mount(base({
            marks: [plot.point({ channels: { x: { field: 'v' }, y: { field: 't' } } })],
            elements: [elements.gridY({ tickValues: values })],
        }));
        const r = mount(base({
            marks: [plot.needle({ channels: { theta: { field: 't' } } })],
            elements: [elements.axisRadial({ tickFormat: '%Y', tickValues: values })],
        }));
        await tick();
        expect(gridLines(g)).toHaveLength(3);
        expect(labels(r)).toEqual(['2021', '2022', '2023']);
    });

    it('Dates on a temporal legend', async () => {
        const c = mount(base({
            marks: [point({ fill: { field: 't' } })],
            elements: [elements.legendColor({ tickFormat: '%Y', tickValues: [new Date(2021, 0, 1), new Date(2023, 0, 1).getTime()] })],
        }));
        await tick();
        expect(labels(c)).toEqual(['2021', '2023']);
    });

    it('a legend from a channel takes `tickValues`', async () => {
        const c = mount(base({ marks: [point({ fill: { field: 'v', legend: { tickValues: [25, 75] } } })] }));
        await tick();
        expect(labels(c)).toEqual(['25', '75']);
    });
});

describe('an array on `ticks`', () => {
    it('warns on axis and draws the default count', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            c = mount(base({ marks: [point()], elements: [elements.axisY({ ticks: [0, 100] })] }));
            await tick();
        });
        expect(arrayWarned(lines)).toBe(true);
        expect(labels(c)).toEqual(FIVE);
    });

    it('warns on grid and draws the default count', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            c = mount(base({ marks: [point()], elements: [elements.gridY({ ticks: [0, 100] })] }));
            await tick();
        });
        expect(arrayWarned(lines)).toBe(true);
        expect(gridLines(c)).toHaveLength(6);
    });

    it('warns on axisRadial and draws the default count', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            c = mount(base({
                marks: [plot.needle({ channels: { theta: { field: 'v' } } })],
                elements: [elements.axisRadial({ ticks: [0, 100] })],
            }));
            await tick();
        });
        expect(arrayWarned(lines)).toBe(true);
        expect(labels(c)).toEqual(FIVE);
    });

    it('warns on legend and draws the default count', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            c = mount(base({ marks: [point({ fill: { field: 'v' } })], elements: [elements.legendColor({ ticks: [0, 100] })] }));
            await tick();
        });
        expect(arrayWarned(lines)).toBe(true);
        expect(labels(c)).toEqual(FIVE);
    });
});

describe('the spec-level config', () => {
    /** @type {any[]} */
    let records = [];
    /** @type {any} */
    let stop;
    afterEach(() => { if (typeof stop === 'function') stop(); records = []; });

    it('`axes` forwards `tickValues` to the axis and its grid', async () => {
        const c = mount(base({ axes: { x: false, y: { tickValues: [10, 90], grid: true } }, marks: [point()] }));
        await tick();
        expect(labels(c)).toEqual(['10', '90']);
        expect(gridLines(c)).toHaveLength(2);
    });

    it('an array on `axes.y.ticks` warns at that path and draws the default count', async () => {
        let c;
        const lines = await captureWarnings(async () => {
            stop = onWarning((r) => { records.push(r); });
            c = mount(base({ axes: { x: false, y: { ticks: [0, 100], grid: true } }, marks: [point()] }));
            await tick();
        });
        expect(arrayWarned(lines)).toBe(true);
        expect(records.find((r) => /tick count/.test(r.message)).path).toBe('axes.y.ticks');
        expect(labels(c)).toEqual(FIVE);
        expect(gridLines(c)).toHaveLength(6);
    });

    it('`legends` forwards `ticks` and `tickValues`; an array on `ticks` warns', async () => {
        const shown = mount(base({ legends: { fill: { tickValues: [25, 75] } }, marks: [point({ fill: { field: 'v' } })] }));
        let c;
        const lines = await captureWarnings(async () => {
            stop = onWarning((r) => { records.push(r); });
            c = mount(base({ legends: { fill: { ticks: [0, 100] } }, marks: [point({ fill: { field: 'v' } })] }));
            await tick();
        });
        expect(labels(shown)).toEqual(['25', '75']);
        expect(arrayWarned(lines)).toBe(true);
        expect(records.find((r) => /tick count/.test(r.message)).path).toBe('legends.fill.ticks');
        expect(labels(c)).toEqual(FIVE);
    });

    it('compile() of a JSON spec: `tickValues` draws them, an array on `ticks` warns', async () => {
        const json = (opts) => ({
            width: 300, height: 200, axes: false, motion: false,
            schema: { v: { type: 'quantitative', domain: [0, 100] } },
            data: [{ v: 40 }],
            marks: [{ type: 'point', channels: { x: { field: 'v' }, y: { field: 'v' }, fill: { field: 'v' } } }],
            elements: [{ type: 'axisY', ...opts }, { type: 'legendColor', ...opts }],
        });
        const shown = mount(compile(json({ tickValues: [10, 90] })));
        let c;
        const lines = await captureWarnings(async () => {
            stop = onWarning((r) => { records.push(r); });
            c = mount(compile(json({ ticks: [0, 100] })));
            await tick();
        });
        expect(labels(shown)).toEqual(['10', '90', '10', '90']);
        expect(arrayWarned(lines)).toBe(true);
        expect(records.find((r) => /tick count/.test(r.message)).path).toBe('elements[0].ticks');
        expect(labels(c)).toEqual([...FIVE, ...FIVE]);
    });
});
