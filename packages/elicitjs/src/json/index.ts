// The JSON spec layer: `compile(json)` returns the spec `Elicit()` takes.
//
//   Elicit(compile(json, { functions }))
//
// See compile.ts for the form, expr.ts for expressions, functions.ts for the
// function registry, and the SPEC_* tables in src/vocabulary.ts for the grammar.

import * as plot from '../plot/index.ts';
import * as elements from '../elements/index.ts';
import * as edit from '../edit/index.ts';
import * as constraints from '../constraints/index.ts';
import * as guides from '../guides/index.ts';
import * as looks from '../looks/index.ts';
import * as layout from '../layout/index.ts';
import * as widgets from '../widgets/index.ts';
import * as format from '../format.ts';
import { D3Renderer } from '../renderers/d3-renderer/index.ts';
import { CanvasRenderer } from '../renderers/canvas/index.ts';
import { createCompiler } from './compile.ts';
import { createRecorder } from './record.ts';

export { registerFunction } from './functions.ts';

export type Namespaces = { plot: any, elements: any, guides: any, looks: any, layout: any, constraints: any, edit: any,
  widgets: any, format: any, renderers: Record<string, new () => any> };

/** The library's own namespaces, which `compile` resolves keywords in. */
export const NAMESPACES: Namespaces = {
    plot, elements, edit, constraints, guides, looks, layout, widgets, format,
    renderers: { svg: D3Renderer, canvas: CanvasRenderer },
};

/**
 * Compile a JSON spec into the spec `Elicit()`, `Elicit.dataset()` or
 * `dataset.chart()` takes. A compiled spec builds one chart: compile again for another.
 */
export const compile: (json: any, options?: { functions?: Record<string, Function> }) => any = createCompiler(NAMESPACES);

/**
 * Record a spec written in JavaScript as its JSON spec. The recorder's namespaces
 * (`plot`, `elements`, `edit`, `constraints`, `guides`, `looks`, `widgets`, `format`) look
 * like the library's, and `toJSON(spec)` returns the JSON and the functions it names.
 */
export const recorder = createRecorder(NAMESPACES);
