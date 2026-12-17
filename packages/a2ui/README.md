# ElicitJS for A2UI 1.0

Draw interactive Elicit.js charts in A2UI 1.0. See the [integration guide and live demo](https://elicitjs.github.io/agents/co-authoring/a2ui/) for state binding, submission and troubleshooting.

Use React 18 or 19 with the matching version of React DOM. Run this command in your app directory.

```bash
npm install elicitjs@alpha elicitjs-a2ui@alpha d3@7
```

```jsx
import { A2uiSurface, MessageProcessor, catalog } from 'elicitjs-a2ui';

const processor = new MessageProcessor([catalog]);
const surfaceId = 'confidence';
const rows = { '@path': '/answer' };
const event = name => ({ event: { name, context: { rows } } });
processor.processMessages([
  { version: '1.0', createSurface: { surfaceId, catalogId: catalog.id } },
  { version: '1.0', updateComponents: { surfaceId, components: [{
    id: 'root', component: 'ElicitChart', rows,
    spec: { widget: {
      type: 'likert', question: 'How confident are you?',
      options: ['Low', 'Medium', 'High'], value: 'Medium',
    } },
    onChange: event('changed'), onSubmit: event('submitted'),
  }] } },
]);
const surface = processor.model.surfacesMap.get(surfaceId);
const listener = surface.onAction.subscribe(action => console.log(action.context.rows));

export function Rating() {
  return <A2uiSurface surface={surface} />;
}
```

Call `listener.unsubscribe()` and `processor.dispose()` when the host closes
the surface. The host chooses which events to send to the agent. A2UI 1.0
exposes the action through `surface.onAction` instead of the legacy
`userAction` envelope.

Bind one array of rows or an object of named tables. A missing value takes
the chart seed. Calling `surface.dataModel.set('/answer', [{ choice: 'High' }])`
replaces the chart data and resets undo history without firing an edit event.
Omit `onSubmit` to hide the button. Validate generated specs with
`validateSpec` from `elicitjs/agent` before sending them to the renderer.

Run `npm run verify:browser -- --only=/agents/co-authoring/a2ui` from the root.
