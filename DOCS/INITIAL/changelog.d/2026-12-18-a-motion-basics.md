### Motion basics: visible blur, steady variants, smoother playback

Three faults that kept a component's animation from looking like its design.

#### Fixed
- An animated `filter.blur` was written as `filter: 12px`, which browsers ignore. It is now `blur(12px)`, scrubbing and playing.
- Going between two variants that agree on a value, through an instance's own click, hover or press, no longer falls back to the document's value for it.
- The timeline no longer redraws every layer row on every frame of playback. The store made a new work area object each frame.

#### Not done
- An animated image blur (`media.filter.blur`) still has the old fault: the engine writes to the image's wrapper, not the picture.
