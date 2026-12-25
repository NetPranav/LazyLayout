# The front door: making something move without learning Figma

**Decided by the owner on 2026-12-25.** Built by Lane A on `a/animate-front-door`, beside R0.
**Why:** LazyLayout is for a person who has an element in mind. It had grown to 16 sections and about 80 controls for one
button, and an animation meant choosing between five places. The engine was never the problem; the way in was.

**The idea:** an animation is three answers, given on the layer itself. **When** does it move, **which look**, and **how much**.
What comes out is an ordinary clip, state or driver, so the timeline and the export are the same as before.

A phase is ✅ only when its checks pass in CI and a person has seen its "You'll see" line (Laws 23 and 24).

| Phase | What | You'll see | Status |
|---|---|---|---|
| FD1 | **The Animate card.** Six moments, a short list of looks for each, one look per moment. First in Design and first in Motion; an Animate button on the canvas toolbar. | Select a button, press Hover, press Lift: it lifts. | 🚧 |
| FD2 | **Show me.** Pose the layer by dragging it or with six sliders; LazyLayout makes the movement between the pose and the design. | Turn the picture, press Done: it now turns on hover. | 🚧 |
| FD3 | **It always plays.** Choosing or changing a look plays it on the real layer, in Design too; resting the pointer on a look shows it without adding it. Play starts over when nothing is left to play. | Nobody has to look for a Preview button to see what they did. | 🚧 |
| FD4 | **Only what is in use.** The inspector shows what a layer needs or uses; the rest is under "Add more", which can also be told to always show everything. | A button has 7 sections instead of 16. | 🚧 |
| FD5 | **One home per job.** The sample-only Animation section, the Presets grid and the Add interaction buttons are gone; the library shows only where it is used or asked for; the Preview notice is only in Preview. | There is one place to look for an animation. | 🚧 |
| FD6 | **Several layers, one after another.** Looks go on a whole selection in reading order with one slider for the gap; text can come in by word or letter. | Select three cards, press Slide up: they come in one by one. | 🚧 |
| FD7 | **A calmer timeline.** A bar shows where the layer really moves; the canvas toolbar in Motion keeps four tools and repeats nothing the timeline has. | The bars look like a staircase, not five full rows. | 🚧 |
| FD8 | **Finished pieces.** Button, Cards, Opening screen and Scroll scene on the Projects page, made of looks; Blank is blank. | Open Cards and it already moves. | 🚧 |
| FD9 | **Say it.** "Pop in, bouncy, word by word" fills in the same card, without a model or a key. The AI chat can use the same commands (`animate.apply`, `animate.tune`, `animate.remove`). | What the words made can be changed with the same sliders. | 🚧 |

## Held

- New 3D work, new inspector sections and new effect families. Fixes go on.
- Until: five people who have never seen LazyLayout have done [the newcomer test](../TEAM/NEWCOMER_TEST.md), and what stopped them is fixed.

## Known limits

- A look is not offered for a layer it does not suit (Shade needs a plain background colour; Count up needs a number in the text).
- **Show me** works on one layer at a time and has no pointer version.
- Changing a setting of a look that was edited on the timeline starts again from the look; the card says so first.
- Lean on a layer that also loops: in the export the loop's movement covers the lean.
- The motion library's own hover and press effects still sit on the page's timeline. Use the Hover and Press looks instead.
