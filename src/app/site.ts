/**
 * What the public site says about LazyLayout, in one place: the page metadata, the structured data, the home page's
 * questions and `llms.txt` all read it, so a search engine, an AI assistant and a person reading the page get the same
 * facts. Keep it true: say what the product does today, and call what is still being built "in development".
 */

/** The site's address. Set `NEXT_PUBLIC_SITE_URL` for another domain (a preview, a new domain). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://lazylayout.magnm.in").replace(/\/+$/, "");

export const SITE_NAME = "LazyLayout";

export const SITE_TAGLINE = "Design it once. Ship it lazily.";

export const SITE_TITLE = "LazyLayout: visual web design and motion studio that exports real code";

export const SITE_DESCRIPTION =
  "LazyLayout is a visual studio in the browser for designing web pages and the motion on them: lay out on a canvas, animate on a timeline, add pointer, scroll and hover interactions without code, and export a Next.js, React or HTML project.";

export const GITHUB_URL = "https://github.com/NetPranav/LazyLayout";

export const PUBLISHER = { name: "Magnm", url: "https://magnm.in" };

/** What the studio does today, one line each. */
export const FEATURES: { name: string; text: string }[] = [
  { name: "Design on a canvas", text: "Frames, auto layout and grid, breakpoints with device views, pen and vector tools, fills, strokes, effects and type." },
  { name: "Animate on a timeline", text: "Keyframes, easing and a graph editor, markers, and one playback clock for every layer on the page." },
  { name: "Interactions without code", text: "Layers that follow the pointer with springs, scroll-driven motion, hover and press states, and links between pages with transitions." },
  { name: "Effects that stay editable", text: "SVG filters, masks and mattes, repeaters and cloners with effectors, all adjustable after the fact." },
  { name: "Real code out", text: "Export the whole site as a Next.js, React (Vite) or plain HTML project, with the motion and interactions working. Vue and Svelte exports are newer." },
  { name: "Your files, your device", text: "Projects are saved in your browser and as .lazy.json files you can keep, move and open again." },
];

/** Questions people ask, with plain answers. Shown on the home page and given to search engines as an FAQ. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: "What is LazyLayout?",
    a: "A visual studio that runs in the browser for designing web pages and the animation and interaction on them. You design on a canvas, animate on a timeline, and get a code project out.",
  },
  {
    q: "Do I need to write code?",
    a: "No. Layout, motion and interactions such as pointer-follow, scroll and hover are made with the canvas, the timeline and the inspector. The generated code is visible at any time if you want to read it.",
  },
  {
    q: "What does it export?",
    a: "A complete project for Next.js, React with Vite, or plain HTML, with the animations and interactions working. Vue and Svelte exports are also there, and newer.",
  },
  {
    q: "Where are my projects stored?",
    a: "In your browser, on your own device, and nowhere else: there are no accounts or cloud copies yet. Clearing your browser's site data deletes them, so keep important work with File, Export project file (a .lazy.json file), which also moves a project to another computer.",
  },
  {
    q: "Is it ready to use?",
    a: "LazyLayout is in beta. The 2D design, motion and export work today, best in Chrome or Edge on a desktop computer. An AI assistant and 3D are in development.",
  },
];
