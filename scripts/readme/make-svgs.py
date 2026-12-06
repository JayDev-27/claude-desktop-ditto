#!/usr/bin/env python3
"""Builds the README's animated logo and cat footer as self-contained SVGs.

  python3 scripts/readme/make-svgs.py
"""
import base64, json, pathlib

root = pathlib.Path(__file__).resolve().parents[2]
out = root / "assets" / "readme"
out.mkdir(parents=True, exist_ok=True)
PEACH, INK, RIM = "#F2AA87", "#22201E", "#45403B"

# ---------- animated logo: the Ditto mark's four pills hop in turn, then wink ----------
pills = [(248, 295), (526, 295), (248, 536), (526, 536)]
pill_svg = []
for i, (x, y) in enumerate(pills):
    pill_svg.append(
        f'<rect class="p p{i}" x="{x}" y="{y}" width="241" height="188" rx="94" fill="{PEACH}"/>'
    )
logo = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="160" height="160" role="img" aria-label="Ditto">
<title>Ditto</title>
<style>
  .card {{ transform-origin: 512px 512px; animation: float 6s ease-in-out infinite; }}
  .p {{ transform-box: fill-box; transform-origin: 50% 100%; animation: hop 2.4s cubic-bezier(.3,.7,.4,1) infinite; }}
  .p1 {{ animation-delay: .15s }} .p2 {{ animation-delay: .45s }} .p3 {{ animation-delay: .3s }}
  .glow {{ animation: glow 2.4s ease-in-out infinite; }}
  @keyframes hop {{
    0%, 55%, 100% {{ transform: translateY(0) scale(1,1) }}
    8% {{ transform: translateY(6px) scale(1.08,.86) }}
    20% {{ transform: translateY(-46px) scale(.94,1.08) }}
    32% {{ transform: translateY(0) scale(1.1,.88) }}
    42% {{ transform: translateY(0) scale(.97,1.03) }}
  }}
  @keyframes float {{ 0%,100% {{ transform: translateY(0) rotate(-1.5deg) }} 50% {{ transform: translateY(-14px) rotate(1.5deg) }} }}
  @keyframes glow {{ 0%,100% {{ opacity: .25 }} 50% {{ opacity: .6 }} }}
  @media (prefers-reduced-motion: reduce) {{ .p, .card, .glow {{ animation: none }} }}
</style>
<defs>
  <radialGradient id="g" cx="50%" cy="45%" r="50%"><stop offset="0" stop-color="{PEACH}" stop-opacity=".55"/><stop offset="1" stop-color="{PEACH}" stop-opacity="0"/></radialGradient>
</defs>
<ellipse class="glow" cx="512" cy="530" rx="470" ry="420" fill="url(#g)"/>
<g class="card">
  <rect x="48" y="48" width="928" height="928" rx="210" fill="{INK}" stroke="{RIM}" stroke-width="10"/>
  {"".join(pill_svg)}
</g>
</svg>'''
(out / "logo-animated.svg").write_text(logo)

# ---------- footer: the voxel DITTO letters with five cats that bob and peek ----------
sprites = json.loads((root / "site" / "footer-sprites.json").read_text())
atlas_w, atlas_h = sprites["atlas"]
scene_w, scene_h = sprites["scene"]
data = base64.b64encode((root / "site" / "ditto-footer-atlas.webp").read_bytes()).decode()
parts = []
def sprite(name, cls=""):
    x, y, w, h, ax, ay = sprites["sprites"][name]
    return (
        f'<svg class="{cls}" x="{x}" y="{y}" width="{w}" height="{h}" viewBox="{ax} {ay} {w} {h}" overflow="hidden">'
        f'<use href="#atlas"/></svg>'
    )
parts.append(sprite("platform"))
for n in ["miso", "tofu", "ember", "pebble", "moss"]:
    parts.append(sprite(n + "-letter", "letter " + n))
for i, n in enumerate(["miso", "tofu", "ember", "pebble", "moss"]):
    parts.append(f'<g class="cat c{i}">{sprite(n + "-cat")}</g>')
footer = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {scene_w} {scene_h}" width="100%" role="img" aria-label="Five voxel cats sitting on the letters DITTO">
<title>Ditto cats</title>
<style>
  .cat {{ transform-box: fill-box; transform-origin: 50% 100%; animation: bob 3.2s ease-in-out infinite; }}
  .c1 {{ animation-delay: .4s }} .c2 {{ animation-delay: .8s; animation-name: stretch }} .c3 {{ animation-delay: 1.2s }} .c4 {{ animation-delay: 1.6s }}
  .letter {{ transform-box: fill-box; transform-origin: 50% 100%; animation: settle 3.2s ease-in-out infinite; }}
  .tofu {{ animation-delay: .4s }} .ember {{ animation-delay: .8s }} .pebble {{ animation-delay: 1.2s }} .moss {{ animation-delay: 1.6s }}
  @keyframes bob {{
    0%, 70%, 100% {{ transform: translateY(0) scale(1) }}
    10% {{ transform: translateY(4px) scale(1.06,.92) }}
    22% {{ transform: translateY(-30px) scale(.96,1.05) }}
    34% {{ transform: translateY(0) scale(1.05,.94) }}
    44% {{ transform: translateY(0) scale(1) }}
  }}
  @keyframes stretch {{
    0%, 60%, 100% {{ transform: scale(1,1) }}
    20% {{ transform: scale(1.18,.86) }}
    40% {{ transform: scale(.94,1.06) }}
  }}
  @keyframes settle {{ 0%, 70%, 100% {{ transform: translateY(0) }} 34% {{ transform: translateY(3px) }} }}
  @media (prefers-reduced-motion: reduce) {{ .cat, .letter {{ animation: none }} }}
</style>
<defs><image id="atlas" width="{atlas_w}" height="{atlas_h}" href="data:image/webp;base64,{data}" xlink:href="data:image/webp;base64,{data}"/></defs>
{"".join(parts)}
</svg>'''
(out / "footer-cats.svg").write_text(footer)
print("wrote", out / "logo-animated.svg", out / "footer-cats.svg")
