import { createElement, useEffect, useRef } from 'react';
import { defineCatalog } from '@json-render/core';
import { defineRegistry, useBoundProp, useStateStore } from '@json-render/react';
import { schema } from '@json-render/react/schema';
import { z } from 'zod';
import { Elicit, compile, ui, widgets } from 'elicitjs';

const table = z.array(z.record(z.string(), z.unknown()));
const snapshot = z.union([table, z.record(z.string(), table)]);
const binding = z.strictObject({ $bindState: z.string().startsWith('/') });
export const elicitChart = {
    description: 'Draw an ElicitJS JSON spec. Bind rows with $bindState to collect edits.',
    props: z.object({
        spec: z.record(z.string(), z.unknown()),
        rows: z.union([binding, snapshot]).nullish(),
    }),
};

export function ElicitChart({ props, bindings }) {
    const root = useRef(null);
    const dataset = useRef(null);
    const path = bindings?.rows;
    const [rows, write] = useBoundProp(props.rows, path);
    const { get } = useStateStore();
    // json-render can resolve a fresh spec object on each store notification.
    const json = JSON.stringify(props.spec);

    useEffect(() => {
        const host = root.current;
        const spec = JSON.parse(json);
        const group = Elicit.charts(compile(spec));
        const charts = Object.values(group.charts);
        host.replaceChildren(...charts.map(chart => chart.dom()));
        const preset = widgets[spec.widget?.type]?.ui;
        if (charts.length === 1 && preset) ui.attach(charts[0], preset(charts[0]));
        dataset.current = group.dataset;
        return () => {
            dataset.current = null;
            group.destroy();
            host.replaceChildren();
        };
    }, [json]);

    useEffect(() => {
        const data = dataset.current;
        // Unsubscribe before applying a store snapshot. An echo of our own
        // gesture must never call setData, which clears history and touch state.
        const incoming = path ? get(path) : rows;
        if (incoming == null) {
            if (path) write(data.getData());
        } else if (JSON.stringify(incoming) !== JSON.stringify(data.getData())) {
            data.setData(snapshot.parse(incoming));
        }
        if (path) return data.on('change', () => write(data.getData()));
    }, [json, path, rows, get, write]);

    return createElement('div', { ref: root });
}

export const catalog = defineCatalog(schema, {
    components: { ElicitChart: elicitChart },
    actions: {},
});
export const { registry } = defineRegistry(catalog, { components: { ElicitChart } });
