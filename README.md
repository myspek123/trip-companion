# Trip companion

Offline trip app for the phone: day plans with times, maps, stories, bookings and a booking checklist.
First trip: Portugal, 20.12.2026 to 24.12.2026.

## Where things live

| What | Where | Public? |
|---|---|---|
| The trip data (places, days, bookings, to-book list) | `data/trip.json` | No, git-ignored |
| The passphrase | `data/PASSPHRASE.txt`, made on the first build | No, git-ignored |
| Encrypted copy the app downloads | `docs/data.enc.json` (AES-256-GCM, PBKDF2-SHA256, 250,000 rounds) | Yes, unreadable without the passphrase |
| The app | `docs/` (GitHub Pages) | Yes |
| Day maps | `docs/maps/day-1.png` to `day-5.png` | Yes |
| Google My Maps import file | `exports/portugal-trip.kml` | No, git-ignored |

On the phone the decrypted plan, the passphrase, ticks and start-time changes are kept in the browser's local storage.

## Change the plan (agents)

1. Edit `data/trip.json`.
2. If stops or places moved: `py -3 tools/maps.py` (all days) or `py -3 tools/maps.py d3` (one day).
3. `py -3 tools/build.py` (encrypts, writes the KML, new offline version).
4. `py -3 tools/test_app.py` (browser click-through, must say "all passed").
5. Commit and push `docs/`. The phone picks it up with the sync button, or by itself when it opens online.

## Sync source

The source is `data/trip.json` in this folder, published encrypted through GitHub Pages. A Google Sheet is not used yet:
the agent session that built this had no Google Sheets connection.

## Delete and undo

| Action | What it reverses | What it does not |
|---|---|---|
| Untick a to-book item | The tick on this phone | Nothing was booked by the app |
| Start time reset (↺) | The shifted times of that day on this phone | |
| Remove the plan from this phone | Plan, passphrase, ticks and start times on this phone | The online plan stays; unlock again with the passphrase |

## Test

`py -3 tools/test_app.py` runs Chromium against a local server on 127.0.0.1:8765: unlock, wrong passphrase, every day,
stop details, start-time shift and reset, bookings, ticks, navigation preference, sync, offline reload, widths 390,
1280, 1366 and 1536, console errors, minimum font size.

## Backup

Open question for Yaron. `data/trip.json` is the only source of the plan; the wiki page
`wiki/resources/portugal-trip-december-2026.md` holds the same plan in text form.

## Web and interactive maps (Codex review, 16.12.2026)

The same site runs in a desktop browser or as an installed phone app. Map has all five days or a day selector, searchable numbered markers and a matching place list. Hover previews a place; click opens its full page, including address, calls, website, story and navigation. Browser Back returns to the previous view. Google Maps routes are split at the mobile waypoint limit rather than silently dropping places. Connecting lines show visit order only.

Street tiles are provided by OpenStreetMap and require internet. Place data, stories, navigation links and Leaflet are saved offline. External audio needs internet. Google My Maps import is not required for this app. A hosted Google My Maps copy was not created: no authenticated browser control is available in this session.

Comparable products reviewed: https://wanderlog.com/ (map and itinerary, reservations and offline access); https://www.tripit.com/web (itinerary organization). Existing itinerary and optional choices are preserved.

Backup decision was requested on 16.12.2026 and is pending. No new database was created. Browser ticks and start-time changes are device-local. Google Sheet sync remains unimplemented; agents update data/trip.json and build the encrypted publication.
