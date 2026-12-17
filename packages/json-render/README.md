# ElicitJS for json-render

This private workspace pairs json-render 0.24 with React. From the repository
root, run `npm install`, `npx playwright install chromium` and
`npm test -w elicitjs-json-render`.

## Bind a chart to a store

Create the store once. Pass the same store to the provider on each render.

```jsx
import { createStateStore } from '@json-render/core';
import { JSONUIProvider, Renderer } from '@json-render/react';
import { catalog, registry } from 'elicitjs-json-render';

const store = createStateStore({});
const tree = {
    root: 'rating',
    elements: {
        rating: {
            type: 'ElicitChart',
            props: {
                spec: {
                    widget: {
                        type: 'likert',
                        question: 'How useful was the session?',
                        options: ['Low', 'Medium', 'High'],
                    },
                },
                rows: { $bindState: '/answer' },
            },
            children: [],
        },
    },
};

export function Rating() {
    return (
        <JSONUIProvider registry={registry} store={store}>
            <Renderer registry={registry} spec={tree} />
        </JSONUIProvider>
    );
}
```

Read the answer with `store.get('/answer')`. To set the rating from the host,
call `store.set('/answer', [{ choice: 'High' }])`. The adapter seeds a missing
or null path from the chart. An existing array, even an empty one, wins over
the seed. For multiple tables, bind one object keyed by table name.

Each chart edit writes the full dataset after constraints run. A different
snapshot from the host replaces the dataset with `setData`, resetting undo
history and touched cells. Use a separate path for each independent answer.
Omit `rows` to keep edits local.

To extend an existing catalog, add `ElicitChart: elicitChart` to the catalog's
components and `ElicitChart` to the registry's components. Both exports come
from `elicitjs-json-render`. The included `catalog.validate(tree)` checks the
element and binding shape. Validate generated chart specs separately with
`validateSpec` from `elicitjs/agent`.
