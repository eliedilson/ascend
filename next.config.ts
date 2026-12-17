import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Do not advertise the framework.
  poweredByHeader: false,
  /* config options here */
  // Every signed-in page is per-user and rendered at request time, so the
  // prerender-and-cache model (cacheComponents) is deliberately left off.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // ASCEND is never shown inside another site's frame (stops click-jacking).
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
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
