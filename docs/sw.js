/* Offline cache. VERSION is rewritten by tools/build.py on every build. */
const VERSION = "tc-760029b56c";
const IMAGES = ["img/alfama-lanes.jpg", "img/bairro-alto.jpg", "img/boca-inferno.jpg", "img/cabo-roca.jpg", "img/carmo.jpg", "img/castelo.jpg", "img/chiado.jpg", "img/cidadela.jpg", "img/comercio.jpg", "img/foz-arelho.jpg", "img/jeronimos.jpg", "img/lagoa-obidos.jpg", "img/lx-factory.jpg", "img/memorial-1506.jpg", "img/obidos-walls.jpg", "img/padrao.jpg", "img/pasteis.jpg", "img/paula-rego.jpg", "img/pena.jpg", "img/portas-sol.jpg", "img/regaleira.jpg", "img/rossio.jpg", "img/rua-augusta.jpg", "img/santa-justa.jpg", "img/sao-domingos.jpg", "img/sao-pedro.jpg", "img/se.jpg", "img/sintra-town.jpg", "img/torre-belem.jpg", "img/tram-stop.jpg", "img/vila-natal.jpg"];
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "leaflet.js", "leaflet.css", "data.enc.json", "maps/day-1.png", "maps/day-2.png", "maps/day-3.png", "maps/day-4.png", "maps/day-5.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.concat(IMAGES))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if (url.pathname.endsWith("data.enc.json")) {
    // Network first so the plan stays fresh; the cached copy when offline.
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(VERSION).then(c => c.put("data.enc.json", copy));
      return r;
    }).catch(() => caches.match("data.enc.json").then(hit => hit && hit.blob().then(body =>
      new Response(body, {headers: {"Content-Type": "application/json", "X-From-Cache": "1"}})))));
    return;
  }
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(hit => hit || fetch(e.request)));
});
