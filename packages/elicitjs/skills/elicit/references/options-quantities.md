# Options: numbers, ranges, distributions and shares

Each answer shape below lists candidates to weigh. A candidate names what to start from, what it suits, and where it misleads. Choose by the scale: its ends, how precise the answer can be, and whether you ask for an amount or a chance.

## One number or a likelihood

- `slider` widget: the person drags a dot along a line. Position against an axis reads most precisely. Use it for a percent chance from 0 to 100 (Manski 2004). The dot starts at the low end of `domain`, which pulls answers down: set `value` to the middle and say so in the caption.
- `thermometer` widget: the person drags a column up. The familiar picture suits an amount that rises. A tall column with few ticks reads less precisely than a line.
- `needle` gauge: the person turns a pointer on a dial, `example:marks/needle/quantitative-gauge`; named steps of likelihood, `example:marks/needle/likelihood-gauge`. An angle reads less precisely than a position, so use the gauge for a rough judgement.
- An icon array to fill, `example:marks/image/a-pictogram-waffle`: one icon for each of 100 people. The array shows a chance as "k out of n", which people read well (Galesic et al. 2009). The answer moves in steps of one icon.
- `labeledValue` widget: the person types a number. Use the widget when the person knows the exact figure.

## A best guess with a range

- `interval` widget: drag the guess, the low end and the high end. The three values are quantiles (O'Hagan et al. 2006). People without statistics training can read the ends as the range of the data, so say in the title what the ends mean ("I am 90% sure the value is between").
- `ellipse`: the person drags a guess on two axes and a spread on each, `example:marks/ellipse/two-uncertainties`.
- A span on a bar, which the person drags by its edges and its body: `example:marks/bar/brush-edges-body-together`. The span suits a range with no best guess.
- Several cut points on one scale: `tickX` marks with `move` and `spacing`, `example:constraints/thresholds-that-stay-apart`. The price sensitivity meter asks four prices on one scale, from too cheap to too expensive (Van Westendorp 1976).

## A full distribution

- `probabilityTokens` widget: click a bin to drop a token, Alt-click to take it back. People without training place tokens into bins well (Goldstein and Rothschild 2014). The answer moves in steps of one token. The same chart in marks, with a cap for each bin: `example:marks/dotstack/per-slot-cap-with-unique`.
- `histogram` widget: drag each bar to a height. The bars are quicker to set than tokens, and the heights read as amounts rather than as chances.
- A distribution over time, a trend with a band: see [options-structure.md](options-structure.md).

## Shares of a whole

- `allocation` widget: drag a bar. The bars always sum to `total`, so raising one bar lowers the others in proportion. The widget suits a split where every part takes a share.
- Points spent from zero, with the remainder shown: the `allocation` widget with `maintainSum` set to `"strategy": "cap"` and a `remaining` guide, as in [build.md](build.md). This chart suits a budget where many parts get nothing and the points left are part of the answer.
- An `arc` pie split with `stack.edge`: `example:marks/arc/drag-any-boundary`. The pie shows a whole at a glance for up to five parts. An angle reads less precisely than a length.
- A stacked bar cut into parts, `example:marks/bar/cut-a-stack-into-parts`, or a waffle for each group, `example:marks/waffle/a-waffle-per-group`, for counts out of a known total.
