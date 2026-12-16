const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const key=crypto.randomBytes(32),used=new Map();let reads=0;
const ctx={console,tripsPrivateConfig_:()=>({authKey:key.toString('base64'),writeUntil:'2026-12-27T23:59:59Z'}),PropertiesService:{getScriptProperties:()=>({getProperty:()=>null})},ContentService:{MimeType:{JSON:'json'},createTextOutput:t=>({text:t,setMimeType(){return this;}})},CacheService:{getScriptCache:()=>({get:k=>used.get(k),put:(k,v)=>used.set(k,v)})},Utilities:{base64Encode:v=>Buffer.from(v).toString('base64'),base64Decode:v=>Buffer.from(v,'base64'),newBlob:v=>({getBytes:()=>Buffer.from(v)}),computeHmacSha256Signature:(value,k)=>crypto.createHmac('sha256',k).update(Buffer.from(value)).digest()}};
vm.createContext(ctx);for(const path of ['server/Model.gs','server/Code.gs'])vm.runInContext(fs.readFileSync(path,'utf8'),ctx);
let count=0;function check(label,fn){fn();count++;console.log('PASS '+label);}
const bundle={trip:{title:'Synthetic trip'},days:[{id:'d1',label:'Day',stops:[{t:'09:00',text:'Walk',p:'p'}]}],places:{p:{name:'Place',address:'Address'}},bookings:[{lines:['Private synthetic reservation']}],todo:[],library:[]};
let state={bundle:ctx.initializeIds_(bundle),revision:1,devices:{ticks:{},shifts:{},archived:{}},notes:''};
const op={kind:'stop',tripId:'portugal-2026-12',dayId:'d1',stopId:'d1-0',fields:{t:'10:00'},before:{t:'09:00'}};
check('planned time edits preserve private bookings and original snapshot',()=>{let next=ctx.applyOps_(state,[op]);assert.equal(next.bundle.days[0].stops[0].t,'10:00');assert.equal(state.bundle.days[0].stops[0].t,'09:00');assert.equal(next.bundle.bookings[0].lines[0],state.bundle.bookings[0].lines[0]);});
check('conflicting concurrent edit is refused',()=>assert.throws(()=>ctx.applyOps_(ctx.applyOps_(state,[op]),[{...op,fields:{t:'11:00'}}]),/Changed elsewhere/));
check('unrelated concurrent edit can merge',()=>{let s=ctx.applyOps_(state,[op]);s=ctx.applyOps_(s,[{...op,fields:{text:'New walk'},before:{text:'Walk'}}]);assert.equal(s.bundle.days[0].stops[0].text,'New walk');});
check('invalid time is refused',()=>assert.throws(()=>ctx.applyOps_(state,[{...op,fields:{t:'99:10'}}]),/valid time/));
check('booking credential edits are not exposed through trip operations',()=>assert.throws(()=>ctx.applyOps_(state,[{...op,fields:{bookings:[]}}]),/Field cannot/));
check('script URLs cannot be injected into place links',()=>assert.throws(()=>ctx.applyOps_(state,[{kind:'place',tripId:op.tripId,placeId:'p',fields:{web:'javascript:alert(1)'},before:{}}]),/Website/));
check('Sheet reflects its original stable row IDs',()=>assert.equal(ctx.opsFromRows_(state,ctx.planRows_(state)).length,0));
check('Sheet edit becomes an authenticated model operation',()=>{let rows=ctx.planRows_(state);rows[0][2]='10:00';assert.equal(ctx.applyOps_(state,ctx.opsFromRows_(state,rows)).bundle.days[0].stops[0].t,'10:00');});
check('missing Sheet rows cannot delete the saved plan',()=>assert.throws(()=>ctx.opsFromRows_(state,[]),/row was removed/));
check('duplicate Sheet rows are refused',()=>{let rows=ctx.planRows_(state);assert.throws(()=>ctx.opsFromRows_(state,[rows[0],rows[0]]),/duplicate/);});
function signed(){let r={action:'get',ts:Date.now(),nonce:crypto.randomBytes(16).toString('hex'),payload:'{}'};r.signature=crypto.createHmac('sha256',key).update(r.action+'\n'+r.ts+'\n'+r.nonce+'\n'+r.payload).digest('base64');return r;}
check('valid signed request is accepted',()=>ctx.verify_(signed()));
check('tampered payload is refused',()=>{let r=signed();r.payload='{"x":1}';assert.throws(()=>ctx.verify_(r),/Sign in/);});
check('replayed request is refused',()=>{let r=signed();ctx.verify_(r);assert.throws(()=>ctx.verify_(r),/already received/);});
check('invalid timestamp is refused',()=>{let r=signed();r.ts='invalid';assert.throws(()=>ctx.verify_(r),/Sign in/);});
check('unauthenticated requests cannot read trip storage',()=>{ctx.load_=()=>{reads++;return state;};let r=signed();r.signature='wrong';let out=JSON.parse(ctx.doPost({postData:{contents:JSON.stringify(r)}}).text);assert.equal(out.ok,false);assert.equal(reads,0);assert(!JSON.stringify(out).includes('Private synthetic reservation'));});
console.log(count+' remote service checks passed');
