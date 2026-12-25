### Front door: making something move in three choices (FD1–FD9)

**Added**
- **Animate**, first in the Design panel and a button on the canvas: when it moves (appears, hover, press, scroll, pointer, always), which look, and how much. Every choice plays on the layer at once, in Design too. Rest the pointer on a look to see it first.
- **Show me**: pose a layer by dragging it or with sliders, and the movement is made for you.
- Looks go on several layers one after another, and text can come in word by word or letter by letter.
- **Say it**: "lift on hover, bouncy" fills in the same card.
- Finished pieces to start from: Button, Cards, Opening screen, Scroll scene.
- Commands `animate.apply`, `animate.tune`, `animate.remove`, `animate.open`.
- The export carries text that types, counts, scrambles or swaps, layers that lean with the pointer, and an entrance followed by a loop on the same layer.

**Changed**
- The inspector shows the sections a layer uses; the rest are under **Add more**, with "Always show everything" for people who want the full panel.
- Motion's tabs are **Animate** and **Fine-tune**. A bar on the timeline shows where the layer really moves. Play starts from the beginning when every animation is already over.

**Removed**
- The Animation section (it never saved what it showed), the Presets grid and the Add interaction buttons: the Animate card does their job.

**Fixed**
- A finished entrance kept hold of its properties on the canvas, so a hover on the same property did nothing until the end of the clip. It lets go at its last key, as the exported page does, and a loop is now added to a hover instead of replacing it.
- A button's own opacity was never drawn, on the canvas or in the export.
- Copying a layer with a library effect left the copy's effect without its animation.
