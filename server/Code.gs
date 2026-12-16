/* Private temporary Trips service; no arbitrary Drive file endpoint. */
function json_(x){return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);}
function doGet(){return json_({service:'Trips',version:1,configured:!!PropertiesService.getScriptProperties().getProperty('READY')});}
function verify_(r){
 if(!r||!['setup','get','mutate','replace'].includes(r.action)||typeof r.payload!=='string'||r.payload.length>270000||!/^([a-f0-9]{32})$/.test(r.nonce||'')||(!Number.isFinite(Number(r.ts))||Math.abs(Date.now()-Number(r.ts))>300000))throw Error('Sign in again before syncing');
 const text=r.action+'\n'+r.ts+'\n'+r.nonce+'\n'+r.payload;
 const expected=Utilities.base64Encode(Utilities.computeHmacSha256Signature(Utilities.newBlob(text).getBytes(),Utilities.base64Decode(tripsPrivateConfig_().authKey)));
 const supplied=String(r.signature||'');let diff=expected.length^supplied.length;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^(supplied.charCodeAt(i)||0);if(diff)throw Error('Sign in again before syncing');
 const cache=CacheService.getScriptCache(),key='nonce-'+r.nonce;if(cache.get(key))throw Error('Request already received; sync again');cache.put(key,'1',600);
}
function doPost(e){let lock;try{
 const raw=e&&e.postData&&e.postData.contents;if(!raw||raw.length>300000)throw Error('Invalid request');const r=JSON.parse(raw);verify_(r);
 lock=LockService.getScriptLock();if(!lock.tryLock(20000))throw Error('Another save is finishing. Retry shortly.');
 if(r.action==='setup'){if(PropertiesService.getScriptProperties().getProperty('READY'))throw Error('Already configured');initializeTrips();return json_(snapshot_(load_()));}
 let s=importExternal_(load_());if(r.action==='get')return json_(snapshot_(s));
 if(new Date()>new Date(tripsPrivateConfig_().writeUntil))throw Error('Travel editing has ended; saved trips remain available');
 const payload=JSON.parse(r.payload);if(r.action==='mutate'){s=applyOps_(s,payload.ops);refreshLocations_(s,payload.ops);}
 else if(r.action==='replace'){if(payload.baseRevision!==s.revision)throw Error('Changed elsewhere; sync before replacing');if(!payload.bundle||!Array.isArray(payload.bundle.days)||!payload.bundle.places)throw Error('Invalid trip');s.bundle=initializeIds_(payload.bundle);}else throw Error('Unknown action');
 s.revision++;s.updated=new Date().toISOString();store_(s);renderExternal_(s);return json_(snapshot_(s));
 }catch(err){return json_({ok:false,error:String(err.message||'Could not save'),conflict:err.conflict||null});}finally{if(lock)lock.releaseLock();}}
