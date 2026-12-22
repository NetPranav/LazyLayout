import { FAQ, FEATURES, GITHUB_URL, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "../site";

/**
 * `/llms.txt` (llmstxt.org): a short, plain-text account of what LazyLayout is, for AI assistants and the tools that read
 * sites on their behalf. Built from the same facts as the home page, so the two never disagree.
 */
export const dynamic = "force-static";

export function GET(): Response {
  const body = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `${SITE_TAGLINE} LazyLayout is in beta: the 2D design, motion and export work today; an AI assistant and 3D are in development.`,
    "",
    "## What it does",
    "",
    ...FEATURES.map((f) => `- ${f.name}: ${f.text}`),
    "",
    "## Questions",
    "",
    ...FAQ.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
    "## Links",
    "",
    `- [Home](${SITE_URL}/): what LazyLayout is`,
    `- [Open the editor](${SITE_URL}/editor): the studio, in the browser, no account needed`,
    `- [Privacy](${SITE_URL}/privacy): projects stay in your browser; no accounts, analytics or cookies`,
    `- [Source on GitHub](${GITHUB_URL})`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
