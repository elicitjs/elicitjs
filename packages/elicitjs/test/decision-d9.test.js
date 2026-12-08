// @vitest-environment jsdom
// D9: `theme.font.labelSize` and `theme.font.titleSize` are read. A guide's label
// takes `labelSize` and an axis title `titleSize`; unset, each is one px above the
// base size, so the default theme draws as before.
import { describe, it, expect } from 'vitest';
import { plot, guides } from '../src/index.js';
import { mount, tick } from './helpers.js';

const chart = async (extra = {}) => {
    const el = mount({
        width: 300, height: 200, motion: false,
        schema: { k: { type: 'categorical' }, v: { type: 'quantitative', domain: [0, 10] } },
        data: [{ k: 'a', v: 4 }, { k: 'b', v: 7 }],
        marks: [plot.barY({ channels: { x: { field: 'k' }, y: { field: 'v' } } })],
        guides: [guides.rule({ y: 5, label: 'half' })],
        ...extra,
    });
    await tick();
    return el;
};
const sizeOf = (el, text) => {
    const node = [...el.dom().querySelectorAll('text')].find((t) => t.textContent === text);
    return node ? Number(node.getAttribute('font-size')) : null;
};
const titled = { axes: { x: { title: 'Kind' }, y: { title: 'Value' } } };

describe('D9: the theme\'s font.labelSize and font.titleSize', () => {
    it('the default theme leaves both unset: one px above the base size', async () => {
        const el = await chart(titled);
        expect(sizeOf(el, 'half')).toBe(11);
        expect(sizeOf(el, 'Kind')).toBe(11);
    });

    it('a guide label takes font.labelSize and an axis title font.titleSize', async () => {
        const el = await chart({ ...titled, theme: { font: { labelSize: 14, titleSize: 17 } } });
        expect(sizeOf(el, 'half')).toBe(14);
        expect(sizeOf(el, 'Kind')).toBe(17);
        expect(sizeOf(el, 'Value')).toBe(17);
    });

    it('the axis token and the option still win over font.titleSize', async () => {
        const el = await chart({ ...titled, theme: { font: { titleSize: 17 }, axis: { titleFontSize: 12 } } });
        expect(sizeOf(el, 'Kind')).toBe(12);
    });

    it('with no titleSize, an axis title follows the axis\'s own font size', async () => {
        const el = await chart({ ...titled, theme: { axis: { fontSize: 14 } } });
        expect(sizeOf(el, 'Kind')).toBe(15);
    });
});
