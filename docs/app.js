/* Trip companion: offline trip plan. Data is encrypted in data.enc.json and kept on the phone after unlock. */
"use strict";

const LS = {
  data: "tc.data", pass: "tc.pass", synced: "tc.synced", nav: "tc.nav", tab: "tc.tab", day: "tc.day",
  shift: id => "tc.shift." + id, ticks: "tc.ticks",
};
const ICON = {air: "✈️", car: "🚗", hist: "🏛️", church: "⛪", castle: "🏰", food: "🍴", walk: "🚶", view: "📷",
  tram: "🚋", jew: "✡️", shop: "📚", home: "🏠", music: "🎵", ruin: "🏚️", park: "🅿️", bus: "🚌", beach: "🏖️",
  art: "🎨", xmas: "🎄", fuel: "⛽"};
const GREY = "#7A7A7A", HOME = "#222222";

let trip = null;
let liveMap = null;
let mapScope = "all";
let returnHash = "";
let state = {tab: localStorage.getItem(LS.tab) || "days", day: localStorage.getItem(LS.day) || "", open: null};

const $ = id => document.getElementById(id);
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style") e.setAttribute("style", v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}

/* ---------- crypto ---------- */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function decrypt(blob, pass) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({name: "PBKDF2", salt: b64(blob.salt), iterations: blob.iter, hash: "SHA-256"},
    base, {name: "AES-GCM", length: 256}, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({name: "AES-GCM", iv: b64(blob.iv)}, key, b64(blob.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function fetchBlob() {
  const r = await fetch("data.enc.json?t=" + Date.now(), {cache: "no-store"});
  if (!r.ok) throw new Error("The plan file could not be loaded (" + r.status + ").");
  if (r.headers.get("X-From-Cache")) throw new Error("offline");
  return r.json();
}

/* ---------- helpers ---------- */
function banner(kind, text) {
  const b = $("banner");
  if (!text) { b.hidden = true; return; }
  b.className = "banner " + kind; b.textContent = text; b.hidden = false;
}
const pad = n => String(n).padStart(2, "0");
const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const toTime = m => { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); };
function nowStamp() { const d = new Date(); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
function navPref() { return localStorage.getItem(LS.nav) || "google"; }
/* Search ignores accents and case: "belem" finds Belém, "padrao" finds Padrão. */
function fold(t) { return String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(); }
function place(id) { return id ? trip.places[id] : null; }
function gmapsUrl(p) {
  const q = p.address ? p.name + ", " + p.address : p.lat + "," + p.lon;
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(q);
}
function wazeUrl(p) { return `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes`; }
function telUrl(n) { return "tel:" + n.replace(/[^+\d]/g, ""); }
function fmtPhone(n) { const d = n.replace(/[^+\d]/g, ""); const m = d.match(/^\+351(\d{3})(\d{3})(\d{3})$/); return m ? `+351 ${m[1]} ${m[2]} ${m[3]}` : n; }
function navButtons(p) {
  const g = el("a", {class: "act", href: gmapsUrl(p), target: "_blank", rel: "noopener", title: "Open in Google Maps", "aria-label": "Open in Google Maps"}, "📍 Google Maps");
  const w = el("a", {class: "act", href: wazeUrl(p), target: "_blank", rel: "noopener", title: "Open in Waze", "aria-label": "Open in Waze"}, "🚘 Waze");
  return navPref() === "waze" ? [w, g] : [g, w];
}
function dayRoute(day) {
  const pts = [];
  for (const s of day.stops) {
    if (s.opt || !s.p) continue;
    const p = place(s.p);
    const v = p.lat + "," + p.lon;
    if (pts[pts.length - 1] !== v) pts.push(v);
  }
  if (pts.length < 2) return null;
  const mid = pts.slice(1, -1).slice(0, 9);
  let u = "https://www.google.com/maps/dir/?api=1&origin=" + pts[0] + "&destination=" + pts[pts.length - 1] + "&travelmode=" + (day.travel || "driving");
  if (mid.length) u += "&waypoints=" + encodeURIComponent(mid.join("|"));
  return u;
}
function markerColor(day, s) {
  const p = place(s.p);
  if (s.n === "H" && p && p.type === "home") return HOME;
  return s.opt ? GREY : day.color;
}

/* ---------- views ---------- */
function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === state.tab));
  const open = trip.todo.filter(t => !ticks()[t.id]).length;
  const c = $("todo-count"); c.textContent = open; c.hidden = !open;
  if (liveMap) { liveMap.remove(); liveMap = null; }
  const v = $("view"); v.replaceChildren();
  const route = location.hash.match(/^#place\/([^/]+)(?:\/(.*))?$/);
  if (route && place(decodeURIComponent(route[1]))) { renderPlace(v, decodeURIComponent(route[1]), decodeURIComponent(route[2] || "")); return; }
  ({map: renderMap, days: renderDays, bookings: renderBookings, todo: renderTodo, settings: renderSettings})[state.tab](v);
}

function defaultDay() {
  const today = new Date().toISOString().slice(0, 10);
  const d = trip.days.find(d => d.date === today);
  return (d || trip.days[0]).id;
}

function renderDays(v) {
  if (!trip.days.some(d => d.id === state.day)) state.day = defaultDay();
  const chips = el("div", {class: "daychips", role: "tablist"});
  trip.days.forEach((d, i) => {
    const active = d.id === state.day;
    chips.append(el("button", {type: "button", class: active ? "active" : "", style: active ? `background:${d.color};border-color:${d.color}` : "",
      onclick: () => { state.day = d.id; state.open = null; localStorage.setItem(LS.day, d.id); render(); }},
      "Day " + (i + 1), el("br"), d.label));
  });
  v.append(chips);
  const day = trip.days.find(d => d.id === state.day);
  const shift = Number(localStorage.getItem(LS.shift(day.id)) || 0);
  const base = toMin(day.stops[0].t);

  const startInput = el("input", {type: "time", value: toTime(base + shift), "aria-label": "Start time of the day"});
  startInput.addEventListener("change", () => {
    if (!startInput.value) return;
    const s = toMin(startInput.value) - base;
    localStorage.setItem(LS.shift(day.id), String(s));
    render();
  });
  const head = el("div", {class: "card"},
    el("div", {class: "dayhead"},
      el("h2", {style: `color:${day.color}`}, day.label + "  " + day.title),
      el("div", {class: "start"}, el("span", {}, "Start"), startInput,
        shift ? el("button", {type: "button", class: "act", title: "Back to the planned times", "aria-label": "Back to the planned times",
          onclick: () => { localStorage.removeItem(LS.shift(day.id)); render(); }}, "↺") : null)),
    el("div", {class: "acts"},
      el("button", {class:"act",type:"button",title:"Map of the day",onclick:()=>{mapScope=day.id;switchTab("map");}}, "Map"),
      el("button", {class:"act",type:"button",onclick:()=>{mapScope=day.id;switchTab("map");}}, "Routes"),
      day.audio ? el("a", {class: "act", href: day.audio, target: "_blank", rel: "noopener", title: "Listen to the stories of the day", "aria-label": "Listen to the stories of the day"}, "🎧 Listen") : null,
      el("button", {class: "act", type: "button", title: "Send this day to another phone", "aria-label": "Send this day to another phone", onclick: () => shareDay(day)}, "📤 Share"),
      el("a", {class: "act", href: "https://wa.me/?text=" + encodeURIComponent(dayShareText(day)), target: "_blank", rel: "noopener", title: "Send this day on WhatsApp", "aria-label": "Send this day on WhatsApp"}, "💬 WhatsApp")));
  v.append(head);
  if (shift) v.append(el("p", {class:"banner warn"}, "Suggested visit times shifted. Flights, car return, opening hours and any reserved entry times stay fixed. Check these before leaving."));

  const list = el("ul", {class: "stops"});
  day.stops.forEach((s, i) => {
    const p = place(s.p);
    const typ = s.type || (p ? p.type : "walk");
    const key = day.id + ":" + i;
    const li = el("li", {class: "stop" + (s.opt ? " opt" : "")});
    li.append(el("button", {type: "button", "aria-expanded": state.open === key ? "true" : "false",
      title: p ? p.name + ": " + (p.what || s.text) : s.text, onclick: () => { if (p) openPlace(s.p, key); else { state.open = state.open === key ? null : key; render(); } }},
      el("span", {class: "ic", "aria-hidden": "true"}, ICON[typ] || "•"),
      s.n ? el("span", {class: "badge", style: `background:${markerColor(day, s)}`}, s.n) : el("span"),
      el("span", {class: "time"}, toTime(toMin(s.t) + shift)),
      el("span", {class: "txt"}, s.text)));
    if (state.open === key) li.append(detail(p, s));
    list.append(li);
  });
  v.append(el("div", {class: "card"}, list));
}

function detail(p, s) {
  const d = el("div", {class: "detail"});
  if(s && s.text) d.append(el("p", {class:"muted"}, s.text));
  if (!p) { d.append(el("p", {class: "muted"}, "No place details for this item.")); return d; }
  if (p.what) d.append(el("p", {}, p.what));
  const facts = el("dl", {class: "facts"});
  const add = (k, v) => { if (v) facts.append(el("dt", {}, k), el("dd", {}, v)); };
  add("Hours", p.hours);
  add("Price", p.price);
  if(p.address) add("Address", el("a", {href:gmapsUrl(p),target:"_blank",rel:"noopener"},p.address));
  if (p.phone) add("Phone", el("a", {href: telUrl(p.phone)}, fmtPhone(p.phone)));
  if (p.web) add("Web", el("a", {href: p.web, target: "_blank", rel: "noopener"}, p.web.replace(/^https?:\/\//, "").replace(/\/$/, "")));
  if (facts.childNodes.length) d.append(facts);
  if (p.story) {
    const st = el("details", {class: "story", open:true}, el("summary", {}, "History and stories"), el("p", {}, p.story));
    if (p.audio) st.append(el("p", {}, el("a", {href: p.audio, target: "_blank", rel: "noopener"}, "🎧 Listen")));
    d.append(st);
  } else if (p.audio) d.append(el("p", {}, el("a", {href: p.audio, target: "_blank", rel: "noopener"}, "🎧 Listen")));
  d.append(el("div", {class: "acts"}, navButtons(p)));
  return d;
}

function renderBookings(v) {
  for (const b of trip.bookings) {
    const p = place(b.place);
    v.append(el("div", {class: "card bk"},
      el("h2", {}, b.title),
      el("div", {class: "muted"}, b.when),
      el("ul", {class: "lines"}, b.lines.map(l => el("li", {}, l))),
      p && p.address ? el("p", {}, p.address) : null,
      el("div", {class: "acts"},
        b.phone ? el("a", {class: "act", href: telUrl(b.phone), title: "Call " + b.phone, "aria-label": "Call " + b.phone}, "📞 " + fmtPhone(b.phone)) : null,
        p ? navButtons(p) : null)));
  }
}

function ticks() { try { return JSON.parse(localStorage.getItem(LS.ticks) || "{}"); } catch { return {}; } }
function renderTodo(v) {
  const t = ticks();
  const ul = el("ul");
  for (const item of trip.todo) {
    const box = el("input", {type: "checkbox", id: "tk-" + item.id, checked: !!t[item.id]});
    box.addEventListener("change", () => { const x = ticks(); if (box.checked) x[item.id] = nowStamp(); else delete x[item.id]; localStorage.setItem(LS.ticks, JSON.stringify(x)); render(); });
    ul.append(el("li", {class: t[item.id] ? "done" : ""}, box,
      el("div", {},
        el("label", {for: "tk-" + item.id, class: "ttext", style: "text-transform:none;font-size:16px;font-weight:normal;color:inherit"}, item.text),
        el("div", {class: "acts"},
          item.url ? el("a", {class: "act", href: item.url, target: "_blank", rel: "noopener", title: "Open the booking site", "aria-label": "Open the booking site"}, "🔗 Book") : null,
          item.phone ? el("a", {class: "act", href: telUrl(item.phone), title: "Call " + item.phone, "aria-label": "Call " + item.phone}, "📞 " + fmtPhone(item.phone)) : null))));
  }
  v.append(el("div", {class: "card todo"}, el("h2", {}, "To book"), ul));
}

function renderSettings(v) {
  const seg = el("div", {class: "seg"});
  for (const [k, label] of [["google", "Google Maps"], ["waze", "Waze"]])
    seg.append(el("button", {type: "button", class: navPref() === k ? "active" : "", onclick: () => { localStorage.setItem(LS.nav, k); render(); }}, label));
  v.append(el("div", {class: "card"}, el("h2", {}, "Navigation app first"), seg));
  v.append(el("div", {class: "card"}, el("h2", {}, "Plan"),
    el("p", {}, "Plan version " + (trip.trip.updated || "")),
    el("p", {class: "muted"}, "Last downloaded " + (localStorage.getItem(LS.synced) || "never"))));
  v.append(el("div", {class: "card"}, el("h2", {}, "This phone"),
    el("button", {type: "button", class: "act danger", onclick: () => {
      if (!confirm("Remove the trip plan, your ticks and the passphrase from this phone? The plan stays online; you will need the passphrase to open it again.")) return;
      Object.keys(localStorage).filter(k => k.startsWith("tc.")).forEach(k => localStorage.removeItem(k));
      location.reload();
    }}, "🗑️ Remove the plan from this phone")));
}

/* ---------- sync and unlock ---------- */
async function sync(manual) {
  const pass = localStorage.getItem(LS.pass);
  if (!pass) return;
  if (!navigator.onLine) { if (manual) banner("warn", "No internet. Showing the plan saved on this phone."); return; }
  const btn = $("btn-sync"); btn.classList.add("busy"); btn.disabled = true;
  if (manual) banner("info", "Getting the latest plan...");
  try {
    const data = await decrypt(await fetchBlob(), pass);
    const changed = JSON.stringify(data) !== localStorage.getItem(LS.data);
    localStorage.setItem(LS.data, JSON.stringify(data));
    localStorage.setItem(LS.synced, nowStamp());
    trip = data; render();
    if (manual || changed) banner("ok", changed ? "The plan was updated." : "You have the latest plan.");
  } catch (e) {
    if (manual) banner("warn", (!navigator.onLine || e.message === "offline" || e.name === "TypeError") ? "No internet. Showing the plan saved on this phone." : "Could not get the latest plan: " + e.message);
  } finally { btn.classList.remove("busy"); btn.disabled = false; }
}

async function unlock(ev) {
  ev.preventDefault();
  const pass = $("pass").value.trim();
  if (!pass) { banner("warn", "Type the passphrase."); return; }
  banner("info", "Unlocking...");
  try {
    const data = await decrypt(await fetchBlob(), pass);
    localStorage.setItem(LS.pass, pass);
    localStorage.setItem(LS.data, JSON.stringify(data));
    localStorage.setItem(LS.synced, nowStamp());
    banner(null);
    start(data);
  } catch (e) {
    banner("err", e.name === "OperationError" ? "Wrong passphrase." : e.message === "offline" ? "No internet. Connect once to open the plan." : "Could not open the plan: " + e.message);
  }
}

function start(data) {
  trip = data;
  $("title").textContent = trip.trip.title;
  document.title = trip.trip.title + " | Trip companion";
  $("unlock").hidden = true; $("tabs").hidden = false;
  render();
}

document.addEventListener("DOMContentLoaded", () => {
  $("unlock-form").addEventListener("submit", unlock);
  $("btn-sync").addEventListener("click", () => localStorage.getItem(LS.pass) ? sync(true) : banner("warn", "Unlock the trip first."));
  document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("click", () => {
    switchTab(b.dataset.tab);
  }));
  const saved = localStorage.getItem(LS.data);
  if (saved) { try { start(JSON.parse(saved)); if (navigator.onLine) sync(false); } catch { banner("err","The saved plan could not be opened. Unlock again to download a fresh copy."); $("unlock").hidden=false; } }
  else $("unlock").hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => banner("warn", "Offline mode could not be switched on in this browser."));
});

function switchTab(tab) {
  state.tab=tab; state.open=null; localStorage.setItem(LS.tab,tab);
  history.pushState(null,"","#"+tab); banner(null); render(); window.scrollTo(0,0);
}
function openPlace(id,key="") {
  returnHash=location.hash || "#"+state.tab;
  history.pushState(null,"","#place/"+encodeURIComponent(id)+"/"+encodeURIComponent(key));
  render(); window.scrollTo(0,0);
}
window.addEventListener("popstate",()=>{
  if(!trip)return;
  const tab=location.hash.slice(1);
  if(["days","map","bookings","todo","settings"].includes(tab))state.tab=tab;
  render();
});
function renderPlace(v,id,key) {
  const p=place(id); const [dayId,index]=key.split(":");
  const day=trip.days.find(d=>d.id===dayId); const stop=day?.stops[Number(index)];
  v.append(el("button",{class:"act",onclick:()=>{if(returnHash)history.back();else switchTab("days");}},"Back"));
  v.append(el("article",{class:"place-page card"},el("h2",{},p.name),
    stop ? el("p",{class:"muted"},day.label+" | "+stopTime(day,stop)+(stop.opt?" | Optional":"")) : null,
    detail(p,stop),
    ...trip.bookings.filter(b=>b.place===id).map(b=>el("section",{},el("h3",{},b.title),el("p",{},b.when),el("ul",{},b.lines.map(x=>el("li",{},x)))))
  ));
}
function stopTime(day,s) { return toTime(toMin(s.t)+Number(localStorage.getItem(LS.shift(day.id))||0)); }
function routeUrls(day) {
  const pts=day.stops.filter(s=>!s.opt && place(s.p)).map(s=>place(s.p));
  const clean=pts.filter((p,i)=>!i || p.lat!==pts[i-1].lat || p.lon!==pts[i-1].lon);
  const urls=[];
  // Three waypoints is supported by mobile Google Maps. Every stop is retained.
  for(let i=0;i<clean.length-1;i+=4){
    const chunk=clean.slice(i,i+5); const coord=p=>p.lat+","+p.lon;
    const params=new URLSearchParams({api:"1",origin:coord(chunk[0]),destination:coord(chunk.at(-1)),travelmode:day.travel||"driving"});
    if(chunk.length>2)params.set("waypoints",chunk.slice(1,-1).map(coord).join("|"));
    urls.push("https://www.google.com/maps/dir/?"+params);
  }return urls;
}
function routeLinks(day) {
  return routeUrls(day).map((u,i)=>el("a",{class:"act",target:"_blank",rel:"noopener",href:u},"Google Maps | part "+(i+1)));
}
/* Plain-text day summary for WhatsApp or the phone's share menu. No booking numbers or PINs. */
function dayShareText(day) {
  const i=trip.days.indexOf(day)+1;
  const lines=[`${trip.trip.title} trip, day ${i}, ${day.label}: ${day.title}`,""];
  for(const s of day.stops){
    const p=place(s.p);
    lines.push(`${stopTime(day,s)}  ${s.n?s.n+". ":""}${s.opt?"(optional) ":""}${s.text}`);
    if(p) lines.push("   https://maps.google.com/?q="+p.lat+","+p.lon);
  }
  const urls=routeUrls(day);
  if(urls.length){lines.push("","Route in Google Maps:");urls.forEach((u,k)=>lines.push((urls.length>1?`Part ${k+1}: `:"")+u));}
  lines.push("","Trip app (passphrase needed): "+location.origin+location.pathname);
  return lines.join(String.fromCharCode(10));
}
async function shareDay(day) {
  const text=dayShareText(day);
  if(navigator.share){
    try{await navigator.share({title:day.label+" "+day.title,text});return;}
    catch(e){if(e.name==="AbortError")return;}
  }
  try{await navigator.clipboard.writeText(text);banner("ok","The day summary was copied. Paste it in any message.");}
  catch{banner("warn","Sharing is not available in this browser. Use the WhatsApp button.");}
}
function renderMap(v) {
  if(!window.L){v.append(el("p",{},"The map could not load. The Days list still opens every place."));return;}
  const select=el("select",{"aria-label":"Map day"},el("option",{value:"all"},"Whole trip"),trip.days.map((d,i)=>el("option",{value:d.id},"Day "+(i+1)+" | "+d.label)));
  select.value=mapScope;
  select.onchange=()=>{mapScope=select.value;render();};
  const search=el("input",{type:"search",id:"map-search","aria-label":"Find a place"});
  v.append(el("div",{class:"map-toolbar"},el("h2",{},"Trip map"),el("label",{},"Show",select),el("label",{},"Find a place",search)));
  const layout=el("div",{class:"map-layout"});
  const canvas=el("div",{id:"interactive-map","aria-label":"Interactive trip map"});
  const legend=el("section",{class:"map-legend"}); layout.append(canvas,legend);v.append(layout);
  v.append(el("p",{class:"muted",id:"map-status"},"Numbered places open full details. Map streets need internet; places and stories remain available offline. Lines show the visit order, not walking or driving directions."));
  liveMap=L.map(canvas,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false}).setView([38.72,-9.15],11);
  const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'? <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(liveMap);
  tiles.on("tileerror",()=>{$("map-status").textContent="Street map unavailable. Numbered places still work. Use Days for saved details or open Google Maps when connected.";});
  const group=L.featureGroup().addTo(liveMap); const entries=[];
  const days=trip.days.filter(d=>mapScope==="all"||d.id===mapScope);
  days.forEach(day=>{
    const di=trip.days.indexOf(day)+1;
    legend.append(el("h3",{},"Day "+di+" | "+day.title));
    const points=[];
    day.stops.forEach((s,i)=>{
      const p=place(s.p);if(!p)return;
      const color=markerColor(day,s);const number=s.n || "?";
      const marker=L.marker([p.lat,p.lon],{icon:L.divIcon({className:"number-marker",html:"",iconSize:[36,36]}),title:p.name+" | "+stopTime(day,s),alt:p.name,keyboard:true}).addTo(group);
      // Text nodes keep all trip data escaped.
      marker.getElement().textContent=number; marker.getElement().style.background=color;
      marker.bindTooltip(el("span",{},stopTime(day,s)+" | "+p.name+(s.opt?" | Optional":""),el("br"),p.what||s.text),{direction:"top"});
      marker.on("click",()=>openPlace(s.p,day.id+":"+i));
      if(!s.opt)points.push([p.lat,p.lon]);
      const row=el("button",{type:"button",class:"map-row",title:p.what||s.text,onclick:()=>openPlace(s.p,day.id+":"+i)},
        el("span",{class:"badge",style:"background:"+color},number),el("span",{},stopTime(day,s)+" | "+p.name,el("small",{},(s.opt?"Optional | ":"")+(p.what||s.text))));
      legend.append(row);entries.push({marker,row,text:fold(p.name+" "+(p.what||"")+" "+s.text+" "+(p.address||""))});
    });
    if(points.length>1)L.polyline(points,{color:day.color,weight:2,dashArray:"5 9",interactive:false}).addTo(liveMap);
    legend.append(el("div",{class:"acts"},routeLinks(day)));
  });
  if(group.getLayers().length)liveMap.fitBounds(group.getBounds(),{padding:[35,35],maxZoom:15});
  search.oninput=()=>{const q=fold(search.value).trim();entries.forEach(e=>{e.row.hidden=!e.text.includes(q);e.marker.setOpacity(e.text.includes(q)?1:0.15);});};
}
