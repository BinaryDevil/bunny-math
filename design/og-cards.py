"""
The link-preview picture in each language: public/og-zh-cn.png, og-fr.png and so on.

public/og.png (English, a screenshot of og-card.html) is the starting point: this keeps its bunny
and sums and redraws the words on the left in the language, the same size and colours as the card.
English stays a screenshot; only the other languages come from here.

Run it from the repo root after changing og.png or a line below:

    npm install --no-save --prefix /tmp/ogfonts @fontsource/noto-sans-sc @fontsource/noto-sans-tc @fontsource/noto-sans-kr @fontsource/jua
    python3 design/og-cards.py /tmp/ogfonts/node_modules

It needs Python with Pillow. The game's own fonts (Mochiy Pop One, Baloo 2) come from node_modules.
"""
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

EXTRA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ogfonts/node_modules'
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MODULES = os.path.join(ROOT, 'node_modules')

BG, GRID, INK, INK_SOFT, BERRY = '#FFF7FA', '#F8DDE9', '#4B2A5C', '#8C6E9B', '#FF5C9A'

# Font families, as fontsource CSS files: each has many small files, one per range of characters.
MOCHIY = (MODULES, 'mochiy-pop-one', '400')
BALOO = (MODULES, 'baloo-2', '700')
JUA = (EXTRA, 'jua', '400')
SC = (EXTRA, 'noto-sans-sc', '700')
TC = (EXTRA, 'noto-sans-tc', '700')
KR = (EXTRA, 'noto-sans-kr', '700')

# The two words of the name (as on the home screen: app.nameA and app.nameB), and the line under it.
CARDS = {
    'zh-CN': (('小兔', '数学'), MOCHIY, ('小学数学练习，', '每一步都有讲解'), SC),
    'zh-TW': (('小兔', '數學'), MOCHIY, ('小學數學練習，', '每一步都有講解'), TC),
    'ja': (('うさぎ', 'さんすう'), MOCHIY, ('小学生の算数練習、', 'とき方も一歩ずつ'), MOCHIY),
    'ko': (('토끼', '수학'), JUA, ('초등 수학 연습,', '풀이를 한 단계씩'), KR),
    'fr': (('Bunny', 'Math'), MOCHIY, ('Du calcul pour les enfants,', 'avec de l’aide pas à pas'), BALOO),
    'es': (('Bunny', 'Math'), MOCHIY, ('Matemáticas para niños,', 'con ayuda paso a paso'), BALOO),
    'de': (('Bunny', 'Math'), MOCHIY, ('Mathe üben für Kinder,', 'mit Hilfe Schritt für Schritt'), BALOO),
    'pt': (('Bunny', 'Math'), MOCHIY, ('Matemática para crianças,', 'com ajuda passo a passo'), BALOO),
}

LEFT, TEXT_WIDTH, CLEAR_TO = 76, 400, 490  # the bunny starts at x = 506
NAME_SIZE, LINE_SIZE = 92, 34


def ranges(family):
    """[(first, last, file)] for a fontsource family, from its CSS."""
    base, name, weight = family
    folder = os.path.join(base, '@fontsource', name)
    css = open(os.path.join(folder, f'{weight}.css'), encoding='utf-8').read()
    out = []
    for block in re.findall(r'@font-face\s*{([^}]*)}', css):
        src = re.search(r'url\(([^)]*?\.woff)\)', block)
        rng = re.search(r'unicode-range:\s*([^;]+);', block)
        if not src or not rng:
            continue
        path = os.path.join(folder, os.path.normpath(src.group(1)))
        for part in rng.group(1).split(','):
            part = part.strip().replace('U+', '')
            a, _, b = part.partition('-')
            out.append((int(a, 16), int(b or a, 16), path))
    return out


_ranges, _fonts = {}, {}


def font_for(family, ch, size):
    if family not in _ranges:
        _ranges[family] = ranges(family)
    for a, b, path in _ranges[family]:
        if a <= ord(ch) <= b:
            key = (path, size)
            if key not in _fonts:
                _fonts[key] = ImageFont.truetype(path, size)
            return _fonts[key]
    if ch == ' ':
        return font_for(family, 'a', size) if family != KR else font_for(family, '가', size)
    raise SystemExit(f'{family[1]} has no {ch!r}')


def runs(family, text, size):
    """The text split into pieces that each use one font file."""
    out = []
    for ch in text:
        f = font_for(family, ch, size)
        if out and out[-1][0] is f:
            out[-1][1] += ch
        else:
            out.append([f, ch])
    return out


def width(family, text, size):
    return sum(f.getlength(t) for f, t in runs(family, text, size))


def draw_text(draw, xy, family, text, size, fill):
    x, y = xy
    for f, t in runs(family, text, size):
        draw.text((x, y), t, font=f, fill=fill, anchor='ls')
        x += f.getlength(t)


def word(family, text, size, fill, angle):
    """One word of the name on its own layer, turned a little, like the card."""
    w = int(width(family, text, size)) + 40
    layer = Image.new('RGBA', (w, size * 2), (0, 0, 0, 0))
    draw_text(ImageDraw.Draw(layer), (20, int(size * 1.3)), family, text, size, fill)
    return layer.rotate(angle, resample=Image.BICUBIC, expand=True)


def card(lang):
    (name_a, name_b), name_font, lines, line_font = CARDS[lang]
    im = Image.open(os.path.join(ROOT, 'public', 'og.png')).convert('RGB')
    draw = ImageDraw.Draw(im)
    # Clear the English words: the squared paper, as in og-card.html (2px lines every 42px).
    draw.rectangle((0, 0, CLEAR_TO - 1, 629), fill=BG)
    for x in range(0, CLEAR_TO, 42):
        draw.rectangle((x, 0, x + 1, 629), fill=GRID)
    for y in range(0, 630, 42):
        draw.rectangle((0, y, CLEAR_TO - 1, y + 1), fill=GRID)

    size = LINE_SIZE
    while max(width(line_font, l, size) for l in lines) > TEXT_WIDTH:
        size -= 1
    name = NAME_SIZE
    while max(width(name_font, w, name) for w in (name_a, name_b)) > TEXT_WIDTH - 20:
        name -= 2

    line_h = round(size * 1.2)
    total = name * 2 + 18 + line_h * len(lines)
    top = (630 - total) // 2
    for i, (text, fill, angle) in enumerate(((name_a, BERRY, 4), (name_b, INK, -3))):
        layer = word(name_font, text, name, fill, angle)
        # Each word is centred where it sits in a line of height `name`, so the turn doesn't move it.
        cx = LEFT + width(name_font, text, name) / 2
        cy = top + name * i + name / 2
        im.paste(layer, (round(cx - layer.width / 2), round(cy - layer.height / 2 + name * 0.15)), layer)
    y = top + name * 2 + 18
    for text in lines:
        draw_text(draw, (LEFT, y + round(line_h * 0.8)), line_font, text, size, INK_SOFT)
        y += line_h
    out = os.path.join(ROOT, 'public', f'og-{lang.lower()}.png')
    im.save(out, optimize=True)
    print(out)


for lang in CARDS:
    card(lang)
