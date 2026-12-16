"""Second check in a real browser for links that refuse scripts (403, timeouts). Adds the ones that open."""
import json, sys, urllib.parse
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trip_source import DATA  # noqa: E402
import reading  # noqa: E402

d = json.loads(DATA.read_text(encoding="utf-8"))
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True)
    page = b.new_page()
    for pid, items in reading.READ.items():
        p = d["places"].get(pid)
        have = {l["url"] for l in p.get("links", [])}
        for site, url, must in items:
            if url in have:
                continue
            try:
                r = page.goto(url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(2500)
                ok = r is not None and r.status < 400 and must.lower() in page.content().lower() and "not found" not in page.title().lower()
                status = r.status if r else "none"
            except Exception as e:
                ok, status = False, e.__class__.__name__
            print(("ADD " if ok else "NO  ") + f"{pid}: {site} ({status}) {page.title()[:60] if ok else ''}")
            if ok:
                p["links"].insert(len(p["links"]) - 1, {"site": site, "url": url})  # before Photos
                have.add(url)
    b.close()
DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
