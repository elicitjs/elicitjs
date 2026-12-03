# Asking well

A card asks one question, in the person's words, and the answer is what they moved.

## The answer's shape decides the technique

| The answer is | Ask with |
|---|---|
| one number: how likely, how much | `slider`, `thermometer`, or a `needle` gauge |
| a best guess and how sure | `interval`; a 2-D guess, `ellipse` |
| how likely each outcome is | `probabilityTokens` or `histogram`: outcomes, not error bars |
| shares of a whole | `allocation`; for up to five parts, an `arc` pie split with `stack.edge` |
| an order | `ranking` |
| agreement | `likert` for one statement, `matrix` for several |
| a pick from options | `multipleChoice`, with `maxChoices` for several |
| a trend | `line.draw`; with how unsure, `lineCone` or `trend` |
| a feeling | `face` |
| places | pins (`geoPoint`) or a region (`geoPolygon`) on a map |
| ideas and how they connect | a diagram (`"structure": "network"`) or `sticker` notes |
| a reason, a short fact, yes or no | words: ask in the chat, with no card |

## Write the card

- Ask one thing. The next question gets a new card.
- Put the question in `title` (a widget's `question`). Say each gesture in `caption`: "Drag a bar to set its share."
- Use the person's labels, categories and units. When one is missing, ask in words first.
- Give the domain room for every plausible answer.
- Keep `width` at 600 or less. Leave out `theme`: the card follows their light or dark mode.

## Seed, or start neutral

A seed anchors the answer: people move little from where a value starts.

- For the person's own estimate, start neutral: the middle of the scale, equal shares, or no line to draw over.
- To propose and correct, seed your estimate and say so: "My guess is drawn. Drag what's wrong."
- Seeds meet the card's rules: values that add up to the `maintainSum` total, inside their domains.
- The readback lists rows still at their seed. Those are your values, not their answer: ask about them before you report them.

## After you ask

- End your turn. They answer on the card, then press Submit or type.
- Read the chart with `read_chart` and its `chartId` before you answer about it. They may change it at any time, with or without Submit.
- Repeat the answer in a sentence, in their units, then act on it.
- When they answer in words instead, take the words.
- To change its rows, send the whole data to `update_chart` with the `rev` that `read_chart` gave. If they changed it since, nothing is written: make your change on the rows the result gives.
- To change how it looks, call `ask_with_visual` with its `chartId` and a `specId` and patch. Their rows stay.
- If they can't see the card (far up the chat), call `ask_with_visual` with only its `chartId` to draw it again. `display: "pip"` asks the host to float it.

## Verify

1. One question, with `title` and `caption`.
2. The technique fits the answer's shape.
3. Labels, units and domains are the person's.
4. Seeds are neutral or said to be yours, and meet the card's rules.

## Sources

- [principles.md](principles.md): what research on reading charts says about answering them.
- https://elicitjs.github.io/widgets.md lists every widget and its options.
