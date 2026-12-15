// @ts-check
// guides/: the guide vocabulary. A guide views chart state (`views: 'state'`),
// has no table, channel map or row, and writes nothing. Every option may be a
// literal or a function of the chart context, read each frame
// (`resolveGuideOptions`), except one that says what the guide is (a tip's or
// proximity's `mark`, a crosshair's `x` / `y`) or is itself a function of
// something else (`format`, a tip's `text`, remaining's `label`).

// Reference geometry: a line or a band, positioned in data space.
export { rule } from './rule.js';
export { region } from './region.js';
// A picture behind the marks: the whole plot, or a box in data space.
export { image } from './image.js';
// What is left to do under a rule: the unallocated remainder of a budget.
export { remaining } from './remaining.js';
// The catchment of a proximity pick.
export { proximity } from './proximity.js';
// An annotation about the chart beside the plot or inside it, with a line to what it is about.
export { annotate } from './annotate.js';
// Arbitrary read-only nodes from the render context.
export { custom } from './custom.js';

// Widget chrome: a prompt, a choice's options, a matrix's cell grid, a slider
// track, a quadrant frame.
export { options, cellGrid, sliderTrack, prompt, quadrants } from '../widgets/theme.js';

// Pointer-following guides, reading `ui.pointer` / `ui.hit`. A mark's `tip: true`
// desugars into `tip({ mark })`.
export { tip } from './tip.js';
export { crosshair } from './crosshair.js';
