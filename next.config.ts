import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Profiling only: `LL_PROFILE_MAPS=1 npm run build` ships source maps so CPU profiles (npm run perf:profile) resolve
  // to source files. Off by default.
  productionBrowserSourceMaps: process.env.LL_PROFILE_MAPS === "1",
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "credentialless",
          },
          // Launch hardening: no type sniffing, no full URLs sent to other sites, the site framed only by itself (the
          // stage frame is same-origin), and no camera, microphone, location or payment access (nothing uses them).
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
        ],
      },
      {
        // The stage frame's document (Phase 18, decision record 0009): no script may run in it, whatever is drawn
        // into it. A CSP rather than `sandbox`, because WebKit drops all event delivery to a script-disabled
        // sandboxed frame, even to listeners added from outside, so the stage could not be clicked or typed into.
        source: "/stage-frame.html",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
