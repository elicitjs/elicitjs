# Asking well

A card asks one question, in the person's words, and the answer is what the person moved.

## Choose the technique

Go through the design step in the guide (SKILL.md) before you write a spec. The options references list the candidates for each shape of answer:

- a number, a range, a distribution or shares of a whole: [options-quantities.md](options-quantities.md);
- agreement or a rating, a feeling, an order or a pick: [options-choices.md](options-choices.md);
- a trend over time, places, or ideas and how they connect: [options-structure.md](options-structure.md).

A reason, a short fact or a yes or no is asked in words, in the chat, with no card.

## Write the card

- Ask what the question asks and nothing more. Leave out a confidence rating, a notes box or a second scale unless the person asked for one.
- Ask one thing per card. The next question, or the next part of a question, gets a new card.
- Put the question in `title` (a widget's `question`). Say each gesture in `caption`: "Drag a bar to set its share."
- Use the person's labels, categories and units. When one is missing, ask in words first.
- Give the domain room for every plausible answer.
- Keep `width` at 600 or less. Leave out `theme`: the card follows the person's light or dark mode.

## Seed, or start neutral

A seed anchors the answer: people move a value little from where the value starts.

- For the person's own estimate, start neutral: the middle of the scale, equal shares, no line to draw over, or no answer at all, as a `likert` card starts.
- To propose and correct, seed your estimate and say so: "My guess is drawn. Drag what's wrong."
- Seeds meet the card's rules: values that add up to the `maintainSum` total, inside their domains.
- The readback lists rows still at their seed. Those values are yours, not the person's answer: ask about them before you report them.

## After you ask

- End your turn. The person answers on the card, then presses Submit or types.
- Read the chart with `read_chart` and its `chartId` before you answer about the chart. The person may change the chart at any time, with or without Submit.
- Repeat the answer in a sentence, in the person's units, then act on the answer.
- When the person answers in words instead, take the words.
- To change the chart's rows, send the whole data to `update_chart` with the `rev` that `read_chart` gave. If the person changed the chart since, nothing is written: make your change on the rows the result gives.
- To change how the chart looks, call `ask_with_visual` with its `chartId` and a `specId` and patch. The person's rows stay.
- If the person can't see the card (far up the chat), call `ask_with_visual` with only its `chartId` to draw the card again. `display: "pip"` asks the host to float the card.

## Verify

1. One question, with `title` and `caption`.
2. The technique was chosen from two or three candidates, for the answer's scale.
3. Labels, units and domains are the person's.
4. Seeds are neutral or said to be yours, and meet the card's rules.

## Sources

- [principles.md](principles.md): what research on reading charts says about answering them.
- https://elicitjs.github.io/widgets.md lists every widget and its options.
