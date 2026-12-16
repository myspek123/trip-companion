"""Synchronize the temporary remote trip copy with WB, preserving source history."""
import argparse,hashlib,json,datetime
from pathlib import Path
from trip_source import DATA
from remote_api import call

def bundle():
 data=json.loads(DATA.read_text(encoding='utf-8'));lib=DATA.parent/'trips.json'
 data['library']=json.loads(lib.read_text(encoding='utf-8')) if lib.exists() else []
 return data

def digest(value):return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True).encode()).hexdigest()

def write(path,value):
 if path.exists():
  history=DATA.parent/'remote-sync-history';history.mkdir(exist_ok=True)
  (history/(path.stem+'-'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S-%f')+path.suffix)).write_bytes(path.read_bytes())
 temp=path.with_suffix(path.suffix+'.tmp');temp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');temp.replace(path)

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('action',choices=['sync','pull','push','setup','status'],default='sync',nargs='?');args=parser.parse_args()
 if args.action=='setup':state=call('setup')
 else:state=call('get')
 statusfile=DATA.parent/'remote-sync-state.json';old=json.loads(statusfile.read_text(encoding='utf-8')) if statusfile.exists() else {}
 local=bundle();local_hash=digest(local);remote_hash=digest(state['bundle'])
 if args.action=='status':
  print('Remote service reachable; revision',state['revision']);return
 local_changed=bool(old) and local_hash!=old.get('hash')
 remote_changed=bool(old) and state['revision']!=old.get('revision')
 if local_changed and remote_changed and local_hash!=remote_hash:
  write(DATA.parent/'remote-conflict-copy.json',state)
  raise RuntimeError('Both WB and the remote trip changed. Both copies were kept; review the conflict before syncing.')
 if args.action=='push' or (args.action=='sync' and local_changed and not remote_changed):state=call('replace',{'baseRevision':state['revision'],'bundle':local})
 if args.action in ['sync','pull','setup'] or local_hash!=digest(state['bundle']):
  data=dict(state['bundle']);library=data.pop('library',[])
  if digest(local)!=digest(state['bundle']):write(DATA,data);write(DATA.parent/'trips.json',library)
  device={'devices':state.get('devices',{}),'notes':state.get('notes',''),'revision':state['revision'],'updated':state.get('updated')}
  path=DATA.parent/'device-state.json'
  if not path.exists() or json.loads(path.read_text(encoding='utf-8'))!=device:write(path,device)
 statusfile.write_text(json.dumps({'hash':digest(bundle()),'revision':state['revision'],'checked':datetime.datetime.now(datetime.timezone.utc).isoformat()}),encoding='utf-8')
 (DATA.parent/'remote-links.json').write_text(json.dumps(state.get('links',{}),indent=2),encoding='utf-8')
 print('WB synchronized with remote trip; revision',state['revision'])

if __name__=='__main__':main()
