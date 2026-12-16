"""Prepare the approved private travel-copy draft in WB; never uploads or shares it."""
import json, re
from pathlib import Path
NOTES = "## Trip notes"

def render(data):
    out=["# Portugal travel copy", "", "20.12.2026 to 24.12.2026", "", "Private travel copy for Google Docs. This draft has not been uploaded or connected to cloud AI.", "", "Trip app: https://myspek123.github.io/trip-companion/", ""]
    for i,day in enumerate(data["days"],1):
        out.extend(["## Day "+str(i)+": "+day["label"]+" - "+day["title"], ""])
        for stop in day["stops"]:
            place=data["places"].get(stop.get("p"),{})
            prefix="Optional: " if stop.get("opt") else ""
            out.extend(["### "+stop["t"]+" - "+prefix+stop["text"], ""])
            if place.get("address"):out.extend([place["address"], ""])
            if place.get("hours"):out.extend(["Hours: "+place["hours"], ""])
            if place.get("web"):out.extend([place["web"], ""])
            if "lat" in place and "lon" in place:
                coords=str(place["lat"])+","+str(place["lon"])
                out.extend(["[Google Maps](https://maps.google.com/?q="+coords+") - [Waze](https://waze.com/ul?ll="+coords+"&navigate=yes)", ""])
    out.extend(["## Excluded from this cloud copy", "", "Booking PINs, booking confirmation details and the app passphrase. Full reservations remain in the encrypted Trips app and WB.", ""])
    text="\n".join(out)
    return text

def check_credentials(text, data, password):
    if not password:raise RuntimeError("Private unlock file is empty; draft was not written")
    if password in text:raise RuntimeError("Private passphrase found; draft was not written")
    for booking in data.get("bookings",[]):
        for line in booking.get("lines",[]):
            for pin in re.findall(r"\bPIN(?:\s+code)?\b\s*[:#-]?\s*(\d{3,})",line,flags=re.IGNORECASE):
                if re.search(r"(?<!\d)"+re.escape(pin)+r"(?!\d)",text):
                    raise RuntimeError("Booking PIN found; draft was not written")


def prepare(data, previous, password):
    notes=previous.split(NOTES,1)[1] if NOTES in previous else "\n\n"
    text=render(data)+NOTES+notes
    check_credentials(text,data,password)
    return text


def main():
    from trip_source import DATA, PASSFILE
    target=DATA.parent.parent/"cloud-travel-copy.md"
    previous=target.read_text(encoding="utf-8") if target.exists() else ""
    data=json.loads(DATA.read_text(encoding="utf-8"))
    text=prepare(data,previous,PASSFILE.read_text(encoding="utf-8").strip())
    target.write_text(text,encoding="utf-8")
    print("Prepared private wiki travel-copy draft; no cloud upload. Existing Trip notes retained.")

if __name__=="__main__":main()
