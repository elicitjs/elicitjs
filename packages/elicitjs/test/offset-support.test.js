// @vitest-environment jsdom
// `dx`/`dy` offset text. On a mark that draws no text they would be dropped, so
// they warn `ignored-channel`; a glyph part that only took them from its glyph is
// left to the glyph.
import { describe, it, expect } from 'vitest';
import { plot } from '../src/index.js';
import { mount, captureWarnings, tick } from './helpers.js';

const { rect, point, text, composite, sticker } = plot;
const xy = { x: { field: 'x' }, y: { field: 'y' } };
/** The offset warnings from building `marks()` and drawing them. */
const offsetWarnings = async (marks) => (await captureWarnings(async () => {
    mount({
        width: 200, height: 120, axes: false,
        schema: { x: { type: 'quantitative', domain: [0, 2] }, y: { type: 'quantitative', domain: [0, 2] }, label: { type: 'categorical' } },
        data: [{ x: 1, y: 1, label: 'a' }],
        marks: marks(),
    });
    await tick();
})).filter((l) => l.includes('ignored-channel') && /`d[xy]`/.test(l));

describe('dx / dy', () => {
    it('warns on a rect and a point, which draw no text', async () => {
        expect(await offsetWarnings(() => [rect({ id: 'box', dx: 4, width: 20, height: 20, channels: xy })])).toHaveLength(1);
        expect(await offsetWarnings(() => [point({ id: 'dot', dy: (d) => d.x, channels: xy })])).toHaveLength(1);
    });

    it('says nothing on text, a sticker or a glyph whose text part reads them', async () => {
        expect(await offsetWarnings(() => [text({ dx: 4, channels: { ...xy, text: { field: 'label' } } })])).toEqual([]);
        expect(await offsetWarnings(() => [sticker({ dx: 4, channels: { ...xy, text: { field: 'label' } } })])).toEqual([]);
        expect(await offsetWarnings(() => [composite({
            dy: -6, channels: xy,
            parts: [rect({ width: 40, height: 20 }), text({ channels: { text: { field: 'label' } } })],
        })])).toEqual([]);
    });

    it('warns once on a glyph none of whose parts reads them', async () => {
        expect(await offsetWarnings(() => [composite({ id: 'g', dx: 4, channels: xy, parts: [rect({ width: 40, height: 20 })] })])).toHaveLength(1);
    });
});
