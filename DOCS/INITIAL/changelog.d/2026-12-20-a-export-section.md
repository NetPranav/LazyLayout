### Added
- Export one section as one file. In **File → Export…**, choose **One section**, then the selected layer, any top-level frame or a section inside one. You get a single React, Vue, Svelte or HTML file for an app you already have. Its styles are scoped to it, its breakpoints follow its own width, its texts, pictures and links are props, it keeps its hover and pointer motion, and it needs no packages. **Section .zip** is shaped like the project root, with pictures and fonts in `public/lazylayout/<section>/`.
- Choose the pages of a whole-site export. **Whole site** lists the pages (or, with no pages, the top-level frames from left to right) with their routes. Untick one to leave it out; if the home page is left out, the first page kept becomes `/`.

### Fixed
- The exported pointer motion measures from its section, and from a section drawn smaller, so it stays under the pointer inside another site.
