#!/usr/bin/env python3
"""Build the open-letter wordmarks and icons from Raleway's outlines.

Writes, from the repo root:
  brand/svg/*.svg                              wordmarks (light and dark) and icons
  brand/sheet.html                             the brand sheet, from brand/sheet.tpl.html
  apps/docs/components/site/brand-marks.ts     path data the docs header draws
  apps/docs/app/icon.svg                       the docs favicon

Needs Python 3 and fontTools (`pip install fonttools`). The first run downloads
Raleway's variable font from google/fonts into brand/.cache/ and fixes it at
weight 400. Pass a path to a Raleway TTF to use that instead.

Run: python3 brand/build.py
"""
import json
import os
import sys
import urllib.request

from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, '.cache')
RALEWAY_URL = 'https://github.com/google/fonts/raw/main/ofl/raleway/Raleway%5Bwght%5D.ttf'

# Colours: the seeds in apps/docs/styles/brand.css, and their night versions.
BLUE, TEAL = '#2b5d87', '#50aeb7'
BLUE_DARK, TEAL_DARK = '#a9c4dc', '#62c0c8'

# Raleway 400 metrics, in font units (1000 per em).
CAP, XH = 710, 519
STEM = 158.52 - 89.12          # vertical stem weight: the E's bars use it
LINE = 950                     # baseline to baseline in the stacked lab logo


def load_font():
    if len(sys.argv) > 1:
        return TTFont(sys.argv[1])
    fixed = os.path.join(CACHE, 'Raleway-400.ttf')
    if not os.path.exists(fixed):
        from fontTools.varLib.instancer import instantiateVariableFont
        os.makedirs(CACHE, exist_ok=True)
        vf = os.path.join(CACHE, 'Raleway-VF.ttf')
        if not os.path.exists(vf):
            print('Downloading Raleway from google/fonts')
            urllib.request.urlretrieve(RALEWAY_URL, vf)
        instantiateVariableFont(TTFont(vf), {'wght': 400}).save(fixed)
    return TTFont(fixed)


FONT = load_font()
GLYPHS = FONT.getGlyphSet()
CMAP = FONT.getBestCmap()
HMTX = FONT['hmtx']


def num(v):
    s = f'{v:.1f}'
    return s[:-2] if s.endswith('.0') else s


def path_pen():
    return SVGPathPen(None, ntos=num)


# ── The open letters ────────────────────────────────────────────────────────
# Each draws into a pen in font units, y up, and returns its advance width.

def draw_open_D(pen):
    """Raleway's D with the stem taken out, as in the lab logo."""
    pen.moveTo((89.12, 710)); pen.lineTo((330, 710))
    pen.qCurveTo((443, 710), (594, 615), (670, 454), (670, 356))
    pen.qCurveTo((670, 248), (587, 88), (434, 0), (330, 0))
    pen.lineTo((89.12, 0)); pen.lineTo((89.12, 62)); pen.lineTo((330, 62))
    pen.qCurveTo((418, 62), (538, 140), (600, 273), (600, 356))
    pen.qCurveTo((600, 441), (537, 573), (417, 648), (330, 648))
    pen.lineTo((89.12, 648)); pen.closePath()
    return 715


U_LSB, U_RSB = 86, 74          # spacing measured from the lab logo


def draw_open_u(pen):
    """The open D turned 90 degrees clockwise: bars up, bowl on the baseline."""
    draw_open_D(TransformPen(pen, Transform(0, -1, 1, 0, U_LSB, 669.88)))
    return U_LSB + 710 + U_RSB


def draw_open_E(pen):
    """Three bars at stem weight, from the baseline to cap height."""
    x0, long, short, mid = 89.12, 562, 506, 362.6
    for y, end in ((0, long), (mid - STEM / 2, short), (CAP - STEM, long)):
        pen.moveTo((x0, y)); pen.lineTo((end, y)); pen.lineTo((end, y + STEM))
        pen.lineTo((x0, y + STEM)); pen.closePath()
    return 609


OPEN = {'D': draw_open_D, 'u': draw_open_u, 'E': draw_open_E}
INK_BOX = {'D': (89.12, 0, 669.88, 710), 'u': (U_LSB, 0, U_LSB + 710, 581), 'E': (89.12, 0, 562, 710)}


