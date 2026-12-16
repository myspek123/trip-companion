# Trips: design

Read `wiki/protocols/app-ui-design-rules.md` in full first, every time. This file holds only what is specific to this app.

## Actions are icons (Yaron, 16.12.2026; shared rule 0.1)

1. Every action is an icon button: drawn SVG icon, `title` tooltip and `aria-label`. No action words on the button.
2. Brand actions use the brand mark in its colour: WhatsApp (green #25D366), Google Maps (red pin #EA4335), Waze (blue #33CCFF).
3. Words stay only for values the user needs to read: a phone number beside the call icon, the part number of a route.
4. Navigation tabs carry an icon and their name.
5. One icon means one action everywhere: map (folded map), listen (headphones), copy (two overlapping sheets), call (handset),
   book (ticket), back (arrow), reset times (circular arrow), remove (bin).

## Look (Yaron, 16.12.2026, replaces the navy header)

Light Google-style theme: white header, page `#F8F9FA`, thin borders `#E3E3E3`, round outlined buttons,
selected state is a soft blue tint `#E8F0FE` with blue text `#0B57D0`, normal font weight. No dark bars, no bold blocks.
System typography, minimum 14 px.

Day colours (stop numbers and map markers only): #3F6587, #365F86, #466C78, #575F7D, #49657D. Optional stops stay grey.
No orange, gold or saturated green/purple for day identities.

## Layout

Desktop left navigation; phone hamburger menu for Days, Bookings, To book and Settings. Days combines Day 1-5 and All tabs, the interactive map and matching stop list on one screen. Map numbers keep the itinerary references;
hover shows a summary, click opens a full place page with a way back. The whole-trip map has day-specific numbering.
Street tiles need internet; saved place information does not.

## Plan content

Anything not in Yaron's original plan is optional and grey. Times shift with the day's start time; fixed bookings do not.

## Trip library, 16.12.2026

App name: Trips; suitcase icon, no destination initials. Trips is the first navigation entry, with Active and Archived filters and compact rows. Click a trip name to open its existing Days screen; archive and restore are icon actions with accessible names. Archived trips remain fully readable. Keep Portugal selected after migration and preserve its previous device preferences. Future trip sources use stable IDs inside the approved wiki backup; creation is agent-managed for now. Never invent itinerary items, delete a trip on archive, or archive by date automatically.

## Address navigation, 16.12.2026

On phone and desktop, the address text links to Google Maps and a Waze brand icon sits beside it. Do not repeat navigation below the place details or booking address. Coordinate-only places retain their navigation controls. The obsolete navigation-order setting is removed.

## WB is the master store, 16.12.2026

Yaron confirmed: all trip master files, including future and archived trips, belong in WB and its automatic daily backup. Manual export/import is not the backup workflow. Missing configuration must stop a build; never silently use project-local trip copies. Phone-local ticks, shifted times and archive preferences are not yet synchronized to WB; keep that limitation explicit until implemented.

## Prepared phone refresh, 16.12.2026

Manifest and browser icons use versioned suitcase assets, preserving the existing app identity. Start time controls the first flexible stop; arrival/departure flights, airport commitments, explicit fixed entries, checkout deadlines and car return stay fixed. Preserve existing per-device offsets and ticks. Verify launcher on the physical S20 after update.
