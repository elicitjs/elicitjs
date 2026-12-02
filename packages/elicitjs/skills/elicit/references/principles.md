# Principles from research on reading charts

Use this with [design.md](design.md) and [asking.md](asking.md). It draws on a review of how people read charts (Franconeri et al., 2021). A card runs the other way: the person encodes a belief with a gesture. What the review says about perception, attention and memory holds for answering too.

- **Match precision to the answer.** People judge position on a common scale most precisely, then length, then angle and area, then shade. A number they must set exactly goes on position, against an axis. For a rough feeling, a face, an area or a shade is enough, and a precise scale invites a falsely precise answer.
- **Align charts that share an axis.** When linked charts show the same field, give it the same domain and line the charts up along it, so a value sits in the same place in each and a comparison between them reads directly.
- **Make the editable parts stand out.** Attention goes to contrast. Give handles and editable marks contrast, and draw context such as locked rows or reference data muted.
- **Say what each encoding means.** Label marks directly where there is room. When labels would crowd the card, use a legend, above all to say what each colour means, and keep to one colour scale or very few. When it is not obvious what an angle, a length or a size stands for, show it with an axis, a legend or a label on the handle. Say each gesture in the caption: what is obvious to you is not obvious to them.
- **Familiar forms and conventions.** Up and darker mean more. A new form has to be learned before it can be answered, and a familiar metaphor (a thermometer, a gauge, a face) carries its meaning.
- **No distortions.** What misleads a reader also skews an answer. A size mapped to radius makes "twice" four times the area, so map size to area. Shade beside shade shifts how dark each looks. A rainbow splits an ordered scale into bands. For colour-blind people, pair red with blue, not green.
- **Chance as counts.** People reason about chance better as frequencies: "3 out of 10" on an icon array (`waffle`) with one denominator. Ask for a distribution by placing tokens into bins rather than by dragging the ends of an interval, which people without statistics training read as the range of the data.
- **Pictures that are the data.** Pictographs and glyphs whose parts are the answer (icons in a waffle, a face, a plant that grows) help memory and engagement, which help someone answer with care and finish. Decoration unrelated to the data distracts.
- **Design for low numeracy.** These choices help people with the least experience of charts the most.

## Sources

- Franconeri, Padilla, Shah, Zacks and Hullman (2021). The science of visual data communication: what works. *Psychological Science in the Public Interest* 22(3). https://doi.org/10.1177/15291006211051956
