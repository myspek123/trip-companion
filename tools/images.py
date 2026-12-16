"""Fetch one photo per place from Wikipedia / Wikimedia Commons, save it in docs/img/, record credit in trip.json.

Images are resized to 960 px wide so they work offline. Each place gets:
  image: "img/<id>.jpg", imageCredit: "<author>, <licence>", imageSource: Commons file page.
Places that already have an image are skipped. Run: py -3 tools/images.py
"""
import io, json, re, sys, time, urllib.parse
from pathlib import Path
import requests
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trip_source import DATA  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "img"
UA = {"User-Agent": "trip-companion/1.0 (personal travel app)"}

TITLES = {
    "jeronimos": "Jeronimos Monastery Lisbon", "pasteis": "Pastéis de Belém",
    "padrao": "Padrão dos Descobrimentos", "torre-belem": "Belém Tower", "lx-factory": "LX Factory",
    "chiado": "Chiado", "rua-augusta": "Rua Augusta Arch", "tram-stop": "Trams in Lisbon",
    "portas-sol": "Miradouro de Santa Luzia", "castelo": "São Jorge Castle", "alfama-lanes": "Alfama",
    "se": "Lisbon Cathedral", "comercio": "Praça do Comércio", "rossio": "Rossio",
    "memorial-1506": "Lisbon massacre memorial", "sao-domingos": "Igreja de São Domingos Rossio Lisboa",
    "santa-justa": "Santa Justa Lift", "carmo": "Carmo Convent (Lisbon)", "time-out": "Time Out Market Lisbon",
    "sao-pedro": "Sao Pedro de Alcantara viewpoint Lisbon", "bairro-alto": "Bairro Alto",
    "pena": "Pena Palace", "sintra-town": "Sintra National Palace", "regaleira": "Quinta da Regaleira",
    "cabo-roca": "Cabo da Roca", "boca-inferno": "Boca do Inferno", "cidadela": "Citadel of Cascais",
    "paula-rego": "Casa das Histórias Paula Rego", "obidos-walls": "Óbidos, Portugal",
    "vila-natal": "Óbidos Castle", "lagoa-obidos": "Óbidos Lagoon", "foz-arelho": "Foz do Arelho",
    "praia-rainha": "Praia da Rainha", "judiaria": "Judiaria Alfama Lisboa",
}


def strip_html(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


def get(url, **kw):
    """GET with polite retries when Wikimedia asks us to slow down (HTTP 429)."""
    for wait in (0, 5, 15, 30, 60):
        time.sleep(wait)
        r = requests.get(url, headers=UA, timeout=60, **kw)
        if r.status_code != 429:
            return r
    raise RuntimeError("Wikimedia kept answering 429 (too many requests)")


def summary_image(title):
    r = get("https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(title.replace(" ", "_")))
    if r.status_code != 200:
        return None
    src = (r.json().get("originalimage") or {}).get("source")
    if not src:
        return None
    parts = urllib.parse.urlparse(src).path.split("/")
    # .../commons/thumb/6/65/<File>/3840px-<File>  or  .../commons/6/65/<File>
    name = parts[-2] if "thumb" in parts else parts[-1]
    return urllib.parse.unquote(name)


SEARCH = {
    "jeronimos": "Jeronimos Monastery Lisbon", "portas-sol": "Miradouro de Santa Luzia Lisboa azulejos",
    "comercio": "Praça do Comércio Arco da Rua Augusta", "sao-domingos": "Igreja de São Domingos Rossio Lisboa",
    "time-out": "Time Out Market Lisbon", "sao-pedro": "Sao Pedro de Alcantara viewpoint Lisbon",
    "vila-natal": "Óbidos muralhas castelo", "foz-arelho": "Foz do Arelho praia lagoa",
    "memorial-1506": "Lisbon massacre memorial", "judiaria": "Judiaria Alfama Lisboa",
    "praia-rainha": "Praia da Rainha", "lx-factory": "LX Factory Lisboa",
}


FILES = {"jeronimos": "Mosteiro dos Jeronimos - Left Wing.jpg"}  # chosen by hand after a search


def search_file(q):
    r = get("https://commons.wikimedia.org/w/api.php", params={
        "action": "query", "format": "json", "list": "search", "srsearch": q + " filetype:bitmap",
        "srnamespace": 6, "srlimit": 5})
    for hit in r.json().get("query", {}).get("search", []):
        t = hit["title"].split(":", 1)[1]
        if t.lower().endswith((".jpg", ".jpeg", ".png")):
            return t
    return None


def commons_info(filename):
    r = get("https://commons.wikimedia.org/w/api.php", params={
        "action": "query", "format": "json", "titles": "File:" + filename, "prop": "imageinfo",
        "iiprop": "url|extmetadata", "iiurlwidth": 960})
    pages = r.json().get("query", {}).get("pages", {})
    for p in pages.values():
        if "imageinfo" in p:
            ii = p["imageinfo"][0]
            md = ii.get("extmetadata", {})
            author = strip_html(md.get("Artist", {}).get("value", "")) or "Unknown author"
            lic = strip_html(md.get("LicenseShortName", {}).get("value", ""))
            return ii.get("thumburl") or ii["url"], ii["descriptionurl"], author[:80], lic
    return None


def main():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    done, missing = 0, []
    for pid, title in TITLES.items():
        p = d["places"].get(pid)
        if not p or p.get("image"):
            continue
        try:
            fn = FILES.get(pid) or (search_file(SEARCH[pid]) if pid in SEARCH else summary_image(title))
            info = commons_info(fn) if fn else None
            if not info:
                missing.append(f"{pid} (no image on '{title}')")
                continue
            url, page, author, lic = info
            img = Image.open(io.BytesIO(get(url).content)).convert("RGB")
            if img.width > 960:
                img = img.resize((960, round(img.height * 960 / img.width)))
            img.save(OUT / f"{pid}.jpg", quality=80, optimize=True)
            p["image"], p["imageSource"] = f"img/{pid}.jpg", page
            p["imageCredit"] = f"{author}, {lic}" if lic else author
            done += 1
            print(f"{pid}: {fn} | {p['imageCredit']}")
            time.sleep(1.5)
        except Exception as e:  # report, never skip silently
            missing.append(f"{pid} ({e.__class__.__name__}: {str(e)[:80]})")
    DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{done} images saved")
    for m in missing:
        print("NO IMAGE:", m)


if __name__ == "__main__":
    main()
