/* Offline cache. VERSION is rewritten by tools/build.py on every build. */
const VERSION = "tc-4fcc6c174b";
const IMAGES = ["img/alfama-lanes-2.jpg", "img/alfama-lanes-3.jpg", "img/alfama-lanes-4.jpg", "img/alfama-lanes-5.jpg", "img/alfama-lanes.jpg", "img/bairro-alto-2.jpg", "img/bairro-alto-3.jpg", "img/bairro-alto-4.jpg", "img/bairro-alto-5.jpg", "img/bairro-alto.jpg", "img/boca-inferno-2.jpg", "img/boca-inferno.jpg", "img/cabo-roca-2.jpg", "img/cabo-roca-3.jpg", "img/cabo-roca-4.jpg", "img/cabo-roca.jpg", "img/carmo-2.jpg", "img/carmo-3.jpg", "img/carmo-4.jpg", "img/carmo-5.jpg", "img/carmo.jpg", "img/castelo-2.jpg", "img/castelo-3.jpg", "img/castelo-4.jpg", "img/castelo-5.jpg", "img/castelo.jpg", "img/chiado-2.jpg", "img/chiado-3.jpg", "img/chiado-4.jpg", "img/chiado-5.jpg", "img/chiado.jpg", "img/cidadela-2.jpg", "img/cidadela-3.jpg", "img/cidadela-4.jpg", "img/cidadela-5.jpg", "img/cidadela.jpg", "img/comercio-2.jpg", "img/comercio-3.jpg", "img/comercio-4.jpg", "img/comercio-5.jpg", "img/comercio.jpg", "img/foz-arelho-2.jpg", "img/foz-arelho.jpg", "img/jeronimos-2.jpg", "img/jeronimos-3.jpg", "img/jeronimos-4.jpg", "img/jeronimos-5.jpg", "img/jeronimos.jpg", "img/lagoa-obidos-2.jpg", "img/lagoa-obidos.jpg", "img/lx-factory.jpg", "img/memorial-1506-2.jpg", "img/memorial-1506.jpg", "img/obidos-walls-2.jpg", "img/obidos-walls-3.jpg", "img/obidos-walls-4.jpg", "img/obidos-walls-5.jpg", "img/obidos-walls.jpg", "img/padrao-2.jpg", "img/padrao-3.jpg", "img/padrao-4.jpg", "img/padrao-5.jpg", "img/padrao.jpg", "img/pasteis-2.jpg", "img/pasteis.jpg", "img/paula-rego-2.jpg", "img/paula-rego-3.jpg", "img/paula-rego-4.jpg", "img/paula-rego.jpg", "img/pena-2.jpg", "img/pena-3.jpg", "img/pena-4.jpg", "img/pena-5.jpg", "img/pena.jpg", "img/portas-sol.jpg", "img/regaleira-2.jpg", "img/regaleira-3.jpg", "img/regaleira-4.jpg", "img/regaleira-5.jpg", "img/regaleira.jpg", "img/rossio-2.jpg", "img/rossio-3.jpg", "img/rossio-4.jpg", "img/rossio.jpg", "img/rua-augusta-2.jpg", "img/rua-augusta-3.jpg", "img/rua-augusta-4.jpg", "img/rua-augusta-5.jpg", "img/rua-augusta.jpg", "img/santa-justa-2.jpg", "img/santa-justa-3.jpg", "img/santa-justa-4.jpg", "img/santa-justa-5.jpg", "img/santa-justa.jpg", "img/sao-domingos.jpg", "img/sao-pedro.jpg", "img/se-2.jpg", "img/se-3.jpg", "img/se-4.jpg", "img/se-5.jpg", "img/se.jpg", "img/sintra-town-2.jpg", "img/sintra-town-3.jpg", "img/sintra-town-4.jpg", "img/sintra-town-5.jpg", "img/sintra-town.jpg", "img/torre-belem-2.jpg", "img/torre-belem-4.jpg", "img/torre-belem-5.jpg", "img/torre-belem.jpg", "img/tram-stop-2.jpg", "img/tram-stop-3.jpg", "img/tram-stop-4.jpg", "img/tram-stop-5.jpg", "img/tram-stop.jpg", "img/vila-natal.jpg"];
const SHELL = ["./", "index.html", "style.css", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "trips-icon-v1-192.png", "trips-icon-v1-512.png",
  "leaflet.js", "leaflet.css", "data.enc.json", "trip-model.js", "remote.js", "remote-config.json", "schedule.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.concat(IMAGES).map(url => new Request(url, {cache: "reload"})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return;
  if(url.pathname.endsWith("remote-config.json")){e.respondWith(fetch(e.request,{cache:"no-store"}).then(r=>{const copy=r.clone();caches.open(VERSION).then(c=>c.put("remote-config.json",copy));return r;}).catch(()=>caches.match("remote-config.json")));return;}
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
