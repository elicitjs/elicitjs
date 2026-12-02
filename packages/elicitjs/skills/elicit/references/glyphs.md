# Glyphs

Use this when one picture should hold several answers: a face, a plant, a gauge of your own. Read [design.md](design.md) first.

A `composite` mark draws `parts`, ordinary marks over the same row.

- **The box.** The composite's `x`, `y` and `size` set the glyph's box. A part with a `frame` channel sits inside it.
- **Frames.** `x` and `y` frames run from `-1` to `1` from the box's centre, y up. `size`, `rx` and `ry` frames run from `0` to `1` of its half-size.
- **Fixed or mapped.** `{ "frame": -0.4 }` is a fixed spot. `{ "field": "energy", "frame": [-0.15, 0.65] }` maps the field's domain onto that span.
- **Edits.** Put each edit on the part whose change reads as the answer: a stem that grows with energy, leaves that widen with support.

Start from `example:case-studies/glyphs/wellbeing-plant`; `example:marks/face/build-your-own` is a face built the same way.

## Verify

1. Each part moves only with its own field.
2. At both ends of every domain the glyph still reads as the thing it shows.

## Sources

- https://elicitjs.github.io/marks/composite.md
