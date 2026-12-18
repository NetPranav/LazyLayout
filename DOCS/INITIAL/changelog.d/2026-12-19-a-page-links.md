### Page links with designed transitions, and an export that matches the canvas

A layer can go to another page when it is clicked. The move between the two pages, and the new page's opening animation, play in Preview and in the exported code. Exporting real projects, building them and comparing them with the canvas also turned up several faults, fixed here.

#### Added
- Clicking a linked layer in Preview goes to its page: the page transition plays, shared elements fly, and the new page's animation starts from the beginning. Leaving Preview returns to the page you were on.
- Page transitions and shared elements in the exported site, in HTML, React, Next.js, Vue and Svelte. Back and Forward play them too.
- Components that switch variants on click, hover or press work in the exported site.
- Masks made from another layer, lenses and the pointer halftone work in the exported site.
- The Link section chooses the page, section or address, sets the page's transition, and opens the page.

#### Fixed
- Pages made in the Pages panel were not known to links or to the export.
- The editor's clock stopped at 5 seconds whatever the composition's length was.
- A change of frame rate or length on the Motion timeline was not saved in the document.
- Tailwind exports for React, Vue and Svelte did not build, and no Svelte export could be installed.
- Pointer and scroll effects in an exported app stopped after going to another page and back.
- 3D pages that turn and fade (a book, a flipping card) were drawn flat: in the exported site, and on the canvas while the timeline played.
- Geist, Geist Mono and Cormorant Garamond were not loaded by the exported site. They are in the font list now, and the export says so when a font has no source.
- Vue exports joined the lines of a text with line breaks. Svelte exports with a count-up did not build, nor did Next.js with Tailwind and a mask.
- Picking from a dropdown and then double-clicking a text on the canvas closed the text editor again: the closing list took the focus back.

#### Not done
- A loading page is not shown between two pages in Preview.
- A mask made of copies that react to the pointer is exported with the copies at rest.
- Links in Preview work from the Design workspace.
- In plain HTML, Firefox and Safari play a simple fade-in instead of the designed transition between pages. The React, Next.js, Vue and Svelte exports play it in all three browsers.
