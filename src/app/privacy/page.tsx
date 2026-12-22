import type { Metadata } from "next";
import Link from "next/link";
import { GITHUB_URL, PUBLISHER, SITE_NAME } from "../site";

/**
 * What the site does with data, stated as plainly as the code does it. Keep it in step with the code: if accounts,
 * analytics, cloud saves or a hosted AI key arrive, this page changes in the same pull request.
 */
export const metadata: Metadata = {
  title: "Privacy",
  description: "What LazyLayout stores, where, and what is sent anywhere: projects stay in your browser, there are no accounts, analytics or cookies.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "22 December 2026";

const SECTIONS: { h: string; p: string[] }[] = [
  {
    h: "Your projects stay on your device",
    p: [
      "Projects, images you add and your editor settings are stored in your browser's own storage on your computer. They are not uploaded to us. There are no accounts and no cloud copies.",
      "Clearing this site's data in your browser deletes them. Use File, Export project file to keep a .lazy.json copy of a project wherever you like.",
    ],
  },
  {
    h: "No analytics, no tracking cookies",
    p: ["The site sets no cookies and runs no analytics or advertising scripts. Its own fonts are served from this site. When you use a font in a design, the editor loads that font from Google Fonts, which receives the request."],
  },
  {
    h: "The AI assistant, if you use it",
    p: [
      "The assistant works only with an API key you enter yourself (from Anthropic, Google or NVIDIA), or in an offline mode that sends nothing.",
      "Your key is kept in your browser's storage. When you send a message, the message, the parts of your design it needs and your key go through our server to the provider you chose, for that request only. We don't store them; the provider's own terms and privacy policy apply to what they receive. Clearing this site's data in your browser removes a saved key.",
    ],
  },
  {
    h: "Hosting",
    p: [
      "The site is hosted on Vercel. Like any web host, it handles the technical details of each request (such as your IP address and browser) to deliver the page and keep the service running and secure.",
    ],
  },
  {
    h: "Exported code",
    p: ["Code you export is yours. Exported sites include no tracking and make no calls back to LazyLayout; they load the fonts your design uses from Google Fonts."],
  },
];

const CSS = `
.legal{box-sizing:border-box;min-height:100dvh;padding:24px clamp(20px,4vw,56px) 56px;background-color:var(--ll-surface-canvas);color:var(--ll-text-primary);font-family:var(--ll-font-sans),system-ui,sans-serif}
.legal .mono{font:500 12px var(--ll-font-mono),monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--ll-text-muted)}
.legal .top{display:flex;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid var(--ll-border-color)}
.legal a{color:inherit;text-underline-offset:4px}
.legal article{max-width:68ch;padding-top:56px}
.legal h1{margin:12px 0 8px;font-weight:300;font-size:clamp(36px,5vw,64px);letter-spacing:-.035em;line-height:1}
.legal h2{margin:40px 0 0;font-size:18px;font-weight:600;letter-spacing:-.01em}
.legal p{margin:10px 0 0;font-size:16px;line-height:1.6;opacity:.85}
.legal p.mono{opacity:1}
`;

export default function PrivacyPage() {
  return (
    <main className="legal">
      <style>{CSS}</style>
      <header className="top mono">
        <Link href="/">{SITE_NAME}</Link>
        <Link href="/editor" prefetch={false}>
          Open the editor
        </Link>
      </header>
      <article>
        <p className="mono">Updated {UPDATED}</p>
        <h1>Privacy</h1>
        <p>
          {SITE_NAME} is made by <a href={PUBLISHER.url}>{PUBLISHER.name}</a>. This page says what the site does with your data, in plain words.
        </p>
        {SECTIONS.map((s) => (
          <section key={s.h}>
            <h2>{s.h}</h2>
            {s.p.map((t) => (
              <p key={t.slice(0, 24)}>{t}</p>
            ))}
          </section>
        ))}
        <h2>Questions</h2>
        <p>
          Ask on <a href={`${GITHUB_URL}/issues`}>GitHub</a>.
        </p>
      </article>
    </main>
  );
}
