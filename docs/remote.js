/* Temporary authenticated travel editing; password stays on this device. */
const TripsRemote={config:null,last:null,form:null,editing:false,saving:false,
 get enabled(){return !!this.config?.enabled;},get editable(){return this.enabled&&!!this.last;},
 async load(){
  try{const response=await fetch('remote-config.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Configuration unavailable');this.config=await response.json();localStorage.setItem('tc.remoteConfig',JSON.stringify(this.config));}
  catch{this.config=JSON.parse(localStorage.getItem('tc.remoteConfig')||'{"enabled":false}');}
 },
 async request(action,payload={},pass=localStorage.getItem('tc.pass')){
  if(!this.enabled)throw Error('Remote trip editing is not configured');
  const salt=Uint8Array.from(atob(this.config.salt),c=>c.charCodeAt(0)),encoder=new TextEncoder();
  const base=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:250000,hash:'SHA-256'},base,{name:'HMAC',hash:'SHA-256',length:256},false,['sign']);
  const req={action,ts:Date.now(),nonce:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),payload:JSON.stringify(payload)};
  const signature=await crypto.subtle.sign('HMAC',key,encoder.encode(req.action+'\n'+req.ts+'\n'+req.nonce+'\n'+req.payload));req.signature=btoa(String.fromCharCode(...new Uint8Array(signature)));
  const response=await fetch(this.config.url,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(req),signal:AbortSignal.timeout(45000)});
  let result;try{result=await response.json();}catch{throw Error('Google authorization is needed for trip sync');}
  if(!result.ok){const err=Error(result.error||'Trip save failed');err.conflict=result.conflict;throw err;}return result;
 },
 pending(){return JSON.parse(localStorage.getItem('tc.remotePending')||'[]');},
 key(id,kind){return id===PRIMARY_TRIP?'tc.'+kind:'tc.trip.'+id+'.'+kind;},
 prefs(){
  const out={ticks:{},shifts:{},archived:JSON.parse(localStorage.getItem('tc.archivedTrips')||'{}')};
  tripList().forEach(e=>{const ticks=localStorage.getItem(this.key(e.id,'ticks'));if(ticks)out.ticks[e.id]=JSON.parse(ticks);const shifts={};e.data.days.forEach(d=>{const value=localStorage.getItem(this.key(e.id,'shift.'+d.id));if(value!==null)shifts[d.id]=Number(value);});if(Object.keys(shifts).length)out.shifts[e.id]=shifts;});return out;
 },
 apply(state){
  this.last=state;localStorage.setItem('tc.remoteRevision',String(state.revision));localStorage.setItem('tc.remoteNotes',state.notes||'');
  const pending=this.pending();let visible=state;try{if(pending.length)visible=applyOps_(state,pending);}catch{return;}
  localStorage.setItem('tc.remoteNotes',visible.notes||'');localStorage.setItem(LS.data,JSON.stringify(visible.bundle));localStorage.setItem(LS.synced,nowStamp());
  for(const [id,ticks] of Object.entries(visible.devices.ticks||{}))localStorage.setItem(this.key(id,'ticks'),JSON.stringify(ticks));
  for(const [id,shifts] of Object.entries(visible.devices.shifts||{}))for(const [day,value] of Object.entries(shifts))localStorage.setItem(this.key(id,'shift.'+day),String(value));
  localStorage.setItem('tc.archivedTrips',JSON.stringify(visible.devices.archived||{}));applyPublished(visible.bundle);render();
 },
 async read(pass){const state=await this.request('get',{},pass);this.last=state;return state;},
 async sync(pass){if(this.syncPromise)return this.syncPromise;this.syncPromise=this.performSync(pass);try{return await this.syncPromise;}finally{this.syncPromise=null;}},
 async performSync(pass){
  let state=await this.read(pass);
  if(!localStorage.getItem('tc.remoteSeeded')&&publishedTrips){
   const local=this.prefs(),merged=JSON.parse(JSON.stringify(state.devices));localStorage.setItem('tc.preRemotePrefs',JSON.stringify(local));
   for(const kind of ['ticks','shifts','archived']){merged[kind]||={};for(const [id,value] of Object.entries(local[kind]))if(merged[kind][id]===undefined)merged[kind][id]=value;}
   if(!same_(merged,state.devices))state=await this.request('mutate',{ops:[{kind:'device',tripId:PRIMARY_TRIP,fields:merged,before:state.devices}]},pass);
   localStorage.setItem('tc.remoteSeeded','1');
  }
  const batch=this.pending();
  if(batch.length){
   try{state=await this.request('mutate',{ops:batch},pass);localStorage.setItem('tc.remotePending',JSON.stringify(this.pending().slice(batch.length)));}
   catch(err){if(err.conflict){this.conflict=err.conflict;this.last=state;render();}throw err;}
  }
  this.apply(state);return state;
 },
 queue(ops){
  if(ops.some(op=>op.kind==='notes'))localStorage.setItem('tc.remoteNotes',ops.filter(op=>op.kind==='notes').at(-1).fields.notes);
  localStorage.setItem('tc.remotePending',JSON.stringify(this.pending().concat(ops)));localStorage.setItem(LS.data,JSON.stringify(publishedTrips));
  if(!navigator.onLine){banner('warn','Saved on this device. Changes will sync when you are online.');return;}
  this.flush();
 },
 async flush(){if(this.saving)return;this.saving=true;try{await this.sync(localStorage.getItem(LS.pass));this.failures=0;banner('ok','Trip saved and synchronized.');}catch(e){this.failures=(this.failures||0)+1;banner('warn',e.message+' Your changes are kept on this device.');}finally{this.saving=false;if(!this.conflict&&this.pending().length&&navigator.onLine&&(this.failures||0)<4)setTimeout(()=>this.flush(),Math.min(60000,1000*2**(this.failures||0)));}},
 queueDevice(){if(!this.editable)return;const next=this.prefs();let before=this.last.devices;try{before=applyOps_(this.last,this.pending()).devices;}catch{}this.queue([{kind:'device',tripId:PRIMARY_TRIP,fields:next,before:JSON.parse(JSON.stringify(before))}]);},
 async resolve(useMine){
  const fresh=await this.read(localStorage.getItem(LS.pass)),ops=this.pending();localStorage.setItem('tc.conflictBackup',JSON.stringify(ops));
  if(useMine){for(const op of ops)if(op.kind!=='addTrip'){const target=target_(fresh,op);op.before=Object.fromEntries(Object.keys(op.fields).map(k=>[k,target[k]]));}localStorage.setItem('tc.remotePending',JSON.stringify(ops));}
  else localStorage.setItem('tc.remotePending','[]');this.conflict=null;this.apply(fresh);if(useMine)await this.flush();else banner('ok','Latest trip loaded. Previous edits were kept on this device for recovery.');
 },
 showConflict(v){
  if(!this.conflict)return;const c=this.conflict;
  v.append(el('section',{class:'card remote-conflict'},el('h2',{},'This value changed elsewhere'),el('p',{},'Latest: '+String(c.current??'')),el('p',{},'Your edit: '+String(c.requested??'')),el('div',{class:'acts'},iact('button',{type:'button',onclick:()=>this.resolve(true)},'save','Keep my edit'),iact('button',{type:'button',onclick:()=>this.resolve(false)},'reset','Use latest value'))));
 },
 openForm(kind,target){this.form={kind,target,scroll:window.scrollY};render();window.scrollTo(0,0);},
 closeForm(){const scroll=this.form?.scroll||0;this.form=null;render();window.scrollTo(0,scroll);},
 renderForm(v){
  const formState=this.form,kind=formState.kind;
  const form=el('form',{class:'card remote-form'}),fields={};
  form.append(iact('button',{type:'button',onclick:()=>this.closeForm()},'back','Back'),el('h2',{},kind==='stop'?'Edit stop':kind==='trip'?'New trip':'Trip notes'));
  const input=(key,label,value,textarea=false)=>{const id='remote-'+key,control=el(textarea?'textarea':'input',{id,type:'text',name:key});control.value=value||'';fields[key]=control;form.append(el('label',{for:id},label),control);};
  if(kind==='stop'){
   const {day,stop}=formState.target,p=place(stop.p);const reserved=scheduleFixedReason(trip,stop)==='Reservation';input('time','Planned time',reserved?toTime(daySchedule(day).rows.find(r=>r.stop===stop).start):stop.t);fields.time.type='time';fields.time.disabled=reserved;input('text','Stop',stop.text,true);
   if(p){input('name','Place',p.name);input('address','Address',p.address||'');}
  }else if(kind==='trip'){input('title','Trip name','');input('dates','Dates','');input('notes','Notes','',true);}
  else input('notes','Trip notes',localStorage.getItem('tc.remoteNotes')||this.last.notes||'',true);
  form.append(iact('button',{type:'submit'},'save','Save'));
  form.addEventListener('submit',e=>{
   e.preventDefault();const ops=[];
   if(kind==='stop'){
    const {day,stop}=formState.target;if(!fields.time.value){banner('warn','Enter a valid time.');return;}if(!fields.text.value.trim()){banner('warn','Enter the stop description.');return;}
    const time=fields.time.disabled?stop.t:fields.time.value;
    const next={t:time,text:fields.text.value.trim()},before={t:stop.t,text:stop.text};ops.push({kind:'stop',tripId:activeTripId,dayId:day.id,stopId:stop.id,fields:next,before});Object.assign(stop,next);
    const p=place(stop.p);if(p){const next={name:fields.name.value.trim(),address:fields.address.value.trim()};ops.push({kind:'place',tripId:activeTripId,placeId:stop.p,fields:next,before:{name:p.name,address:p.address}});Object.assign(p,next);}
   }else if(kind==='trip'){
    if(!fields.title.value.trim()){banner('warn','Enter the trip name.');return;}
    const data={trip:{id:crypto.randomUUID(),title:fields.title.value.trim(),dates:fields.dates.value.trim(),notes:fields.notes.value,archived:false},days:[],places:{},bookings:[],todo:[]};ops.push({kind:'addTrip',data});(publishedTrips.library||(publishedTrips.library=[])).push(data);
   }else ops.push({kind:'notes',tripId:PRIMARY_TRIP,fields:{notes:fields.notes.value},before:{notes:localStorage.getItem('tc.remoteNotes')||this.last.notes||''}});
   this.closeForm();this.queue(ops);
  });v.append(form);
 }
};
TripsRemote.ready=TripsRemote.load();
window.addEventListener('online',()=>{if(TripsRemote.enabled&&TripsRemote.pending().length)TripsRemote.flush();});
