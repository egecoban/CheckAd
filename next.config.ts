import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hackathon demo runs with `next build && next start`; the dev badge must not show on stage either.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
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
