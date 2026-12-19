### Fixed
- Exported sites: the pointer is measured from the page, not from a script tag at the top of the window, so pointer-driven layers keep tracking after the page scrolls (in a Next.js export the bubble only moved sideways).
- Exported sites: a layer that follows another layer's transform (the pick whip) now moves with it when the page moves that layer by the pointer, scroll or time. Before, the copies stayed where they were designed.
- Exported sites: a mask whose shape is drawn as its own SVG (an ellipse, a star) now follows that shape. Before, it was skipped, so a pointer spotlight (the peel sticker's halftone) never showed.
