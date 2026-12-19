### Changed
- Edge only is built from a blur and an alpha threshold instead of a morphology erode. It gives the same band but is several times cheaper. A page-wide liquid-glass rim went from about 3 to 18 fps in a CPU-drawn browser, and the editor's Preview of the One Design bubble from 19 to 47.
- Refract drops two convolution steps that changed no pixel (they ran on SourceAlpha's colour channels, which are zero). The output is identical, checked pixel for pixel in Chromium, and the effect is much cheaper.
