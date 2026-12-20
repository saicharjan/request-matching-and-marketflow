import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

function safeOrigin(raw?: string): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

const extraConnectOrigins = [
  safeOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL),
  safeOrigin(process.env.NEXT_PUBLIC_MARKETFLOW_API_URL),
].filter((origin): origin is string => Boolean(origin));

const connectSrc = Array.from(
  new Set([
    "'self'",
    "https://*.supabase.co",
    "https://server.arcgisonline.com",
    "https://*.basemaps.cartocdn.com",
    ...extraConnectOrigins,
  ])
).join(" ");

const cspDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://server.arcgisonline.com https://*.basemaps.cartocdn.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src ${connectSrc}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
];

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: cspDirectives.join("; ") },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: SECURITY_HEADERS,
      },
    ];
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
