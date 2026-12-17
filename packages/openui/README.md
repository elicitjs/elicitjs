# Elicit.js for OpenUI Lang

Draw interactive Elicit.js charts in OpenUI Lang 1.3. See the [integration guide and live demo](https://elicitjs.github.io/agents/co-authoring/openui/) for state binding, submission and troubleshooting.

Use React 19 with the matching version of React DOM. Run this command in your app directory.

```bash
npm install elicitjs@alpha elicitjs-openui@alpha d3@7 @openuidev/react-lang@1.3 zod@4
```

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
