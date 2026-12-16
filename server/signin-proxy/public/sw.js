importScripts("/scramjet/scramjet.js", "/controller/controller.inject.js");

const { route, shouldRoute } = $scramjetController;

self.addEventListener("fetch", (event) => {
  if (shouldRoute(event)) {
    event.respondWith(route(event));
  }
});
