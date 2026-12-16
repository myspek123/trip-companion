"""Add more to read and see for each sight: Wikipedia introduction, extra photos from the article, reading links.

For every place in images.TITLES (sights only; not stays, restaurants, parking or driving):
  wikiText   : the article introduction, plain text, up to about 2,500 characters (CC BY-SA, credited in the app)
  wikiUrl    : the article
  gallery    : up to 4 more photos from the same article, saved in docs/img/<id>-<n>.jpg with author and licence
  links      : Wikipedia, Tripadvisor search, Google Images search, plus the official site when known
Places already enriched are skipped. Run: py -3 -X utf8 tools/enrich.py
"""
import io, json, re, sys, time, urllib.parse
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trip_source import DATA  # noqa: E402
import images  # noqa: E402  (TITLES, get, commons_info)

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "img"
SKIP_FILE = re.compile(r"(map|karte|plan|location|logo|coat|flag|svg|locator|diagram|icon|bandeira|brasao|escudo)", re.I)
WIKI = {  # article names; images.TITLES holds search words for some of these
    "jeronimos": "Jerónimos Monastery", "lx-factory": "LX Factory", "portas-sol": "Miradouro de Santa Luzia",
    "memorial-1506": "Lisbon massacre", "sao-domingos": "Church of São Domingos (Lisbon)",
    "sao-pedro": "São Pedro de Alcântara Viewpoint", "vila-natal": "Óbidos Castle",
}
NO_WIKI = {"judiaria", "praia-rainha", "time-out"}  # no article about the place itself
TOWN = {"lx-factory": "Lisbon", "time-out": "Lisbon", "praia-rainha": "Cascais", "judiaria": "Lisbon"}


def intro(title):
    r = images.get("https://en.wikipedia.org/w/api.php", params={
        "action": "query", "format": "json", "prop": "extracts|info", "exintro": 1, "explaintext": 1,
        "redirects": 1, "inprop": "url", "titles": title})
    for p in r.json().get("query", {}).get("pages", {}).values():
        text = (p.get("extract") or "").strip()
        if text:
            paras = [x.strip() for x in text.split("\n") if x.strip()]
            out, n = [], 0
            for x in paras:
                if n + len(x) > 2500 and out:
                    break
                out.append(x)
                n += len(x)
            return out, p.get("fullurl")
    return [], None


def article_files(title):
    r = images.get("https://en.wikipedia.org/api/rest_v1/page/media-list/" + urllib.parse.quote(title.replace(" ", "_")))
    if r.status_code != 200:
        return []
    files = []
    for it in r.json().get("items", []):
        t = (it.get("title") or "")
        if it.get("type") != "image" or not t.startswith("File:"):
            continue
        name = t.split(":", 1)[1]
        if not name.lower().endswith((".jpg", ".jpeg", ".png")) or SKIP_FILE.search(name):
            continue
        files.append(name)
    return files


def links(pid, p, wiki_url):
    town = TOWN.get(pid, "")
    q = p["name"].split(":")[0] + (" " + town if town else "") + " Portugal"
    out = []
    if p.get("web"):
        out.append({"site": "Official site", "url": p["web"]})
    if wiki_url:
        out.append({"site": "Wikipedia", "url": wiki_url})
    out.append({"site": "Tripadvisor", "url": "https://www.tripadvisor.com/Search?q=" + urllib.parse.quote(q)})
    out.append({"site": "Photos", "url": "https://www.google.com/search?tbm=isch&q=" + urllib.parse.quote(q)})
    return out


def main():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    report = []
    for pid, title in images.TITLES.items():
        title = WIKI.get(pid, title)
        p = d["places"].get(pid)
        if not p or (p.get("links") and (p.get("wikiText") or pid in NO_WIKI)):
            continue
        wiki_url = None
        if pid not in NO_WIKI:
            paras, wiki_url = intro(title)
            if paras:
                p["wikiText"], p["wikiUrl"] = paras, wiki_url
            gallery, main_src = [], p.get("imageSource", "")
            for fn in article_files(title):
                if len(gallery) >= 4:
                    break
                if urllib.parse.quote(fn.replace(" ", "_")) in main_src or fn.replace(" ", "_") in urllib.parse.unquote(main_src):
                    continue
                info = images.commons_info(fn)
                if not info:
                    continue
                url, page, author, lic = info
                try:
                    img = Image.open(io.BytesIO(images.get(url).content)).convert("RGB")
                except Exception as e:
                    report.append(f"{pid}: skipped {fn} ({e.__class__.__name__})")
                    continue
                if img.width < 400:
                    continue
                if img.width > 960:
                    img = img.resize((960, round(img.height * 960 / img.width)))
                n = len(gallery) + 2
                img.save(OUT / f"{pid}-{n}.jpg", quality=78, optimize=True)
                gallery.append({"src": f"img/{pid}-{n}.jpg", "source": page, "credit": f"{author}, {lic}" if lic else author})
                time.sleep(1)
            if gallery:
                p["gallery"] = gallery
        p["links"] = links(pid, p, wiki_url)
        DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{pid}: {len(p.get('wikiText', []))} paragraphs, {len(p.get('gallery', []))} extra photos")
        time.sleep(1)
    for r in report:
        print(r)


if __name__ == "__main__":
    main()
