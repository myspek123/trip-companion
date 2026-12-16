"""Background WB catch-up for the temporary travel copy; never opens a window."""
import datetime,sys
from trip_source import DATA
from sync_remote import main
log=DATA.parent/'remote-sync.log'
try:
    sys.argv=[sys.argv[0],'sync']
    main()
    result='OK'
except Exception as error:
    result='FAILED: '+str(error)
with log.open('a',encoding='utf-8') as stream:stream.write(datetime.datetime.now(datetime.timezone.utc).isoformat()+' '+result+'\n')
if result!='OK':raise SystemExit(1)
