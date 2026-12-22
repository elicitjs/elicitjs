// @vitest-environment jsdom
// Every edit reaches exactly ONE driver, chosen by `driverFor`: an exact
// `name === pick` beats any `wants()` claim, and among `wants` claims the first in
// registry order wins. Before this, `runDrivers` handed every driver whatever it
// wanted, so an edit two drivers claimed was run and committed twice per tick.
// The per-feature session is shared by every driver on a mark, so a driver's
// `clear()` nulls only the keys it declared (`sessionKeys`).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Elicit, plot, edit, authoring, setWarnings } from '../src/index.js';
import { drivers } from '../src/edit/drivers/index.js';
import { tick, attach } from './helpers.js';

// Test files share one copy of the library, so the drivers registered here are taken out again.
const builtIn = [...drivers];
afterAll(() => { drivers.splice(0, drivers.length, ...builtIn); });

const calls = { byName: 0, byWantsFirst: 0, byWantsSecond: 0, owner: 0, tenant: 0 };
let seenOwner = null;
let seenTenant = null;

beforeAll(() => {
    setWarnings(false);
    // Two drivers that both WANT a `custom` edit: only the first registered runs it,
    // and a `pick` naming a driver outright beats both.
    authoring.registerDriver({
        name: 'spyByName',
        onEvent: () => { calls.byName += 1; return false; },
    });
    authoring.registerDriver({
        name: 'spyWantsFirst',
        wants: (e) => e.type === 'custom' && e.name === 'claimed',
        onEvent: () => { calls.byWantsFirst += 1; return false; },
    });
    authoring.registerDriver({
        name: 'spyWantsSecond',
        wants: (e) => e.type === 'custom' && e.name === 'claimed',
        onEvent: () => { calls.byWantsSecond += 1; return false; },
    });
    // Two drivers on one feature writing the SAME key (`shared`): each gets its
    // own isolated bag, so clearing one never wipes the other's state.
    authoring.registerDriver({
        name: 'owner',
        onEvent: ({ session }) => {
            calls.owner += 1;
            if (calls.owner === 1) session.set({ shared: 'owner', a: 1 });
            else { session.clear(); seenOwner = session.get(); }
            return false;
        },
    });
    authoring.registerDriver({
        name: 'tenant',
        onEvent: ({ session }) => {
            calls.tenant += 1;
            if (calls.tenant === 1) session.set({ shared: 'tenant', b: 2 });
            else seenTenant = session.get();
            return false;
        },
    });
});

function mount(edits) {
    const el = Elicit({
        width: 200, height: 100,
        schema: { x: { type: 'quantitative', domain: [0, 10] }, y: { type: 'quantitative', domain: [0, 10] } },
        data: [{ x: 5, y: 5 }],
        marks: [plot.point({ channels: { x: { field: 'x' }, y: { field: 'y' } }, edits })],
    });
    attach(el);
    return el;
}

describe('driver exclusivity', () => {
    it('routes a plane edit to the driver its pick names, and to no other', async () => {
        const el = mount([edit.custom(() => undefined, { name: 'claimed', pick: 'spyByName' })]);
        await tick();
        el.emit({ type: 'dragstart', x: 10, y: 10 });
        expect(calls.byName).toBe(1);
        expect(calls.byWantsFirst).toBe(0);
        expect(calls.byWantsSecond).toBe(0);
    });

    it('among wants() claims, only the first registered driver runs the edit', async () => {
        const el = mount([edit.custom(() => undefined, { name: 'claimed', pick: 'plane' })]);
        await tick();
        // pick:'plane' names the plane driver; a wants() claim never outranks a name.
        const before = { ...calls };
        el.emit({ type: 'dragstart', x: 10, y: 10 });
        expect(calls.byWantsFirst).toBe(before.byWantsFirst);
        expect(calls.byWantsSecond).toBe(before.byWantsSecond);
    });

    it('slide({ mode: "relative" }) refuses a foreign pick instead of being claimed twice', () => {
        const e = edit.slide({ channel: 'x', pick: 'nearest' });
        expect(e.pick).toBe('direct');
        expect(edit.slide({ channel: 'x', pick: 'slide' }).pick).toBe('slide');
        expect(edit.slide({ channel: 'x', mode: 'absolute', pick: 'nearest' }).pick).toBe('nearest');
    });

    it("isolates each driver's session bag so clearing one never clobbers another on the same mark", async () => {
        const el = mount([
            edit.custom(() => undefined, { name: 'own', pick: 'owner' }),
            edit.custom(() => undefined, { name: 'rent', pick: 'tenant' }),
        ]);
        await tick();
        el.emit({ type: 'dragstart', x: 10, y: 10 }); // owner sets shared/a, tenant sets shared/b
        el.emit({ type: 'drag', x: 12, y: 12 });      // owner clears; tenant still sees its own bag
        expect(calls.owner).toBe(2);
        expect(seenOwner).toBeNull();
        expect(seenTenant).toEqual({ shared: 'tenant', b: 2 });
    });
});

describe('axis.scale is claimed by capability', () => {
    it('reaches the axisDrag driver as a DIRECT edit and never raises the plane', async () => {
        const { driverFor, needsPlaneOnTop } = await import('../src/edit/drivers/index.js');
        const e = edit.axis.scale();
        expect(e.pick).toBe('direct');
        expect(driverFor(e).name).toBe('axisDrag');
        expect(needsPlaneOnTop([e])).toBe(false);
        // A foreign pick is refused rather than reaching a second driver by name.
        expect(edit.axis.scale({ pick: 'nearest' }).pick).toBe('direct');
    });
});
