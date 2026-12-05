// Service worker mínimo: guarda la app para usarla sin conexión (los datos nunca salen del dispositivo).
const VERSION = "entrenamiento-v0.1";
const ARCHIVOS = [
  "./", "./index.html", "./css/estilos.css", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png",
  "./js/core/constantes.js", "./js/core/detector.js", "./js/core/actividad.js", "./js/core/gps.js",
  "./js/core/sesion.js", "./js/core/csv.js", "./js/core/almacen.js",
  "./js/adapters/sensores_web.js", "./js/adapters/simulador.js",
  "./js/ui/app.js", "./js/ui/grafica.js",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // red primero (para ver cambios), caché si no hay conexión
  e.respondWith(
    fetch(e.request).then((r) => {
      const copia = r.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copia)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request)),
  );
});
