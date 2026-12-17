import { createElement, useEffect, useRef } from 'react';
import { z } from 'zod';
import { Catalog } from '@a2ui/web_core';
import { CommonSchemas } from '@a2ui/web_core/v1_0';
import { createComponentImplementation } from '@a2ui/react';
import { Elicit, compile, widgets, ui } from 'elicitjs';

export { A2uiSurface } from '@a2ui/react';
export { MessageProcessor } from '@a2ui/web_core';

export const chartApi = {
    name: 'ElicitChart',
    schema: z.object({
        spec: z.record(z.unknown()),
        rows: CommonSchemas.DynamicValue,
        onChange: CommonSchemas.Action.optional(),
        onSubmit: CommonSchemas.Action.optional(),
    }),
};

function Chart({ props }) {
    const host = useRef(null);
    const dataset = useRef(null);
    const json = JSON.stringify(props.spec);
    useEffect(() => {
        const node = host.current;
        const spec = JSON.parse(json);
        const group = Elicit.charts(compile(spec));
        const charts = Object.values(group.charts);
        node.replaceChildren(...charts.map(chart => chart.dom()));
        const preset = widgets[spec.widget?.type]?.ui;
        if (charts.length === 1 && preset) ui.attach(charts[0], preset(charts[0]));
        dataset.current = group.dataset;
        return () => {
            group.destroy();
            node.replaceChildren();
            dataset.current = null;
        };
    }, [json]);

    useEffect(() => {
        const data = dataset.current;
        if (props.rows == null) props.setRows(data.getData());
        else if (JSON.stringify(props.rows) !== JSON.stringify(data.getData())) {
            data.setData(structuredClone(props.rows));
        }
        return data.on('change', rows => {
            props.setRows(rows);
            props.onChange?.();
        });
    }, [json, props.rows, props.setRows, props.onChange]);

    return createElement('div', null,
        createElement('div', { ref: host }),
        props.onSubmit && createElement('button', { type: 'button', onClick: () => props.onSubmit() }, 'Submit'));
}

export const ElicitChart = createComponentImplementation(chartApi, Chart);
export const catalog = new Catalog('https://elicitjs.github.io/catalogs/chart', '1.0', [ElicitChart], []);
