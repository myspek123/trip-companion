/* Trip changes are data, never executable code. */
function tripEntries_(b){return [{id:'portugal-2026-12',data:b}].concat((b.library||[]).map(x=>({id:x.trip.id,data:x})));}
function initializeIds_(b){tripEntries_(b).forEach(e=>e.data.days.forEach(d=>d.stops.forEach((s,i)=>{if(!s.id)s.id=d.id+'-'+i;})));return b;}
function same_(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function target_(s,o){
 const e=tripEntries_(s.bundle).find(e=>e.id===o.tripId);if(!e)throw Error('Trip not found');
 if(o.kind==='trip')return e.data.trip;
 if(o.kind==='stop'){const d=e.data.days.find(d=>d.id===o.dayId),p=d&&d.stops.find(s=>s.id===o.stopId);if(!p)throw Error('Stop not found');return p;}
 if(o.kind==='place'){if(!e.data.places[o.placeId])throw Error('Place not found');return e.data.places[o.placeId];}
 if(o.kind==='notes')return s;if(o.kind==='device')return s.devices;throw Error('Unsupported change');
}
function applyOps_(state,ops){
 if(!Array.isArray(ops)||ops.length>100)throw Error('Too many changes');const s=JSON.parse(JSON.stringify(state));
 const allowed={trip:['title','dates','notes','archived'],stop:['t','text','opt','fixed'],place:['name','address','hours','phone','web'],notes:['notes'],device:['ticks','shifts','archived']};
 ops.forEach(o=>{
  if(o.kind==='addTrip'){const d=o.data;if(!d||!d.trip||!d.trip.id||!d.trip.title||tripEntries_(s.bundle).some(e=>e.id===d.trip.id)||!Array.isArray(d.days)||!d.places||!Array.isArray(d.bookings)||!Array.isArray(d.todo))throw Error('Invalid or duplicate trip');(s.bundle.library||(s.bundle.library=[])).push(d);return;}
  const target=target_(s,o),before=o.before||{};Object.keys(o.fields||{}).forEach(k=>{
   if(!(allowed[o.kind]||[]).includes(k))throw Error('Field cannot be edited here');const value=o.fields[k];
   if(!same_(target[k],before[k])&&!same_(target[k],value)){const err=Error('Changed elsewhere. Your edit has been kept.');err.conflict={kind:o.kind,field:k,current:target[k],requested:value};throw err;}
   if(o.kind!=='device'&&typeof value!=='string'&&typeof value!=='boolean')throw Error('Invalid value');
   if(typeof value==='string'&&value.length>20000)throw Error('Text is too long');
   if(k==='t'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))throw Error('Use a valid time');
   if(k==='web'&&value&&!/^https?:\/\//i.test(value))throw Error('Website must use https or http');target[k]=value;
  });
 });return s;
}
function planRows_(s){const rows=[];tripEntries_(s.bundle).forEach(e=>e.data.days.forEach(d=>d.stops.forEach(t=>{const p=e.data.places[t.p]||{};rows.push([e.data.trip.title,d.label,t.t,t.text,p.name||'',p.address||'',!!t.opt,!!t.fixed||t.type==='air'||p.type==='air',e.id,d.id,t.id,t.p||'']);})));return rows;}
function opsFromRows_(state,rows){
 const originals=planRows_(state),lookup={},seen={},ops=[];originals.forEach(r=>lookup[r[8]+':'+r[9]+':'+r[10]]=r);
 rows.forEach(r=>{if(r.every(v=>v===''))return;const key=r[8]+':'+r[9]+':'+r[10],old=lookup[key];if(!old||seen[key])throw Error('Missing or duplicate trip row ID');seen[key]=true;
  const fields={},before={};[[2,'t'],[3,'text'],[6,'opt']].forEach(([i,k])=>{const v=i===6?(r[i]===true||String(r[i]).toLowerCase()==='true'):String(r[i]);if(!same_(v,old[i])){fields[k]=v;before[k]=old[i];}});
  if(Object.keys(fields).length)ops.push({kind:'stop',tripId:r[8],dayId:r[9],stopId:r[10],fields,before});
  if(r[11]){const fields={},before={};[[4,'name'],[5,'address']].forEach(([i,k])=>{if(String(r[i])!==old[i]){fields[k]=String(r[i]);before[k]=old[i];}});if(Object.keys(fields).length)ops.push({kind:'place',tripId:r[8],placeId:r[11],fields,before});}
 });if(Object.keys(seen).length!==originals.length)throw Error('A stop row was removed. Restore it; your saved plan was kept.');return ops;
}
