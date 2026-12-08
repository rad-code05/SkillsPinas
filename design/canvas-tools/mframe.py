"""Restyle an m-*.dc.html phone-frame artboard to Dusk. Keeps title, import, labels, devices, logic.
usage: python mframe.py <in> <out> <bottomBarColour> <pillColour>
"""
import re, sys

src, dst, bottom, pill = sys.argv[1:5]
s = open(src, encoding='utf-8').read()

def rep(a, b, count=1):
    global s
    n = s.count(a)
    assert n == count, (n, a[:80])
    s = s.replace(a, b)

rep('<link href="https://fonts.googleapis.com/css2?family=Raleway:wght@400;500;600;700&amp;family=Newsreader:opsz,wght@6..72,400;6..72,500;6..72,600&amp;family=Instrument+Serif:ital@1&amp;display=swap" rel="stylesheet">',
    '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">')
# Old phone rules matched old inline styles; Dusk screens size themselves with container units.
s, n = re.subn(r'body\{margin:0;background:#ece6db\}\s*\.sp-screen\{container-type:inline-size;container-name:phone\}\s*@container phone \(max-width: 480px\)\{.*?\n\}\n',
               'body{margin:0;background:#E9EEEF}\n.sp-screen{container-type:size;container-name:phone}\n@container phone (max-width: 480px){[data-hero-extra]{display:none !important}}\n', s, flags=re.S)
assert n == 1, 'style block'
rep('background: #ece6db; color: #000; font-family: Raleway, system-ui, sans-serif;', 'background: #E9EEEF; color: #0E1A1F; font-family: Inter, system-ui, sans-serif;')
rep('background: #F4F0EA; display: flex; flex-direction: column">', 'background: #0B2B36; display: flex; flex-direction: column">')
rep('background: #000; color: #fff; display: flex; align-items: center; justify-content: space-between; padding: 0 22px; font: 600 13px Raleway, sans-serif;',
    'background: #0B2B36; color: #fff; display: flex; align-items: center; justify-content: space-between; padding: 0 22px; font: 600 13px Poppins, sans-serif;')
rep('background: #F4F0EA; display: flex; align-items: center; justify-content: center; border-top: 1px solid #ece6db"><span style="display: {{pill}}; width: 120px; height: 5px; border-radius: 999px; background: #000">',
    f'background: {bottom}; display: flex; align-items: center; justify-content: center"><span style="display: {{{{pill}}}}; width: 120px; height: 5px; border-radius: 999px; background: {pill}">')
rep('<p style="margin: 0; font-size: 12px; font-weight: 700; color: #535353">', '<p style="margin: 0; font: 500 11px Poppins, sans-serif; letter-spacing: .24em; text-transform: uppercase; color: #4F5D63">')
s, n = re.subn(r'<h1 style="margin: 0; font-family: Newsreader, serif; font-weight: 500; font-size: 30px; line-height: 1.1">(.*?)</h1>',
               r'<h1 style="margin: 0; font-family: Poppins, sans-serif; font-weight: 600; font-size: 28px; line-height: 1.15; letter-spacing: -0.02em">\1<span style="color: #FF7A59">.</span></h1>', s)
assert n == 1, 'h1'
rep('<p style="margin: 0; color: #535353">Showing on <strong style="color: #000">', '<p style="margin: 0; color: #4F5D63">Showing on <strong style="color: #0E1A1F">')
rep('font: 600 13px Raleway, sans-serif; cursor: pointer"><span>{{v.t}}', 'font: 600 13px Poppins, sans-serif; cursor: pointer"><span>{{v.t}}')
rep('<span style="font-family: Newsreader, serif; font-size: 16px; white-space: nowrap">{{v.s}}</span>', '<span style="font: 600 14px Poppins, sans-serif; white-space: nowrap">{{v.s}}</span>')
rep('display: block; font-weight: 500; font-size: 11px; color: {{v.sub}}', 'display: block; font: 400 11px Inter, sans-serif; color: {{v.sub}}')
s, n = re.subn(r'style="align-self: flex-start; height: 40px; padding: 0 16px; border-radius: 999px; border: 1px solid #000; display: inline-flex; align-items: center; text-decoration: none; font-weight: 600; font-size: 13px">Open desktop version</a>',
               'style="align-self: flex-start; height: 44px; padding: 0 18px; border-radius: 999px; border: 1px solid #0B2B36; color: #0B2B36; display: inline-flex; align-items: center; text-decoration: none; font: 600 13px Poppins, sans-serif">Open desktop version</a>', s)
assert n == 1, 'desktop link'
rep('<p style="margin: 0; font-size: 12px; color: #535353">Sizes are', '<p style="margin: 0; font-size: 12px; color: #4F5D63">Sizes are')
rep("bg: on ? '#000' : '#fff', fg: on ? '#fff' : '#000', sub: on ? '#7e7e7e' : '#535353', bd: on ? '#000' : '#dcd4c7'",
    "bg: on ? '#0B2B36' : '#fff', fg: on ? '#fff' : '#0E1A1F', sub: on ? '#CFE6EA' : '#4F5D63', bd: on ? '#0B2B36' : '#D7E0E2'")
left = re.findall(r'Raleway|Newsreader|Instrument|#ece6db|#F4F0EA|#535353|#7e7e7e|#dcd4c7', s)
assert not left, left
open(dst, 'w', encoding='utf-8').write(s)
print('ok', dst)
