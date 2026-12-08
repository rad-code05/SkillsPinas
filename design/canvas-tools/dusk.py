"""Map an old-theme (cream/black, Raleway/Newsreader) .dc.html artboard to the Dusk theme.

usage: python dusk.py <in.dc.html> <out.dc.html>

Look only: text, structure, holes and logic stay the same. Colours that change meaning with
their background (#7e7e7e, #535353, #333) are mapped by tracking dark backgrounds through the
element tree. Static black pill buttons become coral primary buttons. Static <h1> text gets
the Dusk coral full stop. Strings inside the logic script get the light-context mapping.
Prints any old token it could not map; a clean run prints only "ok".
"""
import re
import sys

NIGHT, INK, MUTED, MIST = '#0B2B36', '#0E1A1F', '#4F5D63', '#CFE6EA'
CORAL, CORAL_DARK = '#FF7A59', '#C4492B'

OLD_FONTS = '<link href="https://fonts.googleapis.com/css2?family=Raleway:wght@400;500;600;700&amp;family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&amp;family=Instrument+Serif:ital@1&amp;display=swap" rel="stylesheet">'
NEW_FONTS = '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">'

# Fixed mappings (same on any background).
FIXED = {
    '#f4f0ea': '#F6F8F7', '#ece6db': '#E9EEEF', '#dcd4c7': '#D7E0E2', '#cfc7ba': '#C9D5D8',
    '#cf2e2e': '#B3261E', '#f9e4b4': '#FFF1D6', '#8a8378': '#6B7C82', '#1a1a1a': '#0F3843',
}
DARK_BG = re.compile(r'background(?:-color)?:\s*(#000\b|#000000\b|#1a1a1a\b|#333\b)', re.I)
VOID = {'input', 'img', 'br', 'meta', 'link', 'hr', 'source', 'col', 'area', 'wbr'}


def fonts(s):
    s = s.replace("font-family: 'Instrument Serif', serif; font-style: italic; font-weight: 400", 'font-family: Poppins, sans-serif; font-weight: inherit')
    s = s.replace("font-family: 'Instrument Serif', serif; font-style: italic", 'font-family: Poppins, sans-serif')
    s = s.replace("font-family: 'Instrument Serif', serif", 'font-family: Poppins, sans-serif')
    s = s.replace("'Instrument Serif', serif", 'Poppins, sans-serif')
    s = re.sub(r'font-family: Newsreader, serif', 'font-family: Poppins, sans-serif', s)
    s = re.sub(r'Newsreader, serif', 'Poppins, sans-serif', s)
    # Raleway in a font shorthand with a weight is a control label (button, chip, tab): Poppins.
    s = re.sub(r"font: (\{\{[^}]+\}\}|[4-7]00) (\d+px) Raleway, sans-serif", r'font: \1 \2 Poppins, sans-serif', s)
    s = re.sub(r'Raleway, system-ui, sans-serif', 'Inter, system-ui, sans-serif', s)
    s = re.sub(r'Raleway, sans-serif', 'Inter, sans-serif', s)
    return s


def heading_weight(style):
    """Newsreader 500 display text reads light; Poppins headings use 600 with tight tracking."""
    if 'Poppins' not in style:
        return style
    m = re.search(r'font-size: (\d+)px', style)
    big = m and int(m.group(1)) >= 22
    if big:
        style = style.replace('font-weight: 500', 'font-weight: 600')
        if 'letter-spacing' not in style:
            style += '; letter-spacing: -0.02em'
    return style


def colours(style, dark):
    """Map colours inside one style attribute. dark = rendered on a dark background."""
    def prop(m):
        name, val = m.group(1), m.group(2)
        low = val.lower()
        is_border = name.startswith('border') or name.startswith('outline')
        if low in ('#000', '#000000'):
            if name == 'color':
                return f'{name}: {INK}'
            return f'{name}: {NIGHT}'
        if low == '#7e7e7e' or low == '#535353':
            return f'{name}: {MIST if dark else MUTED}'
        if low == '#333':
            if is_border:
                return f'{name}: {"rgba(255,255,255,.18)" if dark else "#C9D5D8"}'
            if name == 'color':
                return f'{name}: {MIST if dark else "#24343A"}'
            return f'{name}: #1E4A57'
        return m.group(0)

    # property: value where value is a single colour (also inside shorthands like "border: 1px solid #333")
    style = re.sub(r'(color|background|background-color|fill|stroke)\s*:\s*(#[0-9a-fA-F]{3,6})\b', prop, style)

    def border(m):
        pre, val = m.group(1), m.group(2)
        low = val.lower()
        if low in ('#000', '#000000'):
            return pre + NIGHT
        if low == '#333':
            return pre + ('rgba(255,255,255,.18)' if dark else '#C9D5D8')
        if low in ('#7e7e7e', '#535353'):
            return pre + (MIST if dark else MUTED)
        return m.group(0)
    style = re.sub(r'((?:border(?:-top|-bottom|-left|-right)?|outline|box-shadow)\s*:[^;]*?)(#[0-9a-fA-F]{3,6})\b', border, style)
    for k, v in FIXED.items():
        style = re.sub(re.escape(k) + r'\b', v, style, flags=re.I)
    return style


