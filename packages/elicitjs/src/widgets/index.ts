// widgets/: named survey instruments. Each is a recipe of marks, edits,
// constraints and guides that returns an ElicitSpec: Elicit(widgets.likert({ … })).

export { likert } from './likert.ts';
export { multipleChoice } from './choice.ts';
export { slider } from './slider.ts';
export { matrix } from './matrix.ts';
export { lineCone } from './lineCone.ts';
export { ranking } from './ranking.ts';
export { allocation } from './allocation.ts';
export { probabilityTokens } from './probabilityTokens.ts';
export { interval } from './interval.ts';
export { histogram } from './histogram.ts';
export { region } from './region.ts';
export { thermometer } from './thermometer.ts';
export { labeledValue } from './labeledValue.ts';
export { kanban } from './kanban.ts';
export { dataModel } from './dataModel.ts';
export { flowchart } from './flowchart.ts';
export { conceptMap } from './conceptMap.ts';
export { causalMap } from './causalMap.ts';
export { decisionTree } from './decisionTree.ts';
export { cardSort } from './cardSort.ts';
export { whiteboard } from './whiteboard.ts';
export { stateMachine } from './stateMachine.ts';
export { architecture } from './architecture.ts';
export { swimlanes } from './swimlanes.ts';
export { classDiagram } from './classDiagram.ts';
export { sequence } from './sequence.ts';
export { phases } from './phases.ts';

// The widget guides (options, cell grid, slider track, prompt, quadrants) are
// `guides.*`. How every widget is drawn is a design (designs.ts), named by
// `theme.widget.design`; `registerDesign` and `widgetLook` are `authoring.*`.
// Every widget takes its seed as `value` and its range as `domain`; its options
// are `WIDGET_OPTIONS` (vocabulary.ts), and an unknown one warns.
