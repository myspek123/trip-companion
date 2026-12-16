"""Authenticated Trips application API; never a generic Drive-by-ID client."""
import base64,hashlib,hmac,json,secrets,time,urllib.request
from trip_source import DATA
CONFIG=DATA.parent/'remote-private.json'

def call(action,payload=None):
 cfg=json.loads(CONFIG.read_text(encoding='utf-8'))
 body={'action':action,'ts':int(time.time()*1000),'nonce':secrets.token_hex(16),'payload':json.dumps(payload or {},ensure_ascii=False,separators=(',',':'))}
 text='\n'.join(str(body[k]) for k in ['action','ts','nonce','payload'])
 body['signature']=base64.b64encode(hmac.new(base64.b64decode(cfg['authKey']),text.encode(),hashlib.sha256).digest()).decode()
 req=urllib.request.Request(cfg['url'],data=json.dumps(body).encode(),headers={'Content-Type':'text/plain;charset=utf-8'},method='POST')
 with urllib.request.urlopen(req,timeout=60) as response:raw=response.read()
 try:result=json.loads(raw)
 except (ValueError,UnicodeDecodeError):raise RuntimeError('Google authorization is required for the private Trips service')
 if not result.get('ok'):raise RuntimeError(result.get('error','Trip synchronization failed'))
 return result
