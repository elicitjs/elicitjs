# The library in TypeScript

Status: steps 1 to 3 are done in 0.8.0-alpha.0. Steps 4 and 5 are open.

**Goal.** One definition of the API that the compiler, the JSON Schema and the runtime checks
all follow, while someone writing plain JavaScript keeps the same imports and gets better
messages.

## What holds for users

- `elicitjs`, `elicitjs/authoring`, `elicitjs/agent` and `elicitjs/dist` keep working from
  JavaScript with no build step. The package holds compiled files.
- An editor shows the types in a `.js` file too.
- A mistake the compiler would report in TypeScript should warn at run time in JavaScript.
  Unknown option names do that today. Wrong option values are step 4.

## Steps

1. **Release a fixed baseline.** Done: 0.7.0-alpha.4.
2. **Decide the module format.** Done: `.ts` in import paths and only syntax that erases, so
   Node, the docs and the MCP server run the source. A build makes `lib/` for npm.
3. **Convert every file at once, with no change in behaviour.** Done. The JavaScript of each
   file is the same as before the conversion, and so is the built bundle. `src/api.check.ts`
   holds each export to its declaration in `src/api.ts`.
4. **Check option values at run time.** Approved, not started. `size: 'big'`,
   `opacity: 'half'` and `axisX({ ticks: 'lots' })` draw something wrong and print nothing,
   and `validateSpec` accepts `size: 'big'`. Generate the option lists, the JSON Schema and
   the value checks from the interfaces in `types.ts`, and warn `invalid-value` by default.
   `gen:source` does this for three factories today. The widget contracts
   ([widget-contracts.md](./widget-contracts.md)) should build on the result.
5. **Remove `any`.** The conversion typed what the compiler could not infer as `any`. Count
   them in CI and let the number only fall, starting with the shared contexts (`Session`,
   the driver context, `FeatureNode`). `noUncheckedIndexedAccess` adds about 1,900 errors and
   `exactOptionalPropertyTypes` about 160: turn on the second first.
