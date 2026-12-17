# Elicit.js for OpenUI Lang

This private workspace supplies a React 19 component for OpenUI Lang 1.3.
The [integration guide](../../apps/docs/app/agents/co-authoring/openui/page.mdx)
includes installation instructions, a complete React example, prompt generation,
restoration and troubleshooting. The [demo](../../apps/docs/app/agents/co-authoring/openui/Demo.jsx)
shows the program beside the live rows and the latest submission.

```jsx
import { createLibrary, Renderer } from '@openuidev/react-lang';
import { createElicitChart } from 'elicitjs-openui';

const rating = {
  widget: {
    type: 'likert', question: 'How useful was the session?',
    options: ['Low', 'Medium', 'High'], value: 'Medium',
  },
};
const library = createLibrary({
  components: [createElicitChart({ rating })],
  root: 'ElicitChart',
});

export function Rating({ onSubmit }) {
  return <Renderer
    library={library}
    response={'root = ElicitChart("rating", $answer, "Submit")'}
    onAction={event => {
      if (event.type === 'elicit.submit') onSubmit(event.params.rows);
    }}
  />;
}
```

Register trusted JSON specs once. The model selects a registered name and binds
a variable. Read edits from `onStateUpdate` and restore rows with
`initialState={{ $answer: rows }}`. Use distinct variables for independent
questions. The optional third argument labels the submit button.

From the repository root run `npm ci`, install Playwright Chromium, then run
`npm test -w elicitjs-openui` and
`npm run verify:browser -- --only=/agents/co-authoring/openui`.
