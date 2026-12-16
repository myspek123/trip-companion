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
  const v = $("view"); v.replaceChildren();
  ({days: renderDays, bookings: renderBookings, todo: renderTodo, settings: renderSettings})[state.tab](v);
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
      day.map ? el("a", {class: "act", href: day.map, target: "_blank", title: "Map of the day", "aria-label": "Map of the day"}, "🗺️ Map") : null,
      dayRoute(day) ? el("a", {class: "act", href: dayRoute(day), target: "_blank", rel: "noopener", title: "The whole day in Google Maps", "aria-label": "The whole day in Google Maps"}, "📍 Day route") : null,
      day.audio ? el("a", {class: "act", href: day.audio, target: "_blank", rel: "noopener", title: "Listen to the stories of the day", "aria-label": "Listen to the stories of the day"}, "🎧 Listen") : null));
  v.append(head);

  const list = el("ul", {class: "stops"});
  day.stops.forEach((s, i) => {
    const p = place(s.p);
    const typ = s.type || (p ? p.type : "walk");
    const key = day.id + ":" + i;
    const li = el("li", {class: "stop" + (s.opt ? " opt" : "")});
    li.append(el("button", {type: "button", "aria-expanded": state.open === key ? "true" : "false",
      onclick: () => { state.open = state.open === key ? null : key; render(); }},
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
  if (!p) { d.append(el("p", {class: "muted"}, "No place details for this item.")); return d; }
  if (p.what) d.append(el("p", {}, p.what));
  const facts = el("dl", {class: "facts"});
  const add = (k, v) => { if (v) facts.append(el("dt", {}, k), el("dd", {}, v)); };
  add("Hours", p.hours);
  add("Price", p.price);
  add("Address", p.address);
  if (p.phone) add("Phone", el("a", {href: telUrl(p.phone)}, fmtPhone(p.phone)));
  if (p.web) add("Web", el("a", {href: p.web, target: "_blank", rel: "noopener"}, p.web.replace(/^https?:\/\//, "").replace(/\/$/, "")));
  if (facts.childNodes.length) d.append(facts);
  if (p.story) {
    const st = el("details", {class: "story"}, el("summary", {}, "History and stories"), el("p", {}, p.story));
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
  $("title").textContent = trip.trip.title + " " + trip.trip.dates.replace(" to ", " to ");
  $("unlock").hidden = true; $("tabs").hidden = false;
  render();
}

document.addEventListener("DOMContentLoaded", () => {
  $("unlock-form").addEventListener("submit", unlock);
  $("btn-sync").addEventListener("click", () => localStorage.getItem(LS.pass) ? sync(true) : banner("warn", "Unlock the trip first."));
  document.querySelectorAll("#tabs button").forEach(b => b.addEventListener("click", () => {
    state.tab = b.dataset.tab; state.open = null; localStorage.setItem(LS.tab, state.tab); banner(null); render(); window.scrollTo(0, 0);
  }));
  const saved = localStorage.getItem(LS.data);
  if (saved) { start(JSON.parse(saved)); if (navigator.onLine) sync(false); }
  else $("unlock").hidden = false;
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => banner("warn", "Offline mode could not be switched on in this browser."));
});
