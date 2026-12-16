# Trip companion: design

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

Desktop left navigation; phone hamburger menu for Days, Bookings, To book and Settings. Days combines Day 1?5 and All tabs, the interactive map and matching stop list on one screen. Map numbers keep the itinerary references;
hover shows a summary, click opens a full place page with a way back. The whole-trip map has day-specific numbering.
Street tiles need internet; saved place information does not.

## Plan content

Anything not in Yaron's original plan is optional and grey. Times shift with the day's start time; fixed bookings do not.
