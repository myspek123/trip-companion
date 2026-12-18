"""Synthetic end-to-end remote edits. Never uses the private source or Google account."""
import base64,copy,functools,hashlib,hmac,http.server,json,secrets,socketserver,threading,time
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent
PASSWORD='synthetic-only';SALT=bytes(range(32));KEY=hashlib.pbkdf2_hmac('sha256',PASSWORD.encode(),SALT,250000)
state={'ok':True,'revision':1,'bundle':{'trip':{'title':'Synthetic trip'},'days':[{'id':'d1','date':'2026-12-20','label':'20.12.2026','title':'Sample day','color':'#3F6587','stops':[{'id':'s1','t':'09:00','text':'Visit','p':'p'}]}],'places':{'p':{'name':'Sample place','address':'Sample address','lat':38.7,'lon':-9.1,'type':'hist'}},'bookings':[],'todo':[{'id':'one','text':'Sample task'}],'library':[]},'devices':{'ticks':{},'shifts':{},'archived':{}},'notes':'','links':{'sheet':'https://docs.google.com/spreadsheets/','doc':'https://docs.google.com/document/'},'updated':'2026-12-16'}
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path.split('?')[0]=='/remote-config.json':
   body=json.dumps({'enabled':True,'url':'http://127.0.0.1:'+str(self.server.server_address[1])+'/remote-test','salt':base64.b64encode(SALT).decode()}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(body)
  else:super().do_GET()
 def do_POST(self):
  global state
  req=json.loads(self.rfile.read(int(self.headers['Content-Length'])));message='\n'.join(str(req[k]) for k in ['action','ts','nonce','payload']);expected=base64.b64encode(hmac.new(KEY,message.encode(),hashlib.sha256).digest()).decode()
  out=state
  if not hmac.compare_digest(expected,req.get('signature','')):out={'ok':False,'error':'Sign in again before syncing'}
  elif req['action']=='mutate':
   proposed=copy.deepcopy(state)
   for op in json.loads(req['payload'])['ops']:
    if op['kind']=='addTrip':proposed['bundle']['library'].append(op['data']);continue
    if op['kind']=='stop':target=proposed['bundle']['days'][0]['stops'][0]
    elif op['kind']=='place':target=proposed['bundle']['places']['p']
    elif op['kind']=='device':target=proposed['devices']
    elif op['kind']=='notes':target=proposed
    else:raise AssertionError(op['kind'])
    for key,value in op['fields'].items():
     if target.get(key)!=op.get('before',{}).get(key) and target.get(key)!=value:
      out={'ok':False,'error':'Changed elsewhere','conflict':{'field':key,'current':target.get(key),'requested':value}};break
     target[key]=value
    if not out.get('ok'):break
   if out.get('ok'):proposed['revision']+=1;state=proposed;out=state
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(out).encode())
def run():
 count=0
 def check(value,label):
  nonlocal count
  assert value,label
  count+=1;print('PASS '+label)
 server=socketserver.ThreadingTCPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT/'docs')));threading.Thread(target=server.serve_forever,daemon=True).start()
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(channel='chrome');context=browser.new_context(viewport={'width':390,'height':844});page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://127.0.0.1:'+str(server.server_address[1]))
   page.fill('#pass','wrong');page.click('#unlock button');page.wait_for_selector('#banner.err');check(not state['devices']['ticks'],'wrong passphrase cannot change remote state')
   page.fill('#pass',PASSWORD);page.click('#unlock button');page.wait_for_selector('button[title="Edit the plan"]');page.wait_for_function('TripsRemote.editable && !TripsRemote.saving')
   check(page.locator('button[title="Edit the plan"]').count()==1 and page.locator('.dayhead-card button[title="Edit the plan"]').count()==1,'single day-card pencil for remote and schedule edits')
   page.click('button[title="Edit the plan"]');page.click('button[title="Adjust Visit"]');page.click('button[title="Edit original stop details"]');page.fill('#remote-time','10:00');page.fill('#remote-text','Updated visit');page.click('button[title="Save"]');page.wait_for_function('TripsRemote.pending().length===0 && !TripsRemote.saving')
   check(state['bundle']['days'][0]['stops'][0]['t']=='10:00' and state['bundle']['days'][0]['stops'][0]['text']=='Updated visit','phone edit is signed and saved in remote data')
   page.reload();page.wait_for_selector('.map-row');check('Updated visit' in page.inner_text('.map-row'),'remote edit survives reload')
   page.wait_for_function('!!navigator.serviceWorker.controller');page.wait_for_function('TripsRemote.editable');context.set_offline(True)
   page.click('button[title="Edit the plan"]');page.click('button[title="Adjust Updated visit"]');page.click('button[title="Edit original stop details"]');page.fill('#remote-text','Offline visit');page.click('button[title="Save"]')
   check(page.evaluate('TripsRemote.pending().length')>0 and state['bundle']['days'][0]['stops'][0]['text']=='Updated visit','offline edit is retained without claiming a cloud save')
   context.set_offline(False);page.wait_for_function('TripsRemote.pending().length===0 && !TripsRemote.saving');check(state['bundle']['days'][0]['stops'][0]['text']=='Offline visit','queued edit automatically saves when online')
   # Keep both versions on a real concurrent edit conflict.
   context.set_offline(True);page.click('button[title="Adjust Offline visit"]');page.click('button[title="Edit original stop details"]');page.fill('#remote-text','My edit');page.click('button[title="Save"]');state['bundle']['days'][0]['stops'][0]['text']='Other edit';context.set_offline(False);page.wait_for_selector('.remote-conflict');page.wait_for_function('!TripsRemote.saving')
   check(page.evaluate('TripsRemote.pending().length')>0 and state['bundle']['days'][0]['stops'][0]['text']=='Other edit','conflict preserves the remote value and queued user edit')
   page.click('button[title="Keep my edit"]');page.wait_for_function('TripsRemote.pending().length===0 && !TripsRemote.saving');check(state['bundle']['days'][0]['stops'][0]['text']=='My edit','explicit conflict resolution saves the chosen user value')
   page.click('#btn-menu');page.click('#tabs button[data-tab=settings]');page.click('button[title="Edit trip notes"]');page.fill('#remote-notes','Travel notes');page.click('button[title="Save"]');page.wait_for_function('TripsRemote.pending().length===0 && !TripsRemote.saving');check(state['notes']=='Travel notes','trip notes save remotely')
   for width in [390,1280,1366,1536]:
    page.set_viewport_size({'width':width,'height':900});check(page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),'remote UI fits '+str(width))
   check(not errors,'remote controls have no browser exceptions')
   browser.close()
 finally:server.shutdown();server.server_close()
 print(str(count)+' remote app checks passed')
if __name__=='__main__':run()
