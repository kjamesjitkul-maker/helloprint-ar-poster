#!/usr/bin/env python3
"""Build index.html from a snapshot of HelloPrint's poster page.

Input : tools/source/payload.json  (rendered HTML + the CSS rules the page uses,
        copied out of the live page in Chrome on 17 Dec 2026)
Output: index.html, css/helloprint.css, img/* (product images, downloaded once)

Run:  python3 tools/build.py
"""
import concurrent.futures
import hashlib
import html as htmlmod
import json
import os
import re
import subprocess
from urllib.parse import urlparse, parse_qs

from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "source", "payload.json")
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
PLACEHOLDER = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB"

data = json.load(open(SRC, encoding="utf-8"))

# ---------------------------------------------------------------- images
downloads = {}  # url -> local path


def local_name(url):
    p = urlparse(url)
    base = os.path.basename(p.path) or "img"
    name, ext = os.path.splitext(base)
    fm = parse_qs(p.query).get("fm", [None])[0]
    if fm:
        ext = "." + ("jpg" if fm == "jpg" else fm)
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", name).strip("-").lower()[:40] or "img"
    return f"{slug}-{hashlib.sha1(url.encode()).hexdigest()[:8]}{ext or '.img'}"


def localize(url):
    if not url:
        return url
    url = htmlmod.unescape(url.strip())
    if url.startswith("//"):
        url = "https:" + url
    if "contentful.helloprint.com" not in url and "images.ctfassets.net" not in url:
        return url
    fn = local_name(url)
    downloads[url] = fn
    return "img/" + fn


def fetch(url, fn):
    dest = os.path.join(ROOT, "img", fn)
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return fn, "cached"
    # curl, because python.org's Python on macOS has no root certificates by default
    subprocess.run(["curl", "-sfL", "-m", "60", "-A", UA, "-o", dest, url], check=True)
    return fn, os.path.getsize(dest)


def best_from_srcset(srcset):
    best, best_w = None, -1
    for part in (srcset or "").split(","):
        bits = part.strip().split()
        if not bits:
            continue
        w = int(re.sub(r"\D", "", bits[1]) or 0) if len(bits) > 1 else 0
        if w > best_w:
            best, best_w = bits[0], w
    return best


# ---------------------------------------------------------------- CSS
css = data["css"]
css = re.sub(r'url\("data:application/octet-stream;base64,[A-Za-z0-9+/=]+"\)', 'url("../fonts/inter.ttf")', css, count=1)
css = re.sub(r'https://(?:contentful\.helloprint\.com|images\.ctfassets\.net)/[^"\')\s]+',
             lambda m: "../" + localize(m.group(0)), css)

# ---------------------------------------------------------------- HTML
soup = BeautifulSoup(data["html"], "html.parser")


def kill(selector):
    for el in soup.select(selector):
        el.decompose()


for sel in [".editor-loader", ".sticky-notification-section", ".search-overlay", "#chat-root",
            ".canva-auth-popup-overlay", ".order-notification-dynamic-container",
            ".hi-pro-or-message-dynamic-container", ".slick-cloned", "#sku-step-info-modal-trigger + script"]:
    kill(sel)

# empty helper divs after the page wrapper
for el in list(soup.contents):
    if getattr(el, "name", None) == "div" and "fullpage" not in (el.get("class") or []) and not el.get_text(strip=True):
        el.decompose()

# images: real source, local copy, no lazy-loading attributes
for img in soup.find_all("img"):
    src = img.get("src") or ""
    if not src or src.startswith(PLACEHOLDER) or src.startswith("data:image/gif"):
        src = img.get("data-src") or best_from_srcset(img.get("data-srcset")) or src
    img["src"] = localize(src)
    for attr in ["srcset", "data-srcset", "data-src", "data-origin", "sizes", "loading", "data-sizes"]:
        if attr in img.attrs:
            del img[attr]
for el in soup.select("[style*='contentful']"):
    el["style"] = re.sub(r"(https?:)?//(?:contentful\.helloprint\.com|images\.ctfassets\.net)/[^\"')\s]+",
                         lambda m: localize(m.group(0)), el["style"])

