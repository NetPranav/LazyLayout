### Added
- Launch basics for the public site: `robots.txt` (every crawler may read the site, AI assistants' included; only the API is closed), `sitemap.xml`, a web app manifest, a shared preview image for links (Open Graph and X), a canonical URL, and a title per page.
- Structured data on the home page (schema.org Organization, WebSite, SoftwareApplication and FAQPage) and `/llms.txt`, a plain account of what LazyLayout is for AI assistants. Both are built from `src/app/site.ts`, as is the page text, so they never disagree.
- The home page explains the product below the first screen: what you can make, and plain answers to the first questions (export targets, where projects are stored, what is still in development).
- A privacy page (`/privacy`): projects stay in the browser, no accounts, analytics or cookies, what happens to a visitor's own AI key, Google Fonts, hosting. Linked from the home page, the sitemap and `llms.txt`.
- A "Beta" label beside the name at the top of the home page, and the FAQ now says that clearing the browser's site data deletes projects, and how to keep a copy.
- Google Search Console and Bing verification: set `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` / `NEXT_PUBLIC_BING_SITE_VERIFICATION` on the host and the tags appear.

### Changed
- The editor, project launcher and design system pages are `noindex` (the tag, not robots.txt, so crawlers can see it). The canonical URL is per page.
- The old editor (`/editor/legacy`) answers 404 on the public site, like the lab pages; tests and development still have it.
- Claims narrowed to what is checked in a browser: Next.js, React (Vite) and HTML exports; Vue and Svelte are called newer; best in Chrome or Edge on a desktop. No price is stated.
- The home page no longer prefetches the editor's code (about 370 KB less JavaScript on a phone), and only the headline's font is preloaded. Mobile Lighthouse on the same machine: 94 → 96 (LCP 3.1 s → 2.8 s); desktop 100.
- Security headers on every page: `nosniff`, a strict referrer policy, same-origin framing only, and no camera, microphone, location or payment access.