function store_(s){const encoded=Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(s),'application/json')).getBytes()),n=Math.ceil(encoded.length/8000),p={};if(n>45)throw Error('Trip storage is full; saved data was kept');for(let i=0;i<n;i++)p['STATE_'+i]=encoded.slice(i*8000,(i+1)*8000);p.STATE_PARTS=String(n);PropertiesService.getScriptProperties().setProperties(p,false);}
function load_(){const p=PropertiesService.getScriptProperties(),n=Number(p.getProperty('STATE_PARTS'));if(!n)throw Error('Owner authorization is needed');let value='';for(let i=0;i<n;i++)value+=p.getProperty('STATE_'+i);return JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(value),'application/x-gzip')).getDataAsString());}
function snapshot_(s){const p=PropertiesService.getScriptProperties();return {ok:true,revision:s.revision,bundle:s.bundle,devices:s.devices,notes:s.notes,updated:s.updated,links:{sheet:'https://docs.google.com/spreadsheets/d/'+p.getProperty('SHEET_ID')+'/edit',doc:'https://docs.google.com/document/d/'+p.getProperty('DOC_ID')+'/edit'}};}
function initializeTrips(){
 const p=PropertiesService.getScriptProperties();if(p.getProperty('READY'))return;const cfg=tripsPrivateConfig_(),s={bundle:initializeIds_(JSON.parse(JSON.stringify(cfg.initial))),revision:1,devices:{ticks:{},shifts:{},archived:{}},notes:'',updated:new Date().toISOString()};
 let sheetId=p.getProperty('SHEET_ID'),docId=p.getProperty('DOC_ID');
 if(!sheetId){const sheet=SpreadsheetApp.create('Trips - Portugal - private travel data');sheetId=sheet.getId();p.setProperty('SHEET_ID',sheetId);sheet.getSheets()[0].setName('Plan');sheet.insertSheet('Notes');}
 if(!docId){const doc=DocumentApp.create('Portugal trip - private travel copy');docId=doc.getId();p.setProperty('DOC_ID',docId);}
 [sheetId,docId].forEach(id=>{const f=DriveApp.getFileById(id);f.setSharing(DriveApp.Access.PRIVATE,DriveApp.Permission.NONE);if(f.getSharingAccess()!==DriveApp.Access.PRIVATE||f.getEditors().length||f.getViewers().length)throw Error('Travel files must be private to their owner');});
 store_(s);renderExternal_(s);p.setProperty('READY','1');
}
function safeCell_(v){return typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:v;}
function renderExternal_(s){
 const p=PropertiesService.getScriptProperties(),ss=SpreadsheetApp.openById(p.getProperty('SHEET_ID')),sheet=ss.getSheetByName('Plan'),rows=planRows_(s);
 sheet.clearContents();sheet.getRange(1,1,1,12).setValues([['Trip','Day','Time','Stop','Place','Address','Optional','Fixed time','Trip ID','Day ID','Stop ID','Place ID']]);
 if(rows.length)sheet.getRange(2,1,rows.length,12).setNumberFormat('@').setValues(rows.map(r=>r.map(safeCell_)));
 sheet.setFrozenRows(1);sheet.getDataRange().setFontFamily('Arial').setFontSize(14).setWrap(true);sheet.getRange(1,1,1,12).setBackground('#E8F0FE').setFontColor('#1F3864');sheet.hideColumns(9,4);sheet.setColumnWidth(4,420);sheet.setColumnWidth(6,360);
 const notes=ss.getSheetByName('Notes');notes.getRange(1,1,2,1).setValues([['Trip notes'],[safeCell_(s.notes||'')]]).setFontFamily('Arial').setFontSize(14).setWrap(true);notes.setColumnWidth(1,800);
 const doc=DocumentApp.openById(p.getProperty('DOC_ID')),body=doc.getBody();body.clear();body.setAttributes({FONT_FAMILY:'Arial',FONT_SIZE:14});body.appendParagraph('Portugal trip, 20-24 December 2026').setHeading(DocumentApp.ParagraphHeading.HEADING1);body.appendParagraph('Private travel copy. Booking credentials remain in Trips and WB.');body.appendParagraph('Trip app: https://myspek123.github.io/trip-companion/');
 tripEntries_(s.bundle).forEach(e=>e.data.days.forEach(d=>{body.appendParagraph(d.label+' - '+d.title).setHeading(DocumentApp.ParagraphHeading.HEADING2);d.stops.forEach(t=>{const place=e.data.places[t.p]||{};body.appendParagraph(t.t+'  '+(t.opt?'Optional: ':'')+t.text);if(place.address)body.appendParagraph(place.address);if(place.hours)body.appendParagraph('Hours: '+place.hours);if(place.web)body.appendParagraph(place.web);});}));
 body.appendParagraph('Trip notes').setHeading(DocumentApp.ParagraphHeading.HEADING2);body.appendParagraph(s.notes||'');doc.saveAndClose();
}
function importExternal_(s){
 const p=PropertiesService.getScriptProperties(),ss=SpreadsheetApp.openById(p.getProperty('SHEET_ID')),sheet=ss.getSheetByName('Plan'),rows=sheet.getLastRow()>1?sheet.getRange(2,1,sheet.getLastRow()-1,12).getValues():[],ops=opsFromRows_(s,rows),sheetNotes=String(ss.getSheetByName('Notes').getRange(2,1).getValue()||'');
 const doc=DocumentApp.openById(p.getProperty('DOC_ID'));let found=false,parts=[];doc.getBody().getParagraphs().forEach(x=>{if(found)parts.push(x.getText());else if(x.getText()==='Trip notes'&&x.getHeading()===DocumentApp.ParagraphHeading.HEADING2)found=true;});
 if(!found&&s.notes)throw Error('Trip notes heading was removed; existing notes were kept');
 const docNotes=parts.join('\n');let notes=s.notes||'';if(docNotes!==notes&&sheetNotes!==notes&&docNotes!==sheetNotes)notes='Document notes:\n'+docNotes+'\n\nSheet notes:\n'+sheetNotes;else if(docNotes!==notes)notes=docNotes;else if(sheetNotes!==notes)notes=sheetNotes;
 if(ops.length||notes!==(s.notes||'')){s=applyOps_(s,ops);refreshLocations_(s,ops);s.notes=notes;s.revision++;s.updated=new Date().toISOString();store_(s);renderExternal_(s);}return s;
}

function refreshLocations_(state,ops){
 const done={};ops.forEach(o=>{if(o.kind!=='place'||!Object.prototype.hasOwnProperty.call(o.fields||{},'address'))return;const key=o.tripId+':'+o.placeId;if(done[key])return;done[key]=true;
  const place=target_(state,o),old=o.before&&o.before.address;if(place.address===old)return;
  if(!place.address)throw Error('Keep an address so navigation remains available');
  const result=Maps.newGeocoder().setRegion('pt').geocode((place.name||'')+', '+place.address);
  if(result.status!=='OK'||!result.results||!result.results.length)throw Error('Could not locate that address. Check it; the saved plan was kept.');
  place.lat=result.results[0].geometry.location.lat;place.lon=result.results[0].geometry.location.lng;
 });
}