# links: product options, tabs and info buttons stay live; everything else is dead
LIVE_LINK = {"sku-step__option-item", "tooltip-hint", "sku-navigation__item"}
for a in soup.find_all("a"):
    cls = set(a.get("class") or [])
    if "data-pseudo-href" in a.attrs:
        del a["data-pseudo-href"]
    if cls & LIVE_LINK:
        href = a.get("href") or ""
        a["href"] = href if href.startswith("#") else "#"
    else:
        a["href"] = "#"
        a["data-x-dead"] = ""
        a["tabindex"] = "-1"
        a["aria-disabled"] = "true"
for form in soup.find_all("form"):
    for attr in ["action", "method"]:
        if attr in form.attrs:
            del form[attr]
for inp in soup.select("header input, .footer-container input"):
    inp["readonly"] = ""
    inp["tabindex"] = "-1"

# slick thumbs: reset the track (page.js scrolls it)
for track in soup.select(".sku-carousel__thumbs .slick-track"):
    track["style"] = "opacity: 1; transform: translate3d(0px, 0px, 0px);"

# ---------------------------------------------------------------- Trustpilot (iframes in the original)
TP_STAR = ('<svg viewBox="0 0 24 24" width="{s}" height="{s}" aria-hidden="true"><path fill="#00b67a" '
           'd="M12 1.7l2.6 7.9h8.3l-6.7 4.9 2.6 7.9L12 17.5l-6.8 4.9 2.6-7.9-6.7-4.9h8.3z"/></svg>')


def stars(rating, size=18):
    out = []
    for i in range(5):
        fill = max(0.0, min(1.0, rating - i))
        out.append(
            f'<span class="x-tp-star" style="width:{size}px;height:{size}px">'
            f'<span class="x-tp-star__fill" style="width:{fill * 100:.0f}%"></span>'
            f'<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 4.2l1.9 5.7h6l-4.9 3.5 1.9 5.7L12 15.6l-4.9 3.5 1.9-5.7L4.1 9.9h6z"/></svg></span>')
    return '<span class="x-tp-stars">' + "".join(out) + "</span>"


MICRO = ('<div class="x-tp-micro"><span class="x-tp-micro__label">Uitstekend</span>' + stars(4.5, 19) +
         '<span class="x-tp-micro__count">36.298 reviews op</span>'
         '<span class="x-tp-logo">' + TP_STAR.format(s=17) + 'Trustpilot</span></div>')

REVIEWS = [
    ("Het eindresultaat was geweldig mooi", "Het eindresultaat was geweldig mooi. Contact online was wat lastig, maar het product is top.", "heer Duijn", "11 uur geleden"),
    ("top !", "goede prijs kwaliteit", "Hanne", "15 uur geleden"),
    ("zeer tevreden", "Op 1 december besteld, geleverd op 4 december, terwijl de verwachte levering later was.", "Thomas", "16 uur geleden"),
    ("Helloprint super goed", "bestellen gaat zeer vlot, de levering is steeds zeer mooi en snel.", "Alfonsina", "1 dag geleden"),
    ("Snel en fijn!", "Snel en fijn!", "YH", "2 dagen geleden"),
]
cards = "".join(
    f'<article class="x-tp-card">{stars(5, 17)}<span class="x-tp-card__verified">'
    f'<svg viewBox="0 0 16 16" width="13" height="13"><circle cx="8" cy="8" r="8" fill="#6f6f6f"/>'
    f'<path d="M4.5 8.2l2.2 2.1 4.8-4.8" stroke="#fff" stroke-width="1.6" fill="none"/></svg><u>Geverifieerd</u></span>'
    f'<h4>{t}</h4><p>{b}</p><footer><b>{n},</b> {w}</footer></article>'
    for t, b, n, w in REVIEWS)
SLIDER = ('<div class="x-tp-slider"><button class="x-tp-arrow x-tp-arrow--prev" aria-label="Vorige" disabled>'
          '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M15 6l-6 6 6 6" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>'
          '<div class="x-tp-track">' + cards + '</div>'
          '<button class="x-tp-arrow x-tp-arrow--next" aria-label="Volgende">'
          '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>'
          '<p class="x-tp-summary">Een score van <b>4.5</b> uit 5 op basis van <u>36.298 reviews</u>. Onze reviews met 5 sterren.</p>'
          '<span class="x-tp-logo x-tp-logo--center">' + TP_STAR.format(s=17) + 'Trustpilot</span></div>')

