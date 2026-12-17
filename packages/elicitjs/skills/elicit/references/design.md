# Designing a new technique

Use this when no candidate in the options references fits ([options-quantities.md](options-quantities.md), [options-choices.md](options-choices.md), [options-structure.md](options-structure.md)), or the person asks for something new. Compose the technique from the marks, edits, constraints and guides the grammar has. In a chat, write JSON only; in an app, JavaScript too ([build.md](build.md)).

## Principles

Asking is visualization in reverse: the person encodes what they believe with a gesture, and you decode the rows. Read [principles.md](principles.md) first: what research on reading charts says about answering them.

## Steps

1. **The answer's shape.** One field per thing you ask, each with a `type` and a `domain` in `schema`.
2. **One gesture per field:**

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

3. **A glyph whose parts carry the fields**, when one picture should hold several answers: [glyphs.md](glyphs.md).
4. **Rules and feedback.** Constraints keep the answer valid (`maintainSum`, `ordering`, `snap`). Guides show it while the person works (`remaining`, `tip`).
5. **Say the gestures** in the `caption`, one short sentence each, or on the chart: `guide: { annotate: true }` on an edit writes its gesture beside its mark, and `guides.annotate(text, { at })` says what to do or what a piece means (`example:guides/annotate/annotations-that-say-what-to-do`).

## Verify

1. Each field changes through its own gesture, and extreme answers still look right ([steps.md](steps.md)).
2. Every handle can be found in a rendered image (`check_spec` with `render: "png"`).
3. Someone who has never seen the technique could answer from the title and caption alone.

## Sources

- [principles.md](principles.md) and its sources.
