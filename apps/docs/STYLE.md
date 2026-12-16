# Writing the docs

These rules apply to every piece of reader-facing prose: `page.mdx`, the prose fields of
`api.tsx` (`summary`, `desc`, `returns`), example `title` / `blurb` / `try`, and copy in `.tsx`
components and generators. The reader is building an elicitation chart with Elicit.js. Write for
the API they call, not for the engine behind it.

The model pages outside this repo are Observable Plot's
[Scales](https://observablehq.github.io/plot/features/scales) and
[Marks](https://observablehq.github.io/plot/features/marks), and d3's
[Linear scales](https://d3js.org/d3-scale/linear).

Two pages show the target: `app/scales/page.mdx` (with `app/scales/api.tsx`) and
`app/dataset/page.mdx`. Match their density, tone and sentence shapes.

## How to use this file

- **Writing or editing any docs prose:** apply rules 1–16 to every sentence you write or keep.
- **An agent rewriting a page:** follow [Procedure for agents](#procedure-for-agents) step by
  step, and stay inside [Hard limits](#hard-limits). Don't improvise a different process.
- **The rules are a gate, not a style preference.** A sentence that fails a rule's test is
  rewritten. A sentence that passes every test stays as it is; don't rewrite it to taste.

## The rules

Each rule has a test you can run on a sentence. Apply all of them to every sentence you write or
keep.

### 1. Name the subject; no pronoun points outside its sentence

Repeat the noun instead of writing "it", "this", "that", "they", "these" or "the former". A
pronoun may refer to a noun earlier in the same sentence. It may refer to the subject of the
previous sentence in the same paragraph only when nothing else could be meant. A pronoun never
crosses a paragraph, a list item, a heading or an example.

Test: for each pronoun, point to its noun. If the noun is in another paragraph, or a reader could
pick two nouns, replace the pronoun with the noun.

> Before: "A data type says what a field is. … A scale type says how a channel draws it."
>
> After: "A field's data type is declared on the schema. … The scale type sets how a channel
> draws the field."

### 2. Say what a thing does, with a verb

Describe behaviour: who does what, to what, and when. Use "X is Y" only once per term, to
introduce it, and prefer a defining verb even then ("A scale **converts** a value from a field's
domain into a visual value"). Replace "is read-only", "is invertible", "is a view over", "is
shorthand" with what happens.

Test: underline every main verb that is "is", "are", "has" or "gets". Keep at most one per
paragraph. Rewrite the rest with the verb that names the action: converts, places, draws,
writes, reads, assigns, takes, sets, rejects, repairs, returns, fires.

> Before: "An **encoding** is a channel and a field, such as `fill` and `kind`. Each colour
> encoding has its own scale."
>
> After: "Elicit.js builds one colour scale per **encoding**, the pairing of a channel with a
> field, such as `fill` with `kind`."

> Before: "`symlog` is linear near zero and logarithmic beyond."
>
> After: "`symlog` spaces values near zero evenly and compresses large values logarithmically,
> on both sides of zero."

### 3. Be exact

Name the option, the value, the condition and the result. Replace vague words ("works",
"handles", "supports", "things", "stuff", "data" when you mean a row or a field, "it updates")
with the specific action and object. State the condition under which a behaviour happens.

Test: could a reader write code from the sentence alone? If the sentence leaves out the option,
the condition or the result, add it.

> Before: "Positional scales also map a pixel back to a data value, which is how an edit writes
> data."
>
> After: "A positional scale also converts a pixel back into a data value, which lets an `edit`
> on the channel turn a drag into a new value in the row."

### 4. Use the field's words

Use the terms Plot, d3 and Vega-Lite use for the same idea (see **Vocabulary** below): a scale
*converts* a value; a domain holds the *input* values and a range the *output* values; a mark
*draws* rows; a channel *encodes* a field; a type is *declared*, a scale type *inferred*; an
option *defaults to* a value. When unsure how to say something, find how those docs say it, and
how `app/concepts/page.mdx` says it, then use one term for the idea on every page.

### 5. One fact per sentence, subject first

Break stacked em-dash, semicolon and parenthesis chains into sentences. Put the subject first.
Aim for 25 words or fewer.

Test: a sentence with two independent clauses, or with more than one em dash, splits.

### 6. Say what happens, not what doesn't

Describe the behaviour the reader gets. Don't rule out alternatives nobody expected, and don't
restate a fact as its negation. A limit the reader would hit is an API fact: keep it, phrased as
what does happen.

> Before: "Nothing below names a scale."
>
> After: "The schema's data types and the bar mark set both scales."

> Before: "A glyph puts `ports` on one shape, never on every part."
>
> After: "A glyph puts `ports` on its main shape: the box's circle, or its first shape part."

### 7. No figures of speech, scene-setting or asides

Cut metaphor and idiom ("falls out", "rides on", "the escape hatch", "its honest home", "under the
hood", "out of the box"), framing ("a natural fit for", "the Leaflet model"), and filler
("simply", "just", "note that", "of course", "you never write"). State the fact, then the API.

### 8. Give the reason only when it is real

Write a cause as "A, so B" or "B because A", in plain terms. Keep real constraints ("tiles are
pre-rendered in Web Mercator, so `geoTile` requires `projection: "mercator"`"). Cut narration
of the engine's internal steps ("the engine checks X, then calls Y"). State the resulting
behaviour instead.

### 9. Fixed sentence shapes for defaults, conditions and options

- Default: "`padding` defaults to `0.1`."
- Condition: "If the d3 scale's domain is unset, Elicit.js sets it to the schema's domain." or
  "When a channel has no `scale` option, …"
- Option: "`anchor` sets the side the legend is drawn on."
- Advice: "Use `symlog` in place of `log` for values at or below zero."
- Requirement: "`geoTile` requires `projection: "mercator"`."

### 10. Voice: "you" for instructions, "Elicit.js" for behaviour

Instructions are imperative or second person ("Drag the needle", "Set `scale` on the channel").
Behaviour has the library or the feature as its subject ("Elicit.js picks the scale type", "The
bar draws each category into a slot"). Never "we", "the engine" or "the user can".

### 11. Page shape

- **Lead**: what the page's feature does and its main option, in 1–3 sentences. One `<Lead>` per
  page.
- **Section title**: a noun phrase or an "-ing" phrase naming the topic ("Derived scales",
  "Choosing which table a mark draws"), not a sentence and not an arrow. Rule 16 applies.
- **First sentence of a section**: names the section's subject and what the subject does.
- **Order**: simple and common first, then overrides and edge cases.
- **Lists and tables**: use a list for an enumeration and a table for a rule with several cases.
  A list item starts with the identifier, then what it does.

### 12. Examples

- `title`: describes what the chart shows, with a verb where the parts need relating ("A bar
  mark and a point mark drawing the same rows"). No negations. Rule 16 applies.
- `blurb`: one or two full sentences, each with a subject and a verb, true to the code, naming
  the fields and options the example uses.
- `try`: a bold gesture verb, then what the reader sees happen ("**Drag** a bar. The linear scale
  turns the pixel into a new value of n."). Check the gesture and result against the code: the
  edit must be on the channel the sentence names.

### 13. Comments in example code

Comments in `_examples/*.example.txt` follow rules 1–8 and 16. Readers and coding agents both
copy these examples, so a comment states what the code beside it does, in the page's vocabulary.

- Comment only what the code does not show: why a value was chosen, which option makes the
  gesture, a unit ("radius in px", "in data units").
- One or two short, full sentences, with a subject and a verb. A label is not a comment:
  "// quantitative: linear scale" becomes "// `n` is quantitative, so y takes a linear scale."
  A colon that stands for a verb ("// Ports: dots on the node's edges") also becomes a verb.
- `npm run format:examples -w elicitjs-docs` rewraps comments to the 56-character code pane; run
  it after editing an example.
- Name options and fields in backticks. No capitals for emphasis, no arrows, no rhetorical
  questions, no em dashes.
- Don't restate what the page explains at length. Name the idea and its effect
  instead ("`datum` takes data units and converts them through the y scale").

> Before: "// The SCHEMA — what each field IS. Every scale is derived from this."
>
> After: "// The schema declares each field's data type and domain: `cat` is categorical, and `n`
> is quantitative from 0 to 60."

> Before: "// Where do the grade boundaries go? Two coincident thresholds are almost always a slip
> of the hand — they read as one, … a rule that changed meaning when the chart was resized
> wouldn't be an invariant."
>
> After: "// Two thresholds at one value look like one, and the top one catches every later
> grab. `spacing` keeps them at least `min` apart, in data units, so the gap holds at any chart
> size."

### 14. Keep every API fact, and check it

Option names, defaults, required props, gesture verbs and real constraints all stay: brevity
trims prose, not information. Check every claim you write against the source
(`packages/elicitjs/src/types.d.ts`, `src/core/`, the mark or edit file) before you write it.
If the old prose states something the source contradicts, fix the prose and report it. Never
name an internal-only function (e.g. `withKey`, `mintDatum`): if it is not exported, it is not
the reader's concern.

### 15. One voice across pages

- Write the library's name as **Elicit.js** in prose; `elicitjs` stays the package name in code.
- British spelling: colour, behaviour, licence, recolour.
- Same term for the same idea everywhere: "mint" for creating a datum; "re-derive" for
  recomputing from committed rows.
- Backtick every identifier, option and function name in prose, in `.mdx` and in `api.tsx`.
- Bold once, on the term a sentence introduces (**scale**, **encoding**). Never bold a clause.

### 16. Write out compressed phrases

Two shorthand patterns hide how the words relate. Write the relation out with a verb.

- **Stacked noun phrases.** A noun followed by a clause with nothing joining them: "The table a
  mark draws", "the rows `where` selects", "the column the edit writes", "the axes it resizes on".
  In a title, use an "-ing" phrase or a verb: "Choosing which table a mark draws". In prose, add
  "that" or name the condition: "the rows for which `where` returns `true`", "the column that the
  edit writes". One short contact clause in a plain sentence may stay ("the value a new row starts
  with"); two in a row, or one in a title, never.
- **Count fragments and noun lists.** Counted nouns joined by a comma, or nouns listed with no
  verb: "Two marks, one dataset", "One tree, two drawings", "Lanes in a row, cards in a column",
  "symlog position, diverging colour", "Survey instruments, one call each", "One row per factor."
  Say how the parts relate: "A bar mark and a point mark drawing the same rows", "A tree drawn as
  boxes and as connectors", "Functions that each build a survey instrument", "The nodes table
  holds a row for each factor."

This applies to section titles, example titles, blurbs, list items, card text, table headers and
code comments. A blurb, a `try` and a comment are full sentences with a subject and a verb: "The
spec sets data, schema and one barY mark", not "A spec with data, schema and one barY mark."

Test: read the phrase to someone who has not seen the page. If they would ask "the table a mark
does what?", "two drawings of what?" or "one call each to what?", the phrase is missing its verb.

> Before: `title="Fold in two charts"`, `blurb="One nesting table drawn two ways:
> layout.hierarchy.contain() in the first chart, link() in the second."`
>
> After: `title="Folding a node in two charts at once"`, `blurb="The first chart draws the
> nesting table as boxes with layout.hierarchy.contain(). The second chart draws the same table as
> connectors with link()."`

> Before: "`shift`, `shiftTree` and `write` leave a locked row unchanged, and with `where`, every
> row `where` does not select."
>
> After: "`shift`, `shiftTree` and `write` leave a locked row unchanged. With `where`, the three
> functions also leave unchanged every row for which `where` returns `false`."

## Vocabulary

How Plot, d3 and Vega-Lite phrase the ideas these docs use. Use these verbs.

| Idea | Say | Avoid |
| --- | --- | --- |
| scale | "A scale converts a value from its domain to a value in its range." | "maps it", "is how" |
| domain | "the input values a scale accepts"; "the schema declares the domain" | "the data's extent" when it is declared |
| range | "the output values a scale produces: pixels, colours, radii" | "extent" for colour |
| invert | "converts a pixel back into a data value" | "inverts it", "goes backwards" |
| scale type | "Elicit.js infers the scale type from the data type and the mark" | "falls out", "is derived" alone |
| data type | "the schema declares each field's data type" | "says what a field is" |
| mark | "draws the rows of its table: one shape per row (bar, dot) or one path per series (line, area)"; "you layer marks" | "is a view over" without saying what it draws |
| channel | "encodes a field"; "x places each bar by category" | "binds" without an object |
| field | "`{ field }` names the column the channel encodes" | "the data" |
| constant | "`{ value }` encodes a constant visual value, without the scale" | "skips the scale" |
| datum | "`{ datum }` encodes a constant data value through the scale" | "goes through" |
| no scale | "With `scale: null`, Elicit.js encodes the field's value directly" | "passes through unscaled" |
| ordinal scale | "assigns each category a value from the range, in domain order" | "a lookup" |
| default | "`x` defaults to `y`"; a conditional default: "defaults to 0 when the domain contains 0, else to the midpoint" | "normally", "by default it is" |
| band / point | "A `band` scale divides the axis into one slot of equal width per category. A `point` scale places each category at one position." | "a bar needs an interval" alone |
| edit | "An edit converts a gesture into a new value through the channel's scale and writes the value to the row." | "the inverse of encoding" without the mechanism |
| constraint | "A constraint checks each proposed change to the dataset; it rejects the change or returns corrected rows." | "a pure rule" |
| legend | "draws a key for an encoding" | "generates" without what it shows |

## Patterns to scan for

After rewriting, search your files for these patterns. Each hit is a rule failure unless the
rule's own exception applies.

| Pattern | Example | Fix | Rule |
| --- | --- | --- | --- |
| "it", "this", "that", "they", "them", "its" pointing to an earlier sentence | "Drag it to set the depth." | Repeat the noun: "Drag the bar to set the depth." | 1 |
| "is", "are", "has" as the main verb, more than once a paragraph | "A chart with no edits is a view." | A verb that names the action: "A chart with no edits draws the dataset and redraws after every commit." | 2 |
| "works", "handles", "supports", "deals with" | "Two scale types handle these values" | Name the action and its object. | 3 |
| Two independent clauses joined by ";" or an em dash | "Runs the constraints; one undo step" | Two sentences. | 5 |
| "not", "never", "no" stating what a thing doesn't do, where no reader expected it | "Nothing below names a scale." | State what happens. | 6 |
| Idiom or filler: "simply", "just", "note that", "of course", "out of the box", "under the hood", "lands", "lights up" | "The same district lights up." | "The other chart outlines the same district." | 7 |
| "the engine", "we", "the user can" | "The engine resolves the table" | "Elicit.js resolves the table", or the behaviour the reader sees. | 10 |
| A title or blurb with a stacked noun phrase | "The table a mark draws" | "Choosing which table a mark draws" | 16 |
| Counted nouns joined by commas, or a noun list with no verb | "Three charts, two columns", "Same mark, two staged edits, a Next button." | Say how the parts relate, with a verb. | 16 |
| A comment that is a label | "// quantitative: linear scale", "// Ports: dots on the edges" | A sentence with a subject and a verb. | 13, 16 |
| A blurb or `try` that contradicts the code | the blurb says the bars are draggable, the code has no edit | Fix the text to match the code. | 12 |

## Procedure for agents

Follow these steps in order. Each step names what to read, what to change and what to check.

1. **Read the rules.** Read this whole file. Then read the calibration pages:
   `app/scales/page.mdx`, `app/scales/api.tsx` and `app/dataset/page.mdx`. Match them.
2. **Read your page.** Read the route's `page.mdx`, `api.tsx`, every file in `_examples/` and any
   other `.tsx` in the route folder. Read the whole page before changing anything.
3. **Check the facts.** List the page's API facts: options, defaults, gestures, warnings, return
   values. Check each one in `packages/elicitjs/src` (`types.d.ts`, `core/`, the mark or edit
   file). When the prose and the source disagree, write what the source does and report the
   change. When you can't settle a fact from the source, keep the old claim and report it.
4. **Rewrite, in this order:** the `<Lead>`, each section's prose, each example's `title`,
   `blurb` and `try`, the prose fields of `api.tsx`, then the comments in `_examples/`. Go
   sentence by sentence. Run each sentence through the tests of rules 1–16. Rewrite a sentence
   that fails. Keep a sentence that passes.
5. **Keep the page's shape.** Keep every section, in its order, with its `id`. Keep every example
   and every API entry. You may rename a section title or an example title (rules 11, 12, 16).
   You may reorder sentences inside a section, split a paragraph into a list, or merge two
   sentences that repeat one fact.
6. **Track renamed titles.** For each section or example title you rename, search the repo for
   the old title: `grep -rnF "Old title" apps packages --include=*.mdx --include=*.tsx
   --include=*.ts --include=*.mjs`. Ignore `docs-index.json` and
   `docs-examples.generated.json`. Report every hit outside your own files: link text on another
   page, or a test in `packages/elicitjs/browser/`.
7. **Scan.** Search your files for every row of [Patterns to scan for](#patterns-to-scan-for)
   and fix each hit.
8. **Check.** From the repo root:
   - `node apps/docs/scripts/check-mdx.mjs <route> …` compiles your pages and `api.tsx` files.
     Fix every failure before you finish. In an MDX attribute, never write `\"`: use single
     quotes around the attribute, or `{'…'}`.
   - `node apps/docs/scripts/format-examples.mjs --check` lists unformatted examples. A comment
     you lengthened may appear there; the formatter rewraps it, so that hit is expected.
   - `npm run check:warnings -- --only=/<route>,… --base=http://localhost:<port>` when a docs
     dev server for this checkout is running. Never start a second `next dev` in `apps/docs`.
     If a route returns 500 because of a file outside your pages, wait a minute and run the
     check once more, then report it.
9. **Report**, in this shape, one block per page:
   - **Facts corrected:** each wrong claim, what the source does, and the file and line in
     `src` that shows it.
   - **Facts left unsettled:** each claim you kept but couldn't confirm.
   - **Titles renamed:** old → new, and each hit outside your files from step 6.
   - **API facts dropped:** there should be none. Name any you removed and why.
   - **Checks:** the result of each command in step 8.

## Hard limits

These hold for every agent, every time.

- **Prose only.** Change prose, titles, blurbs, `try` text, `api.tsx` prose fields and code
  comments. Never change code, data, option values, imports, file names or `<Section id>`
  values, and never add or remove a section, an example or an API entry.
- **Your files only.** Edit only the files of the routes you were given. Report a needed change
  in any other file; don't make it.
- **No invented facts.** Every claim you write is in the old prose or in the source. Never
  guess a default, a gesture or a behaviour.
- **No dropped facts.** Brevity removes words, not options, defaults, limits or warnings.
- **Shared commands belong to the coordinator** when several agents work at once: never run
  `npm run format:examples`, `npm run build:mcp`, `gen-playground-examples.mjs`, any `gen:*`
  script or any `git` command that writes (`commit`, `stash`, `checkout`, `reset`, `restore`).
  An agent working alone runs `npm run format:examples -w elicitjs-docs`, then
  `npm run build:mcp`, then `npm run test:mcp`, and after renaming an example title,
  `node apps/docs/scripts/gen-playground-examples.mjs`.

## What stays untouched

- `<Section id="...">` values: the browser gate (`packages/elicitjs/browser/`) roots assertions on
  them.
- `_examples/*.example.txt`: the code and data stay. Rewrite the comments by rule 13.
- The code fields of `api.tsx`: `name`, `type`, `default`, `signatures`, `json`. Rewrite its prose
  fields.
- `lib/nav.ts` titles, unless asked.
- `authoring` and `renderers` target SDK authors extending Elicit.js. Architecture vocabulary
  there is correct. Tighten sentences; keep the depth.
