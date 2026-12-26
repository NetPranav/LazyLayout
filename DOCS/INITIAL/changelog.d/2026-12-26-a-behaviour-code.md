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
