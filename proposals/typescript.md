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
4. **Check option values at run time.** Done. `gen:source` writes the type of every option
   from `types.ts` into `src/optionTypes.ts`. Each factory warns `invalid-value` from that
   table, `Elicit()` does for the spec's own keys, and `validateSpec` for a JSON spec.
   `size: 'big'`, `opacity: 'half'` and `axisX({ ticks: 'lots' })` each print one warning.
   An option typed `any` (169 of them, mostly `fill`, `stroke` and `text`) is not checked, so
   step 5 widens the check. The items of a list and the keys of an object are not checked. The
   option lists of all but three factories are still written by hand, held to the types by
   `check:exports`. The widget contracts ([widget-contracts.md](./widget-contracts.md)) can
   build on the table.
5. **Remove `any`.** In progress. The conversion typed what the compiler could not infer as
   `any`, 3,856 times. `npm run typecheck` now counts them against `scripts/any-count.json`,
   and the number only falls. The first pass left 2,626: the engine's shared state
   (`src/core/engine/types.ts`), the driver context, the marks' `build` and the two renderers
   have types. `FeatureNode`, `Mark` and `GestureEvent` still take any key
   (`[key: string]: any`), which hides a wrong label. Delete those lines for a moment and run
   `tsc`: the 235 errors are fields the marks and the engine share and `types.ts` does not
   declare (`category`, `specPath`, `portHost`). Declare them first. Then: `src/agent` and `src/json`, the scales, and the options in `types.ts`
   typed `any` (`fill`, `stroke`, `text`), which step 4 cannot check until they have a type.
   A type that compiles can still be wrong, since a caller that passes `any` hides it: read
   each one. The compiled `lib/` should not change, since types are erased, so compare it
   before and after. Then `exactOptionalPropertyTypes` (about 160 errors), and
   `noUncheckedIndexedAccess` (about 1,900) last.
