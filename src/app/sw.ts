import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  Serwist,
  StaleWhileRevalidate,
} from "serwist";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const OFFLINE_SHELL_PATHS = new Set([
  "/quizzes",
  "/take",
  "/results",
  "/library",
  "/study-plan",
  "/analytics",
  "/dashboard",
  "/study",
  "/assessments",
  "/resources",
  "/profile",
]);

const serwist: Serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    ignoreURLParametersMatching: [/^utm_/, /^fbclid$/],
    urlManipulation: ({ url }) => {
      if (url.searchParams.has("_rsc")) return [];
      const clean = new URL(url.href);
      clean.search = "";
      return [clean];
    },
  },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: false,
  runtimeCaching: [
    {
      matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/api/"),
      method: "GET",
      handler: new NetworkOnly(),
    },
    {
      matcher: ({ request, sameOrigin, url }) =>
        sameOrigin &&
        request.mode === "navigate" &&
        OFFLINE_SHELL_PATHS.has(url.pathname),
      method: "GET",
      handler: new NetworkFirst({
        cacheName: "pages-shell",
        networkTimeoutSeconds: 4,
        matchOptions: {
          ignoreSearch: true,
        },
        plugins: [
          new ExpirationPlugin({
            maxEntries: 32,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          }),
          {
            handlerDidError: async ({ request }): Promise<Response | undefined> => {
              const pathname = new URL(request.url).pathname;
              return (
                (await serwist.matchPrecache(pathname)) ??
                (await serwist.matchPrecache("/offline"))
              );
            },
          },
        ],
      }),
    },
    {
      matcher: ({ sameOrigin, url }) =>
        sameOrigin && url.pathname.startsWith("/_next/static/"),
      method: "GET",
      handler: new CacheFirst({
        cacheName: "next-static",
        plugins: [
          new ExpirationPlugin({
            maxEntries: 128,
            maxAgeSeconds: 365 * 24 * 60 * 60,
          }),
        ],
      }),
    },
    {
      matcher: ({ request, sameOrigin, url }) =>
        sameOrigin &&
        request.method === "GET" &&
        !url.pathname.startsWith("/api/") &&
        ["font", "image", "style"].includes(request.destination),
      method: "GET",
      handler: new StaleWhileRevalidate({
        cacheName: "static-assets",
        plugins: [
          new ExpirationPlugin({
            maxEntries: 64,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          }),
        ],
      }),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

const legacyCacheNames = new Set([
  "start-url",
  "google-fonts-webfonts",
  "google-fonts-stylesheets",
  "static-font-assets",
  "static-image-assets",
  "next-image",
  "static-audio-assets",
  "static-video-assets",
  "static-js-assets",
  "static-style-assets",
  "next-data",
  "static-data-assets",
  "apis",
  "others",
  "cross-origin",
]);

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter(
            (cacheName) =>
              legacyCacheNames.has(cacheName) ||
              cacheName.startsWith("workbox-precache-v2-")
          )
          .map((cacheName) => caches.delete(cacheName))
      )
    )
  );
});

// Trigger queued outbox sync when Background Sync fires
self.addEventListener("sync", (event: Event) => {
  const syncEvent = event as Event & { tag?: string; waitUntil?: (p: Promise<unknown>) => void };
  if (syncEvent.tag === "passam-attempt-sync" && syncEvent.waitUntil) {
    syncEvent.waitUntil(
      self.clients.matchAll({ type: "window" }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: "PASSAM_TRIGGER_SYNC" });
        });
      })
    );
  }
});

serwist.addEventListeners();
