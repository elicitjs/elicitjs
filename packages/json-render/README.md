# ElicitJS for json-render

Draw interactive Elicit.js charts in json-render 0.24. See the [integration guide and live demo](https://elicitjs.github.io/agents/co-authoring/json-render/) for state binding, submission and troubleshooting.

Use React 18 or 19 with the matching version of React DOM. Run this command in your app directory.

```bash
npm install elicitjs@alpha elicitjs-json-render@alpha d3@7 @json-render/core@0.24 @json-render/react@0.24 zod@4
```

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
