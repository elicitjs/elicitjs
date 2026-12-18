# Design system

How the docs site is styled, and where to change it. (For how to *write* the
docs, see `STYLE.md`.)

Stack: Tailwind CSS v4, shadcn/ui (Radix, `components/ui`), `next-themes` for
light/dark, Lucide icons. Fonts: Geist (UI), Geist Mono (code), Raleway
(headings, the lab logo's typeface). The header's wordmark and the favicon come from
`brand/build.py`; `brand/README.md` has the rules.

## Three tiers

| Tier | File | What lives there |
| --- | --- | --- |
| 1. Palette | `styles/brand.css` | Seeds (`--brand-teal`, `--brand-blue`, `--brand-ink`) and the scales mixed from them: `--teal-50…950`, `--blue-50…950`, `--neutral-0…950`. |
| 2. Roles | `app/globals.css` | Semantic tokens for light (`:root`) and dark (`.dark`): shadcn's roles (`--background`, `--primary`, `--muted-foreground`, `--border`, `--ring`, `--sidebar-*`, `--chart-1…5`) and the docs' own (`--brand`, `--link`, `--surface-subtle`, `--code`, `--success`, `--syntax-*`, …). `@theme inline` exposes them as utilities (`bg-card`, `text-faint-foreground`, `border-border-strong`). |
| 3. Components | `components/ui/*`, `components/site/*`, `components/landing/*`, `styles/site.css`, `styles/docs.css`, `styles/landing.css`, `styles/playground.css` | shadcn primitives; the site shell (navbar, sidebar, mobile sheet, brand, theme toggle); the landing page; and the component classes MDX pages emit (`.lead`, `.intro`, `code.inline`, `.card`, `.api-*`). |

Each tier reads only from the tier above. A component never names a hex value
or a scale step; it names a role.

## Changing colours

- **The whole palette:** edit the two seeds at the top of `styles/brand.css`.
  Every scale, role, light and dark, follows.
- **What a role maps to** (e.g. make links teal): edit that token in
  `app/globals.css`, in `:root` and `.dark`.
- **Chart colours in dark mode:** `lib/chartTheme.ts` (see below). The library
  paints to canvas as well as SVG, so these are hex, not CSS variables. Keep
  them in step with the seeds.

## Light and dark

`next-themes` puts `.dark` on `<html>`. System follows the operating system by default.
The navbar toggle saves a choice of Light, Dark or System.

Code follows the mode too. Every code view (the live editor, read-only and
folded code, the getData() readout, prose fences, API signatures) colours
itself from `--code*` and `--syntax-*` in `app/globals.css`: a light panel in
light mode, a dark one in dark. `lib/codeTheme.ts` is the Prism theme, written
in those variables, so a mode switch needs no re-render.

Charts follow the mode. `ExampleLive` calls `setTheme()` before every eval:
`'dd'` in light mode and `DD_DARK` (which `extends: 'dd'`) in dark. Toggling
the mode re-runs each example. An example's own `theme` still layers on top,
and so do colours an example hardcodes.

## Layout and breakpoints

- **The site shell** (`components/site/site-shell.tsx`, in the root layout): a
  sticky navbar on every route (Home, Docs, MCP, Playground, GitHub, the theme
  toggle). Its height is `--site-header` in `styles/site.css`; the page's
  `scroll-padding-top` keeps anchor jumps and scrolled-to elements clear of it.
  The library's browser gate drags charts at viewport coordinates, so a chart
  under the navbar can't be grabbed until it is scrolled down.
- **≥ 1024px (`lg`):** the docs sidebar is a grid column beside the page, 0
  wide on the landing page and the playground and 16.5rem on every docs route.
  Moving between the two eases the column open or shut while the nav slides in,
  so the docs never appear in one frame. The shell stays mounted, so moving
  between two docs pages changes nothing.
- **< 1024px:** the navbar's menu button opens the site sections and the page
  list in a `Sheet`.
- **The page list** (`lib/nav.ts`, drawn by `components/site/docs-nav.tsx`):
  groups are always open. A group with `chips: true` (Marks, Data, Walkthroughs,
  Editing, UI layer, Appearance) draws its pages as icon chips: add a `chip` short label for a long
  title (the page keeps its full title), and a glyph in
  `components/site/nav-icons.tsx`, keyed by slug for a mark (`bar`) and by full
  route for any other page (`/editing/handles`).
- **"On this page"** (`PageToc`, in `components/DocShell.tsx`): a rail beside
  the page from 1280px, sticky under the navbar, marking the section in view.
  Narrower, it is hidden. The page column is at most 64rem, and the examples
  fit it because their code is printed 56 characters wide
  (`scripts/format-examples.mjs`).
- **The landing page** (`/`, `components/landing/`): the tagline on the left
  and a live showcase on the right (`styles/landing.css`). The tagline's two
  words are reels; the second one picks the large interface, and picking an
  interface turns it. Each interface's answer changes something in the hero
  only, so nothing below the fold moves while you use one. Under the hero, the
  story (`Story.tsx`, steps in `story-steps.tsx`) scrolls chapters on the left
  beside a pinned stage: a rail of the chapters, the code each step needs and
  the live interface it builds. Below `lg` the interface pins to the top and
  each step shows its own code.
- **> 940px:** an example is a two-column workspace: the code panel (toolbar
  + code) on the left, the chart column (Try hint, chart, getData()) on the
  right. Both share a top and a bottom edge; the code scrolls inside.
- **≤ 940px:** examples stack toolbar, code, then the chart column.
- **≤ 720px:** API option tables collapse to one row per option.
- **Overflow:** the page never scrolls sideways. A fixed-width chart scrolls
  inside its `.chart` box, and wide tables scroll inside `.api-table-wrap`.

## Adding UI

- Use a shadcn primitive first: `npx shadcn@latest add <name>`. Components land
  in `components/ui`. After adding, check that `cn` imports from
  `@/lib/utils`. The CLI once rewrote it to a bare `"cn"` npm package.
- Style with role utilities (`bg-muted`, `text-muted-foreground`,
  `border-border`), not palette steps or arbitrary hex.
- MDX content uses the classes in `styles/docs.css`. Add a class there rather
  than inline styles.

## Load-bearing DOM (don't break)

The browser gate (`packages/elicitjs/browser/*.spec.mjs`) selects on section ids and descendant
selectors: `#id .chart svg`, `.data-body`, `.live-error`, `.result`, `.grid`,
and the playground's `.sp-editor .cm-content`, `.sp-chart`, `.sp-stale`, `.sp-chip`,
`.sp-picker input` and `.sp-panel-tabs`. It also takes a section's
**first `<svg>`**, so no icon may sit before a chart inside a `<section>` or an
example card. On `/editing/history` it clicks the page's **first** buttons
named `Undo` and `Redo`, which must be the example's own. That is why an
example's toolbar (with its icon buttons and its code Undo / Redo) comes
**after** the chart in the DOM, and CSS grid places it above the code. Run
`npm run verify:browser` and `npm run check:warnings` in `packages/elicitjs` after
layout changes.
