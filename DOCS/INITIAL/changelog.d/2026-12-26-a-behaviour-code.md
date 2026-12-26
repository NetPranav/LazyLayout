### Code on a layer, for what no panel holds

**Added**
- **Behaviour code**: a script on any layer, run in the export preview and the exported page, never in the editor. It gets a small runtime (`ll`): one frame loop that sleeps, in-view checks, tweens, values shared by the whole page, style rules, files and 3D. Mistakes show with their line number.
- **SVG code**: write a drawing as markup. Scripts and outside links are left out.
- `.glb` models as assets, for behaviour code that draws 3D. The 3D runtime is exported only with pages that use it.
- Links to pages of the same site can be written as paths (`/terms`).

**Fixed**
- A shorthand in Style code (`background`) now wins over the layer's own longhand (`background-color`).
- A property dropped at a breakpoint went to its initial value instead of the one it would inherit.
- Fonts named further down a font list are exported too.
- Style code accepts inline SVG pictures and mixed quotes in `url()`.

### A lighter export

**Changed**
- Pictures below the first screen load as the visitor gets near them; the main picture of the first screen is asked for first, and pictures are decoded off the main thread. Pages used to ask for all their pictures at once.
- In the plain HTML export, imported fonts of the first screen are fetched together with the page.
- The stylesheet leaves out what the browser does anyway and writes rules with the same body once (278 KB became 95 KB on a page of 750 layers).
- The page scripts for scroll scenes, typed and counted text and the halftone sleep when nothing moves. (The one for drivers and expressions still looks every frame.)

**Fixed**
- Exported smooth scrolling keeps its setting exactly (the time constant was rounded too far).
- The first class of a page could go to a `<link>` tag instead of a layer.
- A long list in the Ship menu pushed Preview HTML export off the screen.
- Pictures inside a group hidden from assistive technology are no longer flagged for missing alt text.
- A scroll animation inside a pinned layer was measured in the wrong place when the window changed size half way.
- In a Next.js export the page scripts start once React has taken the page over. A script that changed an element before that broke the page.
