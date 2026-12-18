"""Synthetic browser regressions for the Trips library and source management."""
import functools, http.server, json, socketserver, subprocess, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from build import encrypt
from trips import validate
ROOT=Path(__file__).resolve().parent.parent

def run():
    subprocess.run(['node', 'tools/test_schedule.cjs'],cwd=ROOT,check=True)
    (ROOT/"test-shots").mkdir(exist_ok=True)
    count=0
    def check(value,label):
        nonlocal count
        assert value,label
        count+=1;print("PASS",label)
    primary={"trip":{"title":"Sample trip","dates":"01.01.2027 to 02.01.2027"},"days":[{"id":"d1","date":"2027-01-01","label":"01.01.2027","title":"Sample day","color":"#3F6587","stops":[{"t":"07:30","text":"Flight","type":"air"},{"t":"09:00","text":"Walk","type":"walk"}]}],"places":{},"bookings":[],"todo":[{"id":"same","text":"Sample item"}]}
    other=json.loads(json.dumps(primary));other["trip"]={"id":"other-trip","title":"Another trip","dates":"03.01.2027"}
    empty={"trip":{"id":"future-trip","title":"Future trip","notes":"Saved planning notes"},"days":[],"places":{},"bookings":[],"todo":[]}
    bundle={**primary,"library":[other,empty]}
    encrypted=json.dumps(encrypt(json.dumps(bundle).encode(),"synthetic-only"))
    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self,*args):pass
    server=socketserver.TCPServer(("127.0.0.1",0),functools.partial(Handler,directory=str(ROOT/"docs")))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome")
        ctx=browser.new_context(viewport={"width":390,"height":844})
        ctx.route("**/data.enc.json*",lambda r:r.fulfill(content_type="application/json",body=encrypted))
        ctx.route("**/remote-config.json*",lambda route:route.fulfill(content_type="application/json",body='{"enabled":false}'))
        page=ctx.new_page();errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.goto("http://127.0.0.1:"+str(server.server_address[1]))
        # Seed storage made by the previous single-trip version.
        page.evaluate("d=>{localStorage.setItem('tc.data',JSON.stringify(d));localStorage.setItem('tc.tab','days');localStorage.setItem('tc.day','d1');localStorage.setItem('tc.shift.d1','60');localStorage.setItem('tc.ticks',JSON.stringify({same:'saved'}));}",primary)
        page.reload();page.wait_for_selector('.daychips')
        check(page.locator('.map-row .time').nth(1).inner_text()=="10:00","old-version start time is preserved")
        check(page.title()=="Trips","app is named Trips")
        check(page.locator('.map-row .time').first.inner_text()=="07:30","saved offsets never shift a flight")
        page.evaluate("d=>{localStorage.setItem('tc.data',JSON.stringify(d));start(d)}",bundle)
        def nav(tab):
            page.click('#btn-menu');page.click('#tabs button[data-tab='+tab+']')
        nav('trips');check(page.locator('.trip-library-row').count()==3,"all published trips appear")
        page.click("button[title='Archive Sample trip']")
        check(page.locator('.trip-library-row').count()==2,"archive hides a trip from Active")
        page.get_by_role('button',name='Archived',exact=True).click()
        check(page.locator('.trip-open').count()==1,"archived trip stays accessible")
        page.reload();page.wait_for_selector('.trip-library-row')
        check(page.locator('.trip-open').count()==1,"archive view and status survive reload")
        page.locator('.trip-open').click();page.wait_for_selector('.daychips')
        check(page.locator('.map-row .time').nth(1).inner_text()=="10:00","archived trip opens its preserved itinerary")
        nav('trips');page.click("button[title='Restore Sample trip']");page.get_by_role('button',name='Active',exact=True).click()
        check(page.locator('.trip-library-row').count()==3,"restore returns trip to Active")
        page.locator('.trip-open').filter(has_text='Another trip').click()
        check(page.locator('.map-row .time').nth(1).inner_text()=="09:00","different trips have independent shifted times")
        nav('todo');check(not page.locator('.todo input').first.is_checked(),"same task ID in another trip does not inherit ticks")
        page.locator('.todo input').first.check()
        nav('trips');page.locator('.trip-open').filter(has_text='Sample trip').click();nav('todo')
        check(page.locator('.todo input').first.is_checked(),"original saved tick is preserved")
        nav('trips');page.locator('.trip-open').filter(has_text='Future trip').click()
        check('Saved planning notes' in page.inner_text('#view'),"new trip without an itinerary opens saved notes")
        nav('trips')
        for width in (390,1280,1366,1536):
            page.set_viewport_size({"width":width,"height":900})
            check(page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),"library fits width "+str(width))
        page.screenshot(path=str(ROOT/'test-shots/trips-library-desktop.png'))
        page.set_viewport_size({"width":390,"height":844});page.screenshot(path=str(ROOT/'test-shots/trips-library-phone.png'))
        # Synthetic reservations and adjustments, with no access to the owner's data.
        sample= {"trip":{"title":"Schedule test"},"days":[{"id":"sched","date":"2027-01-03","label":"03.01.2027","title":"Bookings","color":"#3F6587","stops":[{"id":"walk","t":"09:00","text":"Walk"},{"id":"museum","t":"10:00","text":"Museum"},{"id":"lunch","t":"12:00","text":"Lunch","p":"restaurant"},{"id":"view","t":"13:30","text":"View"}]}],"places":{"restaurant":{"name":"Restaurant","lat":38.7,"lon":-9.1,"type":"food"}},"bookings":[{"place":"restaurant","title":"Lunch booking","when":"03.01.2027 12:00","lines":[]}],"todo":[]}
        page.evaluate("d=>{localStorage.setItem('tc.activeTrip','portugal-2026-12');localStorage.setItem('tc.data',JSON.stringify(d));start(d);switchTab('days')}",sample)
        page.fill('input[aria-label="Start time of the day"]','10:00')
        page.dispatch_event('input[aria-label="Start time of the day"]','change')
        check(page.locator('.map-row .time').nth(2).inner_text()=="12:00","booked lunch is locked when day start moves")
        check(page.locator('.map-row.schedule-conflict').count()==2,"conflicting activities are marked red")
        check(page.locator('.map-row .time').nth(3).inner_text()=="13:30","visits after booked lunch resume from that anchor")
        check(page.locator('button[title="Edit the plan"]').count()==1,"only one day edit action")
        check(page.locator('.dayhead-card button[title="Edit the plan"]').count()==1,"edit action sits in day card")
        check(page.locator('button[title="Adjust the schedule"]').count()==0,"separate schedule clock removed")
        page.click('button[title="Edit the plan"]')
        check(page.locator('.dayhead-card button[title="Finish editing"][aria-pressed="true"]').count()==1,"day pencil toggles editing")
        check(page.locator('button[title="Drag Lunch"]').count()==0,"booked stop cannot be dragged")
        drag=page.locator('button[title="Drag Museum"]')
        target=page.locator('.schedule-row').nth(2)
        drag.scroll_into_view_if_needed();target.scroll_into_view_if_needed()
        src=drag.bounding_box();dst=target.locator('.map-row').bounding_box()
        page.mouse.move(src['x']+src['width']/2,src['y']+src['height']/2)
        page.mouse.down()
        page.mouse.move(dst['x']+dst['width']/2,dst['y']+dst['height']/2,steps=8)
        page.mouse.up()
        check(page.locator('.map-row .txt').nth(1).inner_text().startswith('Lunch'),"drag from single-pencil edit mode moves flexible stop after booking")
        page.click('button[title="Move Museum up"]')
        check(page.locator('.map-row .txt').nth(1).inner_text().startswith('Museum'),"up control restores previous order")
        page.click('button[title="Move Museum down"]')
        check(page.locator('.map-row .txt').nth(1).inner_text().startswith('Lunch'),"mobile reorder moves flexible stop after booking")
        check(page.locator('.map-row.schedule-conflict').count()==0,"reordering resolves the conflict")
        page.click('button[title="Adjust Museum"]')
        page.fill('#schedule-duration','45');page.fill('#schedule-travel','15');page.click('button[title="Save schedule adjustment"]')
        check(page.locator('.map-row .time').nth(3).inner_text()=="14:30","duration and onward travel update later flexible visits")
        page.click('button[title="Adjust Walk"]');page.check('#schedule-lock');page.click('button[title="Save schedule adjustment"]')
        check(page.locator('.map-row .schedule-lock').count()==2,"manual lock and booked lock both visible")
        page.click('button[title="Finish editing"]')
        check(page.locator('.schedule-actions').count()==0,"finishing edit hides editing controls")
        page.reload();page.wait_for_selector('.map-row')
        check(page.locator('.map-row .txt').nth(1).inner_text().startswith('Lunch'),"schedule order survives reload")
        check(page.locator('.map-row .schedule-lock').count()==2,"manual lock survives reload")
        check(not errors,"library and scheduler have no browser exceptions")
        browser.close()
    server.shutdown();server.server_close()
    with tempfile.TemporaryDirectory() as scratch:
        def cli(*args,ok=True):
            result=subprocess.run([sys.executable,str(ROOT/'tools/trips.py'),'--source-dir',scratch,*args],capture_output=True,text=True)
            if ok:assert result.returncode==0,result.stderr
            return result
        cli('add','Synthetic future trip','--start','2027-04-01','--end','2027-04-05','--notes','Sample notes')
        target=Path(scratch)/'trips.json';items=json.loads(target.read_text(encoding='utf-8'));ident=items[0]['trip']['id']
        check(len(validate(items))==1,"new trip saved with stable ID and valid schema")
        cli('update',ident,'--name','Renamed synthetic trip');cli('archive',ident)
        check(json.loads(target.read_text()) [0]['trip']['archived'],"source archive retains the trip")
        cli('restore',ident)
        check(not json.loads(target.read_text())[0]['trip']['archived'],"source restore retains its ID")
        check(cli('update',ident,'--end','2027-01-01',ok=False).returncode!=0,"invalid date range is refused")
        check(cli('delete',ident,'--confirm-id','wrong',ok=False).returncode!=0,"delete requires exact ID confirmation")
        cli('delete',ident,'--confirm-id',ident)
        check(json.loads(target.read_text())==[],"confirmed deletion affects only selected synthetic trip")
    print(str(count)+' library/source checks passed')

if __name__=='__main__':run()
