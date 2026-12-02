# Expressions and functions

An option that takes a function in JavaScript takes `{ "expr": "…" }` in JSON: one expression over the option's variables.

- A mark's style options and a channel's `expr` see `datum`, `index` and `data`.
- `format` and `tickFormat` see `value`.
- A guide's options and an edit's `when` see the context keys (`data`, `scales`, `width`, `height`, …).
- `elicitjs_docs` a keyword to see which of its options take `{ "expr" }` and with which variables.

An expression reads properties with `.` and `[]`, and uses `+ - * / %`, comparisons, `== !=` (strict), `&& || ??`, `!` and `? :`. It may call only these functions:
- numbers: `abs`, `min`, `max`, `round`, `floor`, `ceil`, `sqrt`, `pow`, `clamp(v, lo, hi)`;
- text: `format(v, specifier)`, `timeFormat(date, specifier)`, `length`, `slice`, `includes`, `lower`, `upper`, `string`, `number`;
- dates: `year`, `month` (January is `0`), `day`;
- columns: `sum`, `mean`, `median`, `minOf`, `maxOf`, `extent`, each `(rows, field)`; `count(rows)`; `distinct(rows, field)`.

Anything longer is a named function, `{ "fn": "name" }`, which needs JavaScript to supply it. On the local server, write that spec as `code`.

Names the library provides are strings:
- `"when": "shift"` (also `noShift`, `alt`, `noAlt`, `near`, `far`);
- `"format": ".0%"`, a d3 specifier;
- `"renderer": "svg"` or `"canvas"`;
- `"theme": "survey"`.

## Sources

- https://elicitjs.github.io/json.md: `expr`, `fn` and `registerFunction`.
