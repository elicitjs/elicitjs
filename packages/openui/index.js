import { createElement, useEffect, useRef, useState } from 'react';
import { defineComponent, reactive, useIsStreaming, useStateField, useTriggerAction } from '@openuidev/react-lang';
import { z } from 'zod/v4';
import { Elicit, compile, ui, widgets } from 'elicitjs';

const table = z.array(z.record(z.string(), z.unknown()));
const snapshot = z.union([table, z.record(z.string(), table)]);

function BoundChart({ name, spec, field, submit }) {
    const host = useRef(null);
    const dataset = useRef(null);
    const trigger = useTriggerAction();

    useEffect(() => {
        const node = host.current;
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
    }, [spec]);

    useEffect(() => {
        const data = dataset.current;
        // Unsubscribe during replacement. Replaying an edit with setData clears undo.
        if (field.value == null) field.setValue(data.getData());
        else if (JSON.stringify(field.value) !== JSON.stringify(data.getData())) {
            data.setData(snapshot.parse(field.value));
        }
        return data.on('change', rows => field.setValue(rows));
    }, [spec, field]);

    return createElement('div', null,
        createElement('div', { ref: host }),
        submit && createElement('button', {
            type: 'button',
            onClick: () => trigger(submit, undefined, {
                type: 'elicit.submit',
                params: { chart: name, rows: dataset.current.getData() },
            }),
        }, submit));
}

/** Register JSON specs once. A generated program references them by name. */
export function createElicitChart(specs) {
    const names = Object.keys(specs);
    if (!names.length) throw new Error('Register at least one Elicit.js chart.');
    return defineComponent({
        name: 'ElicitChart',
        description: 'Choose a registered chart, bind its rows to a $variable and optionally label a submit button.',
        props: z.object({
            chart: z.enum(names),
            rows: reactive(snapshot),
            submit: z.string().optional(),
        }),
        component: function Chart({ props }) {
            const streaming = useIsStreaming();
            const field = useStateField('rows', props.rows);
            // Renderer restores $variables in a parent effect. A child effect
            // that seeds first can overwrite saved rows on a StrictMode remount.
            const [ready, setReady] = useState(false);
            useEffect(() => { setReady(!streaming); }, [streaming]);
            if (streaming || !ready) return null;
            if (!Object.hasOwn(specs, props.chart) || !field.isReactive ||
                (field.value != null && !snapshot.safeParse(field.value).success)) {
                return createElement('span', { role: 'alert' }, 'Choose a registered chart and bind its rows to a $variable.');
            }
            return createElement(BoundChart, {
                name: props.chart, spec: specs[props.chart], field, submit: props.submit,
            });
        },
    });
}
