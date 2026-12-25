// @vitest-environment jsdom
// `ui.sets`: item membership toggle chips, set Union / Intersect / Dissolve
// controls, and multi-select batch controls, all backed by named spec edits.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Elicit, ui, plot, edit, layout, constraints, setWarnings } from '../src/index.ts';
import { frame, fire } from './ui-fixtures.js';
import { tick, attach } from './helpers.js';

setWarnings(false);
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
});

function setsSpec() {
    return {
        width: 500,
        height: 360,
        axes: false,
        schema: {
            structure: 'network',
            tables: {
                nodes: {
                    id: { type: 'categorical', key: true, open: true },
                    label: { type: 'categorical', open: true },
                    kind: { type: 'categorical', domain: ['set', 'item'] },
                    x: { type: 'quantitative', domain: [0, 100] },
                    y: { type: 'quantitative', domain: [0, 100] },
                    w: { type: 'quantitative', domain: [0, 600], default: 120 },
                    h: { type: 'quantitative', domain: [0, 400], default: 70 },
                },
                memberships: {
                    sets: true,
                    fields: { set: { type: 'set' }, member: { type: 'member' } },
                },
            },
        },
        data: {
            nodes: [
                { id: 'A', label: 'Alpha', kind: 'set', x: 25, y: 50, w: 140, h: 100 },
                { id: 'B', label: 'Beta', kind: 'set', x: 75, y: 50, w: 140, h: 100 },
                { id: 'i1', label: 'One', kind: 'item', x: 25, y: 50, w: 50, h: 24 },
                { id: 'i2', label: 'Two', kind: 'item', x: 50, y: 50, w: 50, h: 24 },
                { id: 'i3', label: 'Three', kind: 'item', x: 75, y: 50, w: 50, h: 24 },
            ],
            memberships: [
                { set: 'A', member: 'i1' },
                { set: 'A', member: 'i2' },
                { set: 'B', member: 'i2' },
                { set: 'B', member: 'i3' },
            ],
        },
        constraints: [
            constraints.sets({ set: (d) => d.kind === 'set', member: (d) => d.kind === 'item' }),
        ],
        layout: [layout.sets.contain({ padding: 14, fit: true })],
        marks: [
            plot.rect({
                id: 'sets',
                where: (d) => d.kind === 'set',
                edits: [
                    edit.move({ channels: ['x', 'y'], mode: 'relative' }),
                    edit.remove({ name: 'dissolve', gesture: 'commit' }),
                    edit.sets.union({ name: 'merge', gesture: 'commit' }),
                    edit.sets.intersect({ name: 'extract', gesture: 'commit', defaults: { kind: 'set', label: 'Shared', w: 100, h: 60 } }),
                ],
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            }),
            plot.rect({
                id: 'items',
                where: (d) => d.kind === 'item',
                edits: [
                    edit.move({ channels: ['x', 'y'], mode: 'relative' }),
                    edit.sets.toggle({ name: 'toggleSet', gesture: 'commit' }),
                    edit.select(),
                ],
                channels: { x: { field: 'x' }, y: { field: 'y' }, width: { field: 'w', scale: null }, height: { field: 'h', scale: null } },
            }),
            plot.text({
                channels: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'label' } },
            }),
        ],
    };
}

async function mountSetsUi(options) {
    const chart = Elicit(setsSpec());
    attach(chart);
    await tick();
    ui.attach(chart, [ui.sets(options)]);
    return chart;
}

