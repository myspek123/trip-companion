"""Make one Paper2Audio listening document per day from the place stories, and save the links in data/trip.json.

Uses the Reading Digest pipeline's signed-in Chrome profile and its Paper2Audio import step
(wiki-llm-vault/_code/rd-audio/rd_audio.py). Days that already have an audio link are skipped.
"""
import json, os, sys
from pathlib import Path

RD = Path(r"C:\Users\2simp\OneDrive\Documents\OBSIDIAN\VAULTS\wiki-llm-vault\_code\rd-audio")
sys.path.insert(0, str(RD))
import rd_audio  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "trip.json"


def day_text(d, day, i):
    parts, seen = [f"Day {i}, {day['label']}: {day['title']}."], set()
    for s in day["stops"]:
        p = d["places"].get(s.get("p"))
        if not p or not p.get("story") or s["p"] in seen:
            continue
        seen.add(s["p"])
        parts.append(f"{p['name']}.\n\n{p['story']}")
    return "\n\n\n".join(parts), seen


def main():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    rd_audio.ensure_chrome()
    with sync_playwright() as pw:
        browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{rd_audio.CDP_PORT}")
        ctx = browser.contexts[0]
        for i, day in enumerate(d["days"], 1):
            text, ids = day_text(d, day, i)
            if day.get("audio") or len(ids) == 0:
                print(f"day {i}: skipped")
                continue
            title = f"Trip Portugal, day {i}: {day['title']}"
            link = rd_audio.p2a_import(ctx, title, text)
            day["audio"] = link
            for pid in ids:
                d["places"][pid].setdefault("audio", link)
            DATA.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"day {i}: {link} ({len(ids)} stories, {len(text)} chars)")


if __name__ == "__main__":
    main()
