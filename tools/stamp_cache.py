"""Stamp code-only app updates without opening wiki data or decrypting anything."""
import argparse, hashlib, re
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
SHELL = ("remote.js", "remote-config.json", "trip-model.js", "schedule.js", "app.js", "style.css", "index.html", "manifest.webmanifest", "data.enc.json", "leaflet.js", "leaflet.css", "icon-192.png", "icon-512.png", "trips-icon-v1-192.png", "trips-icon-v1-512.png")
PATTERN = r'const VERSION = "[^\"]*";'

def version(docs):
    digest=hashlib.sha256()
    for name in SHELL:
        digest.update(name.encode())
        path=docs/name
        digest.update(path.read_text(encoding="utf-8").encode("utf-8") if path.suffix in (".js", ".css", ".html", ".webmanifest", ".json") else path.read_bytes())
    for i in range(1,6):
        path=docs/"maps"/("day-"+str(i)+".png")
        if path.exists():digest.update(path.read_bytes())
    worker=(docs/"sw.js").read_text(encoding="utf-8")
    digest.update(re.sub(PATTERN,'const VERSION = "";',worker).encode())
    return "tc-"+digest.hexdigest()[:10]

def stamp(docs):
    tag=version(docs);path=docs/"sw.js"
    source=path.read_text(encoding="utf-8")
    updated,count=re.subn(PATTERN,'const VERSION = "'+tag+'";',source)
    if count!=1:raise RuntimeError("Offline worker needs exactly one VERSION declaration")
    path.write_text(updated,encoding="utf-8")
    return tag

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--check",action="store_true");args=parser.parse_args()
    docs=ROOT/"docs"
    if args.check:
        expected='const VERSION = "'+version(docs)+'";'
        if expected not in (docs/"sw.js").read_text(encoding="utf-8"):
            raise SystemExit("Offline version is stale. Run python tools/stamp_cache.py before committing.")
        print("Offline version matches published assets")
    else:print(stamp(docs))
