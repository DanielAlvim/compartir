"""Compartir - builds every app icon from compartir/logo-original.png (needs Pillow): python compartir/icons.py"""
import base64, io, os, re
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = os.path.join(HERE, '..', 'pb_public')
src = Image.open(os.path.join(HERE, 'logo-original.png')).convert('RGBA')
flat = Image.new('RGBA', src.size, 'white'); flat.alpha_composite(src); flat = flat.convert('RGB')
# the original has faint grey smudges on white: alpha from colour saturation
sym = Image.new('RGBA', flat.size)
sym.putdata([(r, g, b, min(255, max(0, max(r, g, b) - min(r, g, b) - 12) * 3)) for r, g, b in flat.getdata()])
sym = sym.crop(sym.getchannel('A').point(lambda a: 255 if a > 60 else 0).getbbox())
def icon(size, share, radius):
    n = size * 4; im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, n - 1, n - 1), int(n * radius), fill='white')
    w = int(n * share); s = sym.resize((w, round(w * sym.height / sym.width)), Image.LANCZOS)
    im.alpha_composite(s, ((n - w) // 2, (n - s.height) // 2)); return im.resize((size, size), Image.LANCZOS)
save = lambda im, name: im.save(os.path.join(PUB, name), optimize=True)
save(icon(512, .82, .2), 'pinn-logo.png'); save(icon(512, .82, .2), 'icon-512.png'); save(icon(192, .82, .2), 'icon-192.png')
save(icon(512, .62, 0), 'icon-maskable-512.png'); save(icon(180, .78, 0).convert('RGB'), 'apple-touch-icon.png')
save(icon(32, .96, .15), 'favicon-32x32.png'); save(icon(16, 1, .1), 'favicon-16x16.png')
icon(48, .94, .15).save(os.path.join(PUB, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
# Android notification badge: white shape on transparent
s = sym.resize((90, round(90 * sym.height / sym.width)), Image.LANCZOS); b = Image.new('RGBA', (96, 96), (255, 255, 255, 0))
b.paste(Image.new('RGBA', s.size, 'white'), (3, (96 - s.height) // 2), s.getchannel('A')); save(b, 'badge-96.png')
buf = io.BytesIO(); icon(192, .86, .2).save(buf, 'PNG', optimize=True)
app = os.path.join(HERE, '..', 'src', 'parts', 'app.html'); t = open(app, encoding='utf8', newline='').read()
t, n = re.subn(r'(pinn-logo-wrap self-center"><img src=")data:image/png;base64,[^"]+', lambda m: m[1] + 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), t)
assert n == 1; open(app, 'w', encoding='utf8', newline='').write(t)
# Android app (compartir/android) and the square store icon
AND = os.path.join(HERE, 'android'); RES = os.path.join(AND, 'app', 'src', 'main', 'res', 'drawable-nodpi')
def bare(size, share):
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0)); w = int(size * share); s = sym.resize((w, round(w * sym.height / sym.width)), Image.LANCZOS)
    im.alpha_composite(s, ((size - w) // 2, (size - s.height) // 2)); return im
bare(432, .5).save(os.path.join(RES, 'ic_foreground.png'), optimize=True); bare(512, .8).save(os.path.join(RES, 'splash.png'), optimize=True)
b.save(os.path.join(RES, 'badge.png'), optimize=True); icon(512, .78, 0).convert('RGB').save(os.path.join(AND, 'icone-play-512.png'), optimize=True)
icon(256, .9, .18).save(os.path.join(HERE, 'windows', 'compartir.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
