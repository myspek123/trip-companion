"""Draw one map image per day from data/trip.json into exports/maps/day-N.png (private; not published).

Numbers on the map, numbered list with type icons on the right. Tiles from OpenStreetMap,
cached in %TEMP%/pt_tiles.
"""
import json, math, os, sys, time
import requests
from PIL import Image
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
from trip_source import DATA
OUT = os.path.join(ROOT, "exports", "maps")  # printable maps stay private, never in docs/
CACHE = os.path.join(os.environ.get("TEMP", "."), "pt_tiles")
UA = {"User-Agent": "trip-companion-maps/1.0"}
TS = 256
GREY, HOME = "#7A7A7A", "#222222"
EMO = FontProperties(fname=r"C:\Windows\Fonts\seguiemj.ttf")
SYM = FontProperties(fname=r"C:\Windows\Fonts\seguisym.ttf")
ICON = {"air": "✈", "car": "🚗", "hist": "🏛", "church": "⛪", "castle": "🏰", "food": "🍴", "walk": "🚶",
        "view": "📷", "tram": "🚋", "jew": "✡", "shop": "📚", "home": "🏠", "music": "🎵", "ruin": "🏚",
        "park": "🅿", "bus": "🚌", "beach": "🏖", "art": "🎨", "xmas": "🎄", "fuel": "⛽"}
SYM_ICONS = {"air", "jew"}

# Panels per day: (title, bbox lon0 lat0 lon1 lat1, zoom, rect [x y w h] in figure units, marker size, font)
PANELS = {
    "d1": [("Central Lisbon: Airbnb and Chiado", (-9.163, 38.7035, -9.124, 38.7205), 16, [0.008, 0.36, 0.575, 0.58], 17, 15),
           ("Belém and LX Factory (E)", (-9.219, 38.6895, -9.172, 38.7065), 15, [0.008, 0.02, 0.39, 0.30], 15, 13),
           ("Airport", (-9.140, 38.764, -9.115, 38.792), 14, [0.405, 0.02, 0.178, 0.30], 15, 13)],
    "d2": [("Central Lisbon", (-9.163, 38.7035, -9.124, 38.7205), 16, [0.008, 0.05, 0.575, 0.88], 17, 15)],
    "d3": [("Sintra", (-9.408, 38.782, -9.368, 38.8135), 15, [0.008, 0.36, 0.575, 0.58], 17, 15),
           ("Whole day: Lisbon, Sintra, Cabo da Roca, Cascais", (-9.53, 38.67, -9.13, 38.83), 11, [0.008, 0.02, 0.575, 0.31], 14, 12)],
    "d4": [("Cascais, morning", (-9.437, 38.6885, -9.413, 38.7015), 15, [0.008, 0.36, 0.40, 0.58], 16, 14),
           ("Óbidos", (-9.162, 39.3570, -9.152, 39.3645), 16, [0.415, 0.36, 0.17, 0.58], 15, 13),
           ("Drive Cascais to Óbidos", (-9.50, 38.67, -9.05, 39.40), 10, [0.008, 0.02, 0.575, 0.31], 13, 11)],
    "d5": [("Óbidos and Foz do Arelho", (-9.245, 39.352, -9.145, 39.442), 13, [0.008, 0.05, 0.36, 0.88], 17, 15),
           ("Drive to the airport", (-9.45, 38.70, -9.00, 39.47), 10, [0.375, 0.05, 0.21, 0.88], 13, 11)],
}
NUDGE = {"d2": {"D": (-12, -16), "F": (20, 12), "14": (-16, 8), "15": (-6, 6), "G": (-14, 6)},
         "d4": {"11": (0, -10), "12": (0, 10)}}


