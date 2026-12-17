import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
  async rewrites() {
    // Locally (outside Vercel), proxy /health and /api/* to FastAPI so same-origin
    // routing matches vercel.json in production.
    if (process.env.VERCEL) {
      return [];
    }
    const backendUrl = process.env.LOCAL_BACKEND_URL || "http://127.0.0.1:8000";
    return [
      { source: "/health", destination: `${backendUrl}/health` },
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
    ];
  },
};

export default nextConfig;
