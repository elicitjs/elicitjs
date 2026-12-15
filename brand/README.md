# Brand: the open letter

One type system for the Data & Dialogue Lab and its projects: Elicit.js, DiaCode, and those
to come. It comes from the lab logo, which is set in Raleway and draws two letters open.

Open `sheet.html` in a browser to see every mark, letter and icon.

## The rule

1. Set the name in Raleway 400, in the brand blue, with no extra letter spacing.
2. Open one letter: draw it without its stem. The open letter keeps the original letter's
   width and spacing, so the name sets exactly as Raleway would set it.
3. Set the open letter in teal. Everything else stays blue, except a letter a name
   chooses to stress, like the C in DiaCode.

| Name | Open letter | Also in teal |
| --- | --- | --- |
| Data & Dialogue Lab | the D of Data, the u of Dialogue | the word Lab |
| Elicit.js | the E | |
| DiaCode | the D | the capital C |

## The letters

The open letters are drawn from Raleway 400's outlines (1000 units to the em; cap height 710,
x-height 519) in `build.py`.

- **D**: Raleway's D with its stem removed. The top and bottom bars run to where the stem's
  left edge was. Bars 62 units, as in Raleway.
- **u**: the open D turned 90° clockwise, so its bars point up and its bowl sits on the
  baseline. It is 710 units wide and 581 tall, so it is wider than a u and rises above
  x-height. Its spacing, 86 units before and 74 after, is measured from the lab logo.
- **E**: three bars at Raleway's stem weight, 69 units, from the baseline to cap height.
  The top and bottom bars run 473 units, the middle one 417.

A new project picks a letter that still reads with its stem gone: B, D, E, P and R work;
A, M and O don't. Draw it in `build.py` beside the others.

## Icons

An icon is the open letter from the wordmark, the same path, centred on a rounded square
of the brand blue (corner radius 22% of the side). Every letter uses one scale: cap height
is 56% of the side. Each project uses a different letter, so the icons stay distinct: E
for Elicit.js, D for DiaCode, u for the lab.

## Colour

| Token | Light | Dark |
| --- | --- | --- |
| Blue, the name | `#2b5d87` | `#a9c4dc` |
| Teal, the open letter | `#50aeb7` | `#62c0c8` |

These are the seeds in `apps/docs/styles/brand.css`. Use the `-dark` wordmarks on dark
backgrounds. The icons keep the light colours on every background.

## Typefaces

| Role | Typeface | Weights |
| --- | --- | --- |
| Names and headings | Raleway | 400 for names and the largest heading, 500 for section headings, 600 for small ones |
| Text and interface | Geist | 400 for text, 500 for labels and buttons |
| Code and numbers | Geist Mono | 400 |

Raleway's figures are old-style by default. Set `font-variant-numeric: lining-nums` on
headings. All three typefaces are free on Google Fonts under the SIL Open Font License.

## Files

`svg/` holds the outlined marks, which don't need the font:

- `<name>-wordmark.svg` and `<name>-wordmark-dark.svg`, for `elicitjs`, `diacode` and
  `data-dialogue-lab` (the stacked lab logo)
- `<name>-icon.svg`, the square icon, for each

## Rebuilding

```bash
pip install fonttools
python3 brand/build.py
```

The script rewrites `svg/`, `sheet.html` (from `sheet.tpl.html`), the docs favicon
`apps/docs/app/icon.svg`, and `apps/docs/components/site/brand-marks.ts`, the path data
the docs header draws. Its first run downloads Raleway into `brand/.cache/`, which git
ignores. Edit the letters in `build.py` and the sheet's text in `sheet.tpl.html`, never
the generated files.
