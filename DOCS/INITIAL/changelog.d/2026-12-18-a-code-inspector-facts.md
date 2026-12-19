### Code page: the selected layer's facts, from the real export

The unified exporter (#215 to #230) removed the rows the Code page's right panel filled from a demo generator. The useful ones are back, read from the document and from the files the export writes.

#### Added
- The exporter can say where each layer is written (`layerLines`), for every target and styling. The exported files are the same with or without it.
- For a selected layer: its file and lines, the component property it is bound to, its attributes, every style group (at rest, hover, pressed, focus, narrower screens, modes), and for each animation when it plays, its timing, easing and each property's first and last value.
- The open file marks the selected layer's lines, and "Jump to code" opens the right file and scrolls to them.

#### Fixed
- The Code page listed `animations/use…` GSAP files that the ZIP never held and whose `gsap` package the project did not install. Timeline clips are exported as CSS, so the list is now exactly the ZIP's.

#### Not brought back
- The component name, Named/Default export, props editor, add-a-package and "Open to the side" controls: they only changed the demo generator, never the exported code.
- Database and logic files in the export. The old exporter wrote them; the unified one does not yet.
