### Added
- Launch basics for the public site: `robots.txt` (the app, labs and API are kept out of search; public pages open to every crawler, AI assistants' included), `sitemap.xml`, a web app manifest, a shared preview image for links (Open Graph and X), a canonical URL, and a title per page.
- Structured data on the home page (schema.org Organization, WebSite, SoftwareApplication and FAQPage) and `/llms.txt`, a plain account of what LazyLayout is for AI assistants. Both are built from `src/app/site.ts`, as is the page text, so they never disagree.
- The home page explains the product below the first screen: what you can make, and plain answers to the first questions (export targets, where projects are stored, what is still in development).
- Google Search Console and Bing verification: set `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` / `NEXT_PUBLIC_BING_SITE_VERIFICATION` on the host and the tags appear.

### Changed
- The editor, project launcher and design system pages are `noindex`.
- The home page no longer prefetches the editor's code (about 370 KB less JavaScript on a phone), and only the headline's font is preloaded. Mobile Lighthouse on the same machine: 94 → 96 (LCP 3.1 s → 2.8 s); desktop 100.
- Security headers on every page: `nosniff`, a strict referrer policy, same-origin framing only, and no camera, microphone, location or payment access.
