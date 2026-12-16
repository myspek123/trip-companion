# Trips

Offline trip app for the phone: day plans with times, maps, stories, bookings and a booking checklist.
First trip: Portugal, 20.12.2026 to 24.12.2026.

## Where things live

| What | Where | Public? |
|---|---|---|
| The editable trip data | Wiki `portugal-trip-december-2026-files/app-data/trip.json`, resolved by local `data/source-path.txt` | No |
| Future trip master files | Same wiki `app-data/trips.json` | No |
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

Yaron confirmed on 16.12.2026: WB is the master store for every trip, including archived trips. Use the existing automatic daily wiki backup; manual export/import is not the backup workflow. The source resolver refuses missing configuration or any master source outside WB rather than falling back to project-local data. The future-trip collection is initialized inside the same wiki source folder.

Approved by Yaron on 16.12.2026: editable trip data and the unlock passphrase now live in the wiki, under `wiki/resources/portugal-trip-december-2026-files/app-data/`. They fall within the existing daily WB vault backup and its existing retention and failure reporting. No extra scheduled backup or protected-folder access was added. This change verifies inclusion in the vault, not completion of the next scheduled archive.

The local, git-ignored `data/source-path.txt` resolves the canonical source for all build, map and audio tools. Edit that source `trip.json`; the old project-local copies are retained for recovery, not used when the configuration exists. The app still downloads only encrypted data. Browser checklist ticks, navigation preference and start-time changes are device-local and are not included in this file backup.

## Web and interactive maps (Codex review, 16.12.2026)

The same site runs in a desktop browser or as an installed phone app. Days combines Day 1-5 and All tabs with the map and matching list, searchable numbered markers and a matching place list. Hover previews a place; click opens its full page, including address, calls, website, story and navigation. Browser Back returns to the previous view. Google Maps routes are split at the mobile waypoint limit rather than silently dropping places. Connecting lines show visit order only.

Street tiles are provided by OpenStreetMap and require internet. Place data, stories, navigation links and Leaflet are saved offline. Place photographs and cached weather are available offline after loading; street tiles, external articles and streaming audio need internet. Google My Maps import is not required for this app. Yaron has prepared a Google My Maps copy; adding it requires its URL, which has not been supplied.

Comparable products reviewed: https://wanderlog.com/ (map and itinerary, reservations and offline access); https://www.tripit.com/web (itinerary organization). Existing itinerary and optional choices are preserved.

Backup approved and configured on 16.12.2026. No new database was created. Browser ticks and start-time changes are device-local. Google Sheet sync remains unimplemented; agents update the canonical wiki source and build the encrypted publication.

## Sharing and installation

Copy writes the selected day summary, shifted times and navigation links to the clipboard and shows confirmation. Desktop WhatsApp opens WhatsApp Web; phone WhatsApp uses its mobile link. Neither action sends a message automatically. The phone hamburger menu opens Days, Bookings, To book and Settings.

Installed and unlocked on Yaron's S20 FE (SM_G781B), 16.12.2026; standalone launch and physical-phone offline reload verified. Printable itinerary images are absent from the current public site but remain in earlier Git history. Security changes await Yaron's choice.

## Trip library

The app and published manifest are named Trips, with a suitcase icon. Refreshing the existing S20 launcher identity is still pending; the old wrapper was retained/restored with saved browser data preserved. The Trips section has Active and Archived lists. Archiving keeps every itinerary, place, photograph reference and booking available; click the archived trip to open it, or restore it to Active. Nothing archives automatically after a date.

Future trips are agent-managed in `trips.json` next to the canonical wiki `trip.json`, within the same approved wiki daily backup scope and retention/failure reporting. `tools/trips.py` creates, lists, renames, archives, restores and explicitly deletes these records by stable ID; source changes are versioned in the sibling `trip-library-history` folder. No new trip is created merely to demonstrate the feature. Run build and both browser suites, then publish. Add itinerary details to that trip record using the same days/places/bookings/todo schema as Portugal. Creation directly on the phone and Google Sheet sync are not implemented.

Example: `py -3 tools/trips.py add "Japan" --start 2027-04-01 --end 2027-04-10`. This is an example command only; no Japan trip has been created. `py -3 tools/trips.py list` returns stable IDs. Use `archive ID` or `restore ID`; `update ID --name "New name"` preserves the ID. Delete requires `delete ID --confirm-id ID` and keeps the previous source in history. The primary Portugal source remains in `trip.json`.

The encrypted download includes the whole collection. Existing single-trip browser storage is retained. Each new trip has separate device-local ticks, start times and selected day. Device archive choices override the source status and survive download updates; they are preferences, not changes to the canonical source. These preferences remain outside the file backup, as before.

| Action | What changes | What stays |
|---|---|---|
| Archive in the app | Hides that trip from Active on this device | Full trip remains in Archived and in the wiki source |
| Restore in the app | Returns the trip to Active on this device | All saved trip information and device state |
| Archive/restore using source tool | Published default status after next build | Entire trip and its stable ID; device overrides take precedence |
| Source delete with exact ID confirmation | Removes only that trip from future publications | Previous source retained in history; cached device copies can remain until refresh |
| Remove saved plans from this device | All cached trips, passphrase and device preferences | All canonical wiki sources and the encrypted online download |

Additional validation: `py -3 tools/test_trips.py` uses invented trips to check old-storage migration, archive/reopen/restore, per-trip isolation and source management.

Address navigation: the address text opens Google Maps, with a Waze icon alongside it on phone and desktop, including Bookings. Repeated bottom navigation buttons are omitted when an address is shown. Places without an address retain coordinate-based navigation. Navigation-order settings are no longer shown.

## Cloud code maintenance and prepared S20 release

Code-only fixes can be tested without WB or the trip passphrase: install `requirements-cloud.txt`, install Playwright Chrome, then run `node --check docs/app.js`, `node --check docs/sw.js` and `python tools/test_trips.py`. After a code change run `python tools/stamp_cache.py`; `--check` verifies the cache version. The stamper never opens the wiki or decrypts the trip. Only `tools/build.py` publishes changes to private trip data and therefore requires WB. Existing local full-data checks remain in tools/test_app.py.

The GitHub workflow checks pull requests and main, and its deployment job depends on successful synthetic browser checks. GitHub Pages must use GitHub Actions for that gate to control publication. A cloud chat still needs a write-enabled connection scoped to this repository; a repository-reading connection alone does not establish editing access. Actual Claude/ChatGPT account access is not yet verified. Prefer a branch/PR, inspect checks, and keep changes reversible. No trip passphrase or account-wide token belongs in GitHub or the travel document. Review/revoke temporary cloud access after the trip.

The prepared phone release uses versioned suitcase icons (`trips-icon-v1-192.png` and `trips-icon-v1-512.png`) and a stable manifest identity. The actual S20 launcher still needs its update checked on the connected phone; no manifest change alone proves that it changed. Arrival/departure flights and airport commitments now stay fixed when the first suggested start time changes.

`tools/prepare_travel_doc.py` prepares a private itinerary draft in WB for the approved temporary Google Doc, preserves an existing Trip notes section and excludes booking credentials. It does not create, share or synchronize a Google Doc. That cloud connection and automatic note reconciliation remain to be implemented and verified.

Cloud write access check (16 December 2026): Claude Code on the web has a write-enabled GitHub connection to this repository. A documentation-only commit pushed from it ran the Trips checks and deployment workflow.
