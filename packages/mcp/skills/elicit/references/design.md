# Designing a new technique

When no widget or example fits, or the person asks for something new, compose one from every mark, edit, constraint and guide the grammar has. For a card in a chat, use JSON only, with no named functions. In an app you may also write JavaScript (`elicitjs_docs("build")`).

1. **The answer's shape.** One field per thing you ask, each with a `type` and a `domain` in `schema`.
2. **One gesture per field**, chosen by what the field is:

| The field is | Gesture | Edit |
|---|---|---|
| a magnitude | stretch a part | `slide`, `resize` |
| a position or estimate | drag | `move` |
| a range | drag its ends or its body | `moveSpan`, `brushSpan` |
| a share of a whole | move a boundary | `stack.edge`, with `maintainSum` |
| an order | swap | `rank` |
| whether a thing exists | add or remove | `create`, `remove` |
| a category | click through | `cycle`, `toggle` |
| a trend | draw | `line.draw`, `line.sweep` |
| a relation | link | `network.connect` |
| words | type | `editText` |

3. **A glyph whose parts carry the fields.** A `composite` mark draws `parts`, ordinary marks over the same row. A part with a `frame` channel sits in the glyph's own box: the composite's `x`, `y` and `size` set the box, `x`/`y` frames run from `-1` to `1` from its centre (y up), and `size`/`rx`/`ry` frames run from `0` to `1` of its half-size. `{ "frame": -0.4 }` is a fixed spot. `{ "field": "energy", "frame": [-0.15, 0.65] }` maps the field's domain onto that span. Put each edit on the part whose change reads as the answer: a stem that grows with energy, leaves that widen with support. Start from `example:case-studies/glyphs/wellbeing-plant`; `example:marks/face/build-your-own` is a face built the same way.
4. **Rules and feedback.** Constraints keep the answer valid (`maintainSum`, `ordering`, `snap`). Guides show it while the person works (`remaining`, `tip`).
5. **Say the gestures** in the `caption`, one short sentence each.
6. **Review before you ask.** Where `check_spec` is available, answer the card with `steps` and confirm that each field changes through its own gesture and that extreme answers still look right. Render it as `png` to see that every handle can be found. Then call `ask_with_visual`, or write it into the app.