# ── Kerning, from Raleway's GPOS pair adjustments ───────────────────────────

def kern_subtables():
    gpos = FONT['GPOS'].table
    indices = set()
    for rec in gpos.FeatureList.FeatureRecord:
        if rec.FeatureTag == 'kern':
            indices.update(rec.Feature.LookupListIndex)
    subs = []
    for i in sorted(indices):
        lookup = gpos.LookupList.Lookup[i]
        for st in lookup.SubTable:
            subs.append(st.ExtSubTable if lookup.LookupType == 9 else st)
    return subs


KERN = kern_subtables()


def kern(a, b):
    for st in KERN:
        if a not in st.Coverage.glyphs:
            continue
        if st.Format == 1:
            for pv in st.PairSet[st.Coverage.glyphs.index(a)].PairValueRecord:
                if pv.SecondGlyph == b:
                    return getattr(pv.Value1, 'XAdvance', 0) or 0
        else:
            c1 = st.ClassDef1.classDefs.get(a, 0)
            c2 = st.ClassDef2.classDefs.get(b, 0)
            v = st.Class1Record[c1].Class2Record[c2].Value1
            x = getattr(v, 'XAdvance', 0) if v else 0
            if x:
                return x
    return 0


# ── Setting a name ──────────────────────────────────────────────────────────

class Mark:
    """A wordmark: one path in the ink colour, one in the accent, in SVG units (y down)."""

    def __init__(self):
        self.ink, self.accent, self.bounds = path_pen(), path_pen(), BoundsPen(None)

    def line(self, text, baseline=0, opens=(), accent=()):
        x, prev = 0, None
        for i, ch in enumerate(text):
            g = CMAP[ord(ch)]
            if prev:
                x += kern(prev, g)
            to_svg = Transform(1, 0, 0, -1, x, baseline)
            target = self.accent if (i in opens or i in accent) else self.ink
            for pen in (target, self.bounds):
                tp = TransformPen(pen, to_svg)
                if i in opens:
                    adv = OPEN[ch](tp)
                else:
                    GLYPHS[g].draw(tp)
                    adv = HMTX[g][0]
            x += adv
            prev = g
        return self

    def all_accent(self, text, baseline):
        """Set a whole line in the accent colour (the lab's "Lab")."""
        return self.line(text, baseline, accent=range(len(text)))

    def svg(self, ink=BLUE, accent=TEAL, label='', standalone=True):
        x0, y0, x1, y1 = self.bounds.bounds
        vb = f'{num(x0)} {num(y0)} {num(x1 - x0)} {num(y1 - y0)}'
        ns = ' xmlns="http://www.w3.org/2000/svg"' if standalone else ''
        return (f'<svg{ns} viewBox="{vb}" role="img" aria-label="{label}">'
                f'<path fill="{ink}" d="{self.ink.getCommands()}"/>'
                f'<path fill="{accent}" d="{self.accent.getCommands()}"/></svg>')

    def data(self):
        x0, y0, x1, y1 = self.bounds.bounds
        return {'viewBox': f'{num(x0)} {num(y0)} {num(x1 - x0)} {num(y1 - y0)}',
                'ink': self.ink.getCommands(), 'accent': self.accent.getCommands()}


MARKS = {
    'elicitjs': ('Elicit.js', Mark().line('Elicit.js', opens={0})),
    'diacode': ('DiaCode', Mark().line('DiaCode', opens={0}, accent={3})),
    'data-dialogue-lab': ('Data &amp; Dialogue Lab',
                          Mark().line('Data &', 0, opens={0})
                                .line('Dialogue', LINE, opens={6})
                                .all_accent('Lab', 2 * LINE)),
}
ICON_LETTER = {'elicitjs': 'E', 'diacode': 'D', 'data-dialogue-lab': 'u'}


# ── Icons: the open letter on a rounded square, one scale for every letter ──

def icon_letter_path(ch):
    """The letter's path in a 1000-unit square, centred, cap height 56% of the side."""
    k = 0.56 * 1000 / CAP
    x0, y0, x1, y1 = INK_BOX[ch]
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    pen = path_pen()
    OPEN[ch](TransformPen(pen, Transform(k, 0, 0, -k, 500 - cx * k, 500 + cy * k)))
    return pen.getCommands()


