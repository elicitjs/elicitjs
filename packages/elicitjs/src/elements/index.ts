// Chart elements (`elements.*`): scale chrome with `views: 'scale'`. Each takes a
// singular `channel`, and its edits write the schema domain (`edit.axis.*`).
// Their option lists are in `authoring.*`, since a namespace holds only spec keywords.

export { axis, axisX, axisY, grid, gridX, gridY } from '../plot/axis.ts';
export { legend, legendColor, legendSize, legendSymbol } from '../plot/legend.ts';
export { axisRadial } from '../plot/axisRadial.ts';