def merc(lat, lon, z):
    n = 2 ** z
    return ((lon + 180) / 360 * n * TS,
            (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n * TS)


def tile(z, x, y):
    os.makedirs(CACHE, exist_ok=True)
    p = os.path.join(CACHE, f"{z}_{x}_{y}.png")
    if not os.path.exists(p):
        r = requests.get(f"https://tile.openstreetmap.org/{z}/{x}/{y}.png", headers=UA, timeout=30)
        r.raise_for_status()
        open(p, "wb").write(r.content)
        time.sleep(0.05)
    return Image.open(p).convert("RGB")


def basemap(bbox, z):
    lon0, lat0, lon1, lat1 = bbox
    x0, y0 = merc(lat1, lon0, z)
    x1, y1 = merc(lat0, lon1, z)
    tx0, ty0, tx1, ty1 = int(x0 // TS), int(y0 // TS), int(x1 // TS), int(y1 // TS)
    img = Image.new("RGB", ((tx1 - tx0 + 1) * TS, (ty1 - ty0 + 1) * TS))
    for tx in range(tx0, tx1 + 1):
        for ty in range(ty0, ty1 + 1):
            img.paste(tile(z, tx, ty), ((tx - tx0) * TS, (ty - ty0) * TS))
    img = img.crop((int(x0 - tx0 * TS), int(y0 - ty0 * TS), int(x1 - tx0 * TS), int(y1 - ty0 * TS)))
    return Image.blend(img, Image.new("RGB", img.size, "white"), 0.2), x0, y0


def markers(day, places):
    """One marker per label, first occurrence wins; colour by day, optional grey, home black."""
    out = {}
    for s in day["stops"]:
        if not s.get("n") or not s.get("p") or s["n"] in out:
            continue
        pl = places[s["p"]]
        col = HOME if pl["type"] == "home" and s["n"] == "H" else (GREY if s.get("opt") else day["color"])
        out[s["n"]] = (pl["lat"], pl["lon"], col)
    return out


def inside(bbox, lat, lon):
    return bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]


def draw_panel(fig, title, bbox, z, rect, r, fs, mk, path, color, nudge):
    ax = fig.add_axes(rect)
    img, x0, y0 = basemap(bbox, z)
    ax.imshow(img, extent=(0, img.width, img.height, 0))

    def P(lat, lon, key=None):
        x, y = merc(lat, lon, z)
        dx, dy = nudge.get(key, (0, 0)) if r >= 16 else (0, 0)
        return x - x0 + dx, y - y0 + dy

    pts = [P(*mk[k][:2], k) for k in path if k in mk and inside(bbox, *mk[k][:2])]
    if len(pts) > 1:
        ax.plot([p[0] for p in pts], [p[1] for p in pts], color=color, lw=2.5, ls=(0, (3, 3)), alpha=0.65, zorder=3)
    for k, (lat, lon, col) in mk.items():
        if not inside(bbox, lat, lon):
            continue
        x, y = P(lat, lon, k)
        ax.scatter([x], [y], s=r * r * 2.6, color=col, edgecolor="white", linewidth=2.5, zorder=6)
        ax.text(x, y, k, color="white", ha="center", va="center", fontsize=fs, fontweight="bold", zorder=7)
    ax.set_xlim(0, img.width)
    ax.set_ylim(img.height, 0)
    ax.set_xticks([])
    ax.set_yticks([])
    ax.set_title(title, fontsize=19, fontweight="bold", loc="left", pad=6)


def draw_list(fig, day, places, mk):
    ax = fig.add_axes([0.60, 0.05, 0.395, 0.88])
    ax.axis("off")
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.text(0, 0.985, f"{day['label']}  {day['title']}", fontsize=21, fontweight="bold", color=day["color"], va="top")
    y = 0.93
    step = min(0.05, 0.86 / max(1, len(day["stops"])))
    for s in day["stops"]:
        typ = s.get("type") or (places[s["p"]]["type"] if s.get("p") else "walk")
        ax.text(0.005, y, ICON.get(typ, "•"), fontproperties=SYM if typ in SYM_ICONS else EMO, fontsize=19, va="center")
        if s.get("n"):
            c = mk[s["n"]][2] if s["n"] in mk else day["color"]
            ax.text(0.085, y, s["n"], fontsize=14, fontweight="bold", color="white", ha="center", va="center",
                    bbox=dict(boxstyle="circle,pad=0.28", fc=c, ec="white"))
        ax.text(0.125, y, s["t"], fontsize=16, fontweight="bold", va="center")
        ax.text(0.235, y, ("Optional: " if s.get("opt") else "") + s["text"], fontsize=16, va="center")
        y -= step
    ax.text(0, y - 0.01, "Grey number = optional, decide on the day", fontsize=15, color="#555", va="top")


def main(only=None):
    d = json.load(open(DATA, encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    for i, day in enumerate(d["days"], 1):
        if only and day["id"] != only:
            continue
        mk = markers(day, d["places"])
        path = [s["n"] for s in day["stops"] if s.get("n") and not s.get("opt")]
        fig = plt.figure(figsize=(28, 16), dpi=100)
        fig.suptitle(f"Day {i}: {day['label']}, {day['title']}", fontsize=28, fontweight="bold", x=0.012, ha="left", y=0.99)
        for title, bbox, z, rect, r, fs in PANELS[day["id"]]:
            draw_panel(fig, title, bbox, z, rect, r, fs, mk, path, day["color"], NUDGE.get(day["id"], {}))
        draw_list(fig, day, d["places"], mk)
        fig.text(0.008, 0.006, "Times are the plan; expect to do about 60% of it.  Map © OpenStreetMap contributors.", fontsize=12, color="#555")
        p = os.path.join(OUT, f"day-{i}.png")
        fig.savefig(p, facecolor="white")
        plt.close(fig)
        print(p)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
