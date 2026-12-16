import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Every signed-in page is per-user and rendered at request time, so the
  // prerender-and-cache model (cacheComponents) is deliberately left off.
  async headers() {
    return [
      // The browser must always check for a new service worker.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