describe('ui.sets', () => {
    it('shows membership toggle chips on hovered item and toggles membership on click', async () => {
        const chart = await mountSetsUi();
        const i1 = chart.scene({ mark: 'items', index: 2 })[0];
        fire(chart.dom(), 'pointermove', chart.toClient(i1.center));
        await frame();

        const chips = [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-chip')];
        expect(chips.map((c) => c.textContent)).toEqual(['✓ Alpha', '+ Beta']);

        // Click '+ Beta' -> i1 joins Beta!
        chips[1].click();
        expect(chart.getData().memberships.filter((m) => m.member === 'i1').map((m) => m.set).sort()).toEqual(['A', 'B']);
    });

    it('shows Union, Intersect and Dissolve buttons when a set is selected and runs them', async () => {
        const chart = await mountSetsUi();
        chart.select(0); // select set Alpha
        const btns = [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-button')];
        expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Union with…', 'Intersect with…', 'Dissolve set']);

        // Open Union menu and pick Beta.
        btns[0].click();
        const menuItems = [...chart.dom().querySelectorAll('.elicit-ui-menu [role=menuitem]')];
        expect(menuItems.map((m) => m.textContent)).toEqual(['Beta']);
        menuItems[0].click();

        expect(chart.getData().nodes.map((n) => n.id)).toEqual(['A', 'i1', 'i2', 'i3']);
        expect(chart.getData().memberships.map((m) => m.member).sort()).toEqual(['i1', 'i2', 'i3']);
    });

    it('shows multi-select batch controls when 2+ items are selected', async () => {
        const chart = await mountSetsUi();
        chart.select([2, 3]);
        const chips = [...chart.dom().querySelectorAll('.elicit-ui > .elicit-ui-chips:not([hidden]) .elicit-ui-chip')];
        expect(chips.map((c) => c.textContent)).toEqual(['+ Add 2 to set…', '− Remove from set…']);

        chips[0].click();
        const menuItems = [...chart.dom().querySelectorAll('.elicit-ui-menu [role=menuitem]')];
        // Two is in Beta already, One is not.
        expect(menuItems.map((m) => m.textContent)).toEqual(['Alpha (2 of 2)', 'Beta (1 of 2)']);
        menuItems[1].click();
        expect(chart.getData().memberships.filter((m) => m.set === 'B').map((m) => m.member).sort()).toEqual(['i1', 'i2', 'i3']);
    });

    const chipsOf = (chart) => [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-chip')];

    it('lists an empty set with no set edit declared, and keeps the pressed chip as it changes', async () => {
        const spec = setsSpec();
        spec.marks[0].edits = [edit.move({ channels: ['x', 'y'], mode: 'relative' })];
        spec.data.memberships = [{ set: 'A', member: 'i1' }];
        const chart = Elicit(spec);
        attach(chart); await tick();
        ui.attach(chart, [ui.sets()]);
        fire(chart.dom(), 'pointermove', chart.toClient(chart.scene({ mark: 'items', index: 2 })[0].center));
        await frame();
        const [, beta] = chipsOf(chart);
        expect(chipsOf(chart).map((c) => c.textContent)).toEqual(['✓ Alpha', '+ Beta']);
        beta.click();
        await frame();
        expect(chipsOf(chart).map((c) => c.textContent)).toEqual(['✓ Alpha', '✓ Beta']);
        expect(chipsOf(chart)[1]).toBe(beta);
    });

    it('disables a set the rules refuse, and leaves out a dissolve they refuse', async () => {
        const spec = setsSpec();
        spec.constraints = [constraints.sets({ set: (d) => d.kind === 'set', member: (d) => d.kind === 'item', maxSets: 1, minSets: 1 })];
        spec.data.memberships = [{ set: 'A', member: 'i1' }, { set: 'A', member: 'i2' }, { set: 'B', member: 'i3' }];
        const chart = Elicit(spec);
        attach(chart); await tick();
        ui.attach(chart, [ui.sets()]);
        fire(chart.dom(), 'pointermove', chart.toClient(chart.scene({ mark: 'items', index: 2 })[0].center));
        await frame();
        expect(chipsOf(chart).map((c) => c.getAttribute('aria-disabled'))).toEqual(['true', 'true']);
        chipsOf(chart)[1].click();
        expect(chart.getData().memberships).toHaveLength(3);
        fire(chart.dom(), 'pointerleave', { x: 0, y: 0 });
        chart.select(0);
        await frame();
        const labels = [...chart.dom().querySelectorAll('.elicit-ui-group:not([hidden]) .elicit-ui-button')].map((b) => b.getAttribute('aria-label'));
        expect(labels).not.toContain('Dissolve set');
    });

    it('subtracts one set from another', async () => {
        const spec = setsSpec();
        spec.marks[0].edits.push(edit.sets.difference({ name: 'without', gesture: 'commit', defaults: { kind: 'set', label: 'Only', w: 100, h: 60 } }));
        const chart = Elicit(spec);
        attach(chart); await tick();
        ui.attach(chart, [ui.sets()]);
        chart.select(0);
        const btn = [...chart.dom().querySelectorAll('.elicit-ui-button')].find((b) => b.getAttribute('aria-label') === 'Subtract…');
        btn.click();
        const [beta] = chart.dom().querySelectorAll('.elicit-ui-menu [role=menuitem]');
        expect(beta.textContent).toBe('Beta (1)');
        beta.click();
        const { nodes, memberships } = chart.getData();
        expect(memberships.filter((m) => m.set === nodes[nodes.length - 1].id).map((m) => m.member)).toEqual(['i1']);
    });

    it('makes a new set from the selected items', async () => {
        const spec = setsSpec();
        spec.marks[1].edits.push(edit.sets.group({ name: 'group', gesture: 'commit', defaults: { kind: 'set', label: 'New', w: 100, h: 60 } }));
        const chart = Elicit(spec);
        attach(chart); await tick();
        ui.attach(chart, [ui.sets()]);
        chart.select([2, 4]);
        const chip = [...chart.dom().querySelectorAll('.elicit-ui > .elicit-ui-chips .elicit-ui-chip')].find((c) => c.textContent === 'New set');
        chip.click();
        const { nodes, memberships } = chart.getData();
        expect(memberships.filter((m) => m.set === nodes.at(-1).id).map((m) => m.member)).toEqual(['i1', 'i3']);
    });

    it('marks a set the item is in through a nested one, with nothing to undo there', async () => {
        const spec = setsSpec();
        spec.constraints = [constraints.sets({ set: (d) => d.kind === 'set' })];
        spec.data.memberships = [{ set: 'A', member: 'B' }, { set: 'B', member: 'i3' }];
        const chart = Elicit(spec);
        attach(chart); await tick();
        ui.attach(chart, [ui.sets()]);
        fire(chart.dom(), 'pointermove', chart.toClient(chart.scene({ mark: 'items', index: 4 })[0].center));
        await frame();
        const [alpha, beta] = chipsOf(chart);
        expect([alpha, beta].map((c) => [c.textContent, c.getAttribute('aria-disabled')])).toEqual([['✓ Alpha', 'true'], ['✓ Beta', 'false']]);
        expect(alpha.title).toBe('In Alpha through Beta');
    });
});
