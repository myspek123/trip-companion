"""Build the public site from data/trip.json.

1. Encrypt data/trip.json into docs/data.enc.json (AES-256-GCM, key from the passphrase with PBKDF2-SHA256).
   The passphrase lives in data/PASSPHRASE.txt (git-ignored); it is created on the first run.
2. Write exports/portugal-trip.kml for Google My Maps: one folder per day, one point per stop.
3. Draw the app icons and stamp a new offline-cache version into docs/sw.js.
"""
import base64, hashlib, json, os, re, secrets, sys
from xml.sax.saxutils import escape
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives import hashes

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from trip_source import DATA, PASSFILE
DOCS = os.path.join(ROOT, "docs")
EXPORTS = os.path.join(ROOT, "exports")
ITER = 250_000
WORDS = ("lisboa tram fado castelo sintra pena cascais obidos tejo belem alfama chiado azulejo nata ginja "
         "farol ribeira miradouro sardinha bacalhau caravela rossio carmo baixa").split()


def passphrase():
    if os.path.exists(PASSFILE):
        return open(PASSFILE, encoding="utf-8").read().strip()
    p = "-".join(secrets.choice(WORDS) for _ in range(4)) + "-" + str(secrets.randbelow(90) + 10)
    open(PASSFILE, "w", encoding="utf-8").write(p + "\n")
    return p


def encrypt(raw, pw):
    salt, iv = os.urandom(16), os.urandom(12)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ITER).derive(pw.encode())
    ct = AESGCM(key).encrypt(iv, raw, None)
    enc = lambda b: base64.b64encode(b).decode()
    return {"v": 1, "iter": ITER, "salt": enc(salt), "iv": enc(iv), "ct": enc(ct)}


def kml(d):
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
           f"<name>{escape(d['trip']['title'])} {escape(d['trip']['dates'])}</name>"]
    for i, day in enumerate(d["days"], 1):
        out.append(f"<Folder><name>Day {i}: {escape(day['label'])} {escape(day['title'])}</name>")
        seen = set()
        for s in day["stops"]:
            p = d["places"].get(s.get("p"))
            if not p or (s.get("n"), s["p"]) in seen:
                continue
            seen.add((s.get("n"), s["p"]))
            label = f"{s['n']} " if s.get("n") else ""
            opt = "Optional: " if s.get("opt") else ""
            desc = " ".join(x for x in [s["t"], opt + s["text"], p.get("what", ""), p.get("address", "")] if x)
            out.append(f"<Placemark><name>{escape(label + p['name'])}</name><description>{escape(desc)}</description>"
                       f"<Point><coordinates>{p['lon']},{p['lat']},0</coordinates></Point></Placemark>")
        out.append("</Folder>")
    out.append("</Document></kml>")
    return "\n".join(out)


def icons():
    from PIL import Image, ImageDraw, ImageFont
    for size in (192, 512):
        im = Image.new("RGB", (size, size), "#1F3864")
        dr = ImageDraw.Draw(im)
        # A suitcase belongs to every trip; no destination initials.
        def box(coords): return [round(v * size) for v in coords]
        dr.rounded_rectangle(box([.23,.32,.77,.76]),radius=round(size*.045),outline='white',width=round(size*.035))
        dr.rounded_rectangle(box([.40,.22,.60,.34]),radius=round(size*.025),outline='white',width=round(size*.03))
        for x in (.35,.65): dr.line(box([x,.34,x,.74]),fill='#9BB2CB',width=round(size*.03))
        im.save(os.path.join(DOCS, f"icon-{size}.png"))


def main():
    raw = open(DATA, "rb").read()
    d = json.loads(raw)
    library = DATA.parent / "trips.json"
    if library.exists():
        from trips import validate
        d["library"] = validate(json.loads(library.read_text(encoding="utf-8")))
    published = json.dumps(d, ensure_ascii=False).encode("utf-8")
    blob = encrypt(published, passphrase())
    json.dump(blob, open(os.path.join(DOCS, "data.enc.json"), "w"))
    os.makedirs(EXPORTS, exist_ok=True)
    open(os.path.join(EXPORTS, "portugal-trip.kml"), "w", encoding="utf-8").write(kml(d))
    icons()
    h = hashlib.sha256(published)
    for name in ("app.js", "style.css", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"):
        h.update(open(os.path.join(DOCS, name), "rb").read())
    sw_source = open(os.path.join(DOCS, "sw.js"), encoding="utf-8").read()
    h.update(re.sub(r'const VERSION = "[^"]*";', 'const VERSION = "";', sw_source).encode("utf-8"))
    for i in range(1, 6):
        mp = os.path.join(DOCS, "maps", f"day-{i}.png")
        if os.path.exists(mp):
            h.update(open(mp, "rb").read())
    sw = os.path.join(DOCS, "sw.js")
    s = open(sw, encoding="utf-8").read()
    s = re.sub(r'const VERSION = "[^"]*";', f'const VERSION = "tc-{h.hexdigest()[:10]}";', s)
    open(sw, "w", encoding="utf-8").write(s)
    print("built", len(d["places"]), "places,", len(d["days"]), "days; cache", h.hexdigest()[:10])


if __name__ == "__main__":
    sys.exit(main())