for w in soup.select(".trustpilot-widget"):
    w.clear()
    frag = SLIDER if w.find_parent(class_="home-block-p__reviews") else MICRO
    w.append(BeautifulSoup(frag, "html.parser"))
    if not w.find_parent(class_="home-block-p__reviews"):
        w["data-x-dead"] = ""

# ---------------------------------------------------------------- new parts (AR feature + demo banner)
AR_ICON = ('<svg class="x-ar-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">'
           '<path d="M12 2.5l8 4.6v9.8l-8 4.6-8-4.6V7.1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'
           '<path d="M4.3 7.3L12 11.8l7.7-4.5M12 11.8v9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>')

banner = BeautifulSoup(
    '<div class="x-demo-banner" role="note"><b>Concept demo</b>'
    '<span class="x-demo-banner__short"> · not the real HelloPrint site <u>more</u></span>'
    '<span class="x-demo-banner__long"> · made by James Jitkul for his HelloPrint AI Engineer (Young Talent Program) application. '
    'Not the real HelloPrint site: only the poster options and the new <b>“Bekijk aan je muur” (AR)</b> feature work.</span></div>',
    "html.parser")
soup.select_one(".fullpage").append(banner)

gallery = soup.select_one(".sku-gallery")
gallery.append(BeautifulSoup(
    '<button type="button" class="x-ar-launch" data-ar-open>' + AR_ICON +
    '<span><b>Bekijk aan je muur</b><small>Op ware grootte, in AR</small></span><em>Nieuw</em></button>',
    "html.parser"))

size_step = soup.select_one('[data-testid="pdp-step-size"]')
size_step.append(BeautifulSoup(
    '<button type="button" class="x-ar-teaser" data-ar-open>' + AR_ICON +
    '<span>Twijfel je over het formaat? <u>Bekijk het op ware grootte aan je eigen muur</u></span></button>',
    "html.parser"))

# ---------------------------------------------------------------- write files
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    results = list(pool.map(lambda kv: fetch(*kv), downloads.items()))
print("images:", len(results), "new:", sum(1 for _, r in results if r != "cached"))

# sample poster as a data URL, so canvas export also works when index.html is opened as a file
import base64
sample = open(os.path.join(ROOT, "img", "x-sample-dancer.jpg"), "rb").read()
open(os.path.join(ROOT, "js", "sample-data.js"), "w").write(
    "/* generated by tools/build.py from img/x-sample-dancer.jpg */\n"
    "window.X_SAMPLE_DANCER = 'data:image/jpeg;base64," + base64.b64encode(sample).decode() + "';\n")

html_class = re.sub(r"\bno-js\b", "js", data["htmlClass"]).strip()
modals = open(os.path.join(ROOT, "tools", "modals.html"), encoding="utf-8").read()
open(os.path.join(ROOT, "css", "helloprint.css"), "w", encoding="utf-8").write(css)


def v(rel):
    """file path + a short fingerprint, so browsers never keep an old copy after a change"""
    with open(os.path.join(ROOT, rel), "rb") as fh:
        return rel + "?v=" + hashlib.sha1(fh.read()).hexdigest()[:8]


page = f"""<!DOCTYPE html>
<html lang="nl" class="{html_class}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>{htmlmod.escape(data['title'])} · AR concept demo</title>
<link rel="stylesheet" href="{v('css/helloprint.css')}">
<link rel="stylesheet" href="{v('css/demo.css')}">
</head>
<body class="{data['bodyClass']} x-demo">
{str(soup)}
{modals}
<script src="{v('vendor/qrcode.js')}"></script>
<script src="{v('js/sample-data.js')}"></script>
<script src="{v('js/designs.js')}"></script>
<script src="{v('js/glb.js')}"></script>
<script src="{v('js/page.js')}"></script>
<script src="{v('js/detect.js')}"></script>
<script>window.X_ARSIM = '{v('js/arsim.js')}';</script>
<script src="{v('js/ar.js')}"></script>
</body>
</html>
"""
open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8").write(page)
print("index.html", len(page), "css", len(css))
