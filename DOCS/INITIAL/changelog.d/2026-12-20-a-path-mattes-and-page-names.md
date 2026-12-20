### Fixed (Lane A)

- **A vector path can be a matte by its own outline.** A filled, closed path (an imported logo, a Pen shape) used as a matte, alone or in a group, now cuts to its outline instead of its box, on the canvas and in the export.
- **Links work in Preview when a press selects the layer.** A click on a linked layer, or on a layer inside one, follows the link even when the press put the selection box over it.
- **Exported pages whose names start with a digit build.** A page named `1 White` is exported as `Page1White`; it used to become `1White`, which is not a valid component name.
