import type { NextConfig } from "next";
import path from "node:path";

const csp = [
  "default-src 'self'",
  // Next.js inlines its bootstrap script, and the 3D view needs blob workers and wasm-free eval in dev only
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:" + (process.env.NODE_ENV === "development" ? " ws: http:" : ""),
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname),
  turbopack: { root: path.join(import.meta.dirname) },
  poweredByHeader: false,
  agentRules: false,
  // The pictures are prepared at the right size already (public/renders, and photos when they
  // are uploaded). Resizing them again on request kept a small server busy for seconds, and it
  // forgot the results every time it went to sleep.
  images: { unoptimized: true },
  // going back to a page seen in the last half minute doesn't need the server
  experimental: { agentUpgrade: false, staleTimes: { dynamic: 30 } },
  headers: async () => [
    { source: "/:dir(renders|brand)/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    },
  ],
};
export default config;
