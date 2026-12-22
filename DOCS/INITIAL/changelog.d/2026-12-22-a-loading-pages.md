### Added
- Loading pages are back in the new Pages list: hover the line between two pages and click its + to add a loading screen between them. It shows as a thin "Loading" entry, opens with the page it comes from and the page it leads to beside it, and is exported by the Next.js target as `loading.tsx`. Its menu has Rename and Delete only (it is not a route).

### Fixed
- A menu, dropdown or popover opened again while it was still closing (the Pages list straight after choosing a page) opened invisible. It now shows.
- A loading page can always be deleted; only the last real page is kept.
- Reordering pages no longer moves every loading page to the end of the list.
