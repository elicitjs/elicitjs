// The type of `@elicit` (tsconfig paths): the library's declared public API. It goes
// through this file because Next also resolves modules by tsconfig paths, and skips a
// .d.ts. Pointed at api.ts, which has no code, the docs would import nothing.
export * from '../../../packages/elicitjs/src/api.ts';
