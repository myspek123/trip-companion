/* Trip companion: offline trip plan. Data is encrypted in data.enc.json and kept on the phone after unlock. */
"use strict";

const PRIMARY_TRIP = "portugal-2026-12";
let activeTripId = localStorage.getItem("tc.activeTrip") || PRIMARY_TRIP;
const tripKey = key => activeTripId === PRIMARY_TRIP ? "tc." + key : "tc.trip." + activeTripId + "." + key;
let publishedTrips = null;
const LS = {
  data: "tc.data", pass: "tc.pass", synced: "tc.synced", nav: "tc.nav", get tab() { return tripKey("tab"); }, get day() { return tripKey("day"); },
  shift: id => tripKey("shift." + id), get ticks() { return tripKey("ticks"); },
};
const ICON = {air: "✈️", car: "🚗", hist: "🏛️", church: "⛪", castle: "🏰", food: "🍴", walk: "🚶", view: "📷",
  tram: "🚋", jew: "✡️", shop: "📚", home: "🏠", music: "🎵", ruin: "🏚️", park: "🅿️", bus: "🚌", beach: "🏖️",
  art: "🎨", xmas: "🎄", fuel: "⛽"};
const GREY = "#7A7A7A", HOME = "#222222";

let trip = null;
let liveMap = null;
let mapScope = "all";
let returnHash = "";
let scheduleEditing = false, scheduleFormState = null;
let state = {tab: ({map: "days"})[localStorage.getItem(LS.tab)] || localStorage.getItem(LS.tab) || "days", day: localStorage.getItem(LS.day) || "", open: null};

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
function isPhone() { return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); }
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
  const g = iact("a", {href: gmapsUrl(p), target: "_blank", rel: "noopener"}, "gmaps", "Open in Google Maps");
  const w = iact("a", {href: wazeUrl(p), target: "_blank", rel: "noopener"}, "waze", "Open in Waze");
  return [g, w];
}
function addressLinks(p) {
  return el("span", {class:"place-address"},
    el("a", {class:"address-text",href:gmapsUrl(p),target:"_blank",rel:"noopener",title:"Open in Google Maps","aria-label":"Open in Google Maps: " + p.address},p.address),
    iact("a", {href:wazeUrl(p),target:"_blank",rel:"noopener"},"waze","Open in Waze"));
}
function dayRoute(day) {
  const pts = [];
  for (const item of daySchedule(day).rows) {
    const s=item.stop;
    if (item.skipped || (s.opt&&item.locked===null) || !s.p) continue;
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


/* ---------- icons (DESIGN.md: every action is an icon with a tooltip) ---------- */
const SVG = {
  map: '<svg viewBox="0 0 24 24" class="ln"><path d="M3 6.5v14l6-3 6 3 6-3v-14l-6 3-6-3-6 3z"/><path d="M9 3.5v14M15 6.5v14"/></svg>',
  listen: '<svg viewBox="0 0 24 24" class="ln"><path d="M3.5 18v-5.5a8.5 8.5 0 0 1 17 0V18"/><path d="M20.5 18.5a2 2 0 0 1-2 2H17a1.5 1.5 0 0 1-1.5-1.5v-3.5A1.5 1.5 0 0 1 17 14h3.5zM3.5 18.5a2 2 0 0 0 2 2H7a1.5 1.5 0 0 0 1.5-1.5v-3.5A1.5 1.5 0 0 0 7 14H3.5z"/></svg>',
  share: '<svg viewBox="0 0 24 24" class="ln"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 13.3l7.4 4.4M15.7 6.3l-7.4 4.4"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" class="fl" style="color:#25D366"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.78h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89a11.82 11.82 0 0 0-3.48-8.41z"/></svg>',
  gmaps: '<svg viewBox="0 0 24 24" class="fl" style="color:#EA4335"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
  waze: '<svg viewBox="0 0 24 24" class="wz"><path d="M4.2 14.6C3 13.9 2.6 12.6 3.4 12c.6-.4.9-1 .9-2.2C4.3 5.9 7.8 3 12.3 3c4.7 0 8.2 3.3 8.2 7.4 0 3.9-3 6.3-6.4 6.5-1 .1-1.4.2-2.2.9-.8.7-2.1 1-3.4.6" style="fill:#fff;stroke:#33CCFF;stroke-width:1.8"/><circle cx="7.3" cy="18.6" r="1.8" style="fill:#33CCFF"/><circle cx="14.6" cy="18.3" r="1.8" style="fill:#33CCFF"/><circle cx="10" cy="9" r="1" style="fill:#1F1F1F"/><circle cx="15" cy="9" r="1" style="fill:#1F1F1F"/><path d="M9.6 12.2c1.4 1.3 3.8 1.3 5.2-.1" style="fill:none;stroke:#1F1F1F;stroke-width:1.4;stroke-linecap:round"/></svg>',
  call: '<svg viewBox="0 0 24 24" class="fl"><path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2z"/></svg>',
  book: '<svg viewBox="0 0 24 24" class="ln"><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2.2a2 2 0 0 0 0 3.6V16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2.2a2 2 0 0 0 0-3.6z"/><path d="M14 6v2M14 11v2M14 16v2"/></svg>',
  back: '<svg viewBox="0 0 24 24" class="ln"><path d="M20 12H5M11 18l-6-6 6-6"/></svg>',
  reset: '<svg viewBox="0 0 24 24" class="ln"><path d="M3 4v6h6"/><path d="M3.6 15a8.5 8.5 0 1 0 2-8.8L3 10"/></svg>',
  remove: '<svg viewBox="0 0 24 24" class="ln"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>',
  days: '<svg viewBox="0 0 24 24" class="ln"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  bookings: '<svg viewBox="0 0 24 24" class="ln"><path d="M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M8.5 9h7M8.5 13h5"/></svg>',
  todo: '<svg viewBox="0 0 24 24" class="ln"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/></svg>',
};
const LINK_ICON = {"Wikipedia": "wiki", "Tripadvisor": "reviews", "Photos": "photos", "Official site": "globe"};
Object.assign(SVG, {
  read: '<svg viewBox="0 0 24 24" class="ln"><path d="M3 5.5c2.8-1 5.8-.9 9 .8 3.2-1.7 6.2-1.8 9-.8v13c-2.8-1-5.8-.9-9 .8-3.2-1.7-6.2-1.8-9-.8z"/><path d="M12 6.3v13"/></svg>',
  copy: '<svg viewBox="0 0 24 24" class="ln"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg>',
  menu: '<svg viewBox="0 0 24 24" class="ln"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" class="ln"><path d="M7 18.5h10.5a4 4 0 0 0 .4-8 6 6 0 0 0-11.6 1.2A3.5 3.5 0 0 0 7 18.5z"/></svg>',
  wiki: '<svg viewBox="0 0 24 24" class="ln"><path d="M5 5h4M15 5h4M7 5l4 14 3-9 3 9 3-14" /></svg>',
  reviews: '<svg viewBox="0 0 24 24" class="ln"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/></svg>',
  photos: '<svg viewBox="0 0 24 24" class="ln"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/></svg>',
  globe: '<svg viewBox="0 0 24 24" class="ln"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/></svg>',
});
function icon(name) { const t = document.createElement("template"); t.innerHTML = SVG[name]; return t.content.firstChild; }
/* Icon action. label goes to the tooltip and the accessible name; value is visible text only when it is data (a phone number). */
function iact(tag, attrs, name, label, value) {
  const e = el(tag, Object.assign({class: "act" + (value ? "" : " ic-only"), title: label, "aria-label": label}, attrs), icon(name));
  if (value) e.append(el("span", {}, value));
  return e;
}


/* ---------- weather (Open-Meteo, free, no key). Cached per day on this phone; tap the weather to update. ---------- */
const WX_ICON = c => c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 ? "🌧️" : c <= 77 ? "🌨️" : c <= 82 ? "🌦️" : "⛈️";
const WX_WORD = c => c === 0 ? "Clear" : c <= 2 ? "Partly cloudy" : c === 3 ? "Cloudy" : c <= 48 ? "Fog" : c <= 57 ? "Drizzle" : c <= 67 ? "Rain" : c <= 77 ? "Snow" : c <= 82 ? "Showers" : "Thunderstorm";
let wxOpen = false, wxBusy = false;
function wxCache(day) { try { return JSON.parse(localStorage.getItem(tripKey("wx." + day.id)) || "null"); } catch { return null; } }
async function fetchWeather(day) {
  const cacheKey = tripKey("wx." + day.id);
  const areas = [];
  for (const a of day.weather || []) {
    const q = new URLSearchParams({latitude: a.lat, longitude: a.lon, timezone: "Europe/Lisbon", start_date: day.date, end_date: day.date,
      hourly: "temperature_2m,precipitation_probability,weather_code", daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"});
    const r = await fetch("https://api.open-meteo.com/v1/forecast?" + q);
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.reason || ("forecast service answered " + r.status));
    areas.push({name: a.name,
      day: {code: j.daily.weather_code[0], max: Math.round(j.daily.temperature_2m_max[0]), min: Math.round(j.daily.temperature_2m_min[0]), rain: j.daily.precipitation_probability_max[0]},
      hours: j.hourly.time.map((t, i) => ({h: Number(t.slice(11, 13)), t: Math.round(j.hourly.temperature_2m[i]), p: j.hourly.precipitation_probability[i], c: j.hourly.weather_code[i]}))});
  }
  localStorage.setItem(cacheKey, JSON.stringify({at: nowStamp(), ts: Date.now(), areas}));
}
async function refreshWeather(day, manual) {
  if (wxBusy) return;
  if (!navigator.onLine) { if (manual) banner("warn", "No internet. Showing the last forecast saved on this phone."); return; }
  wxBusy = true;
  try { await fetchWeather(day); if (manual) banner(null); }
  catch (e) { if (manual) banner("warn", "Could not get the forecast: " + e.message); }
  finally { wxBusy = false; if (state.tab === "days" && state.day === day.id) render(); }
}
function rainWindow(hours) {
  const wet = hours.filter(x => x.h >= 8 && x.h <= 21 && x.p >= 40);
  if (!wet.length) return "Rain unlikely during the day";
  const peak = wet.reduce((a, b) => b.p > a.p ? b : a);
  return `Rain likely ${pad(wet[0].h)}:00 to ${pad(wet.at(-1).h + 1)}:00, up to ${peak.p}% at ${pad(peak.h)}:00`;
}
function weatherBox(day) {
  if (!day.weather || !day.weather.length) return null;
  const c = wxCache(day);
  const btn = el("button", {type: "button", class: "wx" + (wxBusy ? " busy" : ""), title: c ? "Weather. Tap for hours and to update" : "Get the weather forecast",
    "aria-label": c ? "Weather, tap for hours and to update" : "Get the weather forecast", "aria-expanded": wxOpen ? "true" : "false",
    onclick: () => { wxOpen = !wxOpen; refreshWeather(day, true); render(); }});
  if (!c) btn.append(icon("cloud"), el("span", {}, wxBusy ? "Loading" : "Weather"));
  else c.areas.forEach(a => btn.append(el("span", {class: "wx-area"},
    el("span", {class: "wx-ic", "aria-hidden": "true"}, WX_ICON(a.day.code)),
    el("span", {}, el("b", {}, `${a.day.max}°`), ` ${a.day.min}°`, el("small", {}, `${c.areas.length > 1 ? a.name + " | " : ""}rain ${a.day.rain}%`)))));
  return btn;
}
function weatherPanel(day) {
  const c = wxCache(day);
  if (!wxOpen || !c) return null;
  return el("div", {class: "card wx-panel"}, c.areas.map(a => el("section", {},
    el("h3", {}, a.name + "  ", el("span", {class: "muted"}, WX_WORD(a.day.code) + ", " + a.day.min + "° to " + a.day.max + "°")),
    el("p", {class: "wx-rain"}, rainWindow(a.hours)),
    el("div", {class: "wx-hours"}, a.hours.filter(x => x.h >= 8 && x.h <= 22 && x.h % 2 === 0).map(x =>
      el("div", {class: "wx-h" + (x.p >= 40 ? " wet" : "")}, el("span", {class: "muted"}, pad(x.h)), el("span", {class: "wx-ic"}, WX_ICON(x.c)),
        el("b", {}, x.t + "°"), el("small", {}, x.p + "%")))))),
    el("p", {class: "muted"}, "Updated " + c.at + ". Open-Meteo forecast."));
}

/* ---------- views ---------- */
function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === state.tab));
  const open = trip.todo.filter(t => !ticks()[t.id]).length;
  const c = $("todo-count"); c.textContent = open; c.hidden = !open;
  if (liveMap) { liveMap.remove(); liveMap = null; }
  const v = $("view"); v.replaceChildren();
  TripsRemote.showConflict(v);
  if(TripsRemote.form){TripsRemote.renderForm(v);return;}
  if(scheduleFormState){renderScheduleForm(v);return;}
  const route = location.hash.match(/^#place\/([^/]+)(?:\/(.*))?$/);
  if (route && place(decodeURIComponent(route[1]))) { renderPlace(v, decodeURIComponent(route[1]), decodeURIComponent(route[2] || "")); return; }
  ({trips: renderTrips, days: renderDays, bookings: renderBookings, todo: renderTodo, settings: renderSettings})[state.tab](v);
}

function defaultDay() {
  const today = new Date().toISOString().slice(0, 10);
  const d = trip.days.find(d => d.date === today);
  return (d || trip.days[0]).id;
}

function renderDays(v) {
  if (!trip.days.length || !trip.days.some(d => d.stops.length)) {
    v.append(el("section", {class:"card"}, el("h2",{},trip.trip.title),
      el("p",{},trip.trip.dates || ""), trip.trip.notes ? el("p",{class:"trip-notes"},trip.trip.notes) : null,
      el("p",{class:"muted"},"The itinerary has not been added yet.")));
    return;
  }
  if (state.day !== "all" && !trip.days.some(d => d.id === state.day)) state.day = defaultDay();
  const pick = id => { scheduleEditing = false; wxOpen = false; state.day = id; localStorage.setItem(LS.day, id); render(); };
  const chips = el("div", {class: "daychips", role: "tablist"});
  trip.days.forEach((d, i) => chips.append(el("button", {type: "button", role: "tab", class: d.id === state.day ? "active" : "",
    "aria-selected": d.id === state.day ? "true" : "false", onclick: () => pick(d.id)}, "Day " + (i + 1), el("br"), d.label)));
  chips.append(el("button", {type: "button", role: "tab", class: state.day === "all" ? "active" : "",
    "aria-selected": state.day === "all" ? "true" : "false", onclick: () => pick("all")}, "All", el("br"), "days"));
  v.append(chips);

  const day = state.day === "all" ? null : trip.days.find(d => d.id === state.day);
  if(TripsRemote.editable)v.append(iact("button",{type:"button",onclick:()=>{TripsRemote.editing=!TripsRemote.editing;render();}},"edit",TripsRemote.editing?"Finish editing":"Edit the plan"));
  if (day && day.stops.length) {
    const schedule = daySchedule(day);
    const shift = Number(localStorage.getItem(LS.shift(day.id)) || 0);
    const base = schedule.base;
    const startInput = el("input", {type: "time", value: base===null?"":toTime(base + shift), disabled:base===null, "aria-label": "Start time of the day"});
    startInput.addEventListener("change", () => {
      if (!startInput.value) return;
      localStorage.setItem(LS.shift(day.id), String(toMin(startInput.value) - base));
      render();TripsRemote.queueDevice();
    });
    v.append(el("div", {class: "card dayhead-card"},
      el("div", {class: "dayhead"},
        el("div", {class: "dayhead-top"}, el("h2", {}, day.label + "  " + day.title), weatherBox(day)),
        el("div", {class: "start"}, el("span", {}, "Start"), startInput,
          shift ? iact("button", {type: "button", onclick: () => { localStorage.setItem(LS.shift(day.id),"0"); render();TripsRemote.queueDevice(); }}, "reset", "Back to the planned times") : null),
        el("div", {class: "acts"},
          day.audio ? iact("a", {href: day.audio, target: "_blank", rel: "noopener"}, "listen", "Listen to the stories of the day") : null,
          iact("button", {type: "button", onclick: () => shareDay(day)}, "copy", "Copy this day to paste anywhere"),
          iact("a", {href: (isPhone() ? "https://wa.me/?text=" : "https://web.whatsapp.com/send?text=") + encodeURIComponent(dayShareText(day)), target: "_blank", rel: "noopener"}, "whatsapp", "Send this day on WhatsApp"),
          iact("button", {type:"button", "aria-pressed":String(scheduleEditing), onclick:()=>{scheduleEditing=!scheduleEditing;render();}}, "schedule", scheduleEditing?"Finish adjusting schedule":"Adjust the schedule"),
          routeLinks(day)))));
    const wp = weatherPanel(day); if (wp) v.append(wp);
    const wc = wxCache(day);
    if (!wxBusy && navigator.onLine && (!wc || Date.now() - (wc.ts || 0) > 3 * 3600e3)) { setTimeout(() => refreshWeather(day, false), 0); }
    if (schedule.conflicts) v.append(el("p", {class:"banner err schedule-alert", role:"alert"}, `${schedule.conflicts} stops have scheduling conflicts. Adjust the highlighted stops; reserved times will not move.`));
    if (schedule.unmatched.length) v.append(el("p", {class:"banner warn"}, "Some timed bookings could not be matched to a stop. Check Bookings and lock the corresponding stop at its reserved time."));
    if (scheduleEditing) v.append(el("div",{class:"schedule-help"},el("p",{},"Drag flexible stops or use the up and down controls. Edit times, duration, travel or locks. Adjustments stay on this device."),Object.keys(schedulePrefs(day)).length?iact("button",{type:"button",onclick:()=>{if(confirm("Reset this day's schedule adjustments? Reservations and the original plan will stay unchanged.")){localStorage.removeItem(scheduleStorageKey(day));render();}}},"reset","Reset schedule adjustments"):null));
  }

  const search = el("input", {type: "search", id: "map-search", "aria-label": "Find a place", placeholder: "Find a place"});
  const canvas = el("div", {id: "interactive-map", "aria-label": "Map of the day"});
  const legend = el("section", {class: "map-legend"}, search);
  v.append(el("div", {class: "map-layout"}, canvas, legend));
  const status = el("p", {class: "muted", id: "map-status"});
  v.append(status);

  const group = window.L ? L.featureGroup() : null;
  if (window.L) {
    liveMap = L.map(canvas, {scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false}).setView([38.72, -9.15], 11);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})
      .on("tileerror", () => { status.textContent = "Street map needs internet. The list and the place pages work offline."; })
      .addTo(liveMap);
    group.addTo(liveMap);
  } else canvas.replaceChildren(el("p", {class: "muted"}, "The map could not load. The list opens every place."));

  const entries = [];
  (day ? [day] : trip.days).forEach(d => {
    const di = trip.days.indexOf(d) + 1;
    if (!day) legend.append(el("h3", {}, "Day " + di + " | " + d.label + " | " + d.title));
    const points = [];
    const result = daySchedule(d);
    result.rows.forEach((item, index) => {
      const s=item.stop, i=d.stops.indexOf(s);
      const p = place(s.p);
      const typ = s.type || (p ? p.type : "walk");
      const color = markerColor(d, s);
      const kids = [el("span", {class: "ic", "aria-hidden": "true"}, ICON[typ] || "•"),
        s.n ? el("span", {class: "badge", style: "background:" + color}, s.n) : el("span", {class: "badge-gap"}),
        el("span", {class: "time"}, scheduleTime(item.start), item.locked!==null?el("span",{class:"schedule-lock",title:item.reason,"aria-label":item.reason},icon("lock")):null),
        el("span", {class: "txt"}, (item.skipped?"Skipped: ":s.opt?"Optional: ":"") + s.text, p && p.what ? el("small", {}, p.what) : null,
          item.conflicts.length?el("small",{class:"schedule-conflict-text"},item.conflicts.join("; ")):null,
          scheduleEditing&&!item.skipped?el("small",{class:"schedule-duration"},`${item.duration} min${item.estimated?" estimated":""}${item.travel?" + "+item.travel+" min travel":""}`):null)];
      const row = p ? el("button", {type: "button", class: "map-row" + (s.opt ? " opt" : ""), title: p.name, onclick: () => openPlace(s.p, d.id + ":" + i)}, ...kids)
                    : el("div", {class: "map-row static" + (s.opt ? " opt" : "")}, ...kids);
      row.classList.toggle("schedule-conflict",item.conflicts.length>0);
      row.classList.toggle("schedule-skipped",item.skipped);
      let container=row;
      if(day&&scheduleEditing){
        container=el("div",{class:"schedule-row","data-schedule-key":item.key},row,scheduleControls(d,item,index,result.rows));
      }else if(TripsRemote.editable&&TripsRemote.editing){container=el("div",{class:"editable-stop"},row,iact("button",{type:"button",onclick:()=>TripsRemote.openForm("stop",{day:d,stop:s})},"edit","Edit stop"));}
      legend.append(container);
      let marker = null;
      if (p && group && !item.skipped) {
        marker = L.marker([p.lat, p.lon], {icon: L.divIcon({className: "number-marker", html: "", iconSize: [34, 34]}), title: p.name, alt: p.name, keyboard: true}).addTo(group);
        marker.getElement().textContent = s.n || ICON[typ] || "•";  // text node keeps the data escaped
        marker.getElement().style.background = color;
        marker.bindTooltip(el("span", {class: "tip"}, p.image ? el("img", {src: p.image, alt: ""}) : null,
          el("b", {}, stopTime(d, s) + " | " + p.name + (s.opt ? " | Optional" : "")), el("br"), p.what || s.text), {direction: "top"});
        marker.on("click", () => openPlace(s.p, d.id + ":" + i));
        marker.on("mouseover", () => row.classList.add("hot"));
        marker.on("mouseout", () => row.classList.remove("hot"));
        row.addEventListener("mouseenter", () => marker.openTooltip());
        row.addEventListener("mouseleave", () => marker.closeTooltip());
        if (!s.opt || item.locked!==null) points.push([p.lat, p.lon]);
      }
      entries.push({marker, row:container, text: fold((p ? p.name + " " + (p.what || "") + " " + (p.address || "") : "") + " " + s.text)});
    });
    if (group && points.length > 1) L.polyline(points, {color: d.color, weight: 2, dashArray: "5 9", interactive: false}).addTo(liveMap);
  });
  if (group && group.getLayers().length) liveMap.fitBounds(group.getBounds(), {padding: [35, 35], maxZoom: 15});
  search.oninput = () => {
    const q = fold(search.value).trim();
    entries.forEach(e => { const hit = e.text.includes(q); e.row.hidden = !hit; if (e.marker) e.marker.setOpacity(hit ? 1 : 0.15); });
  };
}

