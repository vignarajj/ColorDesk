const assets=["./studio/index-B22sEL2s.js","./studio/index-kQDIEyAs.css"];
const prefix = "colordesk-studio-";
const version = prefix + assets.join("-");
const urls = [
  "./",
  "./index.html",
  "./mark.svg",
  "./app.webmanifest",
  ...assets,
].map((path) => new URL(path, self.registration.scope).href);
self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(version).then((c) => c.addAll(urls))),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(prefix) && k !== version)
            .map((k) => caches.delete(k)),
        ),
      ),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !urls.includes(e.request.url)) return;
  e.respondWith(
    fetch(e.request).catch(() =>
      caches.open(version).then((c) => c.match(e.request)),
    ),
  );
});
