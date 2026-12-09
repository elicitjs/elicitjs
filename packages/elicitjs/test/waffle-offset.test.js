// @vitest-environment jsdom
// Grouped waffles: a nested category on xOffset draws one block per pair, side by side.
import { describe, it, expect } from 'vitest';
import { plot, edit, setWarnings } from '../src/index.js';
import { mount, tick } from './helpers.js';

setWarnings(false);

describe('a waffle with xOffset', () => {
    it('draws a block for every pair of categories, each at its own band start', async () => {
        // The /marks/waffle "a waffle per group" example.
        const sports = ['rowing', 'cycling', 'judo'];
        const el = mount({
            width: 420, height: 260, motion: false,
            margins: { top: 16, right: 12, bottom: 28, left: 28 },
            data: sports.flatMap((sport) => [{ sport, sex: 'women', athletes: 40 }, { sport, sex: 'men', athletes: 40 }]),
            schema: {
                sport: { type: 'categorical', domain: sports },
                sex: { type: 'categorical', domain: ['women', 'men'] },
                athletes: { type: 'quantitative', domain: [0, 200] },
            },
            marks: [plot.waffleY({
                unit: 10,
                channels: {
                    x: { field: 'sport' },
                    xOffset: { field: 'sex', scale: { padding: 0.15 } },
                    count: { field: 'athletes', edit: edit.waffle.fill() },
                    fill: { field: 'sex' },
                },
            })],
        });
        await tick();
        const starts = [...el.dom().querySelectorAll('rect.mark')]
            .map((r) => r.__data__ && r.__data__.data && r.__data__.grid)
            .filter(Boolean)
            .map((g) => Math.round(g.bandStart));
        expect(new Set(starts).size).toBe(6);
    });
});
