/**
 * ============================================================================
 * ROOT APPLICATION LAYOUT
 * ============================================================================
 * UI Element: Engine Root Shell & Font Provider
 * Screen / Scope: Global (All pages & editor workspaces)
 * Role: Loads Geist, Geist Mono, Inter, and JetBrains Mono fonts, establishes CSS variable bindings,
 *       and provides global HTML document shell.
 * 
 * CSS ISOLATION & STYLING NOTE:
 * Styles imported here:
 *   1. "@/editor/styles/globals.css" (contains reset, base fonts, scrollbars)
 *   2. "@/editor/styles/animations.css" (micro-interactions and keyframes)
 * No component-specific inline styles or classes should be attached to this root layout.
 * Individual screens/panels manage their own modular stylesheets.
 * ============================================================================
 */

import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Inter, JetBrains_Mono } from "next/font/google";
import "@/editor/styles/globals.css";
import "@/editor/styles/animations.css";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL, PUBLISHER } from "./site";

const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

// Mono sets small labels only: loaded with the page, not preloaded ahead of the headline's font.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
});

// Inter and JetBrains Mono are only used inside the editor: not preloaded, so the public pages load two fonts, not four.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  preload: false,
});

// Site verification for Google Search Console and Bing Webmaster Tools: set the codes they give you as environment
// variables on the host (Vercel), and the tags appear on every page.
const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  publisher: PUBLISHER.name,
  category: "technology",
  keywords: [
    "web design tool",
    "website animation",
    "motion design",
    "no-code animation",
    "interactive website builder",
    "scroll animation",
    "export to Next.js",
    "export to React",
    "visual web editor",
  ],
  // the canonical URL and og:url are the home page's own (src/app/page.tsx): set here, every page would claim to be it
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  verification: {
    ...(googleVerification ? { google: googleVerification } : {}),
    ...(bingVerification ? { other: { "msvalidate.01": bingVerification } } : {}),
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3F0E9" },
    { media: "(prefers-color-scheme: dark)", color: "#1E1E1E" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="warm"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("lazy-layout-theme");var themes=['paper','dark','white','warm','lilac','graphite','darkroom','noir'];if(themes.indexOf(t)>-1){document.documentElement.setAttribute("data-theme",t);}else{document.documentElement.setAttribute("data-theme","warm");}}catch(e){}try{if(localStorage.getItem("ll-animations-off")==="1"){document.documentElement.setAttribute("data-motion","off");}}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
