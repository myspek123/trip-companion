/* Day scheduling is device-local. The downloaded itinerary and booking records are never rewritten. */
const scheduleMinutes = value => {
  const match=String(value??'').trim().replace(/^(\d{1,2})h$/i,'$1:00').replace(/^(\d{1,2})\s*(am|pm)$/i,'$1:00 $2').match(/^(\d{1,2})[:h.](\d{2})\s*(am|pm)?$/i);
  if(!match)return null;
  let h=Number(match[1]),m=Number(match[2]);
  if(match[3]){if(h<1||h>12)return null;h=h%12+(match[3].toLowerCase()==='pm'?12:0);}
  return h<24&&m<60?h*60+m:null;
};
function scheduleTime(value){
  const day=Math.floor(value/1440),m=((value%1440)+1440)%1440;
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')+(day?` (${day>0?'+':''}${day}d)`:'');
}
function scheduleKey(day,stop){return String(stop.id||day.id+'-'+day.stops.indexOf(stop));}
function scheduleBookingDays(bundle,booking){
  if(booking.dayId)return bundle.days.filter(d=>d.id===booking.dayId).map(d=>d.id);
  const text=String(booking.date||'')+' '+String(booking.when||'');
  const dates=[];
  for(const m of text.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g))dates.push([+m[3],+m[2],+m[1]]);
  const withoutIso=text.replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g,'');
  for(const m of withoutIso.matchAll(/\b(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\b/g))dates.push([+m[1],+m[2],m[3]?+m[3]+(m[3].length===2?2000:0):null]);
  const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  for(const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})(?:\s+(\d{4}))?\b/gi)){
    const month=months.indexOf(m[2].slice(0,3).toLowerCase())+1;if(month)dates.push([+m[1],month,m[3]?+m[3]:null]);
  }
  for(const m of text.matchAll(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/gi)){
    const month=months.indexOf(m[1].slice(0,3).toLowerCase())+1;if(month)dates.push([+m[2],month,m[3]?+m[3]:null]);
  }
  const valid=dates.filter(([d,m])=>d>=1&&d<=31&&m>=1&&m<=12);
  if(!valid.length)return null;
  return bundle.days.filter(d=>{const [y,m,n]=String(d.date||'').split('-').map(Number);return valid.some(([dd,mm,yy])=>dd===n&&mm===m&&(!yy||yy===y));}).map(d=>d.id);
}
function scheduleBookingTime(booking){
  const explicit=scheduleMinutes(booking.startTime??booking.time??booking.t);if(explicit!==null)return explicit;
  const when=String(booking.when||'');
  const times=[...when.matchAll(/\b(?:\d{1,2}(?::\d{2}|h(?:\d{2})?)\s*(?:am|pm)?|\d{1,2}(?:\.\d{2})?\s*(?:am|pm))\b/gi)].map(m=>scheduleMinutes(m[0])).filter(t=>t!==null);
  const unique=[...new Set(times)];
  return unique.length===1?unique[0]:unique.length===2&&/\d{1,2}[:h]\d{2}\s*(?:am|pm)?\s*(?:-|–|to)\s*\d{1,2}[:h]\d{2}/i.test(when)?unique[0]:null;
}
function scheduleBookingAnchors(bundle){
  const all=bundle.days.flatMap(day=>day.stops.map(stop=>({day,stop,key:scheduleKey(day,stop)})));
  const anchors=new Map(),unmatched=[];
  for(const booking of bundle.bookings||[]){
    if(/cancel|pending|unconfirmed|not booked|to book/i.test(String(booking.status||''))||booking.confirmed===false||booking.booked===false)continue;
    const days=scheduleBookingDays(bundle,booking),time=scheduleBookingTime(booking);
    const explicit=booking.stopId||booking.stop;
    const title=String(booking.title||'').trim().toLowerCase();
    const linked=all.filter(({day,stop,key})=>(days===null||days.includes(day.id))&&(
      explicit?String(explicit)===key:(booking.id&&(stop.bookingId===booking.id||stop.reservationId===booking.id))||(booking.place&&stop.p===booking.place)||(!booking.place&&title&&(title===String(bundle.places[stop.p]?.name||'').trim().toLowerCase()||title===String(stop.text||'').trim().toLowerCase()))));
    // Avoid confusing a multi-day hotel stay or multiple visits to the same place with a timed reservation.
    let candidates=linked;
    if(candidates.length>1&&time!==null){const exact=candidates.filter(({stop})=>scheduleMinutes(stop.t)===time);if(exact.length)candidates=exact;}
    if(candidates.length===1&&(time!==null||explicit||booking.id&&(candidates[0].stop.bookingId===booking.id||candidates[0].stop.reservationId===booking.id))){
      const {stop}=candidates[0],value=time??scheduleMinutes(stop.t);
      if(value!==null){if(anchors.has(stop)&&anchors.get(stop)!==value)unmatched.push(booking);else anchors.set(stop,value);}
    }else if(time!==null||explicit)unmatched.push(booking);
  }
  return {anchors,unmatched};
}
function scheduleFixedReason(bundle,stop,bookings=scheduleBookingAnchors(bundle)){
  const p=bundle.places[stop.p];
  if(bookings.anchors.has(stop)||stop.booked===true||stop.reserved===true||stop.confirmed===true||stop.reservation?.confirmed===true||(/\b(booked|reserved|confirmed)\b/i.test(stop.text||'')&&!/\b(not|unconfirmed|to be|not yet|if)\s+(?:yet\s+)?(?:booked|reserved|confirmed)\b/i.test(stop.text||'')))return 'Reservation';
  if(stop.fixed===true||stop.type==='air'||p?.type==='air'||/^Check out by\b|^Return the car$/i.test(stop.text||''))return 'Fixed time';
  return '';
}
function scheduleDuration(value,fallback=0){return typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.min(1440,Math.round(value)):fallback;}
function buildDaySchedule(bundle,day,shift=0,prefs={}){
  const bookings=scheduleBookingAnchors(bundle),settings=prefs.stops||{},original=day.stops.map(stop=>{
    const key=scheduleKey(day,stop),pref=settings[key]||{},reason=scheduleFixedReason(bundle,stop,bookings),base=scheduleMinutes(stop.t)??0;
    const locked=reason?bookings.anchors.get(stop)??scheduleMinutes(stop.reservation?.time??stop.reservation?.startTime)??base:scheduleMinutes(pref.lockedAt);
    return {key,stop,pref,base,locked,reason:reason||(locked!==null?'Manually locked':''),skipped:!reason&&locked===null&&pref.skipped===true,conflicts:[]};
  });
  const originals=new Map(original.map(r=>[r.key,r])),order=[...new Set((Array.isArray(prefs.order)?prefs.order:[]).filter(k=>originals.has(k)))];
  original.forEach(r=>{if(!order.includes(r.key))order.push(r.key);});
  const required=r=>!r.skipped&&(!r.stop.opt||r.locked!==null);
  for(let i=0;i<original.length;i++){
    const row=original[i],next=original.slice(i+1).find(r=>!r.stop.opt||r.locked!==null);
    const gap=next?Math.max(0,next.base-row.base):0;
    const travel=scheduleDuration(row.stop.travelMinutes??row.stop.travelMin,0);
    row.duration=scheduleDuration(row.pref.duration,scheduleDuration(row.stop.durationMinutes??row.stop.durationMin??row.stop.duration,Math.max(0,gap-travel)));
    row.travel=scheduleDuration(row.pref.travel,travel);
    row.estimated=row.pref.duration===undefined&&row.stop.durationMinutes===undefined&&row.stop.durationMin===undefined&&row.stop.duration===undefined;
  }
  const first=original.find(r=>required(r)&&r.locked===null)||original.find(r=>!r.skipped&&r.locked===null);
  const base=first?.base??null,start=base===null?null:base+(Number.isFinite(shift)?shift:0);
  const rows=order.map(k=>originals.get(k));let previous=null,firstFlexible=true;
  for(const row of rows){
    const adjustment=Number.isFinite(row.pref.adjustment)?row.pref.adjustment:0;
    if(row.locked!==null)row.start=row.locked;
    else if(!required(row))row.start=row.base+(previous?previous.start-previous.base:shift)+adjustment;
    else {const movedAfterAnchor=firstFlexible&&previous&&original.indexOf(previous)>original.indexOf(first);row.start=(firstFlexible?(movedAfterAnchor?Math.max(start,previous.end):start):previous?previous.end:row.base+shift)+adjustment;firstFlexible=false;}
    row.end=row.start+row.duration+row.travel;
    if(required(row))previous=row;
  }
  const add=(row,message)=>{if(!row.conflicts.includes(message))row.conflicts.push(message);};
  const main=rows.filter(required);
  main.forEach((row,i)=>{
    if(row.start<0||row.start>=1440||row.end>1440)add(row,'Outside this day');
    // Check every earlier required stop, not only the immediately adjacent one.
    for(const before of main.slice(0,i)){
      if(before.end>row.start){const minutes=before.end-row.start;
        add(before,`${minutes} min conflict with ${row.stop.text}`);
        add(row,`${minutes} min conflict with ${before.stop.text}`);
      }
    }
  });
  return {rows,base,start,unmatched:bookings.unmatched,conflicts:main.filter(r=>r.conflicts.length).length};
}
