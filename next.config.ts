import type { NextConfig } from "next";

// Enforce only directives that do not restrict the current Next.js runtime.
const baselineCsp = "base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

// Evaluate script/style/media restrictions before enforcing them. Keep the scanner's
// blob workers, signed object-storage uploads, and Next.js inline bootstrap compatible.
const candidateCsp = [
  "default-src 'self'",
  // Cloudflare Turnstile (auth forms, only while the owner switch is on).
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss:",
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  "frame-src 'self' https://challenges.cloudflare.com https:",
  "form-action 'self'",
  baselineCsp,
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy", value: baselineCsp },
    ];
    // Avoid dev-only HMR/eval warnings; use the candidate policy on built deployments.
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Content-Security-Policy-Report-Only", value: candidateCsp });
    }
    // Do not commit preview/dev hostnames to an HSTS policy.
    if (process.env.VERCEL_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=31536000" });
    }
    const privatePaths = ["/login", "/join", "/dashboard/:path*", "/admin/:path*", "/api/auth/:path*"];
    return [
      { source: "/:path*", headers },
      ...privatePaths.map(source => ({
        source,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
    ];
  },
  async redirects() {
    return [
      // Public event listings live under /runs; /events is a common guess and old link.
      { source: "/events", destination: "/runs", permanent: true },
      { source: "/events/:slug", destination: "/runs/:slug", permanent: true },
    ];
  },
};

export default nextConfig;
