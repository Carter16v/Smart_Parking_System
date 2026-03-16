// Stub file to avoid 404s from stale Flutter/PWA registrations on localhost.
// This app is Next.js, not Flutter Web.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", () => {
  // No-op
});
