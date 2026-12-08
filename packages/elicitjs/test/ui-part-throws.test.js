// @vitest-environment jsdom
// A `ui` part that throws is caught: the parts after it still mount, the chart keeps
// drawing, and a `function-threw` warning names the part.
import { describe, it, expect, afterEach } from 'vitest';
import { Elicit, ui, setWarnings, onWarning } from '../src/index.js';
import { flowSpec, tick } from './ui-fixtures.js';

const mounted = [];
afterEach(() => {
    mounted.splice(0).forEach((el) => { el.destroy(); el.dom().remove(); });
    setWarnings(true);
});
function mount(spec) {
    const el = Elicit(spec);
    document.body.appendChild(el.dom());
    mounted.push(el);
    return el;
}
function collect() {
    const out = [];
    const off = onWarning((w) => out.push(w));
    return { out, off };
}

describe('a part that throws', () => {
    it('does not stop the parts after it, and warns with the part named', async () => {
        const el = mount(flowSpec());
        await tick();
        setWarnings(true);
        const { out, off } = collect();
        const seen = [];
        const boom = { type: 'boom', mount() { throw new Error('nope'); } };
        ui.attach(el, [ui.custom(() => { seen.push('a'); }), boom, ui.custom(() => { seen.push('c'); })]);
        off();
        expect(seen).toEqual(['a', 'c']);
        const w = out.filter((x) => x.code === 'function-threw');
        expect(w).toHaveLength(1);
        expect(w[0].message).toContain('boom');
        expect(w[0].message).toContain('nope');
    });

    it('leaves the chart drawing and takes down what the others mounted', async () => {
        const el = mount(flowSpec());
        await tick();
        setWarnings(false);
        let down = 0;
        const layer = ui.attach(el, [{ type: 'boom', mount() { throw new Error('x'); } }, ui.custom(() => () => { down++; })]);
        expect(() => el.control('drag', 0).set({ x: 50, y: 50 })).not.toThrow();
        expect(el.dom().querySelector(':scope > svg .mark-layer')).not.toBeNull();
        layer.detach();
        expect(down).toBe(1);
    });

    it('is caught when it mounts on a later frame, too', async () => {
        const el = Elicit(flowSpec());
        mounted.push(el);
        setWarnings(true);
        const { out, off } = collect();
        const seen = [];
        ui.attach(el, [{ type: 'boom', mount() { throw new Error('late'); } }, ui.custom(() => { seen.push('b'); })]);
        document.body.appendChild(el.dom());
        await tick();
        off();
        expect(seen).toEqual(['b']);
        expect(out.some((x) => x.code === 'function-threw')).toBe(true);
    });

    it('is caught when a placement anchor throws on a render', async () => {
        const el = mount(flowSpec());
        await tick();
        setWarnings(true);
        const { out, off } = collect();
        let calls = 0;
        const other = [];
        ui.attach(el, [
            ui.custom((ctx) => {
                ctx.place(document.createElement('div'), () => { if (calls++ > 0) throw new Error('anchor'); return { x: 1, y: 1 }; });
            }),
            ui.custom((ctx) => { ctx.onRender(() => other.push('r')); }),
        ]);
        expect(() => el.control('drag', 0).set({ x: 50, y: 50 })).not.toThrow();
        off();
        expect(other.length).toBeGreaterThan(0);
        expect(out.some((x) => x.code === 'function-threw')).toBe(true);
    });
});
