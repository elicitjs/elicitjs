// @vitest-environment jsdom
// Two unnamed glyph marks (node, sticker, composite) in one chart are two marks:
// each part gets its own feature id, so picking and hover on one never resolve
// to the other.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, plot, setWarnings } from '../src/index.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const mounted = [];
// setWarnings also forgets which warnings were already printed.
afterEach(() => { mounted.splice(0).forEach((el) => el.destroy()); setWarnings(true); });

// Inner size 400 x 100 (no margins): x 2 -> 80px, x 8 -> 320px, y 5 -> 50px.
function chart(marks) {
    const el = Elicit({
        width: 400, height: 100, axes: false, motion: false, margins: { top: 0, right: 0, bottom: 0, left: 0 },
        schema: {
            x: { type: 'quantitative', domain: [0, 10] },
            x2: { type: 'quantitative', domain: [0, 10] },
            y: { type: 'quantitative', domain: [0, 10] },
        },
        data: [{ x: 2, x2: 8, y: 5 }],
        marks,
    });
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}

const at = (field) => ({ x: { field }, y: { field: 'y' } });

const glyphs = {
    node: (field) => plot.node({ channels: at(field) }),
    sticker: (field) => plot.sticker({ channels: { ...at(field), text: { value: 'hi' } } }),
    composite: (field) => plot.composite({ channels: at(field), parts: [plot.point({ channels: { size: { value: 6 } } })] }),
    face: (field) => plot.face({ channels: { ...at(field), size: { value: 20 } } }),
};

describe('two unnamed glyphs in one chart', () => {
    for (const [kind, make] of Object.entries(glyphs)) {
        it(`${kind}: each is hit at its own place, under its own mark id`, async () => {
            const el = chart([make('x'), make('x2')]);
            await tick();
            const left = el.hit({ x: 80, y: 50 });
            const right = el.hit({ x: 320, y: 50 });
            expect(left).not.toBeNull();
            expect(right).not.toBeNull();
            expect(left.mark).not.toBe(right.mark);
            // Every drawn piece comes from a part with an id of its own.
            const ids = new Set(el.scene({}).map((v) => v.mark));
            const xs = el.scene({}).filter((v) => v.mark === left.mark).map((v) => v.center.x);
            expect(xs.every((x) => Math.abs(x - 80) < 1)).toBe(true);
            expect(ids.size).toBeGreaterThan(1);
        });
    }

    it('numbers them per chart: the first keeps the default name, on every mount', async () => {
        for (let mount = 0; mount < 2; mount++) {
            const el = chart([glyphs.sticker('x'), glyphs.sticker('x2')]);
            await tick();
            expect(el.hit({ x: 80, y: 50 }).mark).toMatch(/^sticker\//);
            expect(el.hit({ x: 320, y: 50 }).mark).toMatch(/^sticker#2\//);
        }
    });

    it('a named glyph keeps its id', async () => {
        const el = chart([plot.node({ id: 'n', channels: at('x') })]);
        await tick();
        expect(el.hit({ x: 80, y: 50 }).mark).toBe('n/dot');
    });
});
