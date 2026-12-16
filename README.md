# Trip companion

Offline trip app for the phone: day plans with times, maps, stories, bookings and a booking checklist.
First trip: Portugal, 20.12.2026 to 24.12.2026.

## Where things live

| What | Where | Public? |
|---|---|---|
| The editable trip data | Wiki `portugal-trip-december-2026-files/app-data/trip.json`, resolved by local `data/source-path.txt` | No |
| The passphrase | Same wiki `app-data` folder | No |
| Encrypted copy the app downloads | `docs/data.enc.json` (AES-256-GCM, PBKDF2-SHA256, 250,000 rounds) | Yes; confidentiality depends on passphrase strength |
| The app | `docs/` (GitHub Pages) | Yes |
| Interactive maps | Leaflet map with numbered markers in Days | Map library is public; itinerary is encrypted |
| Google My Maps import file | `exports/portugal-trip.kml` | No, git-ignored |

On the phone the decrypted plan, the passphrase, ticks and start-time changes are kept in the browser's local storage.

## Change the plan (agents)

1. Edit the canonical wiki `trip.json` resolved by `tools/trip_source.py`.
2. If stops or places moved: `py -3 tools/maps.py` (all days) or `py -3 tools/maps.py d3` (one day).
3. `py -3 tools/build.py` (encrypts, writes the KML, new offline version).
4. `py -3 tools/test_app.py` (browser click-through, must say "all passed").
5. Commit and push `docs/`. The phone picks it up with the sync button, or by itself when it opens online.

## Sync source

The source is the wiki-backed `trip.json` resolved by `tools/trip_source.py`, published encrypted through GitHub Pages. A Google Sheet is not used yet:
the agent session that built this had no Google Sheets connection.

## Delete and undo

| Action | What it reverses | What it does not |
|---|---|---|
| Untick a to-book item | The tick on this phone | Nothing was booked by the app |
| Start time reset (↺) | The shifted times of that day on this phone | |
| Remove the plan from this phone | Plan, passphrase, ticks and start times on this phone | The online plan stays; unlock again with the passphrase |

## Test

`py -3 tools/test_app.py` runs Chrome against a local server on 127.0.0.1:8765: unlock, wrong passphrase, every day,
stop details, start-time shift and reset, bookings, ticks, navigation preference, sync, offline reload, widths 390,
1280, 1366 and 1536, console errors, minimum font size.

## Backup

Approved by Yaron on 16.12.2026: editable trip data and the unlock passphrase now live in the wiki, under `wiki/resources/portugal-trip-december-2026-files/app-data/`. They fall within the existing daily WB vault backup and its existing retention and failure reporting. No extra scheduled backup or protected-folder access was added. This change verifies inclusion in the vault, not completion of the next scheduled archive.

The local, git-ignored `data/source-path.txt` resolves the canonical source for all build, map and audio tools. Edit that source `trip.json`; the old project-local copies are retained for recovery, not used when the configuration exists. The app still downloads only encrypted data. Browser checklist ticks, navigation preference and start-time changes are device-local and are not included in this file backup.

## Web and interactive maps (Codex review, 16.12.2026)

The same site runs in a desktop browser or as an installed phone app. Days combines Day 1?5 and All tabs with the map and matching list, searchable numbered markers and a matching place list. Hover previews a place; click opens its full page, including address, calls, website, story and navigation. Browser Back returns to the previous view. Google Maps routes are split at the mobile waypoint limit rather than silently dropping places. Connecting lines show visit order only.

Street tiles are provided by OpenStreetMap and require internet. Place data, stories, navigation links and Leaflet are saved offline. Place photographs and cached weather are available offline after loading; street tiles, external articles and streaming audio need internet. Google My Maps import is not required for this app. Yaron has prepared a Google My Maps copy; adding it requires its URL, which has not been supplied.

Comparable products reviewed: https://wanderlog.com/ (map and itinerary, reservations and offline access); https://www.tripit.com/web (itinerary organization). Existing itinerary and optional choices are preserved.

Backup approved and configured on 16.12.2026. No new database was created. Browser ticks and start-time changes are device-local. Google Sheet sync remains unimplemented; agents update the canonical wiki source and build the encrypted publication.

## Sharing and installation

Copy writes the selected day summary, shifted times and navigation links to the clipboard and shows confirmation. Desktop WhatsApp opens WhatsApp Web; phone WhatsApp uses its mobile link. Neither action sends a message automatically. The phone hamburger menu opens Days, Bookings, To book and Settings.

The site supports home-screen installation; installation on Yaron's chosen phone remains unverified. Printable itinerary images are absent from the current public site but remain in earlier Git history. Security changes await Yaron's choice.
