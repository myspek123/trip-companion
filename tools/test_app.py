"""Click through the app in a real browser (Playwright, Chromium) against a local server on 127.0.0.1."""
import http.server, os, socketserver, threading, functools, sys, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs")
SHOTS = os.path.join(ROOT, "test-shots")
from trip_source import PASSFILE, DATA
PASS = PASSFILE.read_text(encoding="utf-8").strip()
PORT = 8765
fails = []


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=DOCS)
    h.log_message = lambda *a: None
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def nav(page, tab):
    """Phone: open the menu first; computer: the left rail is always there."""
    if page.locator("#btn-menu").is_visible():
        page.click("#btn-menu")
    page.click(f"#tabs button[data-tab={tab}]")


def no_hscroll(page):
    return page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")


def run():
    os.makedirs(SHOTS, exist_ok=True)
    srv = serve()
    url = f"http://127.0.0.1:{PORT}/"
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome")
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, permissions=["clipboard-read", "clipboard-write"])
        ctx.route("**/remote-config.json*",lambda route:route.fulfill(content_type="application/json",body='{"enabled":false}'))
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        check(page.is_visible("#unlock"), "unlock screen shows on first open")
        page.fill("#pass", "wrong-pass")
        page.click("#unlock button")
        page.wait_for_selector("#banner.err")
        check("Wrong passphrase" in page.inner_text("#banner"), "wrong passphrase is refused with a message")
        page.fill("#pass", PASS)
        page.click("#unlock button")
        page.wait_for_selector(".daychips")
        check(page.locator(".daychips button").count() == 6, "day tabs: five days and All")
        check(page.locator("#tabs button[data-tab=map]").count() == 0, "no separate Map tab")
        check(page.locator("#btn-menu").is_visible() and not page.locator("#tabs").is_visible(), "phone: menu button instead of the tab row")
        page.click("#btn-menu")
        check(page.locator("#tabs button[data-tab=bookings]").is_visible(), "menu opens with the sections")
        page.click("#btn-menu")
        check(page.evaluate("getComputedStyle(document.querySelector('.map-row .badge')).backgroundColor") == "rgb(63, 101, 135)", "day 1 numbers use the calm blue")
        page.wait_for_selector(".number-marker")
        check(page.locator(".number-marker").count() >= 5, "Days shows the map of the day")
        check(page.locator(".map-row .ic").count() >= 10, "list rows carry type icons")
        page.screenshot(path=os.path.join(SHOTS, "phone-day1.png"), full_page=True)
        check(no_hscroll(page), "no horizontal scroll on the phone, Days")
        # open a stop
        page.locator("button.map-row").nth(2).click()
        check(page.is_visible(".detail"), "tapping a stop opens its details")
        check(page.locator(".detail .place-address a").count() == 2, "address row contains Google Maps link and Waze icon")
        check("google.com/maps" in page.locator(".detail a[title^='Open in']").first.get_attribute("href"), "address opens Google Maps, with Waze beside it")
        check(page.locator(".detail .photo img").count() == 1, "place page shows a photo")
        check(page.evaluate("document.querySelector('.detail .photo img').naturalWidth > 0") if page.locator(".detail .photo img").count() else False, "photo loads")
        check("CC" in page.inner_text(".detail .photo figcaption") or "Public domain" in page.inner_text(".detail .photo figcaption"), "photo credit and licence shown")
        check(page.locator(".detail .gallery img").count() >= 2, "place page shows more photos")
        check(page.locator(".story summary:has-text('About') ~ p").count() >= 2, "place page has the Wikipedia introduction")
        more = page.locator(".acts.more a").all_inner_texts()
        check(len(more) >= 3 and not any(x in " ".join(more) for x in ("Wikipedia", "Tripadvisor")), f"reading links from writers, no Wikipedia or Tripadvisor buttons: {more}")
        page.click(".story summary")
        page.click(".story summary")
        check(page.is_visible(".story p"), "story opens")
        page.screenshot(path=os.path.join(SHOTS, "phone-stop.png"), full_page=True)
        page.click("button[title='Back']")
        # shift start time
        first = page.locator(".map-row .time").first.inner_text()
        page.fill(".start input", "13:15")
        page.dispatch_event(".start input", "change")
        check(page.locator(".map-row .time").first.inner_text() == first, "arrival flight stays fixed when suggested start changes")
        check(page.locator(".map-row .time").nth(1).inner_text() == "13:15", "suggested start changes the first flexible stop")
        page.reload()
        page.wait_for_selector(".daychips")
        check(page.locator(".map-row .time").nth(1).inner_text() == "13:15" and page.locator(".map-row .time").first.inner_text() == first, "suggested start persists while the flight stays fixed")
        # Weather: top right of the day, tap opens hours.
        check(page.locator(".dayhead-top .wx").count() == 1, "weather button at the top of the day")
        page.wait_for_function("localStorage.getItem('tc.wx.d1') !== null", timeout=20000)
        page.click(".dayhead-top .wx")
        page.wait_for_selector(".wx-panel .wx-h", timeout=20000)
        check(page.locator(".wx-panel .wx-h").count() >= 6, "weather shows the hours of the day")
        check("°" in page.inner_text(".dayhead-top .wx") and "rain" in page.inner_text(".dayhead-top .wx"), "weather shows temperature and rain chance")
        check("Rain" in page.inner_text(".wx-panel .wx-rain"), "weather says when rain is likely")
        # Design rule: every action button is an icon with a tooltip and an accessible name, no action words.
        acts = page.locator(".dayhead ~ .acts .act, .acts .act")
        bad = [acts.nth(i).inner_text() for i in range(acts.count()) if acts.nth(i).locator("svg").count() == 0 or not acts.nth(i).get_attribute("aria-label") or (acts.nth(i).inner_text().strip() and not acts.nth(i).inner_text().strip()[0].isdigit() and not acts.nth(i).inner_text().strip().startswith("+"))]
        check(acts.count() >= 4 and not bad, f"day actions are icons with names ({acts.count()} buttons) {bad}")
        check(page.locator("a[title='Send this day on WhatsApp'] svg").get_attribute("style") == "color:#25D366", "WhatsApp uses its green mark")
        # Share the day: WhatsApp link carries the summary with the shifted times, no booking secrets.
        wa = page.locator("a[title='Send this day on WhatsApp']").get_attribute("href")
        from urllib.parse import unquote
        wa_text = unquote(wa.split("text=", 1)[1])
        check(wa.startswith("https://web.whatsapp.com/send?text="), "WhatsApp on the computer opens WhatsApp Web with the message")
        check("day 1" in wa_text and "13:15" in wa_text and "maps.google.com" in wa_text, "day summary has the shifted times and map links")
        check("\n" in wa_text and "PIN" not in wa_text, "summary has line breaks and no booking PIN labels")
        page.click("button[title='Copy this day to paste anywhere']")
        page.wait_for_selector("#banner.ok")
        check(page.evaluate("navigator.clipboard.readText()").replace("\r\n", "\n") == wa_text, "Copy puts the day summary on the clipboard")
        page.click("button[title='Back to the planned times']")
        check(page.locator(".map-row .time").first.inner_text() == "12:15", "reset brings back the planned times")
        # Interactive maps replace image links.
        check(page.locator(".number-marker").count() > 5, "day map contains interactive places")
        page.locator(".number-marker").nth(0).dispatch_event("mouseover")
        check(page.is_visible(".leaflet-tooltip"), "hover reveals place information")
        page.locator(".map-row").nth(2).click()
        check(page.is_visible(".place-page"), "map click opens full place page")
        page.reload()
        page.wait_for_selector(".place-page")
        check(page.is_visible(".place-page"), "place link survives reload")
        page.go_back(wait_until="domcontentloaded")
        page.wait_for_selector(".number-marker")
        page.click(".daychips button:has-text('All')")
        page.wait_for_selector(".number-marker")
        check(page.locator(".map-legend h3").count()==5, "whole trip map shows all five days")
        page.fill("#map-search", "Pena")
        check(page.locator(".map-row:visible").count()>=1, "map search locates places")
        for typed, want in (("belem", "Belém"), ("padrao", "Padrão"), ("jeronimos", "Jerónimos"), ("SAO JORGE", "São Jorge"), ("obidos", "Óbidos")):
            page.fill("#map-search", typed)
            rows = page.locator(".map-row:visible")
            check(rows.count() >= 1 and want in rows.first.inner_text(), f"search '{typed}' finds {want}")
        page.fill("#map-search", "")
        page.fill("#map-search", "")
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(2500)
        page.screenshot(path=os.path.join(SHOTS,"interactive-map-phone.png"),full_page=True)
        nav(page, "days")
        for i in range(5):
            page.locator(".daychips button").nth(i).click()
            check(page.locator(".map-row").count() > 5, f"day {i + 1} shows its stops")
        # A shifted day must retain explicit accommodation and car-return deadlines.
        for day_index, label, expected in ((3, "Check out by", "12:00"), (4, "Check out by", "11:00"), (4, "Return the car", "16:00")):
            page.locator(".daychips button").nth(day_index).click()
            page.fill(".start input", "09:30")
            page.dispatch_event(".start input", "change")
            row = page.locator(".map-row").filter(has_text=label).first
            check(row.locator(".time").inner_text() == expected, "shift keeps " + label + " fixed on day " + str(day_index + 1))
            page.click("button[title='Back to the planned times']")
        page.locator(".daychips button").nth(4).click()
        fixed_before = [row.locator(".time").inner_text() for row in page.locator(".map-row").all() if row.locator(".ic").inner_text().startswith("\u2708")]
        page.fill(".start input", "09:30")
        page.dispatch_event(".start input", "change")
        fixed_after = [row.locator(".time").inner_text() for row in page.locator(".map-row").all() if row.locator(".ic").inner_text().startswith("\u2708")]
        check(fixed_before == fixed_after and len(fixed_after) >= 1, "departure flight and airport times stay fixed")
        page.click("button[title='Back to the planned times']")
        # bookings
        nav(page, "bookings")
        check(page.locator(".bk").count() == 6, "six bookings")
        expected = json.loads(DATA.read_text(encoding="utf-8"))["bookings"]
        check(all(value in page.inner_text("#view") for booking in expected for value in booking["lines"]), "stored booking details are shown")
        page.screenshot(path=os.path.join(SHOTS, "phone-bookings.png"), full_page=True)
        check(no_hscroll(page), "no horizontal scroll, Bookings")
        # to book
        nav(page, "todo")
        n0 = int(page.inner_text("#todo-count"))
        page.locator(".todo input[type=checkbox]").first.check()
        n1 = int(page.inner_text("#todo-count"))
        check(n1 == n0 - 1, "ticking an item lowers the count")
        page.reload()
        page.wait_for_selector(".todo input[type=checkbox]")
        check(page.locator(".todo input[type=checkbox]").first.is_checked(), "tick is kept after a refresh")
        page.locator(".todo input[type=checkbox]").first.uncheck()
        page.screenshot(path=os.path.join(SHOTS, "phone-todo.png"), full_page=True)
        # Settings no longer needs a navigation-order selector: address order is explicit.
        nav(page, "settings")
        check(page.locator(".seg").count() == 0, "obsolete navigation-order setting is removed")
        nav(page, "days")
        page.locator(".daychips button").first.click()
        page.locator("button.map-row").nth(2).click()
        check("waze.com" in page.locator(".detail .place-address a[title='Open in Waze']").get_attribute("href"), "Waze icon navigates from the address row")
        check(page.locator(".detail > .acts a[title^='Open in']").count() == 0, "no repeated navigation buttons below the address")
        page.locator(".detail .facts").screenshot(path=os.path.join(SHOTS, "inline-address-phone.png"))
        nav(page, "settings")
        # sync
        page.click("#btn-sync")
        page.wait_for_selector("#banner.ok", timeout=15000)
        check("latest plan" in page.inner_text("#banner") or "updated" in page.inner_text("#banner"), "sync button reports the result")
        # offline
        nav(page, "days")
        page.wait_for_timeout(1500)
        check(page.evaluate("!!navigator.serviceWorker.controller"), "offline worker is active")
        ctx.set_offline(True)
        page.reload()
        page.wait_for_selector(".daychips", timeout=10000)
        check(page.locator(".map-row").count() > 5, "works offline after a refresh")
        page.click("#btn-sync")
        page.wait_for_selector("#banner.warn", timeout=15000)
        check("No internet" in page.inner_text("#banner"), "sync offline says there is no internet")
        ctx.set_offline(False)
        errors = [e for e in errors if "ERR_INTERNET_DISCONNECTED" not in e]  # map tiles cannot load during the deliberate offline step
        check(not errors, "console clean: " + "; ".join(errors[:3]))
        # desktop widths
        for w in (1280, 1366, 1536):
            page.set_viewport_size({"width": w, "height": 900})
            nav(page, "days")
            check(no_hscroll(page), f"no horizontal scroll at {w}")
        page.screenshot(path=os.path.join(SHOTS, "desktop-1280.png"), full_page=True)
        # computed font size of a stop row
        fs = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.map-row .txt')).fontSize)")
        check(fs >= 14, f"stop text is {fs}px (minimum 14)")
        b.close()
    srv.shutdown()
    print(f"\n{len(fails)} failed" if fails else "\nall passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(run())
