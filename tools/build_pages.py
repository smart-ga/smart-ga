"""Erzeugt aus index.html eigene Einstiegsseiten (/smart-home/, /engineering/ ...)
mit eigenem Titel, Beschreibung und Canonical-URL, dazu 404.html und sitemap.xml.

Nach jeder Änderung an index.html ausführen:  python3 tools/build_pages.py
"""
import re, html, pathlib, datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = "https://smart-ga.at"
src = (ROOT / "index.html").read_text(encoding="utf-8")

# Titel/Beschreibung (Deutsch) direkt aus PAGE_META in index.html lesen
meta = {}
for m in re.finditer(r'"([a-z-]+)": \{\s*de: \["((?:[^"\\]|\\.)*)", "((?:[^"\\]|\\.)*)"\]', src):
    meta[m.group(1)] = (m.group(2), m.group(3))

HIDDEN = {"projekte", "galerie"}          # noch ohne Inhalt: nicht in der Sitemap
NOINDEX = {"impressum", "datenschutz"}

def page_for(route, extra_robots=None):
    title, desc = meta[route]
    url = SITE + ("/" if route == "home" else f"/{route}/")
    out = src
    out = re.sub(r"<title>.*?</title>", f"<title>{html.escape(title)}</title>", out, count=1)
    out = re.sub(r'(<meta name="description" content=")[^"]*(")', lambda m: m.group(1) + html.escape(desc) + m.group(2), out, count=1)
    out = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), out, count=1)
    out = re.sub(r'(<meta property="og:url" content=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), out, count=1)
    out = re.sub(r'(<meta property="og:title" content=")[^"]*(")', lambda m: m.group(1) + html.escape(title) + m.group(2), out, count=1)
    out = re.sub(r'(<meta property="og:description" content=")[^"]*(")', lambda m: m.group(1) + html.escape(desc) + m.group(2), out, count=1)
    robots = extra_robots or ("noindex, follow" if route in NOINDEX or route in HIDDEN else "index, follow")
    out = re.sub(r'(<meta name="robots" content=")[^"]*(")', lambda m: m.group(1) + robots + m.group(2), out, count=1)
    return out

for route in meta:
    if route == "home":
        continue
    d = ROOT / route
    d.mkdir(exist_ok=True)
    (d / "index.html").write_text(page_for(route), encoding="utf-8")

(ROOT / "404.html").write_text(page_for("home", "noindex, follow"), encoding="utf-8")

today = datetime.date.today().isoformat()
urls = [r for r in meta if r not in HIDDEN and r not in NOINDEX]
prio = {"home": "1.0", "smart-home": "0.9", "engineering": "0.9", "kontakt": "0.8"}
sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for r in urls:
    loc = SITE + ("/" if r == "home" else f"/{r}/")
    sm.append(f"  <url><loc>{loc}</loc><lastmod>{today}</lastmod><priority>{prio.get(r, '0.6')}</priority></url>")
sm.append("</urlset>")
(ROOT / "sitemap.xml").write_text("\n".join(sm) + "\n", encoding="utf-8")
print("Seiten:", ", ".join(r for r in meta if r != "home"), "| Sitemap:", len(urls), "URLs")
