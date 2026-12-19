### Added
- **Alpha threshold** (Effect stack): what is more opaque than **Cut** becomes solid, what is less becomes clear, with a **Softness** band between. After a **Blur** it turns soft, overlapping edges into hard ones, so near shapes join with a neck: liquid and goo, built by hand.
- **Follow → Max speed** (px/s): the follower cannot go faster than this, so on a fast move it falls behind and then catches up.
- **Driven by → Distance from this layer to another**: centre to centre, in px, as both move. A drop's scale can shrink as it reaches the middle of a bigger drop.
- The export runs all three as the editor does.

### Fixed
- A layer whose **Parent** is moved by the pointer (or the scroll) now moves with it on the canvas, exactly as much as its parent does.
- **Follow the pointer** measures where a layer rests, not where the pointer last moved it, so **Update follow** after a Motion preview keeps the layer's place.
