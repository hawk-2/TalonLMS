// Loads the sign-in page's requests through the encrypted relay. It only covers /signin/.
importScripts("/signin/proxy/controller.sw.js");

const { route, shouldRoute } = $scramjetController;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  if (shouldRoute(event)) event.respondWith(route(event));
});