def attr_colours(tag, dark):
    """SVG presentation attributes: stroke="#000" etc."""
    def a(m):
        name, val = m.group(1), m.group(2).lower()
        if val in ('#000', '#000000'):
            return f'{name}="{NIGHT if not dark else "#fff"}"' if name != 'fill' or not dark else f'{name}="{NIGHT}"'
        if val in ('#535353', '#7e7e7e'):
            return f'{name}="{MIST if dark else MUTED}"'
        if val == '#333':
            return f'{name}="{"rgba(255,255,255,.18)" if dark else "#C9D5D8"}"'
        if val in FIXED:
            return f'{name}="{FIXED[val]}"'
        return m.group(0)
    return re.sub(r'\b(fill|stroke|color|stop-color)="(#[0-9a-fA-F]{3,6})"', a, tag)


def coral_cta(tagname, style):
    """A static black pill link/button with white text is a primary action: coral, night text."""
    if tagname not in ('a', 'button'):
        return style
    if 'border-radius: 999px' in style and re.search(r'background: #000\b', style) and re.search(r'color: #fff\b', style):
        style = re.sub(r'background: #000\b', 'background: ' + CORAL, style)
        style = re.sub(r'color: #fff\b', 'color: ' + NIGHT, style)
    return style


def transform_markup(markup):
    out, stack = [], []  # stack of (tagname, dark)
    for tok in re.split(r'(<[^>]+>)', markup):
        if not tok.startswith('<') or tok.startswith('<!'):
            out.append(tok)
            continue
        if tok.startswith('</'):
            name = re.match(r'</\s*([\w-]+)', tok).group(1).lower()
            while stack:
                n, _ = stack.pop()
                if n == name:
                    break
            out.append(tok)
            continue
        name = re.match(r'<\s*([\w-]+)', tok).group(1).lower()
        parent_dark = stack[-1][1] if stack else False
        m = re.search(r'style="([^"]*)"', tok)
        dark = parent_dark
        if m:
            st = m.group(1)
            bgm = DARK_BG.search(st)
            light_bg = re.search(r'background(?:-color)?:\s*(#fff\b|#ffffff\b|#f4f0ea\b|#ece6db\b|#f9e4b4\b)', st, re.I)
            if bgm:
                dark = True
            elif light_bg:
                dark = False
            st = coral_cta(name, st)
            if re.search(r'background: ' + CORAL, st):
                dark = False
            st = fonts(st)
            st = colours(st, dark)
            st = heading_weight(st)
            if name == 'p':  # muted small bold kicker -> Dusk small-caps label
                st = re.sub(r'font-size: 1[23]px; font-weight: 700; color: (#4F5D63|#CFE6EA)', r'font: 500 11px Poppins, sans-serif; letter-spacing: .24em; text-transform: uppercase; color: ', st)
            tok = tok[:m.start(1)] + st + tok[m.end(1):]
        tok = attr_colours(tok, dark)
        tok = fonts(tok)
        out.append(tok)
        if name not in VOID and not tok.endswith('/>'):
            stack.append((name, dark))
    return ''.join(out)


def coral_h1(markup):
    def f(m):
        open_, text = m.group(1), m.group(2)
        if '{{' in text or text.rstrip().endswith('>'):
            return m.group(0)
        t = text.rstrip()
        if t.endswith('.'):
            return f'{open_}{t[:-1]}<span style="color: {CORAL}">.</span></h1>'
        if t[-1:].isalnum():
            return f'{open_}{t}<span style="color: {CORAL}">.</span></h1>'
        return m.group(0)
    return re.sub(r'(<h1\b[^>]*>)(.*?)</h1>', f, markup, flags=re.S)