function detail(p, s) {
  const d = el("div", {class: "detail"});
  if(s && s.text) d.append(el("p", {class:"muted"}, s.text));
  if (!p) { d.append(el("p", {class: "muted"}, "No place details for this item.")); return d; }
  if (p.image) d.append(el("figure", {class: "photo"},
    el("img", {src: p.image, alt: p.name, loading: "lazy"}),
    p.imageCredit ? el("figcaption", {}, "Photo: ", p.imageSource ? el("a", {href: p.imageSource, target: "_blank", rel: "noopener"}, p.imageCredit) : p.imageCredit) : null));
  if (p.what) d.append(el("p", {}, p.what));
  const facts = el("dl", {class: "facts"});
  const add = (k, v) => { if (v) facts.append(el("dt", {}, k), el("dd", {}, v)); };
  add("Hours", p.hours);
  add("Price", p.price);
  if(p.address) add("Address", addressLinks(p));
  if (p.phone) add("Phone", el("a", {href: telUrl(p.phone)}, fmtPhone(p.phone)));
  if (p.web) add("Web", el("a", {href: p.web, target: "_blank", rel: "noopener"}, p.web.replace(/^https?:\/\//, "").replace(/\/$/, "")));
  if (facts.childNodes.length) d.append(facts);
  if (p.story) {
    const st = el("details", {class: "story", open:true}, el("summary", {}, "History and stories"), el("p", {}, p.story));
    if (p.audio) st.append(el("p", {}, iact("a", {href: p.audio, target: "_blank", rel: "noopener"}, "listen", "Listen to this story")));
    d.append(st);
  } else if (p.audio) d.append(el("p", {}, iact("a", {href: p.audio, target: "_blank", rel: "noopener"}, "listen", "Listen to this story")));
  if (p.wikiText && p.wikiText.length) d.append(el("details", {class: "story"}, el("summary", {}, "About"),
    ...p.wikiText.map(t => el("p", {}, t)),
    el("p", {class: "muted"}, "From ", el("a", {href: p.wikiUrl, target: "_blank", rel: "noopener"}, "Wikipedia"), ", CC BY-SA.")));
  if (p.gallery && p.gallery.length) d.append(el("div", {class: "gallery"}, p.gallery.map(g =>
    el("figure", {}, el("a", {href: g.src, target: "_blank", title: "Open the photo"}, el("img", {src: g.src, alt: p.name, loading: "lazy"})),
      el("figcaption", {}, el("a", {href: g.source, target: "_blank", rel: "noopener"}, g.credit))))));
  if (p.links && p.links.length) d.append(el("div", {class: "acts more"}, p.links.map(l =>
    iact("a", {href: l.url, target: "_blank", rel: "noopener"}, LINK_ICON[l.site] || "read", l.site === "Photos" ? "See photos of " + p.name : "Read on " + l.site, l.site))));
  if (!p.address) d.append(el("div", {class: "acts"}, navButtons(p)));
  return d;
}

function renderBookings(v) {
  for (const b of trip.bookings) {
    const p = place(b.place);
    v.append(el("div", {class: "card bk"},
      el("h2", {}, b.title),
      el("div", {class: "muted"}, b.when),
      el("ul", {class: "lines"}, b.lines.map(l => el("li", {}, l))),
      p && p.address ? el("p", {}, addressLinks(p)) : null,
      el("div", {class: "acts"},
        b.phone ? iact("a", {href: telUrl(b.phone)}, "call", "Call " + fmtPhone(b.phone), fmtPhone(b.phone)) : null,
        p && !p.address ? navButtons(p) : null)));
  }
}

function ticks() { try { return JSON.parse(localStorage.getItem(LS.ticks) || "{}"); } catch { return {}; } }
function renderTodo(v) {
  const t = ticks();
  const ul = el("ul");
  for (const item of trip.todo) {
    const box = el("input", {type: "checkbox", id: "tk-" + item.id, checked: !!t[item.id]});
    box.addEventListener("change", () => { const x = ticks(); if (box.checked) x[item.id] = nowStamp(); else delete x[item.id]; localStorage.setItem(LS.ticks, JSON.stringify(x)); render();TripsRemote.queueDevice(); });
    ul.append(el("li", {class: t[item.id] ? "done" : ""}, box,
      el("div", {},
        el("label", {for: "tk-" + item.id, class: "ttext", style: "text-transform:none;font-size:16px;font-weight:normal;color:inherit"}, item.text),
        el("div", {class: "acts"},
          item.url ? iact("a", {href: item.url, target: "_blank", rel: "noopener"}, "book", "Open the booking site") : null,
          item.phone ? iact("a", {href: telUrl(item.phone)}, "call", "Call " + fmtPhone(item.phone), fmtPhone(item.phone)) : null))));
  }
  v.append(el("div", {class: "card todo"}, el("h2", {}, "To book"), ul));
}

function renderSettings(v) {
  if(TripsRemote.editable){const links=TripsRemote.last.links;v.append(el("section",{class:"card"},el("h2",{},"Trip data"),el("div",{class:"acts"},iact("button",{type:"button",onclick:()=>TripsRemote.openForm("notes")},"edit","Edit trip notes"),iact("a",{href:links.sheet,target:"_blank",rel:"noopener"},"bookings","Open private trip Sheet"),iact("a",{href:links.doc,target:"_blank",rel:"noopener"},"read","Open private travel document"))));}
  v.append(el("div", {class: "card"}, el("h2", {}, "Plan"),
    el("p", {}, "Plan version " + (trip.trip.updated || "")),
    el("p", {class: "muted"}, "Last downloaded " + (localStorage.getItem(LS.synced) || "never"))));
  v.append(el("div", {class: "card"}, el("h2", {}, "This phone"),
    iact("button", {type: "button", class: "act ic-only danger", onclick: () => {
      if (!confirm("Remove all saved trips, archive choices, ticks, start times and the passphrase from this device? The wiki-backed trips stay online; you will need the passphrase to download them again.")) return;
      Object.keys(localStorage).filter(k => k.startsWith("tc.")).forEach(k => localStorage.removeItem(k));
      location.reload();
    }}, "remove", "Remove the plan from this phone")));
}

/* ---------- sync and unlock ---------- */
async function sync(manual) {
  const pass = localStorage.getItem(LS.pass);
  if (!pass) return;
  await TripsRemote.ready;
  if (!navigator.onLine) { if (manual) banner("warn", "No internet. Showing the plan saved on this phone."); return; }
  const btn = $("btn-sync"); btn.classList.add("busy"); btn.disabled = true;
  if (manual) banner("info", "Getting the latest plan...");
  try {
    if(TripsRemote.enabled){await TripsRemote.sync(pass);if(manual)banner("ok","Trip synchronized.");return;}
    const data = await decrypt(await fetchBlob(), pass);
    const changed = JSON.stringify(data) !== localStorage.getItem(LS.data);
    localStorage.setItem(LS.data, JSON.stringify(data));
    localStorage.setItem(LS.synced, nowStamp());
    applyPublished(data); render();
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
    await TripsRemote.ready;
    const remote=TripsRemote.enabled?await TripsRemote.read(pass):null;
    const data=remote?remote.bundle:await decrypt(await fetchBlob(),pass);
    localStorage.setItem(LS.pass, pass);
    localStorage.setItem(LS.data, JSON.stringify(data));
    localStorage.setItem(LS.synced, nowStamp());
    banner(null);
    start(data);
    if(remote){TripsRemote.apply(remote);TripsRemote.sync(pass).catch(e=>banner("warn",e.message));}
  } catch (e) {
    banner("err", e.name === "OperationError" ? "Wrong passphrase." : e.message === "offline" ? "No internet. Connect once to open the plan." : "Could not open the plan: " + e.message);
  }
}

function start(data) {
  applyPublished(data);
  $("title").textContent = "Trips";
  document.title = "Trips";
  $("unlock").hidden = true; $("tabs").hidden = false;
  render();
}

document.addEventListener("DOMContentLoaded", () => {
  $("unlock-form").addEventListener("submit", unlock);
  $("btn-menu").replaceChildren(icon("menu"));
  $("btn-menu").addEventListener("click", () => { const open = document.body.classList.toggle("menu-open"); $("btn-menu").setAttribute("aria-expanded", String(open)); });
  $("btn-sync").addEventListener("click", () => localStorage.getItem(LS.pass) ? sync(true) : banner("warn", "Unlock the trip first."));
  document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("click", () => {
    switchTab(b.dataset.tab);
  }));
  const saved = localStorage.getItem(LS.data);
  if (saved) { try { start(JSON.parse(saved)); if (navigator.onLine) TripsRemote.ready.then(()=>sync(false)); } catch { banner("err","The saved plan could not be opened. Unlock again to download a fresh copy."); $("unlock").hidden=false; } }
  else $("unlock").hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => banner("warn", "Offline mode could not be switched on in this browser."));
});

function switchTab(tab) {
  document.body.classList.remove("menu-open");
  $("btn-menu").setAttribute("aria-expanded", "false");
  scheduleEditing=false;scheduleFormState=null;state.tab=tab; state.open=null; localStorage.setItem(LS.tab,tab);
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
  if(["trips","days","bookings","todo","settings"].includes(tab))state.tab=tab;
  render();
});
function renderPlace(v,id,key) {
  const p=place(id); const [dayId,index]=key.split(":");
  const day=trip.days.find(d=>d.id===dayId); const stop=day?.stops[Number(index)];
  v.append(iact("button",{type:"button",onclick:()=>{if(returnHash)history.back();else switchTab("days");}},"back","Back"));
  v.append(el("article",{class:"place-page card"},el("h2",{},p.name),
    stop ? el("p",{class:"muted"},day.label+" | "+stopTime(day,stop)+(stop.opt?" | Optional":"")) : null,
    detail(p,stop),
    ...trip.bookings.filter(b=>b.place===id).map(b=>el("section",{},el("h3",{},b.title),el("p",{},b.when),el("ul",{},b.lines.map(x=>el("li",{},x)))))
  ));
}
function scheduleStorageKey(day){return tripKey("schedule."+day.id);}
function schedulePrefs(day){try{return JSON.parse(localStorage.getItem(scheduleStorageKey(day))||"{}");}catch{return {};}}
function saveSchedulePrefs(day,prefs){localStorage.setItem(scheduleStorageKey(day),JSON.stringify(prefs));}
function daySchedule(day){return buildDaySchedule(trip,day,Number(localStorage.getItem(LS.shift(day.id))||0),schedulePrefs(day));}
function stopIsFixed(s){return !!scheduleFixedReason(trip,s);}
function stopTime(day,s){return scheduleTime(daySchedule(day).rows.find(r=>r.stop===s)?.start??scheduleMinutes(s.t)??0);}
function moveScheduleStop(day,key,target){
  const result=daySchedule(day),row=result.rows.find(r=>r.key===key);
  if(!row||row.locked!==null||target<0||target>=result.rows.length)return;
  const order=result.rows.map(r=>r.key),from=order.indexOf(key);if(from===target)return;
  order.splice(from,1);order.splice(target,0,key);
  const prefs=schedulePrefs(day);prefs.order=order;saveSchedulePrefs(day,prefs);render();
}
function scheduleControls(day,item,index,rows){
  const open=()=>{scheduleFormState={dayId:day.id,key:item.key,scroll:window.scrollY};render();window.scrollTo(0,0);};
  const actions=el("div",{class:"schedule-actions"},iact("button",{type:"button",onclick:open},"edit","Adjust "+item.stop.text));
  if(item.locked!==null)return actions;
  const handle=iact("button",{type:"button",class:"act ic-only schedule-drag","aria-label":"Drag "+item.stop.text,title:"Drag "+item.stop.text},"drag","Drag "+item.stop.text);
  let dragging=null;
  handle.addEventListener("pointerdown",e=>{if(e.button!==0)return;dragging={id:e.pointerId,target:index};handle.setPointerCapture(e.pointerId);e.preventDefault();});
  handle.addEventListener("pointermove",e=>{
    if(!dragging||e.pointerId!==dragging.id)return;
    document.querySelectorAll(".schedule-drop").forEach(n=>n.classList.remove("schedule-drop"));
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest(".schedule-row");
    const next=target?rows.findIndex(r=>r.key===target.dataset.scheduleKey):-1;
    if(next>=0){dragging.target=next;target.classList.add("schedule-drop");}
    if(e.clientY<90)window.scrollBy(0,-18);else if(e.clientY>innerHeight-70)window.scrollBy(0,18);
  });
  const finish=e=>{if(!dragging)return;const next=dragging.target;dragging=null;document.querySelectorAll(".schedule-drop").forEach(n=>n.classList.remove("schedule-drop"));if(e.type==="pointerup")moveScheduleStop(day,item.key,next);};
  handle.addEventListener("pointerup",finish);handle.addEventListener("pointercancel",finish);
  actions.append(handle,iact("button",{type:"button",disabled:index===0,onclick:()=>moveScheduleStop(day,item.key,index-1)},"up","Move "+item.stop.text+" up"),iact("button",{type:"button",disabled:index===rows.length-1,onclick:()=>moveScheduleStop(day,item.key,index+1)},"down","Move "+item.stop.text+" down"));
  return actions;
}
function renderScheduleForm(v){
  const {dayId,key,scroll}=scheduleFormState,day=trip.days.find(d=>d.id===dayId),item=day&&daySchedule(day).rows.find(r=>r.key===key);
  if(!item){scheduleFormState=null;render();return;}
  const close=()=>{scheduleFormState=null;render();window.scrollTo(0,scroll);};
  const sourceFixed=!!scheduleFixedReason(trip,item.stop),form=el("form",{class:"card remote-form schedule-form"},iact("button",{type:"button",onclick:close},"back","Back"),el("h2",{},item.stop.text));
  const field=(id,label,type,value,attrs={})=>{const input=el("input",{type,id,value,...attrs});form.append(el("label",{for:id},label),input);return input;};
  if(sourceFixed)form.append(el("p",{class:"schedule-fixed-info"},item.reason+": "+scheduleTime(item.start)+". This time is fixed by the plan or booking."));
  const time=field("schedule-time","Start time","time",toTime(item.start),{disabled:sourceFixed,required:!sourceFixed});
  const duration=field("schedule-duration",item.estimated?"Time at stop (minutes, estimated from plan)":"Time at stop (minutes)","number",item.duration,{min:0,max:1440,step:1,required:true});
  const travel=field("schedule-travel","Travel to next stop (minutes)","number",item.travel,{min:0,max:1440,step:1,required:true});
  form.append(el("p",{class:"muted"},"If the original plan has no separate travel time, the estimated duration includes travel. Set both values explicitly if you know them."));
  const lock=el("input",{type:"checkbox",id:"schedule-lock",checked:item.locked!==null,disabled:sourceFixed});
  const skip=el("input",{type:"checkbox",id:"schedule-skip",checked:item.skipped,disabled:sourceFixed||item.locked!==null});
  lock.addEventListener("change",()=>{skip.disabled=lock.checked;if(lock.checked)skip.checked=false;});
  form.append(el("label",{class:"schedule-check",for:"schedule-lock"},lock,"Lock this time"),el("label",{class:"schedule-check",for:"schedule-skip"},skip,"Skip this stop (keep it in the plan)"),iact("button",{type:"submit"},"save","Save schedule adjustment"));
  form.addEventListener("submit",e=>{e.preventDefault();const prefs=schedulePrefs(day),all=prefs.stops||(prefs.stops={}),next={...item.pref,duration:Number(duration.value),travel:Number(travel.value)};
    if(!sourceFixed){const desired=scheduleMinutes(time.value);if(desired===null)return;
      if(lock.checked){next.lockedAt=time.value;delete next.adjustment;next.skipped=false;}
      else {delete next.lockedAt;next.skipped=skip.checked;delete next.adjustment;
        all[key]=next;const proposed=buildDaySchedule(trip,day,Number(localStorage.getItem(LS.shift(day.id))||0),prefs).rows.find(r=>r.key===key);next.adjustment=desired-proposed.start;}
    }
    all[key]=next;saveSchedulePrefs(day,prefs);close();
  });v.append(form);
}

