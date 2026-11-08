/**
 * Security headers for the Next apps, imported by each next.config.ts. The
 * agenda is open to anyone with the link but is not for search engines, so
 * neither app is indexed. HSTS is set at Cloudflare.
 */
const dev = process.env.NODE_ENV !== "production";
const TURNSTILE = "https://challenges.cloudflare.com";

export function securityHeaders(options: { turnstile?: boolean } = {}) {
  const connect = ["'self'", options.turnstile ? TURNSTILE : null, dev ? "ws:" : null];
  const script = [
    "'self'",
    "'unsafe-inline'",
    options.turnstile ? TURNSTILE : null,
    dev ? "'unsafe-eval'" : null,
  ];
  const csp = [
    "default-src 'self'",
    `script-src ${script.filter(Boolean).join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.filter(Boolean).join(" ")}`,
    `frame-src ${options.turnstile ? TURNSTILE : "'none'"}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  return [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
        },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
  ];
}
