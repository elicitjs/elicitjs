# Options: ratings, feelings, orders and picks

Each answer shape below lists candidates to weigh. A candidate names what to start from, what it suits, and where it misleads. Choose by the scale: labelled steps or a continuous line, one pole or two, and whether the scale needs a neutral middle.

## Agreement or a rating

- `likert` widget: click one of several labelled steps (Likert 1932). The card starts with no answer, so nothing anchors the person. The answer is a step, not a number. An odd number of steps gives a neutral middle. Leave the middle out only when the question needs the person to take a side.
- `matrix` widget: the person rates several statements on one scale, with one click per row. The grid is quick for many items, and people tend to give the same answer down a column.
- A continuous bipolar scale between two opposite words, with a neutral middle: the semantic differential (Osgood, Suci and Tannenbaum 1957). Start from `example:marks/axes/1d-centered-slider-axis`, set the domain to `[-3, 3]`, and name the two ends with two `guides.annotate`, one with `"side": "left"` and one with `"side": "right"`. A line allows fine distinctions, and the number hides how each person read the middle.
- A `needle` turned to named steps, `example:marks/needle/likelihood-gauge`, suits words of likelihood, from "very unlikely" to "very likely".

## A feeling

- `face` mark: drag the mouth for how pleasant and the eyes for how aroused, `example:marks/face/valence-arousal`. A picture of a feeling needs no scale words, as in the Self-Assessment Manikin (Bradley and Lang 1994), so the face also suits children and other languages. A face reads roughly: use it for how good or bad, not for a precise number.
- The affect grid: one dot placed on a grid from unpleasant to pleasant and from sleepy to aroused (Russell, Weiss and Mendelsohn 1989). Start from `example:marks/point/2d-move-scatter` with one row, add `guides.quadrants` with `xTitle` and `yTitle`, and leave margins for the labels. One gesture sets two numbers, and the axes need words to be read.
- Named feelings: a `likert` widget whose options are feeling words, or symbols clicked through with `cycle`, `example:marks/symbol/mood-over-the-week`.

## An order, or a best and a worst

- `ranking` widget: drag cards into order. A full order suits up to about seven items. On a longer list the middle of the order is noisy.
- Best-Worst Scaling shows a few items and asks for the best and the worst (Louviere, Flynn and Marley 2015). Ask it as two `multipleChoice` cards over the same items, each with `"maxChoices": 1`, or as a `ranking` whose first and last items you read.
- Items placed along one axis by dragging, `example:marks/text/drag-to-reposition` with `move` on `x` only: the positions keep how far apart the items are, and ties are allowed.

## A pick from options

- `multipleChoice` widget: one pick, or up to `maxChoices`.
- A symbol picked from a legend of pictures: `example:marks/symbol/pick-a-weather`.
- Cards sorted into groups: the `cardSort` widget, or `example:marks/hierarchy/containers/buckets`.
- A reason, a short fact or a yes or no: ask in words, with no card.
