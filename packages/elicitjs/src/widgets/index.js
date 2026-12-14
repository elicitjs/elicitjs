// @ts-check
// widgets/: named survey instruments. Each is a recipe of marks, edits,
// constraints and guides that returns an ElicitSpec: Elicit(widgets.likert({ … })).

export { likert } from './likert.js';
export { multipleChoice } from './choice.js';
export { slider } from './slider.js';
export { matrix } from './matrix.js';
export { lineCone } from './lineCone.js';
export { ranking } from './ranking.js';
export { allocation } from './allocation.js';
export { probabilityTokens } from './probabilityTokens.js';
export { interval } from './interval.js';
export { histogram } from './histogram.js';
export { region } from './region.js';
export { thermometer } from './thermometer.js';
export { labeledValue } from './labeledValue.js';
export { kanban } from './kanban.js';
export { dataModel } from './dataModel.js';
export { flowchart } from './flowchart.js';
export { conceptMap } from './conceptMap.js';
export { causalMap } from './causalMap.js';
export { decisionTree } from './decisionTree.js';
export { cardSort } from './cardSort.js';
export { whiteboard } from './whiteboard.js';
export { stateMachine } from './stateMachine.js';
export { architecture } from './architecture.js';
export { swimlanes } from './swimlanes.js';
export { classDiagram } from './classDiagram.js';
export { sequence } from './sequence.js';
export { phases } from './phases.js';

// The widget guides (options, cell grid, slider track, prompt, quadrants) are
// `guides.*`. How every widget is drawn is a design (designs.js), named by
// `theme.widget.design`; `registerDesign` and `widgetLook` are `authoring.*`.
// Every widget takes its seed as `value` and its range as `domain`; its options
// are `WIDGET_OPTIONS` (vocabulary.js), and an unknown one warns.
