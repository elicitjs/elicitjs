# Promo

Material for publicizing Elicit.js: videos, stills and post drafts. Each video has its own folder.
Rendered output goes in that folder's `out/`, which git ignores.

| Folder | What it is |
| --- | --- |
| `linkedin-grid/` | Portrait, 1080 × 1350 (4:5), 11.6 s. Six interfaces in a 2 × 3 grid: bars, a dial, a drawn line, a face, tokens, an uncertainty ellipse. `post.md` has the draft post text. |
| `linkedin-wide/` | Landscape, 1920 × 1080 (16:9), 19.1 s. Seven interfaces in a 4-column grid: bars, a scatter, a map, a Du Bois spiral, a flower glyph, a flowchart and a hierarchy of sets. In the flowchart the pointer links two steps, adds a step with the button under the chart, types its name and links it in. |
| `linkedin-styles/` | The wide video, 21.3 s, with the charts quietly cross-fading between styles as the pointer goes: the `economist` and `nyt` themes, then the `rough` and `sketch` looks, and back to `dd`. Each change prints a line in the stream. |
| `linkedin-keywords/` | The styles video, with each card's API keyword (`plot.barY`, `widgets.flowchart`, …) printed in the stream above its data. |
| `shared/` | What the videos share: `cards.js` (every interface), `stage.js` (the page, stream, pointer and plan), `stage.css`. |

In each video a pointer works every interface in turn. The dark panel logs
`chart.on('change')`: one line for each gesture, listing the rows that gesture changed.
Besides the card titles, the only text is the wordmark: the post carries the link. The
video ends by holding the finished answers.

## Recording

```bash
node promo/record.mjs linkedin-wide            # out/linkedin-wide.mp4 (30 fps, 2x supersampled, 1–2 min)
node promo/record.mjs linkedin-wide --quick    # a 15 fps draft in about 10 s
node promo/record.mjs linkedin-wide --still=120 --debug   # out/still-120.png, red dots where gestures start
node promo/record.mjs linkedin-wide --gif      # also out/linkedin-wide.gif
npx vite promo                                 # then open /linkedin-wide/ to drag things by hand
```

Run these from the repo root. They need ffmpeg on the PATH and Playwright's Chromium
(`npx playwright install chromium`), which the browser gate uses too.

## How it works

- A video's `main.js` picks cards from `shared/cards.js`, gives each a size, and calls
  `stage()` with the frame size, the order the pointer visits them, and any stream text (`COPY`)
  or times (`TIMING`) that differ from the defaults in `shared/stage.js`. Its `style.css`
  lays out the frame; its `index.html` states the size in `<meta name="promo:size">`.
- The data shows only in the dark stream, so the charts keep the room. The card titles
  and the stream are sized for a phone, where the frame shows at a third (portrait) or a
  fifth (landscape) of its size; a video's `style.css` sets them (`--verb`, `--hint`,
  `--stream`, `--stream-head`).
- A card in `shared/cards.js` holds its spec, what the stream prints for it (`log`), and
  the gesture the pointer makes: a list of steps (`move`, `drag`, `click`, `keys`), or a
  generator of them. Each step is planned when the pointer gets to it, from the chart's
  own `scene()` and scales at that moment, so a step can aim at a node an earlier step made.
- `styles` in `stage()` lists style changes: a named `theme`, `looks` and `renderer`, applied
  before the pointer visits a card or during the end hold. A change rebuilds every chart
  with the data it holds and cross-fades the old drawing into the new one (`TIMING.fade`). Shader looks need `renderer: 'canvas'`. The flowchart's gesture
  stays on SVG: on canvas, "Add a step" adds the step but does not open its name for typing.
- The pages import the library's source as `elicitjs`, served by Vite, so a library change
  shows up in the next recording.
- `record.mjs` starts Vite and Chromium with a fake clock. For each frame it asks the page
  for the pointer (`window.promo.frame()`), moves the real mouse, presses any keys, advances
  time by one frame and takes a screenshot. Three browsers each play the whole video and
  film a share of it (`--jobs=N`). ffmpeg joins the frames. The
  motion is smooth and every run gives the same video.
- The pages have no CSS transitions, because the fake clock does not drive them. Animate in
  the `frame()` loop in `shared/stage.js` instead.

## A new video

Copy `linkedin-wide/` to a new folder, change the size in `index.html` and `style.css`, and
pick cards in `main.js`. A new interface goes in `shared/cards.js`, where every video can use it.
