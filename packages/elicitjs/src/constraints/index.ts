// `custom` authors a constraint inline (`authoring.defineConstraint` is the same function).
export { defineConstraint as custom } from './define.ts';
export { clamp } from './clamp.ts';
export { maintainSum } from './maintainSum.ts';
export { count } from './count.ts';
export { unique } from './unique.ts';
export { snap } from './snap.ts';
// Shape rules: what an elicited row / curve is allowed to look like.
export { ordering } from './ordering.ts';
export { monotonic } from './monotonic.ts';
export { spacing } from './spacing.ts';
// Coupling rules: columns of one row that move together.
export { follow } from './follow.ts';
export { symmetric } from './symmetric.ts';
// Hierarchy rules: who may contain whom in the `nesting` table.
export { contain } from './contain.ts';
// Sets rules: who may belong to which sets in a `sets` table.
export { sets } from './sets.ts';