function routeUrls(day) {
  const pts=daySchedule(day).rows.filter(r=>!r.skipped&&(!r.stop.opt||r.locked!==null)&&place(r.stop.p)).map(r=>place(r.stop.p));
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
  const urls=routeUrls(day);
  return urls.map((u,i)=>iact("a",{target:"_blank",rel:"noopener",href:u},"gmaps","Route in Google Maps"+(urls.length>1?", part "+(i+1)+" of "+urls.length:""),urls.length>1?String(i+1):""));
}
/* Plain-text day summary for WhatsApp or the phone's share menu. No booking numbers or PINs. */
function dayShareText(day) {
  const i=trip.days.indexOf(day)+1;
  const lines=[`${trip.trip.title} trip, day ${i}, ${day.label}: ${day.title}`,""];
  for(const item of daySchedule(day).rows){
    if(item.skipped)continue;const s=item.stop,p=place(s.p);
    lines.push(`${scheduleTime(item.start)}  ${s.n?s.n+". ":""}${s.opt?"(optional) ":""}${s.text}${item.locked!==null?" [fixed]":""}${item.conflicts.length?" [schedule conflict]":""}`);
    if(p) lines.push("   https://maps.google.com/?q="+p.lat+","+p.lon);
  }
  const urls=routeUrls(day);
  if(urls.length){lines.push("","Route in Google Maps:");urls.forEach((u,k)=>lines.push((urls.length>1?`Part ${k+1}: `:"")+u));}
  lines.push("","Trip app (passphrase needed): "+location.origin+location.pathname);
  return lines.join(String.fromCharCode(10));
}
async function shareDay(day) {
  const text = dayShareText(day);
  try { await navigator.clipboard.writeText(text); }
  catch {
    // Older browsers: copy through a hidden text box.
    const t = el("textarea", {style: "position:fixed;top:-1000px"}); t.value = text; document.body.append(t); t.select();
    const ok = document.execCommand("copy"); t.remove();
    if (!ok) { banner("warn", "This browser did not allow copying. Use the WhatsApp button."); return; }
  }
  banner("ok", "Day " + (trip.days.indexOf(day) + 1) + " copied. Paste it in any message, email or chat.");
}