def icon_svg(ch, size=None, bg=BLUE, fg=TEAL, label='', standalone=True):
    ns = ' xmlns="http://www.w3.org/2000/svg"' if standalone else ''
    sz = f' width="{size}" height="{size}"' if size else ''
    return (f'<svg{ns} viewBox="0 0 1000 1000"{sz} role="img" aria-label="{label}">'
            f'<rect width="1000" height="1000" rx="220" fill="{bg}"/>'
            f'<path fill="{fg}" d="{icon_letter_path(ch)}"/></svg>')


# ── Letter panels for the sheet: the open letter over the original, on guides ──

def letter_panel(ch, original):
    adv = OPEN[ch](BoundsPen(None))
    top, bottom = 800, -80
    flip = Transform(1, 0, 0, -1, 0, top)
    pen = path_pen(); OPEN[ch](TransformPen(pen, flip))
    under = ''
    if original:
        o = path_pen(); GLYPHS[CMAP[ord(original)]].draw(TransformPen(o, flip))
        under = f'<path class="orig" d="{o.getCommands()}"/>'
    guides = ''.join(f'<line x1="-40" x2="{adv + 40}" y1="{top - y}" y2="{top - y}" class="gd"/>'
                     for y in (0, XH, CAP))
    return (f'<svg viewBox="-40 0 {adv + 80} {top - bottom}" role="img" aria-label="Open {ch}">'
            f'{guides}{under}<path fill="var(--teal)" d="{pen.getCommands()}"/></svg>')


def write(rel, text):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        f.write(text if text.endswith('\n') else text + '\n')
    print('wrote', rel)


def main():
    files = {}
    for key, (label, mark) in MARKS.items():
        files[f'{key}-wordmark.svg'] = mark.svg(label=label)
        files[f'{key}-wordmark-dark.svg'] = mark.svg(BLUE_DARK, TEAL_DARK, label)
        files[f'{key}-icon.svg'] = icon_svg(ICON_LETTER[key], label=f'{label} icon')
    for name, text in files.items():
        write(f'brand/svg/{name}', text)

    write('apps/docs/app/icon.svg', files['elicitjs-icon.svg'])

    marks = {'wordmark': MARKS['elicitjs'][1].data(), 'iconLetter': icon_letter_path('E')}
    write('apps/docs/components/site/brand-marks.ts',
          '// Generated by brand/build.py from Raleway\'s outlines. Do not edit; run\n'
          '// `python3 brand/build.py` after changing the letters there.\n\n'
          '/** The Elicit.js wordmark: `ink` in the brand blue, `accent` (the open E) in teal. */\n'
          f'export const elicitWordmark = {json.dumps(marks["wordmark"], indent=2)} as const;\n\n'
          '/** The open E of the icon, in a 1000-unit square. */\n'
          f'export const elicitIconLetter = {json.dumps(marks["iconLetter"])};\n')

    def css(mark, label, cls='wm'):
        return mark.svg('var(--ink)', 'var(--teal)', label, standalone=False).replace('<svg', f'<svg class="{cls}"', 1)

    icons = ''
    for key, (label, _) in MARKS.items():
        sizes = ''.join(
            f'<div class="ic">{icon_svg(ICON_LETTER[key], s, label=f"{label} icon", standalone=False)}<span>{s}</span></div>'
            for s in (96, 48, 32, 16))
        icons += f'<div class="icset"><h3>{label}</h3><div class="ics">{sizes}</div></div>'

    with open(os.path.join(HERE, 'sheet.tpl.html')) as f:
        sheet = f.read()
    parts = {
        'ELICIT': css(MARKS['elicitjs'][1], 'Elicit.js'),
        'DIACODE': css(MARKS['diacode'][1], 'DiaCode'),
        'LAB': css(MARKS['data-dialogue-lab'][1], 'Data &amp; Dialogue Lab', 'wm lab'),
        'LD': letter_panel('D', 'D'), 'LE': letter_panel('E', 'E'), 'LU': letter_panel('u', ''),
        'ICONS': icons,
        'FILES': json.dumps({n: t for n, t in files.items() if not n.endswith('-dark.svg')}),
    }
    for k, v in parts.items():
        sheet = sheet.replace('{{' + k + '}}', v)
    write('brand/sheet.html', sheet)


if __name__ == '__main__':
    main()
