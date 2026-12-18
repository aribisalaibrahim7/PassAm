import type { NextConfig } from "next";
import withSerwistInit from "@serwist/next";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {},

  // Add security and header-budget response headers
  async headers() {
    return [
      {
        // Security header across all routes (keep static assets cacheable for PWA)
        source: "/(.*)",
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-PassAm-Cookie-Policy",
            value: "max-single=3800B; max-total=14000B; limit=Vercel-16KB",
          },
        ],
      },
      {
        // Dynamic API & auth routes must never be cached
        source: "/api/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, max-age=0",
          },
        ],
      },
      {
        // session-reset must never be cached — always serve fresh
        source: "/session-reset",
        headers: [
          {
            key: "Cache-Control",
            value: "no-store, no-cache, must-revalidate",
          },
        ],
      },
    ];
  },
};

const withSerwist = withSerwistInit({
  additionalPrecacheEntries: [
    { url: "/offline", revision: "v1" },
    { url: "/quizzes", revision: "v1" },
    { url: "/take", revision: "v1" },
    { url: "/results", revision: "v1" },
    { url: "/library", revision: "v1" },
    { url: "/study-plan", revision: "v1" },
    { url: "/analytics", revision: "v1" },
  ],
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
  register: true,
  reloadOnOnline: false,
});

export default withSerwist(nextConfig);