/* Trip library: source files remain in the approved wiki backup. Archive is a device preference. */
function tripList() {
  const {library, ...primary} = publishedTrips;
  return [{id: PRIMARY_TRIP, data: primary}, ...(library || []).map(data => ({id:data.trip.id, data}))];
}
function applyPublished(data) {
  publishedTrips = data;
  const entries = tripList();
  if (!entries.some(e => e.id === activeTripId)) activeTripId = PRIMARY_TRIP;
  localStorage.setItem("tc.activeTrip", activeTripId);
  trip = entries.find(e => e.id === activeTripId).data;
}
function archivedTrips() { return JSON.parse(localStorage.getItem("tc.archivedTrips") || "{}"); }
function tripArchived(entry) { return archivedTrips()[entry.id] ?? !!entry.data.trip.archived; }
function selectTrip(id) {
  activeTripId = id; applyPublished(publishedTrips);
  state = {tab:"days", day:localStorage.getItem(LS.day)||"", open:null};
  wxOpen=false; returnHash="";
  switchTab("days");
}
let libraryView = localStorage.getItem("tc.libraryView") || "active";
function renderTrips(v) {
  const toolbar = el("div",{class:"trip-library-head"},el("h2",{},"Trips"));
  if(TripsRemote.editable)toolbar.append(iact("button",{type:"button",onclick:()=>TripsRemote.openForm("trip")},"plus","Add trip"));
  const modes = el("div",{class:"seg",role:"group","aria-label":"Trips to show"});
  for (const [mode, label] of [["active","Active"],["archived","Archived"]]) {
    modes.append(el("button",{type:"button",class:libraryView===mode?"active":"","aria-pressed":String(libraryView===mode),onclick:()=>{libraryView=mode;localStorage.setItem("tc.libraryView",mode);render();}},label));
  }
  toolbar.append(modes);v.append(toolbar);
  const list=el("div",{class:"trip-library"});
  const entries=tripList().filter(e=>tripArchived(e)===(libraryView==="archived"));
  if (!entries.length) list.append(el("p",{class:"muted"},libraryView==="archived"?"No archived trips.":"No active trips. Open Archived to revisit a trip."));
  for (const entry of entries) {
    const archived=tripArchived(entry);
    const open=el("button",{type:"button",class:"trip-open",onclick:()=>selectTrip(entry.id)},
      el("span",{class:"trip-name"},entry.data.trip.title),el("span",{class:"muted"},entry.data.trip.dates||""));
    list.append(el("div",{class:"trip-library-row"},open,
      iact("button",{type:"button",onclick:()=>{
        const flags=archivedTrips();flags[entry.id]=!archived;
        localStorage.setItem("tc.archivedTrips",JSON.stringify(flags));render();TripsRemote.queueDevice();
        banner("ok",entry.data.trip.title+(archived?" restored to Active.":" archived. You can open it in Archived."));
      }},archived?"reset":"archive",(archived?"Restore ":"Archive ")+entry.data.trip.title)));
  }
  v.append(list);
}
SVG.archive = '<svg viewBox="0 0 24 24" class="ln"><path d="M4 8v12h16V8M3 4h18v4H3zM9 12h6"/></svg>';

SVG.edit='<svg viewBox="0 0 24 24" class="ln"><path d="M4 16l12-12 4 4L8 20H4zM14 6l4 4"/></svg>';
SVG.save='<svg viewBox="0 0 24 24" class="ln"><path d="M5 12l4 4L19 6"/></svg>';
SVG.plus='<svg viewBox="0 0 24 24" class="ln"><path d="M12 4v16M4 12h16"/></svg>';
SVG.lock='<svg viewBox="0 0 24 24" class="ln"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
SVG.schedule='<svg viewBox="0 0 24 24" class="ln"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M4 20l3-3"/></svg>';
SVG.drag='<svg viewBox="0 0 24 24" class="ln"><path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="4"/></svg>';
SVG.up='<svg viewBox="0 0 24 24" class="ln"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
SVG.down='<svg viewBox="0 0 24 24" class="ln"><path d="M12 5v14M5 12l7 7 7-7"/></svg>';
