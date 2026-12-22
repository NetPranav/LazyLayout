import { ImageResponse } from "next/og";
import { SITE_TAGLINE, SITE_URL } from "./site";

/** The picture shown when a link to the site is shared (X, LinkedIn, Slack, WhatsApp, iMessage): the home page's look. */
export const alt = "LazyLayout: design it once, ship it lazily. A visual studio for web pages and motion.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LOGO_PATH = "M256 256H128L0 128H128ZM256 128H128L0 0H128Z";
const INK = "#1C1B18";
const PAPER = "#F3F0E9";
const MUTED = "#6F6A60";

export default function OpenGraphImage() {
  const host = SITE_URL.replace(/^https?:\/\//, "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", background: PAPER, color: INK, position: "relative" }}>
        <svg viewBox="0 0 256 256" width={560} height={560} style={{ position: "absolute", right: -60, top: 40, opacity: 0.07 }}>
          <path d={LOGO_PATH} fill={INK} />
        </svg>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30, fontWeight: 600 }}>
          <svg viewBox="0 0 256 256" width={36} height={36}>
            <path d={LOGO_PATH} fill={INK} />
          </svg>
          LazyLayout
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 92, lineHeight: 1, letterSpacing: "-0.04em", fontWeight: 300, maxWidth: 900 }}>{SITE_TAGLINE}</div>
          <div style={{ fontSize: 32, color: MUTED, maxWidth: 860, lineHeight: 1.35 }}>
            Design web pages on a canvas, animate them on a timeline, and export real code.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: MUTED, borderTop: `1px solid #D9D3C7`, paddingTop: 20, letterSpacing: "0.06em" }}>
          <span>DESIGN · MOTION · CODE</span>
          <span>{host.toUpperCase()}</span>
        </div>
      </div>
    ),
    size,
  );
}
