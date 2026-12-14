import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Every signed-in page is per-user and rendered at request time, so the
  // prerender-and-cache model (cacheComponents) is deliberately left off.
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