def transform_script(sc):
    def s(m):
        v = m.group(1).lower()
        rep = {'#000': NIGHT, '#000000': NIGHT, '#535353': MUTED, '#7e7e7e': MUTED, '#333': '#C9D5D8'}
        rep.update({k: v2 for k, v2 in FIXED.items()})
        return "'" + rep.get(v, m.group(1)) + "'"
    sc = re.sub(r"'(#[0-9a-fA-F]{3,6})'", s, sc)
    sc = re.sub(r"(\d px|\dpx) Raleway, sans-serif", r'\1 Poppins, sans-serif', sc)
    sc = fonts(sc)
    for k, v in FIXED.items():
        sc = re.sub(re.escape(k) + r'\b', v, sc, flags=re.I)
    sc = re.sub(r"(inset [^']*?)#000\b", r'\1' + CORAL, sc)  # selected-row accent bar
    sc = re.sub(r'(solid |dashed )#000\b', r'\1' + NIGHT, sc)
    sc = re.sub(r'(solid |dashed )#(535353|7e7e7e)\b', r'\1' + MUTED, sc)
    sc = re.sub(r'(solid |dashed )#333\b', r'\1#C9D5D8', sc)
    return sc


ICON = open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'icon36.svg'), encoding='utf-8').read()
WORD = 'skillspinas<span style="color: #FF7A59">.</span>'


def wordmark(markup):
    """Old 'Skills<i>Pinas</i>' wordmark -> Dusk lockup (icon + lowercase wordmark) in headers, wordmark elsewhere."""
    def logo(m):
        attrs, style = m.group(1), m.group(2)
        style = re.sub(r'letter-spacing: [^;]+', 'letter-spacing: -0.01em', style)
        return f'<a {attrs}style="display: inline-flex; align-items: center; gap: 10px; min-height: 44px; {style}">{ICON}<span>{WORD}</span></a>'
    markup = re.sub(r'<a ([^>]*?)style="([^"]*font-size: 2[0-9]px[^"]*)">Skills<span[^>]*>Pinas</span></a>', logo, markup)
    return re.sub(r'Skills<span[^>]*>Pinas</span>', WORD, markup)


def main(src, dst):
    h = open(src, encoding='utf-8').read()
    h = h.replace(OLD_FONTS, NEW_FONTS)
    h = re.sub(r'a\{color:#000\}a:hover\{color:#535353\}', 'a{color:#0B2B36}a:hover{color:#C4492B}', h)
    h = re.sub(r'body\{margin:0;background:#F4F0EA\}', 'body{margin:0;background:#F6F8F7}', h, flags=re.I)
    if 'focus-visible' not in h:
        h = h.replace('body{margin:0', 'input:focus-visible,button:focus-visible,a:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid #FF7A59;outline-offset:2px}\nbody{margin:0', 1)
    def helmet_css(mm):
        css = mm.group(0)
        css = re.sub(r'#000\b', NIGHT, css)
        css = re.sub(r'#7e7e7e\b', '#9AACB1', css, flags=re.I)
        css = re.sub(r'#535353\b', MUTED, css)
        css = re.sub(r'#333\b', '#C9D5D8', css)
        for k, v in FIXED.items():
            css = re.sub(re.escape(k) + r'\b', v, css, flags=re.I)
        return fonts(css)
    h = re.sub(r'<helmet>[\s\S]*?</helmet>', helmet_css, h)
    m = re.search(r'(<x-dc>)([\s\S]*)(</x-dc>)', h)
    body = wordmark(coral_h1(transform_markup(m.group(2))))
    h = h[:m.start(2)] + body + h[m.end(2):]
    m = re.search(r'(<script type="text/x-dc"[^>]*>)([\s\S]*?)(</script>)', h)
    if m:
        h = h[:m.start(2)] + transform_script(m.group(2)) + h[m.end(2):]
    left = sorted(set(re.findall(r'Raleway|Newsreader|Instrument|#(?:000|535353|7e7e7e|333|f4f0ea|ece6db|dcd4c7|cfc7ba|cf2e2e|f9e4b4|8a8378|1a1a1a)\b', h, re.I)))
    open(dst, 'w', encoding='utf-8').write(h)
    print(('ok ' if not left else 'LEFT ' + ','.join(left) + ' ') + dst.split('/')[-1].split('\\')[-1])


if __name__ == '__main__':
    main(*sys.argv[1:3])
