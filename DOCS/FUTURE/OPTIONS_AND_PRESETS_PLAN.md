# Options and presets: building any page without code

**Status:** a plan, not approved and not started. Written 2026-12-27 for the owner.
**Goal:** a page like `kaapi.magnm.in` built in LazyLayout with every code box empty, by a person who finds Figma too much.
**Checked against:** the branch `a/kaapi-rebuild` as it was on 2026-12-26, before it was rebased on `main`.
**Not in the repo:** `kaapi.lazy.json`, used for §11.3, is on NetPranav's computer.

## Contents

1. The idea in one page
2. The eight families, and the problem each one solves
3. How options connect
4. How presets on one layer live together
5. How presets talk to each other
6. What the person sees
7. Shine + Bubble on one card, from start to end
8. The preset file
9. The options (the full list, with what works today)
10. The presets (the first list, with search words)
11. Kaapi, behaviour by behaviour
12. What is wrong today and has to be fixed first
13. How it runs, on the canvas and in the exported page
14. Touch, keyboard, less motion, slow devices
15. The order of work
16. How we know it works
17. Decisions for the owner
18. What the advisers said, and what changed
19. Risks
20. Words used here
21. Where the facts come from

---

## 1. The idea in one page

Today an effect is a finished button: "Lift", "Pop", "Lean". If the button does not exist, the answer is code. That is why
Kaapi needed seven scripts.

The plan turns this round:

- An **option** is one basic part: "pointer is over it", "band of light", "fade", "wait". There are **159** in the full list (§9).
- A **preset** is a named set of options with their values and connections already filled in: "Shine sweep" is a band of
  light + pointer is over it + easing + "move the band". The first list has **67** (§10).
- The person **searches** for what they want in their own words. Clicking a result adds its options to the layer, set up and
  working. Searching again adds a second preset next to the first.
- Nothing is a black box. Any preset opens into its options, and any option can be changed, taken out or added by hand.

```
   search "shine"                     search "bubble"
        |                                  |
   [ Shine sweep ]                  [ Floating bubbles ]
        |  adds                            |  adds
        v                                  v
   band of light                      floating pieces (shape: bubble)
   pointer is over it                 time running
   easing and length                  from-to range
   move the band                           |
        |                                  |
        +-------------> the card <---------+
              each keeps its own parts;
              taking one off leaves the other as it was
```

Three rules hold the whole plan together:

1. **A preset can only use options that exist in the list.** No preset has private code. So when an option gets better, every
   preset that uses it gets better.
2. **A preset owns what it added, and nothing else.** The layer's own design is never overwritten (§4).
3. **What cannot be exported is not offered.** The canvas and the exported page run the same plan (§13).

## 2. The eight families, and the problem each one solves

Every page effect answers the same few questions. Each family is one question. People see the plain name; the short name is
for files and developers.

| Family | People see | Question it answers | The problem it solves | Options |
|---|---|---|---|---|
| `src` | **Reacts to** | What starts or steers it? | Today only a few inputs can be used, and some that are offered do nothing | 32 |
| `feel` | **Feels** | How does the change behave on its way? | Stiff, instant or badly timed motion; no waiting, no order, no steps | 21 |
| `only` | **Only when** | When is it allowed? | Hover effects on phones, hints that come back, flicker at an edge | 14 |
| `chg` | **Changes** | What about the layer changes? | A few properties can be moved in an export; most cannot | 37 |
| `add` | **Adds** | What new thing is drawn? | Light, bubbles, peel, liquid: things a layer does not have by itself | 23 |
| `mem` | **Remembers** | What does the page know? | A switch cannot change the rest of the page; nothing is remembered | 7 |
| `do` | **Does** | What happens once, at a moment? | Opening, playing, going somewhere, setting a value | 12 |
| `fit` | **Fits** | How big is it on every screen? | Sizes that grow with the screen or section need Style code today | 6 |

*Fits* is different from the others: it is about the design at rest, so it lives in the ordinary size and text boxes, not in the Animate card.

There is one more list, `to` (**On what**), which says who is changed: this layer, its letters, its copies, another layer,
every layer with a label, the page, or a thing in a 3D scene (7 options).

**Every effect is a sentence made from the first seven families.** There are only two sentence shapes, and the person never sees more:

- **When** *something happens* → *do something*. (a moment)
- **While** *something is so* → *change something*. (a value that keeps changing)

Examples from Kaapi in that form:

| What happens on the page | The sentence |
|---|---|
| Stickers land when the line gets there | **When** *the drawn line* reaches *Path stop 2* → **play** *Drop like a sticker* on *every sticker in Scene 2* |
| The envelope opens near the button | **While** *the pointer* is within *48 px* of *Buy* → **tilt** *Flap* from *0* to *180* at *a steady speed* |
| Everything goes grey | **While** *Mode* is *chaos* → *picture look* of *everything labelled art* is *grey* |
| The hint shows once | **When** *Plans* comes into view → **wait** *1.5 s* → **set** *Open tier* to *3*, *only once*, *unless touched* |

## 3. How options connect

### 3.1 Three kinds of connection

An option says what it **gives** and what it **takes**. Two options can be joined when those match. There are three kinds:

| Kind | What travels | When it travels | Example | How it looks in the sentence |
|---|---|---|---|---|
| **Value** | a number, point or colour | on every frame while it changes | nearness → from-to range → tilt | **While** … |
| **Moment** | "now", with a little information | once | click → set a value | **When** … |
| **State** | one named value out of a few | when it changes, and it stays | Mode = calm → a look | **While** *Mode* **is** *calm* |

Codex was right that these three names are not enough by themselves. Each connection therefore also has these fixed rules:

| Rule | Value | Moment | State |
|---|---|---|---|
| Content type | number, point, colour, text, on/off | optional: which layer, where, how fast | one of the declared names or a number |
| Lives | until its source is asleep | one frame, then gone | as long as its scope: page, section or copy |
| When two arrive together | merged by the channel's rule (§4.3) | run in order: top preset first | the last write wins, in the same order |
| If the source is missing | holds its resting value | never comes | keeps its first value |
| When the page opens | read before the first paint | does not fire for the past | the first value, or the saved one |
| Off screen | sleeps | waits are kept for state changes, dropped for looks | stays |

### 3.2 Joining different kinds

Three small bridges join the kinds, and they are added by themselves. The person never has to look for them.

| From | To | The bridge | Example |
|---|---|---|---|
| Value | Moment | **Different on and off points** (`only.two-lines`) | nearness goes under 48 → "came near" |
| Moment | State | **Set a value** (`do.set`) | click → Mode = calm |
| State | Value | **Different in and out** (`feel.in-out`) | Mode = calm → 0 to 1 in 0.7 s |

### 3.3 Which family may connect to which

Rows give, columns take. **V** value, **M** moment, **S** state, – not allowed.

| gives ↓ / takes → | feel | only | chg | add (its settings) | mem | do |
|---|---|---|---|---|---|---|
| **src** | V M | V M | V | V | – (through *set*) | M |
| **feel** | V M | V | V | V | – | M |
| **only** | V M | V M S | V | V | – | M |
| **mem** | S | S | S | S | – | M (it changed) |
| **do** | – | – | – | M (a burst) | S | M (finished) |
| **add** | V M (what it offers) | V M | V | V | – | M |

Two things are left out on purpose. A source cannot write a remembered value directly; it has to go through **Set a value**, so
that there is always one visible place that changes a switch. And a change cannot feed another change on the same frame, because
that is how endless circles start.

### 3.4 Circles

"A moves B, B moves A" is refused at the moment of connecting, with a sentence that says why. The check includes the hidden
ways a circle can form, such as "the line's length depends on where a layer is, and the layer moves when the line reaches it".
A circle through a remembered value is allowed, because the value is only read on the next frame. A chain of set-values stops
after 32 steps in one frame and the editor names the presets involved.

### 3.5 What happens in one frame

The order is fixed, on the canvas and in the export:

1. **Read** the pointer, scroll, sizes and time once. Nothing reads the page again later in the frame.
2. **Moments**: work through the queue in order. Conditions are checked here.
3. **Remember**: write the values the moments set, once.
4. **Values**: work out each chain from source to change, in dependency order.
5. **Merge**: combine what every preset wants for each property (§4.3).
6. **Write**: words and layout first, then position, looks and materials.
7. **Afterwards**: publish "finished", "line reached" and "value changed" for the next frame.
8. **Sleep** if nothing is moving.

### 3.6 On what

| Target | How it is chosen | Kept by |
|---|---|---|
| This layer | nothing to choose | – |
| Its parts | "Words / letters / layers inside" | the layer's order, so a new word joins by itself |
| Another layer | pick it on the canvas | its id, so renaming is safe |
| Every layer with a label | type the label | the label |
| A thing in a 3D scene | pick it in the scene | its id |

**When a layer that is being used is deleted**, the sentence stays and says "The layer *Path stop 2* is gone. Pick another." It is
switched off until then. Today such a link is deleted silently. We never reconnect by name.

## 4. How presets on one layer live together

This is the part that decides whether "shine and bubble" works. Today it cannot: a layer holds one look per moment, and choosing
another removes the first.

### 4.1 Base plus a stack

```
   what you see  =  the layer's own design
                 +  preset 1  (Shine sweep)
                 +  preset 2  (Floating bubbles)
                 +  preset 3  (Lift)
```

- The layer's own design is the **base**. No preset ever writes into it.
- Each preset on a layer is an **instance** with its own id and its place in the stack.
- Each instance adds **contributions**. A contribution is named by four things: *instance, option, target, property*.
- What you see is always worked out again from the base and the stack. Nothing is "put back", because nothing was changed.

### 4.2 What that makes safe

| Action | What happens | What can never happen |
|---|---|---|
| Add a second preset | its contributions join the stack | the first one disappears |
| Change a slider | only that instance is worked out again | a hand-made edit is lost |
| Reorder | the order number changes; ids stay | a slider starts moving another effect |
| Switch off | its contributions are skipped | – |
| Remove | exactly its contributions go, and anything waiting is cancelled | another preset's or your own value is deleted |
| Change the layer's own colour while a preset colours it | the base changes; the preset still shows on top, and says so | your colour is thrown away later |
| Copy the layer | instances are copied with new ids; links inside the copy point inside the copy | two layers share one instance by accident |

One honest limit, from Codex: removing a preset does not touch the others, **but it can change what they read**. If "Wake when the
line arrives" listens to a line and you remove the line, it has nothing to listen to. It then says so (§3.6).

### 4.3 The merge rule for each property

The rule belongs to the property, not to the preset, so any two presets agree without knowing each other.

| Property | Rule | Two presets at once | Detail |
|---|---|---|---|
| Move | **add** | Lift −8 and Float +5 give −3 | in the parent's directions, before turning |
| Turn, slant, tilt | **add** | 10° and 5° give 15° | about one turning point; tilt uses proper 3D turning, so order counts only there |
| Size | **multiply** | 1.1 and 0.9 give 0.99 | wide and tall separately |
| Turning point | **last wins** | the lower one says "not used" | one point per layer |
| Fade | **multiply**, then kept in 0-100% | 50% and 50% give 25% | a layer hidden by one is hidden |
| Blur, lift | **add** | 2 px and 3 px give 5 px | never under 0 |
| Picture look | **in order** | brighter, then greyer | order can be changed by dragging |
| Fills, light bands, grain | **in order**, bottom to top | all are seen | each has an id, not a slot number |
| Shadows and glows | **in order** | all are seen | inner and outer kept apart |
| Colour, corners, outline | **last wins** | the lower one says "covered by …" | falls through when the upper one goes |
| Words | **last wins, whole text** | never half of each | letters and words are split again after |
| Show or hide | **hidden if any hides** | – | a faded layer is not the same as a hidden one |
| Front or back | **last wins** | – | – |
| Arrangement | **exclusive** | the second asks first | a layer has one arrangement |
| Puffy, peel, 3D scene | **exclusive** | the second asks first | each replaces the body of the layer |
| Timing of a change | goes with the winner | – | never one timing for the whole layer, as today |

### 4.4 Five planes

Materials need a fixed place, or "shine" would be under the text on one card and over it on another. Every layer has five planes:

```
   5  over all        confetti, bubbles in front
   4  content         words, pictures and layers inside
   3  on the surface  band of light, spot, grain, dots
   2  body            the fill, or puffy, peel, liquid
   1  behind          shadow, glow, bubbles behind
```

- Each material has a usual plane and a simple choice: *behind / on it / over everything*.
- Planes 2 and 3 are cut to the layer's shape, including its round corners. Planes 1 and 5 may go outside it.
- A material on plane 3 follows the shape of whatever is on plane 2. So a shine on a puffy card is cut to the puffy outline.

### 4.5 When two presets do not fit

Checked **before** adding, while the pointer rests on the result:

| Case | What the person reads | Choices |
|---|---|---|
| Both need the body | "**Peeling corner** and **Puffy** both change the body of the card." | Use Peeling corner · Keep Puffy |
| One covers the other | "**Dark** now covers the colour from **Shade**." | Fine · Swap the order |
| Needs something missing | "**Shine** needs an area to shine on. This is a line." | Pick another layer |
| Too heavy together | "Three blurs on one card is slow on phones." | Add anyway · Lighter version |
| Not in the export yet | not shown in the results at all | – |

## 5. How presets talk to each other

Sharing the same layer is one thing; reacting to each other is another. Each preset may **offer** a few named things and
may **listen** to others. These are ordinary options (`src.effect-says`, `do.play`, `do.set`), not a special system.

### 5.1 What a preset offers

| Preset | Offers | Kind |
|---|---|---|
| Shine sweep | *place of the light* 0-1; *started*; *finished* | value, moment, moment |
| Floating bubbles | *a bubble popped* | moment |
| Line that leads the way | *place of the tip*; *length drawn* | point, value |
| Peeling corner | *how far it is peeled* | value |
| Page switch | *its value*; *changed* | state, moment |
| Opens as you come near | *how open it is*; *open*; *closed* | value, moment, moment |

### 5.2 Three ways to link them

1. **Listen:** "Play **Confetti** when **Shine sweep** has finished." The when-list has a group called *Other effects on this page*.
2. **Share:** two presets that both use the pointer share one pointer reading, with one laziness if you link them. A small
   "linked" mark shows it; it can be unlinked.
3. **Through a switch:** many presets on many layers follow one remembered value. This is how one Kaapi switch changes five sections.

### 5.3 Example: shine and bubbles that know each other

| Sentence | Options used |
|---|---|
| While the light passes, bubbles near it grow a little | `src.effect-says` → `feel.falloff` → `chg.size` on `to.parts` |
| When a bubble pops, a small shine starts there | `src.effect-says` → `do.play` |
| In calm mode there are no bubbles, only the shine | `mem.switch` → `only.memory-is` |

None of this is needed to use both. It is there when someone wants it.

## 6. What the person sees

### 6.1 The Animate card, new top

The card stays the one place for motion (Law 26). The search box moves to its top. The six moments stay as quick filters.

```
+--------------------------------------------------+
|  Animate                                    Play |
|  [ Search: shine, bubble, peel, follow mouse…  ] |
|  Appears  Hover  Press  Scroll  Pointer  Always  |
|                                                  |
|  On this card                                    |
|  =  Shine sweep        when hovered     (o)  ... |
|     Speed      ----o-----                        |
|     Angle      --o-------                        |
|     Width      ----o-----                        |
|     Colour     [ white ]                         |
|     Plays      [ when hovered  v ]               |
|     More options (3)                             |
|  =  Floating bubbles   always           (o)  ... |
|                                                  |
|  + Add an option by hand                         |
+--------------------------------------------------+
```

- **=** drags to change the order. **(o)** switches it off without losing it. **...** has Copy, Make it mine, Save as my preset, Remove.
- Only one preset is open at a time. The others are one line each, and the line says in words when it plays.
- At most **five** controls show. The rest wait under *More options*.

### 6.2 Search results

```
+--------------------------------------------------+
|  [ bubble                                    x ] |
|                                                  |
|  Things that float                               |
|   (moving)  Floating bubbles   Clear bubbles …   |
|   (moving)  Fizz               Tiny quick …      |
|  A look                                          |
|   (moving)  Puffy              Swells like …     |
|  A feel                                          |
|   (moving)  Jelly              Squashes and …    |
|   (moving)  Bouncy press       Gives under …     |
|                                                  |
|  Options:  Bounce · Floating pieces              |
+--------------------------------------------------+
```

- The picture shows the full list; early phases show fewer results.
- A word with several meanings gives **groups**, never a guess. "Bubble" can be a thing that floats, a look, or a feel.
- Every result shows a small moving picture made on a sample in the layer's own colours, and one plain sentence.
- **Resting** on a result shows it on the real card. **Leaving** takes it away. **Clicking** adds it. The card already does this for looks.
- Presets come first, basic options last, in one line. Someone who knows what they want can add just "Wait".
- Nothing found: "No preset called *glorp*. Nearest: *Glow*, *Pop in*." The word is saved on this computer only, if the person allows it, so we learn which presets are missing.

### 6.3 How search finds things

1. The preset's name, then its search words, then what it does, then its options.
2. Small spelling mistakes ("shinny", "buble") and word endings ("bubbly", "shining").
3. Things that fit the selected layer come first: a text layer puts word presets on top.
4. Presets already used on this page rank a little higher, so a page stays consistent.
5. No server and no AI model is needed. "Say it" (FD9) uses the same list, so words and search never disagree.

### 6.4 Opening a preset: the sentence

*More options* shows the preset as its sentence. Each underlined word can be changed:

```
   While   [the pointer is over]  [this card]
   move    [the band of light]    from [left] to [right]
   taking  [0.7 s]  [smooth]
   only    [with a mouse]                      + only when
                                               + then
```

- Changing a word changes one option. *+ then* adds a step after. *+ only when* adds a condition.
- A changed preset is marked "changed", with *Back to the preset's own*.
- This is the "simple rules" editor the roadmap plans (Phase 167), placed inside the card, not in a new panel.

### 6.5 On the canvas

| Thing | On the canvas |
|---|---|
| Reach of nearness | a ring round the layer that can be dragged |
| Start and end of a scroll effect | two lines across the page that can be dragged |
| A route line | its points sit on the layers it passes; the curve can be bent |
| Turning point | the anchor mark that exists already |
| What is connected to what | faint lines, only while a preset is open |
| Testing | **Play** runs one preset; **Test on canvas** lets the pointer work for real |

All marks follow the canvas contract: none of them takes the pointer from the middle of a layer.

### 6.6 Three depths, one thing

| Depth | Who | What they see |
|---|---|---|
| 1. Search and sliders | everyone | names, moving pictures, five controls |
| 2. The sentence | someone who wants it to start differently | When / While, with words to change |
| 3. The graph | a specialist | the same options as boxes and lines, "Open as graph" |

It is the same data at every depth. The graph is a view, so it comes last (OP12). A new person never has to meet it.

### 6.7 Making your own preset

*Save as my preset* on one instance, or on several together:
1. Give it a name and a few search words.
2. Tick the controls to show first (up to five).
3. If it uses other layers, name their parts: "the flap", "the card". Whoever uses it is asked to pick them.
4. It appears in search with a "Mine" mark. It is data only, so it can be shared as a file safely.

### 6.8 Presets for a whole section

Some presets need more than one layer: tabs, slides, an envelope, a printing bill. They work in one of two ways:

- **On layers you have:** "Pick the button. Pick what opens." Two clicks on the canvas.
- **With nothing selected:** the preset puts a finished piece on the page, made of ordinary layers, ready to be changed.

## 7. Shine + Bubble on one card, from start to end

This is the owner's example and the test for phase OP3a.

### 7.1 Step by step

| # | The person | The app |
|---|---|---|
| 1 | clicks the card | the Animate card shows the search box and the six moments; "On this card" is empty |
| 2 | types `shine` | *Shine sweep* (*Glossy* joins it after OP3b); under Options: *Band of light* |
| 3 | rests on *Shine sweep* | a streak crosses the real card; nothing is added yet |
| 4 | clicks it | it joins the stack, opens with five controls, plays once. One undo step |
| 5 | moves *Angle* | the streak turns while the slider moves |
| 6 | types `bubble` | *Floating bubbles* and *Fizz*. *Bouncy press* joins them after OP3b, *Jelly* after OP4, and *Puffy* after OP7, when it can be exported |
| 7 | clicks *Floating bubbles* | it joins as the second line; Shine folds to one line and keeps working |
| 8 | sets *Behind the words* | the bubbles go under the text, over the card's fill |
| 9 | hovers with *Test on canvas* | the light passes over the bubbles; both run |
| 10 | removes *Shine sweep* | only the light goes. The bubbles do not even blink |
| 11 | presses Undo | the light is back, in the same place in the stack |
| 12 | exports | the same two effects, with no warning |

### 7.2 What each one adds

**Shine sweep**

| Option | Setting | Joined to |
|---|---|---|
| `src.hover` | this card | → `feel.ease` |
| `feel.ease` | 0.7 s, smooth | → `chg.fx-setting` |
| `chg.fx-setting` | *place* of the band, from −0.3 to 1.3 | → `add.sheen` |
| `add.sheen` | angle 20°, width 30%, white, 55%, plane 3 | drawn |

**Floating bubbles**

| Option | Setting | Joined to |
|---|---|---|
| `src.time` | speed 1 | → `add.pieces` |
| `feel.range` | sway −12 to 12 px | → `add.pieces` |
| `add.pieces` | shape *bubble*, 14 at once, 6-22 px, rising 40 px/s, plane 3, seed 7 | drawn |

### 7.3 How they merge

| Property | Shine | Bubbles | Result |
|---|---|---|---|
| Surface materials | 1 band | 1 set of pieces | both, in stack order; the light is on top unless reordered |
| Move, size, fade of the card | none | none | the card's own |
| Pointer | reads hover | – | one shared reading |
| Clock | only while it passes | always, on screen | one shared loop |

### 7.4 In the exported page

- **Shine** needs no script: one extra element, a gradient, and a CSS transition on hover.
- **Bubbles**: one small canvas, drawn only on screen, 14 pieces, at most 1.5 dots per pixel.
- **Keyboard**: the light also passes when Tab reaches the card, if the card can be pressed.
- **Touch**: the light passes once when the card is tapped.
- **Less motion**: no sweep; the band rests at a quiet place. The bubbles stand still.

### 7.5 If "bubble" meant something else

| The person picks | Together with Shine |
|---|---|
| *Jelly* or *Bouncy press* | size is multiplied, the light is cut to the squashed shape |
| *Puffy* | takes the body; the light lies on the puffed surface and follows its outline |

## 8. The preset file

A preset is data. It has no script and cannot carry one, so a preset from a stranger is safe to open.

### 8.1 Example

```json
{
  "id": "shine-sweep",
  "version": 1,
  "name": "Shine sweep",
  "words": ["shine", "shiny", "gleam", "flash", "light"],
  "says": "A streak of light crosses it",
  "group": "Light and shine",
  "needs": { "layers": ["area"], "minWidth": 24 },
  "parts": [
    { "key": "over",  "option": "src.hover",      "set": { "layer": "self" } },
    { "key": "ease",  "option": "feel.ease",      "set": { "time": 0.7, "feel": "smooth" } },
    { "key": "light", "option": "add.sheen",      "set": { "angle": 20, "width": 0.3, "colour": "#ffffff", "strength": 0.55, "plane": 3 } },
    { "key": "pass",  "option": "chg.fx-setting", "set": { "of": "light", "setting": "place", "from": -0.3, "to": 1.3 } }
  ],
  "links": [["over", "ease"], ["ease", "pass"]],
  "knobs": [
    { "label": "Plays", "choices": [
        { "label": "when hovered", "replaces": [], "parts": [], "links": [] },
        { "label": "when it comes into view", "replaces": ["over"],
          "parts": [{ "key": "seen", "option": "src.in-view", "set": { "once": false } }], "links": [["seen", "ease"]] },
        { "label": "always", "replaces": ["over", "ease"],
          "parts": [{ "key": "clock", "option": "src.time", "set": { "speed": 1 } },
                    { "key": "again", "option": "feel.loop", "set": { "every": 3, "move": 0.7 } }],
          "links": [["clock", "again"], ["again", "pass"]] } ] },
    { "label": "Speed",  "part": "ease",  "setting": "time",  "min": 0.2, "max": 3, "flip": true },
    { "label": "Angle",  "part": "light", "setting": "angle", "min": -60, "max": 60 },
    { "label": "Width",  "part": "light", "setting": "width", "min": 0.05, "max": 1 },
    { "label": "Colour", "part": "light", "setting": "colour" }
  ],
  "offers": [{ "name": "place", "from": "pass" }, { "name": "finished", "from": "pass" }],
  "touch": "tap", "keyboard": "focus", "lessMotion": { "rest": 0.35 },
  "cost": "light"
}
```

A choice such as *Plays* swaps a small **group** of parts with its own links, because "always" needs a clock and a repeat where "when
hovered" needs only the pointer. *Speed* then sets the matching time in whichever group is in use.

### 8.2 What a layer stores

Only what differs from the preset, so a file stays small and a better version of a preset can be offered later.

```json
{
  "id": "fxi_3f9a21bc",
  "layerId": "card_1",
  "preset": "shine-sweep", "version": 1,
  "order": 10, "on": true,
  "set": { "light.angle": 32, "ease.time": 0.5 },
  "added": [], "removed": [], "links": {},
  "picked": {}
}
```

### 8.3 Rules for the file

| Rule | Why |
|---|---|
| Every `option` is in the list in §9 | no hidden abilities |
| Every setting is checked against the option's limits | a bad file cannot freeze a page |
| Links are checked for type and circles when it is loaded | the same rules as by hand |
| The version is pinned | an update never changes a finished page by itself; the card offers "Newer version" |
| Part keys never change between versions | saved settings still fit |
| Limits: 40 parts, 5 first controls, 200 pieces | one preset cannot eat the page |
| No addresses, no script, no HTML | safe to share |

### 8.4 Where it lives in the project

- `doc.effects` already stores `effectId`, `version`, `propOverrides`, `bindingOverrides` and `seed`. It gains `order`, `on`, `added`,
  `removed`, `links` and `picked`. This needs **schema v8**, to be claimed in `CLAIMS.md` when the work starts.
- `src/core/document/effect-definition.ts` is the base for the preset file. It is already checked as part of the document. `effectSdk.ts`
  and its "library waves" are names and descriptions that nothing draws; they are not carried over.
- `doc.graphs` (`src/core/document/graph.ts`) is the one form for moments and actions. The second graph form in `src/core/ast` and
  `src/core/nodescript` stays readable for old projects and gets no new work.
- Page switches become a new small record, `doc.memory`. The colour modes stay what they are and can follow a switch.

### 8.5 Bringing old projects over

Today's looks were written into the project as clips, states and connections, and people may have changed those by hand. The rule is: **when in
doubt, it belongs to the person.**

| Found in an old project | What happens |
|---|---|
| A look that is exactly as the app wrote it | becomes a preset instance with the same settings; what it wrote is taken away, because the planner makes it now |
| A look whose animation was changed on the timeline (`changedByHand` in `animateOps.ts` knows this) | becomes an ordinary hand-made animation; nothing is recomputed |
| A hover or press setting that differs from what the look would write | stays, as the person's own |
| Timing for the whole layer that cannot be matched to one look | stays |
| Two things we cannot tell apart | stays as it is, and the card shows "made by hand" |

Before a project is changed, the old version is kept beside it.

## 9. The options

How to read the four status letters: **S** the project file can store it, **C** the canvas or preview runs it, **U** a person can reach it in the
editor, **E** the exported page does it. **Y** yes, **P** partly, **N** no, **?** not checked yet. "From" is the phase in which it works as an option in the new
sense: stackable, searchable and exported. A row with YYYY exists today and only has to be wrapped.
Whatever works in the editor today stays where it is until its option is ready; a later phase never takes something away.

### 9.1 Reacts to (`src`): what starts or steers an effect

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `src.page-open` | **Page opens** | Once, when the page is ready to be seen | wait | moment | shared | Y Y Y P | OP2 |
| `src.in-view` | **Comes into view** | When the layer scrolls onto the screen, and when it leaves again | how far in, both ways or once | moment, on/off | shared | Y P Y P | OP2 |
| `src.hover` | **Pointer is over it** | While a mouse is on the layer | the layer to watch | on/off | shared | Y Y Y Y | OP3a |
| `src.press` | **Is held down** | While the layer is pressed | the layer to watch | on/off | shared | Y Y P Y | OP3b |
| `src.click` | **Is clicked or tapped** | One click, tap, or Enter on the keyboard | the layer to watch, double click | moment | shared | Y Y Y P | OP4 |
| `src.focus` | **Keyboard reaches it** | Tab lands on the layer | the layer to watch | on/off | shared | Y P P P | OP6 |
| `src.key` | **A key is pressed** | Escape, arrows, any key | which key | moment, on/off | shared | Y N N N | OP6 |
| `src.press-outside` | **Click somewhere else** | A press that is not on the layer | the layer to leave | moment | shared | N N N N | OP6 |
| `src.pointer` | **Pointer place** | Where the pointer is, across the layer, a named layer or the page | measured across, touch stand-in | point | shared | Y Y P Y | OP3b |
| `src.pointer-speed` | **Pointer speed** | How fast the pointer moves, and which way | top speed | number, point | shared | Y Y Y Y | OP3b |
| `src.near` | **Nearness** | How close the pointer (or another layer) is to an edge | reach, from edge or centre, per part | number | shared | Y Y Y Y | OP3b |
| `src.pointer-idle` | **Pointer rests** | No pointer movement for a while | seconds | on/off | shared | N N N N | OP6 |
| `src.pointer-left` | **Pointer leaves the page** | The mouse goes out of the window | – | moment | shared | N N N N | OP6 |
| `src.scroll-layer` | **Layer's trip up the screen** | 0 when the layer enters at the bottom, 1 when it has gone | start line, end line | number | shared | Y P Y Y | OP3b |
| `src.scroll-page` | **Page scrolled** | How far down the whole page is | – | number | shared | Y P Y Y | OP3b |
| `src.scroll-speed` | **Scroll speed** | How fast, and up or down | top speed | number | shared | Y P N Y | OP5 |
| `src.scrolling` | **Is scrolling** | On while the page moves, off a moment after it stops | how long after | on/off | shared | N N N N | OP5 |
| `src.marks-passed` | **Marks passed** | How many chosen layers have gone past a line on the screen | the layers, the line | number | shared | N N N N | OP5 |
| `src.line-reached` | **A drawn line gets here** | The tip of a line reaches a chosen layer | the line, the layer, a little before or after | moment, on/off | shared | N N N N | OP5 |
| `src.section-now` | **Section on screen** | Which part of the page is being read | the sections | choice | shared | N N N N | OP5 |
| `src.drag` | **Is dragged** | How far and how fast a layer is pulled | direction, limits | point, on/off | exclusive | Y N N N | OP8 |
| `src.swipe` | **Is swiped** | A quick flick on touch or trackpad | direction | moment | shared | N N N N | OP8 |
| `src.time` | **Time running** | A clock that never stops | speed | number | shared | Y Y Y Y | OP3a |
| `src.finished` | **Something finished** | An animation, video or wait has ended | which one | moment | shared | P N N N | OP4 |
| `src.effect-says` | **Another preset says** | A moment or number another preset offers, such as "Shine: passing" | the preset, what it offers | any | shared | N N N N | OP4 |
| `src.memory` | **A remembered value changed** | A switch, number or choice got a new value | which one | moment, choice | shared | P N N N | OP6 |
| `src.loaded` | **Is loaded** | Pictures, fonts or a 3D scene are ready, or failed | what to wait for | moment | shared | N N N N | OP9 |
| `src.facts` | **The layer's own facts** | Its width, height, turn and place | which fact | number | shared | P P N N | OP4 |
| `src.frame-rate` | **Device keeps up** | Whether this device draws smoothly | – | on/off | shared | N N N N | OP9 |
| `src.media-time` | **Video or sound place** | How far a video or sound has played | which one | number | shared | N N N N | OP8 |
| `src.sound-level` | **Loudness** | How loud a playing sound is | which band | number | shared | Y N N N | later |
| `src.device-tilt` | **Phone tilt** | How a phone is held (the visitor must allow it) | strength | point | shared | Y N N N | later |

### 9.2 Feels (`feel`): how a change behaves on its way

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `feel.range` | **From-to range** | Turns one range into another, such as 0-300 px into 100-0% | from, to, stop at the ends, flip | number to number | in order | Y Y Y Y | OP3a |
| `feel.ease` | **Easing and length** | How a change starts and ends, and how long it takes | length, feel, own curve | moment or on/off to number | per change | Y Y Y P | OP3a |
| `feel.smooth` | **Follow softly** | Lags behind and catches up | how lazy | number to number | in order | Y Y Y Y | OP3b |
| `feel.spring` | **Bounce** | Overshoots and settles | bounce, time | number to number | in order | Y Y P Y | OP3b |
| `feel.steady` | **Steady speed** | Moves at one speed, however far | speed | number to number | in order | Y Y P Y | OP4 |
| `feel.falloff` | **Reach shape** | How an influence fades with distance | reach, soft or sharp | number to number | in order | Y Y N Y | OP3b |
| `feel.loop` | **Repeat** | Again and again, or there and back | times, there-and-back, pause between | number to number | per change | Y Y Y P | OP3a |
| `feel.stagger` | **One by one** | Each part starts a little after the last | gap, order: reading, from the middle, mixed | per part | per change | P Y Y P | OP3b |
| `feel.wait` | **Wait** | Starts later. Can be cancelled, or start over with each new moment | seconds, cancel if, start over | moment to moment | in order | P P Y P | OP4 |
| `feel.timeline` | **Steps over time** | Several changes, each with its own start and length | tracks, loop, carry on from where it is | moment to numbers | per change | Y Y Y P | OP4 |
| `feel.in-out` | **Different in and out** | One way to arrive and another to leave | time, feel and gap for each way | on/off to number | per change | N N N N | OP4 |
| `feel.hold` | **Keep a value** | Remembers what a value was at one moment | when to take it | any to any | in order | Y Y N N | OP4 |
| `feel.wave` | **Swing** | A smooth back-and-forth that never stops | size, speed, offset | number to number | in order | P P N N | OP4 |
| `feel.wobble` | **Wander** | Drifts without a pattern | size, speed, seed | number to number | in order | Y Y N N | OP4 |
| `feel.variety` | **Variety** | Every part gets its own slightly different number | how different, seed | per part | in order | P P N P | OP4 |
| `feel.my-place` | **My place in the list** | Which one this part is: first, second, last | count from, before or after | number per part | in order | P P N N | OP4 |
| `feel.steps` | **Steps** | Jumps in whole steps instead of gliding | step size | number to number | in order | Y Y N Y | OP5 |
| `feel.speed-of` | **Speed of a value** | How fast any other value is changing | – | number to number | in order | Y Y N N | OP5 |
| `feel.table` | **Look it up** | Picks a value from a small table, such as row 3's title | rows and columns | number or choice to any | in order | P N N N | OP6 |
| `feel.wrap` | **Go round** | After the last comes the first | size of one round | number to number | in order | N N N N | OP8 |
| `feel.trail` | **Late copies** | Each copy follows the one before | gap, how many | number per part | in order | P P Y N | OP8 |

### 9.3 Only when (`only`): conditions, and ways to join them

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `only.on-screen` | **Only on screen** | Sleeps when nobody can see it (always on, not a choice) | – | lets through | all must agree | P P N P | OP2 |
| `only.reduced-motion` | **Visitor asked for less motion** | Shows the finished look, a calm version, or nothing | finished, calm, off | lets through | all must agree | Y Y N P | OP2 |
| `only.once` | **Only once** | The first time only: per visit, or ever | per visit, ever | lets through | all must agree | P P N P | OP4 |
| `only.two-lines` | **Different on and off points** | Turns on at one point and off at another, so it never flickers | on at, off at | number to on/off | in order | Y Y N N | OP5 |
| `only.direction` | **Only one way** | Only when scrolling down, or only up | down, up | lets through | all must agree | P N N N | OP5 |
| `only.screen-size` | **Only on these screens** | Phone, tablet, desktop, tall or wide | sizes | lets through | all must agree | Y N N N | OP6 |
| `only.mouse-touch` | **Only with a mouse, or touch** | Hover ideas for mice, tap ideas for fingers | mouse, touch | lets through | all must agree | Y Y N N | OP6 |
| `only.memory-is` | **Only if a value is** | Checks a remembered value, or that it is not | value, is or is not | lets through | all must agree | P N N N | OP6 |
| `only.cooldown` | **Not again for a while** | Ignores repeats for a moment | seconds | lets through | all must agree | N N N N | OP6 |
| `only.all-any` | **All of, or any of** | Joins two or more conditions | all, any | on/off to on/off | in order | Y N N N | OP6 |
| `only.first-of` | **First that applies** | Tries inputs in order: keyboard, then touch, then mouse | the order | any to any | in order | P N N N | OP6 |
| `only.latest-of` | **Whichever came last** | Starts counting from the latest of several moments | the moments | moments to moment | in order | N N N N | OP6 |
| `only.light-dark` | **Visitor likes dark or light** | Reads the device's colour setting | dark, light | lets through | all must agree | N N N N | OP6 |
| `only.quality` | **Only on strong devices** | Full, light or still version | full, light, still | lets through | all must agree | N N N N | OP9 |

### 9.4 Changes (`chg`): what about the layer changes

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `chg.move` | **Move** | Across, down, nearer | across, down | number | adds | Y Y Y Y | OP3b |
| `chg.turn` | **Turn** | Flat rotation | degrees | number | adds | Y Y Y Y | OP3b |
| `chg.size` | **Size** | Bigger or smaller, both ways or one | amount, wide, tall | number | multiplies | Y Y Y Y | OP3b |
| `chg.fade` | **Fade** | See-through to solid | percent | number | multiplies | Y Y Y Y | OP3b |
| `chg.tilt` | **Tilt in depth** | Leans towards or away from you | lean up, lean sideways, depth | number | adds | Y Y Y P | OP3b |
| `chg.skew` | **Slant** | Leans like italic text | degrees | number | adds | Y Y Y ? | OP3b |
| `chg.pivot` | **Turning point** | The point a layer turns and grows from | nine points, or by hand | point | last wins | Y Y Y ? | OP3b |
| `chg.colour` | **Colour** | Fill, text, line or shadow colour | which one, colour | colour | last wins | Y Y Y P | OP3b |
| `chg.corners` | **Corner roundness** | Square to pill | pixels | number | last wins | Y Y Y P | OP3b |
| `chg.line` | **Outline** | Border width and look | width, colour, kind | number, colour | last wins | Y Y Y ? | OP3b |
| `chg.lift` | **Lift** | A shadow that softens and moves as if the layer rose | height | number | adds | Y Y Y ? | OP3b |
| `chg.blur` | **Blur** | Out of focus | pixels | number | adds | Y Y Y P | OP3b |
| `chg.picture-look` | **Picture look** | Brightness, contrast, greyness, tint | each amount | number | multiplies | Y Y Y ? | OP3b |
| `chg.fx-setting` | **Any setting of an added material** | Moves a setting such as "shine angle" | which setting | number, colour | by its setting | Y Y P N | OP3a |
| `chg.blend` | **Mixing** | How the layer mixes with what is behind | mode | choice | last wins | Y Y Y ? | OP3b |
| `chg.hold-still` | **Hold still while scrolling** | Stays put while the page moves past | how long | on/off | exclusive | Y P Y Y | OP3b |
| `chg.smooth-page` | **Smooth page scrolling** | Eases the page's own scroll | how soft | number | exclusive | Y N Y Y | OP3b |
| `chg.count` | **Count up** | Runs a number up or down | from, to, places | number | exclusive | Y Y Y Y | OP3b |
| `chg.letters` | **Scramble or type** | Letters appear one by one, or decode | kind, speed | number | exclusive | Y Y Y Y | OP3b |
| `chg.wipe` | **Wipe** | Uncovers from one side, like handwriting | side, slant, soft edge | number | in order | P P P P | OP4 |
| `chg.copies` | **Vary copies** | Changes each copy by its place, the pointer or scroll | size, fade, shift, tint | number per copy | in order | Y Y Y P | OP4 |
| `chg.draw` | **Draw the line** | A stroke draws itself | start, end, several strokes one by one | number | last wins | Y Y Y N | OP5 |
| `chg.travel` | **Travel along a line** | Moves a layer along a path, turning with it | the path, place on it | number | adds | Y Y Y N | OP5 |
| `chg.frame` | **Frame of a picture sequence** | Flips through pictures | which frame | number | last wins | Y Y Y P | OP5 |
| `chg.show` | **Show or hide** | Really gone: not clickable, not read aloud | shown | on/off | hidden if any hides | Y ? ? ? | OP6 |
| `chg.front` | **Bring to front** | Which layer lies on top | step | number | last wins | Y ? Y ? | OP6 |
| `chg.text` | **Change the words** | Puts other words in a text layer | words, or a column of a table | text | last wins | Y P Y ? | OP6 |
| `chg.picture` | **Swap the picture** | Another picture or file | which file, cross-fade | choice | last wins | Y ? ? ? | OP6 |
| `chg.layout` | **Rearrange** | Another arrangement of the same parts, gliding between | arrangement | choice | exclusive | Y Y Y P | OP6 |
| `chg.toward` | **Go to another layer** | Moves towards a layer or point: 0 stays, 1 is there | the layer, how far | number | adds | P N N N | OP6 |
| `chg.mask` | **Shape window** | Shows the layer through a shape | shape, softness | number | in order | Y Y Y P | OP7 |
| `chg.morph` | **Become another shape** | One drawing melts into another | the other shape | number | exclusive | Y Y Y N | OP7 |
| `chg.letter-weight` | **Letter weight** | Thin to bold, if the font can | weight | number | last wins | Y Y Y P | OP7 |
| `chg.gradient` | **Move the gradient** | Shifts or turns a gradient fill | angle, shift | number | last wins | Y ? ? N | OP7 |
| `chg.stretch` | **React to its own speed** | Stretches, leans or blurs when it moves fast | each amount | number | multiplies | Y Y Y N | OP8 |
| `chg.body` | **Weight and bounce** | Falls, is thrown, bumps into others | weight, bounce, grip, return | body | exclusive | Y N N N | OP8 |
| `chg.camera` | **Camera** | Where a 3D scene is seen from | orbit, distance, look at | numbers | adds | Y Y Y N | OP10 |

### 9.5 Adds (`add`): what new thing is drawn

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `add.shadow` | **Shadow** | A soft shape under the layer | place, softness, colour | settings | in order | Y Y Y Y | OP3b |
| `add.glow` | **Glow** | Light around the edge | size, strength, colour | settings | in order | Y Y Y Y | OP3b |
| `add.sheen` | **Band of light** | A bright band lying across the layer; its place can be moved | place, angle, width, colour, strength | settings | in order | P P P N | OP3a |
| `add.spot` | **Spot of light** | A soft round light on the layer; its place can be moved | place, size, colour | settings | in order | N N N N | OP3b |
| `add.relief` | **Lit edges** | Light that catches the layer's edges | light angle, height, gloss | settings | in order | Y Y Y Y | OP3b |
| `add.grain` | **Grain** | Film or paper grain | amount, size | settings | in order | Y Y Y Y | OP3b |
| `add.dots` | **Halftone dots** | Printed dots that open round the pointer | spacing, reach | settings | in order | Y Y Y Y | OP3b |
| `add.colour-split` | **Colour split** | Red and blue slide apart | distance, angle | settings | in order | Y Y Y Y | OP3b |
| `add.bend` | **Bent glass** | Bends what is seen near the edge | strength, width | settings | in order | Y Y Y Y | OP3b |
| `add.frost` | **Frosted glass** | Blurs what is behind | blur, tint | settings | exclusive | Y Y Y ? | OP3b |
| `add.pieces` | **Floating pieces** | Many small shapes that are born, move and vanish: bubbles, sparks, snow, confetti | shape, how many, size, speed, direction, sway, life | settings | in order | P N N N | OP3a |
| `add.route` | **Route line** | A smooth line through layers you choose | the layers, curve, width, dotted ghost | settings | in order | P N N N | OP5 |
| `add.scribble` | **Hand line** | An underline, ring or arrow that looks drawn | kind, roughness, width | settings | in order | P N N N | OP5 |
| `add.puffy` | **Puffy surface** | The layer becomes foil, plastic or satin that dents | puff, gloss, creases, material | settings | exclusive | Y Y Y N | OP7 |
| `add.peel` | **Peeling corner** | The layer is a sticker whose corner folds back | amount, corner, paper colours | settings | exclusive | P N N N | OP7 |
| `add.back-side` | **A back side** | Another layer on the reverse, for flipping | the layer | settings | exclusive | P P N N | OP7 |
| `add.liquid` | **Liquid fill** | Fills like a cup, with a moving wave | level, wave size, speed, colour | settings | in order | N N N N | OP7 |
| `add.ripple` | **Ripple and distortion** | The layer wavers like water | strength, size, speed | settings | in order | Y Y Y P | OP7 |
| `add.moving-colour` | **Moving colours** | Slow clouds of colour | colours, speed, softness | settings | in order | P N N N | OP7 |
| `add.cursor` | **Own cursor** | A shape that takes the pointer's place | the layer, grows over | settings | exclusive | P ? P P | OP8 |
| `add.ticker` | **Endless strip** | Its contents run past forever | direction, speed, gap | settings | exclusive | N N N N | OP8 |
| `add.video` | **Video** | A playing video in the layer | file, loop, muted | settings | exclusive | N N N N | OP8 |
| `add.scene` | **3D scene** | Models, a camera, light and shadow | models, camera, light, quality | settings | exclusive | Y Y Y N | OP10 |

### 9.6 Fits (`fit`): how sizes behave on every screen

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `fit.fluid` | **Grow with the screen** | A size that moves between a smallest and a largest value | smallest, largest, on which widths | setting | one per size | P ? ? ? | OP5 |
| `fit.section` | **Measure against its section** | A size as a share of the section it is in, not of the whole screen | which section, share | setting | one per size | N N N N | OP5 |
| `fit.least-most` | **Smaller or larger of two** | Takes the smaller (or larger) of two sizes, such as width and height | two sizes | setting | one per size | N N N N | OP5 |
| `fit.ratio` | **Keep its shape** | Width and height stay in proportion | proportion | setting | last wins | P ? ? ? | OP5 |
| `fit.shared` | **Shared values and sums** | A size or colour with a name, used in many places, and simple sums of them | name, value, sum | setting | one per setting | P ? ? ? | OP5 |
| `fit.outline` | **Text outline** | A line round letters, behind or in front of them | width, colour, behind | setting | last wins | N N N N | OP5 |

### 9.7 Remembers (`mem`): what the page knows

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `mem.switch` | **Switch** | Two or more named values, such as chaos and calm | names, first value, for: page, section or this copy | choice | last write wins | P N N N | OP6 |
| `mem.look` | **A look for each value** | What the layer looks like at each value of a switch | the switch, a look per value | choice to looks | by property | Y P Y N | OP6 |
| `mem.number` | **Counter** | A number that goes up and down | first, lowest, highest | number | last write wins | P N N N | OP6 |
| `mem.chosen` | **Which one is chosen** | One of several layers; next, previous, none | the layers, may be none | choice | last write wins | N N N N | OP6 |
| `mem.table` | **Small table** | Rows of words, colours and numbers that layers can show | rows, columns | any | last write wins | N N N N | OP6 |
| `mem.theme` | **Light and dark** | The page's colour mode, changed by the visitor | modes | choice | last write wins | Y P P P | OP6 |
| `mem.saved` | **Remember next time** | Keeps a value after the page is closed | which value | any | last write wins | N N N N | OP6 |

### 9.8 Does (`do`): what happens once, at a moment

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `do.play` | **Play** | Starts steps over time, forwards or backwards | which, direction, from here or the start | moment | in order | Y Y Y P | OP4 |
| `do.stop` | **Stop or finish** | Pauses, stops, or jumps to the end | which, how | moment | in order | P N N N | OP4 |
| `do.set` | **Set a value** | Changes a switch, number or choice | which, to what, next, previous, other one | moment | in order | P N N N | OP6 |
| `do.go` | **Go somewhere** | A page, a section or another site | where | moment | last wins | Y Y Y Y | OP6 |
| `do.arrange` | **Switch arrangement** | Shows another version of a component | which | moment | last wins | Y Y Y Y | OP6 |
| `do.focus` | **Move the keyboard there** | Puts keyboard focus on a layer, for menus and windows | the layer | moment | last wins | P N N N | OP6 |
| `do.lock-page` | **Hold the page** | The page cannot scroll while a window is open | – | on/off | held while any asks | N N N N | OP6 |
| `do.burst` | **Burst** | Throws out many pieces at once | how many, how strong | moment | in order | P N N N | OP7 |
| `do.video` | **Control a video or sound** | Play, pause, go to a place | which, what | moment | last wins | N N N N | OP8 |
| `do.sound` | **Play a sound** | A short sound, only after the visitor has clicked | file, loudness | moment | in order | P N N N | OP8 |
| `do.load` | **Load now** | Fetches a heavy part early, or lets it go | what | moment | in order | N N N N | OP9 |
| `do.send` | **Send a form or copy text** | Needs a place to send it to | where | moment | in order | P P N N | later |

### 9.9 On what (`to`): who is changed

| Option | Name | What it does | Settings | Gives or takes | Two at once | S C U E | From |
|---|---|---|---|---|---|---|---|
| `to.self` | **This layer** | The one the preset is on | – | target | – | Y Y Y Y | OP3a |
| `to.parts` | **Its parts** | Words, letters, or the layers inside, each on its own | words, letters, layers inside | target set | – | Y P P P | OP4 |
| `to.copies` | **Its copies** | Every copy made by Repeat or Clone | – | target set | – | Y Y Y P | OP4 |
| `to.layer` | **Another layer** | Picked on the canvas | pick it | target | – | Y P N P | OP6 |
| `to.tag` | **Every layer with a label** | All layers called "sticker", wherever they are | the label | target set | – | Y N N N | OP6 |
| `to.page` | **The page** | Background and scrolling | – | target | – | Y ? ? ? | OP6 |
| `to.object` | **A thing in a 3D scene** | One model, or all models with a label | pick it | target | – | P N N N | OP10 |

### 9.10 What the list says

- **22** of 159 options exist fully today. They have to be wrapped, not invented.
- **106** exist in part, or have a column that is not checked (17 of them have a `?`). The usual gap is the export: the canvas can do it and the page cannot.
- **31** do not exist at all.
- Not in the list, on purpose: an own drawing engine, a fluid simulation, face or hand tracking. No page in reach needs them.

## 10. The presets

The first list. "First controls" are the ones that show without opening *More options*. "From" is the phase in which all its options exist.
Every preset here is made only from options in §9; a script checked that.

### 10.1 Light and shine

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Shine sweep** | shine, shiny, gleam, flash, light | A streak of light crosses it | `add.sheen` `src.hover` `feel.ease` `chg.fx-setting` | Plays when, Speed, Angle, Width, Colour | OP3a |
| **Glossy** | glossy, wet, polished, shiny | A soft highlight that follows the pointer | `add.sheen` `add.relief` `src.pointer` `feel.smooth` `chg.fx-setting` | Strength, Softness, Follows pointer, Colour | OP3b |
| **Spotlight** | spotlight, torch, light, cursor light | A round light under the pointer | `add.spot` `src.pointer` `feel.smooth` `chg.fx-setting` | Size, Colour, Strength, Laziness | OP3b |
| **Glow** | glow, neon, light up | The edge lights up | `add.glow` `src.hover` `feel.ease` `chg.fx-setting` | Colour, Size, Strength, Plays when | OP3b |
| **Breathing glow** | pulse, glow, alive | A glow that comes and goes | `add.glow` `src.time` `feel.loop` `feel.ease` `chg.fx-setting` | Colour, Speed, Strength | OP3b |
| **Sparkle** | sparkle, twinkle, glitter, stars | Small stars twinkle on it | `add.pieces` `src.time` | How many, Size, Speed, Colour | OP3a |
| **Frosted glass** | frosted, glass, blur behind | What is behind goes soft | `add.frost` `chg.line` | Blur, Tint, Edge | OP3b |

### 10.2 Bubbles, pieces and air

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Floating bubbles** | bubble, bubbles, soap, float | Clear bubbles drift up | `add.pieces` `src.time` `feel.range` | How many, Size, Speed, Sway, Colour | OP3a |
| **Fizz** | fizz, soda, bubble, tiny | Tiny quick bubbles | `add.pieces` `src.time` | How many, Speed, Colour | OP3a |
| **Snow** | snow, winter, falling | Flakes fall past | `add.pieces` `src.time` | How many, Size, Wind | OP3a |
| **Confetti** | confetti, party, celebrate | Paper bursts on a click | `add.pieces` `src.click` `do.burst` | How many, Colours, Spread, Strength | OP7 |
| **Puffy** | puffy, bubble, balloon, inflated, foil | The layer swells like a balloon | `add.puffy` `add.shadow` `src.press` | Puff, Gloss, Creases, Material | OP7 |
| **Jelly** | jelly, bubble, squishy, wobble | It squashes and wobbles | `chg.size` `src.press` `src.hover` `feel.spring` `feel.timeline` | Squash, Wobble, Speed | OP4 |

### 10.3 Arrive and leave

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Fade in** | fade, appear, soft | Comes up from nothing | `src.in-view` `chg.fade` `feel.ease` | Time, Wait, Both ways | OP3b |
| **Slide up** | slide, slide in, rise, up | Rises into place | `src.in-view` `chg.move` `chg.fade` `feel.ease` | Distance, Time, Feel, Both ways | OP3b |
| **Pop in** | pop, bounce, appear | Jumps up a little too big | `src.in-view` `chg.size` `chg.fade` `feel.spring` | Bounce, Time, Wait | OP3b |
| **One by one** | stagger, list, cards | Parts arrive in turn | `src.in-view` `chg.move` `chg.fade` `feel.stagger` `feel.ease` | Gap, Order, Distance, Time | OP3b |
| **Word by word** | words, text, headline | A headline arrives word by word | `src.in-view` `to.parts` `feel.stagger` `chg.move` `chg.fade` `feel.ease` | Gap, By words or letters, Feel | OP4 |
| **Focus in** | blur, focus, dreamy | Comes into focus | `src.in-view` `chg.blur` `chg.fade` `feel.ease` | Blur, Time | OP3b |
| **Wipe in** | wipe, reveal, uncover | Uncovered from one side | `src.in-view` `chg.wipe` `feel.ease` | Side, Time, Soft edge | OP4 |
| **Handwritten** | handwriting, write, signature | Looks written by hand | `src.in-view` `chg.wipe` `feel.ease` `feel.wait` | Time, Wait, Both ways | OP4 |
| **Stamp** | stamp, seal, thump | Lands hard like a rubber stamp | `src.in-view` `feel.timeline` `feel.in-out` `chg.size` `chg.fade` | Weight, Time, Wait | OP4 |
| **Drop like a sticker** | sticker, drop, stick | Drops, presses flat, and its corner settles | `src.in-view` `feel.timeline` `feel.in-out` `add.peel` `chg.move` `chg.turn` `chg.size` `chg.fade` `chg.lift` | Height, Peel, Time, Wait | OP7 |
| **Typed** | type, typewriter, typing | Letters are typed | `src.in-view` `chg.letters` `feel.ease` | Speed, Cursor | OP3b |
| **Count up** | count, number, stats | A number runs up | `src.in-view` `chg.count` `feel.ease` | From, Time, Places | OP3b |

### 10.4 Hover and touch

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Lift** | lift, hover, raise, float | Rises off the page | `src.hover` `chg.move` `chg.lift` `feel.spring` | Height, Shadow, Feel | OP3b |
| **3D tilt** | tilt, 3d, card | Leans towards the pointer | `src.pointer` `chg.tilt` `feel.smooth` | Lean, Depth, Laziness | OP3b |
| **Magnet** | magnet, attract, pull | Pulled to a near pointer | `src.near` `src.pointer` `chg.move` `feel.falloff` `feel.spring` | Reach, Pull, Bounce | OP3b |
| **Follow** | follow mouse, follow, chase, cursor | Comes after the pointer | `src.pointer` `chg.move` `feel.spring` | Laziness, Bounce, How far | OP3b |
| **Shy away** | avoid, dodge, repel | Moves out of the pointer's way | `src.near` `src.pointer` `chg.move` `feel.falloff` `feel.smooth` | Reach, Push, Return | OP3b |
| **Bouncy press** | press, button, bounce, bubble | Gives under a press | `src.press` `chg.size` `feel.spring` | Depth, Bounce | OP3b |
| **Peeling corner** | peel, sticker, corner | The nearest corner lifts | `src.hover` `src.pointer` `feel.hold` `add.peel` `chg.lift` `feel.in-out` `feel.timeline` | How far, Paper colour, Time | OP7 |
| **Flip card** | flip, turn over, back | Turns to its back | `src.click` `add.back-side` `chg.tilt` `feel.ease` | Direction, Time, On hover or click | OP7 |
| **Drawn underline** | underline, pencil, link | A pencil line draws under a link | `src.hover` `add.scribble` `chg.draw` `feel.in-out` | Kind, Colour, Time | OP5 |
| **Opens as you come near** | envelope, open, near | Opens as the pointer comes close | `src.near` `only.two-lines` `feel.range` `feel.steady` `only.first-of` `only.mouse-touch` `chg.tilt` | Reach, Speed, On touch | OP6 |
| **Water ripple** | water, ripple, liquid | Wavers under the pointer | `src.pointer` `add.ripple` `feel.smooth` `chg.fx-setting` | Strength, Size | OP7 |

### 10.5 Scroll

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Depth** | parallax, depth, layers | Moves slower or faster than the page | `src.scroll-layer` `feel.range` `chg.move` | Depth, Direction | OP3b |
| **Hold and tell** | pin, sticky, story | Stays while the text goes past | `src.scroll-layer` `chg.hold-still` | How long, Where | OP3b |
| **Turn with scroll** | rotate on scroll, rotate, scroll, spin | Turns as you scroll | `src.scroll-layer` `feel.range` `chg.turn` | How far, Laziness | OP3b |
| **Line that leads the way** | line, path, draw, route | A line draws down the page | `add.route` `src.scroll-layer` `chg.draw` `feel.smooth` | Layers, Width, Colour, Laziness | OP5 |
| **Wake when the line arrives** | line, path, trigger | Layers appear when the line reaches them | `src.line-reached` `only.two-lines` `feel.in-out` `feel.stagger` `to.layer` | Which line, Which layers, Early or late | OP6 |
| **Prints as you scroll** | receipt, bill, printer | Each line comes out in turn | `src.marks-passed` `src.scrolling` `chg.hold-still` `feel.my-place` `chg.text` `chg.move` `to.layer` | Lines, Where, Buzz | OP6 |
| **Slant with speed** | skew, fast, scroll | Leans when you scroll fast | `src.scroll-speed` `chg.skew` `feel.smooth` `feel.range` | How much, Laziness | OP5 |
| **Film on scroll** | sequence, video, scroll | Pictures play as you scroll | `src.scroll-layer` `chg.frame` `feel.range` | Pictures, Start, End | OP5 |
| **Smooth page** | smooth, scroll, butter | The whole page glides | `chg.smooth-page` | Softness | OP3b |

### 10.6 Always moving

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Gentle float** | float, hover, bob | Bobs slowly | `src.time` `feel.loop` `feel.ease` `chg.move` | Height, Speed | OP3b |
| **Spin** | spin, rotate, turn | Turns forever | `src.time` `feel.loop` `chg.turn` | Speed, Direction | OP3b |
| **Pulse** | pulse, beat, heart | Grows and shrinks | `src.time` `feel.loop` `feel.ease` `chg.size` | Size, Speed | OP3b |
| **Wander** | drift, wander, alive | Drifts without a pattern | `src.time` `feel.wobble` `chg.move` `chg.turn` | How far, Speed | OP4 |
| **Endless strip** | marquee, ticker, logos | Logos run past | `add.ticker` `src.time` `feel.wrap` `src.scroll-speed` | Speed, Direction, Gap | OP8 |
| **Moving colours** | aurora, gradient, background | Clouds of colour | `add.moving-colour` `src.time` | Colours, Speed, Softness | OP7 |
| **Fills like a cup** | fill, liquid, loading, coffee | A word fills up | `add.liquid` `src.time` `src.loaded` `feel.timeline` `do.stop` | Colour, Wave, Time | OP9 |

### 10.7 Pages that remember

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Page switch** | toggle, switch, mode, chaos, calm | One switch changes the whole page | `mem.switch` `src.click` `do.set` `mem.look` `src.memory` `to.tag` `to.layer` | Names, First value, Changes by itself after | OP6 |
| **Light and dark** | dark mode, night, theme | The visitor picks light or dark | `mem.theme` `src.click` `do.set` `only.light-dark` `mem.saved` | Start with, Remember | OP6 |
| **Tabs** | tabs, sections, switch | One of several is shown | `mem.chosen` `src.click` `src.key` `do.set` `mem.look` `chg.show` | First tab, Movement | OP6 |
| **Open and close** | accordion, faq, menu, open | Opens under a press | `mem.switch` `src.click` `src.key` `do.set` `chg.layout` `only.first-of` | Starts open, Time | OP6 |
| **Window** | popup, modal, dialog | A window over the page | `mem.switch` `src.click` `src.key` `src.press-outside` `do.set` `do.focus` `do.lock-page` `chg.show` `feel.in-out` | Opens from, Time | OP6 |
| **Parts that explain** | hotspot, details, layers | Point at a part and read about it | `mem.chosen` `mem.table` `feel.table` `chg.text` `chg.colour` `chg.show` `src.hover` `src.focus` `src.key` `src.press-outside` `do.set` `feel.my-place` `chg.move` `only.mouse-touch` | Words, Lift, Time | OP6 |
| **Hint that shows once** | hint, help, tutorial | Shows how it works, once | `src.in-view` `feel.wait` `only.once` `only.memory-is` `do.set` | After, For how long | OP6 |
| **Slides** | slider, carousel, gallery | Pictures you swipe through | `mem.chosen` `src.drag` `src.swipe` `src.key` `do.set` `feel.wrap` `feel.spring` `chg.move` | Loop, By itself, Feel | OP8 |

### 10.8 Hands and play

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Throw it** | drag, throw, toss | Pick it up and throw it | `src.drag` `chg.body` | Weight, Bounce, Comes back | OP8 |
| **Falling letters** | gravity, fall, letters | Letters drop and pile up | `src.in-view` `to.parts` `chg.body` | Weight, Bounce, Starts when | OP8 |
| **Own cursor** | cursor, pointer, blob | A shape follows instead of the arrow | `add.cursor` `src.pointer` `feel.smooth` | Shape, Laziness, Grows over | OP8 |
| **Click sound** | sound, click, tick | A small sound | `src.click` `do.sound` | Sound, Loudness | OP8 |

### 10.9 3D

| Preset | Found with | What you see | Made of | First controls | From |
|---|---|---|---|---|---|
| **Turning product** | 3d, product, spin, model | A model turns with scroll or pointer | `add.scene` `to.object` `src.pointer` `src.scroll-layer` `chg.turn` `feel.smooth` | Model, Follows, How far | OP10 |
| **Things in the air** | 3d, floating, scatter | Models hang around the title and dodge | `add.scene` `to.object` `src.near` `src.pointer` `feel.wave` `feel.variety` `chg.move` `chg.turn` `feel.smooth` | Models, Spread, Dodge, Float | OP10 |
| **Swallowed up** | vacuum, swallow, 3d | Everything is pulled into one thing | `add.scene` `to.object` `chg.toward` `chg.size` `feel.in-out` `feel.stagger` `mem.switch` `src.memory` | Into what, Time, Gap | OP10 |

### 10.10 Presets that are not here yet

The looks in the Animate card today that are not named above (*From left*, *Zoom out*, *Swing*, *Nudge*, *Dim*, *Sink*, *Squash*, *Hold still*,
*Breathe*, *Sway*, *Blink*, *Decrypt*, *Swap words* and so on) become presets with the same names. Nobody loses one.

## 11. Kaapi, behaviour by behaviour

The seven scripts hold **99** behaviours. **They are not all the code on that page**: §11.3 counts the Style code and SVG code as well. This table lists each one with the options that would replace it. "From" is the first phase
in which all its options exist. The order of work was chosen from this table.

| After phase | Behaviours possible without code | Of 99 |
|---|---|---|
| OP2 | +2 | 2 |
| OP3b | +6 | 8 |
| OP4 | +13 | 21 |
| OP5 | +6 | 27 |
| OP6 | +43 | 70 |
| OP7 | +7 | 77 |
| OP9 | +10 | 87 |
| OP10 | +12 | 99 |

| # | What happens | Options | From |
|---|---|---|---|
| 1 | Chooses full, light or still once, from the device | `only.quality` `only.reduced-motion` | OP9 |
| 2 | Page switch chaos/calm; knows when it changed and whether a person did it | `mem.switch` `do.set` | OP6 |
| 3 | A two-way show/hide look on any part | `mem.look` `feel.in-out` `feel.wait` | OP6 |
| 4 | Pop: fade, grow past full size, turn from -70 degrees | `chg.fade` `chg.size` `chg.turn` `feel.in-out` | OP4 |
| 5 | Stamp: size 1.9 to 1 in .22 s | `chg.size` `chg.fade` `feel.in-out` | OP4 |
| 6 | Drop: size 1.7 to 1 in .32 s | `chg.size` `chg.fade` `feel.in-out` | OP4 |
| 7 | Tape: grows from its left end | `chg.size` `chg.pivot` `chg.fade` `feel.in-out` | OP4 |
| 8 | Plain fade | `chg.fade` `feel.in-out` | OP4 |
| 9 | Handwriting wiped on from the left | `chg.wipe` `feel.in-out` | OP4 |
| 10 | Pencil strokes draw one after another | `chg.draw` `feel.stagger` `feel.in-out` | OP5 |
| 11 | Sticker drops in: five overlapping steps | `feel.timeline` `feel.wait` `add.peel` `chg.move` `chg.turn` `chg.size` `chg.fade` `chg.lift` `src.facts` | OP7 |
| 12 | Sticker leaves in another way than it came | `feel.timeline` `feel.in-out` `add.peel` `chg.move` `chg.fade` `chg.size` | OP7 |
| 13 | Corner lifts on hover, mouse only, after landing only | `src.hover` `only.mouse-touch` `only.memory-is` `add.peel` `chg.lift` `feel.in-out` | OP7 |
| 14 | Peels from the corner nearest the pointer | `src.pointer` `feel.hold` `add.peel` | OP7 |
| 15 | A new move starts from where the last one was | `feel.timeline` | OP4 |
| 16 | The peel itself: fold, mirrored back, paper shading | `add.peel` | OP7 |
| 17 | Shadow follows the lift | `chg.lift` `feel.range` | OP3b |
| 18 | Pencil underline on links, by hover or keyboard | `src.hover` `src.focus` `add.scribble` `chg.draw` `feel.in-out` `feel.stagger` | OP6 |
| 19 | The word fills like a cup while loading | `add.liquid` `feel.ease` | OP7 |
| 20 | The liquid's edge waves | `add.liquid` `src.time` `feel.loop` | OP7 |
| 21 | When ready, the fill finishes from where it is, then the page opens | `src.loaded` `feel.hold` `feel.timeline` `src.finished` `do.set` | OP9 |
| 22 | Controls slide in after opening | `src.memory` `chg.fade` `chg.move` `feel.wait` `feel.ease` | OP6 |
| 23 | If loading never ends, controls show after 20 s | `feel.wait` `only.all-any` `chg.show` | OP6 |
| 24 | Script word becomes "calm." and is rewritten | `src.memory` `chg.text` `chg.wipe` `do.play` | OP6 |
| 25 | The switch's own look: track, knob, labels | `mem.look` `chg.colour` `chg.move` `feel.ease` | OP6 |
| 26 | Click the switch or either label | `src.click` `do.set` | OP6 |
| 27 | Calm comes by itself: 2.6 s after opening and once the till is loaded, unless chosen by hand | `feel.wait` `only.all-any` `src.loaded` `only.memory-is` `do.set` | OP9 |
| 28 | Calm also comes when the hero scrolls away | `src.in-view` `only.memory-is` `do.set` | OP6 |
| 29 | One soft pointer for the whole hero | `src.pointer` `feel.smooth` `only.mouse-touch` `only.quality` | OP9 |
| 30 | After 4 s of rest the hero drifts by itself | `src.pointer-idle` `feel.wave` `only.first-of` | OP6 |
| 31 | Three depths move by different amounts | `src.pointer` `feel.range` `chg.move` `to.layer` | OP6 |
| 32 | A device that can't keep up gets the light version | `src.frame-rate` `only.quality` | OP9 |
| 33 | Pictures replace the 3D, tall or wide | `only.quality` `only.screen-size` `chg.picture` `src.loaded` `do.load` | OP9 |
| 34 | Those pictures swap with the switch | `mem.look` `chg.fade` `chg.size` `feel.in-out` | OP6 |
| 35 | Text reveals 15% above the screen's bottom, both ways | `src.in-view` `chg.fade` `chg.move` `feel.ease` | OP3b |
| 36 | Everything is grey in chaos | `mem.look` `chg.picture-look` `to.tag` | OP6 |
| 37 | A line through marker layers, with a dotted ghost | `add.route` `only.screen-size` | OP6 |
| 38 | The line draws with scroll; its tip stays at 62% of the screen | `src.scroll-layer` `chg.draw` `feel.smooth` `feel.range` | OP5 |
| 39 | A dot rides the tip | `chg.travel` `chg.show` | OP6 |
| 40 | A scene lands when the tip is near and leaves only when it is well before | `src.line-reached` `only.two-lines` `do.set` | OP6 |
| 41 | Parts of a scene arrive in their own order | `feel.stagger` `feel.wait` | OP4 |
| 42 | Counts the marks that have passed the printer | `src.marks-passed` | OP5 |
| 43 | Line i's sticker shows once i marks have passed | `feel.my-place` `mem.look` `src.marks-passed` | OP6 |
| 44 | The printer's screen names the line being printed | `feel.table` `mem.table` `chg.text` | OP6 |
| 45 | The printer buzzes while scrolling | `src.scrolling` `feel.loop` `chg.move` | OP5 |
| 46 | At the end the printer sinks out of the screen | `src.scroll-layer` `feel.range` `chg.move` `chg.show` `chg.hold-still` | OP6 |
| 47 | The paper tears free past half way, and goes back | `only.two-lines` `chg.move` `chg.turn` `feel.ease` | OP5 |
| 48 | Ground colour follows the switch | `mem.look` `chg.colour` `to.page` | OP6 |
| 49 | Creases and handwritten amounts only in chaos | `mem.look` `chg.fade` | OP6 |
| 50 | Plain hover and keyboard looks | `src.hover` `src.focus` `chg.colour` `chg.line` | OP6 |
| 51 | The hint says "tap" where there is no mouse | `only.mouse-touch` `chg.show` | OP6 |
| 52 | Lunchboxes stack once, when they come into view | `src.in-view` `only.once` | OP4 |
| 53 | Column, tier and price sticker each wait their turn | `feel.stagger` `feel.my-place` `only.screen-size` | OP6 |
| 54 | Tiers fall 40 px with a small overshoot | `chg.move` `chg.fade` `feel.ease` | OP3b |
| 55 | The mouse opens and closes a tier | `src.hover` `only.mouse-touch` `do.set` `mem.chosen` | OP6 |
| 56 | The keyboard opens it; leaving closes only its own | `src.focus` `only.memory-is` `do.set` | OP6 |
| 57 | A tap toggles, a mouse click keeps it open | `src.click` `only.mouse-touch` `only.memory-is` `do.set` | OP6 |
| 58 | Escape closes | `src.key` `do.set` | OP6 |
| 59 | A touch elsewhere closes | `src.press-outside` `only.mouse-touch` `do.set` | OP6 |
| 60 | Everything above the open tier lifts | `feel.my-place` `mem.chosen` `chg.move` `feel.ease` | OP6 |
| 61 | The card's title, colour, note and height come from four rows | `mem.table` `feel.table` `chg.text` `chg.colour` `chg.move` | OP6 |
| 62 | The card fades and grows | `chg.fade` `chg.size` `feel.ease` | OP3b |
| 63 | A hint opens tier three once, writes a note, and closes | `feel.wait` `only.once` `only.memory-is` `do.set` `do.play` | OP6 |
| 64 | Any use by hand cancels the hint for all three | `mem.switch` `do.stop` `feel.wait` | OP6 |
| 65 | The plan in use comes to the front | `chg.front` `src.hover` `src.focus` | OP6 |
| 66 | Light version: one cheap shadow for all parts | `only.quality` `add.shadow` | OP9 |
| 67 | Six stickers fly out from behind the envelope | `chg.move` `chg.size` `chg.turn` `feel.in-out` `feel.stagger` `feel.my-place` `mem.look` | OP6 |
| 68 | Low ones dip before they rise | `feel.in-out` `src.facts` | OP4 |
| 69 | Keyboard first, then touch, then mouse | `only.first-of` `src.focus` | OP6 |
| 70 | Within 48 px it opens; over the button the card comes out | `src.near` `only.two-lines` | OP5 |
| 71 | On touch it opens with scroll | `only.mouse-touch` `src.scroll-layer` `feel.range` | OP6 |
| 72 | A tap opens it fully | `src.click` `only.mouse-touch` `do.set` | OP6 |
| 73 | Keyboard focus opens it fully | `src.focus` | OP6 |
| 74 | It closes when the pointer leaves the page | `src.pointer-left` | OP6 |
| 75 | It opens at a steady speed; the card follows softly | `feel.steady` `feel.smooth` | OP4 |
| 76 | The flap turns 180 degrees over the first 45% | `chg.tilt` `chg.pivot` `feel.range` | OP3b |
| 77 | Half way, the flap goes behind and the seal vanishes | `chg.front` `chg.show` `only.two-lines` | OP6 |
| 78 | The card rises over 30-90% | `chg.move` `chg.turn` `feel.range` `feel.ease` | OP3b |
| 79 | Stickers fly only when open is wanted and half done | `only.all-any` `only.two-lines` | OP6 |
| 80 | The envelope scales to its slot | `src.facts` `feel.range` `chg.size` | OP4 |
| 81 | Less motion: the finished page | `only.reduced-motion` | OP2 |
| 82 | Everything is measured again after a resize (by itself, nothing to set) | `src.facts` | OP4 |
| 83 | 3D things bob, each its own way | `to.object` `feel.wave` `feel.variety` `chg.move` | OP10 |
| 84 | 3D things shift with the pointer, far ones less | `to.object` `src.pointer` `feel.range` `chg.move` | OP10 |
| 85 | 3D things dodge the pointer | `to.object` `src.near` `feel.falloff` `feel.smooth` `chg.move` | OP10 |
| 86 | 3D things tumble with the pointer | `to.object` `src.pointer` `feel.wave` `feel.variety` `chg.turn` | OP10 |
| 87 | Calm swallows them into the till | `to.object` `chg.toward` `chg.size` `feel.in-out` `feel.stagger` `mem.look` | OP10 |
| 88 | Chaos throws them back with an overshoot | `to.object` `chg.toward` `feel.in-out` `feel.stagger` | OP10 |
| 89 | The till appears .38 s after the latest of three moments | `only.latest-of` `feel.wait` `to.object` `chg.size` `chg.turn` `chg.show` | OP10 |
| 90 | The till turns with the pointer and floats | `to.object` `src.pointer` `feel.wave` `chg.turn` `chg.move` | OP10 |
| 91 | A 6 s story loops, only in calm | `feel.timeline` `feel.loop` `only.memory-is` | OP6 |
| 92 | The receipt prints, fades and rises | `to.object` `feel.timeline` `chg.wipe` `chg.fade` `chg.move` | OP10 |
| 93 | The drawer slides out and back | `to.object` `feel.timeline` `chg.move` | OP10 |
| 94 | Eight coins jump in, one after another | `to.object` `chg.travel` `feel.timeline` `feel.stagger` `chg.turn` `chg.size` | OP10 |
| 95 | The back picture pauses when nothing is left in it | `add.scene` `only.on-screen` `only.memory-is` | OP10 |
| 96 | Loads the first scene, shows it, then loads the next | `src.loaded` `do.load` `only.all-any` | OP9 |
| 97 | Not ready in 5 s, or an error: light version | `src.loaded` `feel.wait` `only.quality` | OP9 |
| 98 | Leaving full quality removes the 3D | `only.quality` `do.load` | OP9 |
| 99 | Work stops off screen | `only.on-screen` | OP2 |

### 11.1 What the table says

- **On paper, none of these 99 needs a script** once the list is complete. This is a match made by reading the scripts; OP7 and OP11 are the proof. The nearest thing to an exception is the 3D receipt, whose special drawing
  is only a wipe along one direction.
- **A few options carry most of it.** By use, the top ones are: *move* (20), *different in and out* (16), *fade* (14), *set a value* (13), *size* (13), *a thing in a 3d scene* (11), *wait* (10), *a look for each value* (9). They are built first and have to feel the best.
- **What makes Kaapi special is used rarely**: peel, liquid, the route line, marks passed. They matter for the look, so each gets a preset.
- **The largest gap is 3D.** The editor can show a 3D scene today, but the export leaves it out completely. 12 behaviours wait for it.
- **Second is memory.** Nothing a visitor does can change another part of the page today, except by code.
- **Placing is still work.** The options give the behaviour; somebody still designs the layers. A Kaapi without code is still a rich page
  with hundreds of layers.

### 11.2 The first proof: Story and Footer

Before the whole page, two sections are rebuilt by hand with every code box empty (behaviour, style and SVG), at the end of OP7:

| Section | Behaviours | Presets that would do most of it |
|---|---|---|
| Story | 3-16, 35-41 | *Line that leads the way*, *Wake when the line arrives*, *Drop like a sticker*, *Peeling corner*, *Handwritten* |
| Footer | 36, 48, 67-80 | *Opens as you come near*, *Page switch*, one hand-made sentence for the stickers |

They are compared with the live page on one shared clock, the way the first rebuild was measured.

### 11.3 The other code on that page: Style code and SVG code

Counted in `kaapi.lazy.json`. All **756** layers carry Style code, because a script brought the design over that way. Most of it says things the
editor has a box for. A page made by hand would not have it. Some of it has no box today:

| In Style code | Layers | Without code |
|---|---|---|
| Only simple settings (place, size, colour, text) | 390 | ordinary boxes; has to be proven by rebuilding, not all were checked |
| Taking a value from the layer above | 285 | shared values, or simply set |
| Sums of sizes | 167 | `fit.shared` |
| Own change timing | 140 | the presets' own timing |
| Any size that follows the screen or section | 159 | the three rows below |
| – measured against its section | 107 | `fit.section`, new |
| – between a smallest and largest | 91 | `fit.fluid`, `fit.least-most`, new |
| – shares of the screen | 52 | units exist for some sizes; `fit.fluid` for the rest |
| Shared values with a name | 119 | `fit.shared`; variables exist, sums of them do not |
| Keeping its shape | 34 | `fit.ratio`; there is a box for pictures only |
| Cut edges and masks | 24 | `chg.mask`, `chg.wipe` |
| Text outline | 3 | `fit.outline`, new |

One layer can be in several rows. **38** layers carry SVG code: hand drawings. Drawn or imported vector layers should replace them; that has not
been tried on these 38.

So sizes for every screen are the second large gap after page memory, and they are not effects at all. They are planned in OP5, so that the Story
and Footer test at OP7 can have **all three** code boxes empty: behaviour, style and SVG.

## 12. What is wrong today and has to be fixed first

New options on top of these would make things worse, so OP0-OP2 come before anything visible.

| # | Today | Effect on a person | Fixed in |
|---|---|---|---|
| 1 | One look per moment; choosing another removes the first | shine and bubble cannot be together | OP1 |
| 2 | Removing a hover look deletes those hover settings, even ones changed by hand | work is lost | OP1 |
| 3 | Adding an entrance can delete a whole hand-made animation that shares one property | work is lost | OP1 |
| 4 | A hover look changes the timing of the whole layer and leaves it behind when removed | other changes feel different | OP1 |
| 5 | Added materials are found by slot number, and reordering moves the slots | a slider can move the wrong effect | OP1 |
| 6 | Six triggers can be picked that nothing plays: press, focus, follow the pointer, dragged, on leave, layout changes | "I set it and nothing happens" | OP0 |
| 7 | Hover and click timelines play on the canvas and are left out of the export, with a warning | the site differs from the editor | OP2 |
| 8 | Puffy surfaces and 3D scenes are left out of the export; I found no warning for either | an empty place on the live page | OP0 warns, OP7 and OP10 export |
| 9 | Reveals start over on the canvas when you scroll back; the export plays them once | the site differs from the editor | OP2 |
| 10 | Only 11 properties, and CSS variables, can follow the pointer or scroll in an export | most sliders cannot be joined to anything | OP2 |
| 11 | Conditions, groups and labels are stored and then skipped | rules that look right do nothing | OP2, OP4, OP6 |
| 12 | In the export a loop covers Lean | two effects fight | OP1 |
| 13 | Two graph forms and two effect forms | every feature would be built twice | OP1 decides, OP6 finishes |
| 14 | The Logic section forgets what is typed in it | work is lost | OP0 hides it, OP6 replaces it |
| 15 | Many modules for signals, physics and gestures are reached only by tests or test pages | the app looks more able than it is | OP0 lists them |

## 13. How it runs, on the canvas and in the exported page

### 13.1 One plan, two players

```
  layer + stack of presets
          |
     [ the planner ]      works out options, order, merge rules, conflicts
          |
       the plan           plain data: sources, chains, materials, moments
        /     \
   canvas     export
   player     writer  --> CSS where CSS can say it
                      --> one small script for the rest
```

- The planner is pure: the same input always gives the same plan. It can be tested without a browser.
- The canvas player and the page script run the **same** functions for chains and merging, copied by the build, not written twice.
- Presets are **not** written out as clips, states and drivers in the document, as looks are now. The planner makes them each time. That is
  why removing one is safe. The timeline still shows them, as bars with the preset's name; *Make it mine* turns them into ordinary keys.

### 13.2 What becomes CSS

| The preset needs | In the page |
|---|---|
| hover, press, keyboard, a look per switch value | CSS rules and transitions, no script |
| loops and entrances with fixed steps | CSS animations |
| scroll-linked move, turn, size, fade | the browser's own scroll animations where present, else the script |
| nearness, laziness, bounce, line length, marks passed | the script |
| pieces, liquid, ripple | one canvas for each, asleep off screen |
| puffy | the surface runtime, only on pages that use it |
| 3D | the 3D runtime, loaded last, only on pages that use it |

### 13.3 Two effects on one property in CSS

If only one preset moves a layer, the plain property is used, which the browser can run smoothly by itself. If several do, there are two
ways to add them: the browser's additive animations, or one named CSS variable per preset, joined in one rule. Which is smoother has to be
**measured in OP2**, on a mid phone. This plan does not claim an answer.

### 13.4 Limits that are checked while designing

| Limit | Value to start with | When it is passed |
|---|---|---|
| Work per frame on a mid phone | 4 ms for all presets | the card names the heaviest one |
| Floating pieces on one screen | 200 | fewer pieces, same look |
| Live canvases on screen | 4 | the furthest one shows a still picture |
| Large blurs on screen | 3 | a warning with a lighter version |
| Script for a page without 3D | 25 KB zipped | the build fails, for us |
| A page at rest | 0 frames | the build fails, for us |

These numbers are starting points, not measurements. OP2 measures them and sets the real ones.

## 14. Touch, keyboard, less motion, slow devices

Each preset has to answer these four before it can be in the list. A default is filled in from its options.

| Question | Default for hover presets | Default for pointer presets | Default for scroll presets | Default for always-moving ones |
|---|---|---|---|---|
| **Touch** | plays once on a tap | follows the place on screen, softly | the same | the same |
| **Keyboard** | plays when Tab reaches it, if it can be pressed | rests in the middle | the same | the same |
| **Less motion** | changes at once, no movement | off | shows the finished look | stands still |
| **Slow device** | the same | the same | the same | fewer pieces, or a still picture |

These answers are built into the planner from OP2. They need no option. The options *Only with a mouse, or touch*, *Keyboard reaches it* and
*Visitor asked for less motion* let a person change them later.

More rules:

- **Words are never lost.** Split words and changed words are still read aloud as one sentence. Nothing important is only in an effect.
- **Everything that opens can be closed**: the button again, Escape, and a press elsewhere. The *Open and close* and *Window* presets have all three.
- **Moving for more than five seconds** can be stopped: the page gets one pause control if such a preset is used.
- **Sound** never starts by itself.
- **Quality** has three levels: full, light, still. The device picks one at the start and can go down later, never up during a visit.

## 15. The order of work

Each phase gives something to see. Sizes are compared with each other: S, M, L, XL. They are not dates.

### OP0 · Tell the truth

- **Size:** S. **Needs:** –.
- **You'll see:** Every choice in the editor does something, or is not offered. Export says when a puffy surface or 3D scene is left out.
- **Done when:** The six triggers nothing plays are hidden; projects that use them say so. The Logic section is hidden. A list of modules nothing uses.

### OP1 · A safe stack

- **Size:** L. **Needs:** OP0.
- **You'll see:** Lift and Tilt on one button, both working. Remove one: the other stays, and your own hover colour too.
- **Done when:** The planner, instances with order, contributions, merge rules, schema v8, looks translated by the rules in §8.5. The 1,000-order test and the old-project picture test pass.

### OP2 · One plan, two players

- **Size:** L. **Needs:** OP1.
- **You'll see:** A pointer effect on a shadow or a shine's angle works on the live page, not only in the editor.
- **Done when:** Every property that OP3a and OP3b need can be moved in an export (the others come with their own phase). The built-in answers for touch, keyboard and less motion (§14) work without any option. Hover and click timelines export. Reveals behave the same in both. Less-motion defaults. Speed measured on a mid phone and limits set.
- **Options (4):** `src.page-open`, `src.in-view`, `only.on-screen`, `only.reduced-motion`.

### OP3a · Search and stack: Shine + Bubble

- **Size:** M. **Needs:** OP1, OP2.
- **You'll see:** Type shine, click; type bubble, click. Both on one card, in the editor and on the page.
- **Done when:** Search at the top, the stack below it, the preset file, the band of light and the floating pieces. The whole of §7 passes. **Then the newcomer test, before anything else is added.**
- **Options (9):** `src.hover`, `src.time`, `feel.range`, `feel.ease`, `feel.loop`, `chg.fx-setting`, `add.sheen`, `add.pieces`, `to.self`.
- **Presets (5):** Shine sweep, Sparkle, Floating bubbles, Fizz, Snow.

### OP3b · Everything that exists becomes an option

- **Size:** L. **Needs:** OP3a and the newcomer test.
- **You'll see:** The old looks are found by search and can be stacked.
- **Done when:** The other options that work today are wrapped, and today's looks are presets. An option that no preset uses is shown only under *Add an option by hand*.
- **Options (37):** `src.press`, `src.pointer`, `src.pointer-speed`, `src.near`, `src.scroll-layer`, `src.scroll-page`, `feel.smooth`, `feel.spring`, `feel.falloff`, `feel.stagger`, `chg.move`, `chg.turn`, `chg.size`, `chg.fade`, `chg.tilt`, `chg.skew`, `chg.pivot`, `chg.colour`, `chg.corners`, `chg.line`, `chg.lift`, `chg.blur`, `chg.picture-look`, `chg.blend`, `chg.hold-still`, `chg.smooth-page`, `chg.count`, `chg.letters`, `add.shadow`, `add.glow`, `add.spot`, `add.relief`, `add.grain`, `add.dots`, `add.colour-split`, `add.bend`, `add.frost`.
- **Presets (25):** Glossy, Spotlight, Glow, Breathing glow, Frosted glass, Fade in, Slide up, Pop in, One by one, Focus in, Typed, Count up, Lift, 3D tilt, Magnet, Follow, Shy away, Bouncy press, Depth, Hold and tell, Turn with scroll, Smooth page, Gentle float, Spin, Pulse.

### OP4 · Time and order

- **Size:** M. **Needs:** OP3b.
- **You'll see:** A stamp that thumps down, a headline word by word, a sticker that leaves differently than it came.
- **Done when:** Steps over time, waiting and cancelling, in and out timing, parts as targets, presets that listen to each other.
- **Options (20):** `src.click`, `src.finished`, `src.effect-says`, `src.facts`, `feel.steady`, `feel.wait`, `feel.timeline`, `feel.in-out`, `feel.hold`, `feel.wave`, `feel.wobble`, `feel.variety`, `feel.my-place`, `only.once`, `chg.wipe`, `chg.copies`, `do.play`, `do.stop`, `to.parts`, `to.copies`.
- **Presets (6):** Jelly, Word by word, Wipe in, Handwritten, Stamp, Wander.

### OP5 · Scroll, lines and sizes for every screen

- **Size:** L. **Needs:** OP4.
- **You'll see:** A line draws down the page through the layers you pick. A headline grows with the screen without code.
- **Done when:** Route line, draw and travel in the export, line reached, marks passed, scroll speed, different on and off points. The `fit` settings in the ordinary size boxes, not in the Animate card.
- **Options (20):** `src.scroll-speed`, `src.scrolling`, `src.marks-passed`, `src.line-reached`, `src.section-now`, `feel.steps`, `feel.speed-of`, `only.two-lines`, `only.direction`, `chg.draw`, `chg.travel`, `chg.frame`, `add.route`, `add.scribble`, `fit.fluid`, `fit.section`, `fit.least-most`, `fit.ratio`, `fit.shared`, `fit.outline`.
- **Presets (4):** Drawn underline, Line that leads the way, Slant with speed, Film on scroll.

### OP6 · Memory and sentences

- **Size:** XL. **Needs:** OP5.
- **You'll see:** One switch changes five sections. Tabs, windows and hints without code.
- **Done when:** Switches, tables, chosen item, When/While editor, other layers and labels as targets, joined conditions, keyboard and Escape. `doc.graphs` runs in both players.
- **Options (36):** `src.focus`, `src.key`, `src.press-outside`, `src.pointer-idle`, `src.pointer-left`, `src.memory`, `feel.table`, `only.screen-size`, `only.mouse-touch`, `only.memory-is`, `only.cooldown`, `only.all-any`, `only.first-of`, `only.latest-of`, `only.light-dark`, `chg.show`, `chg.front`, `chg.text`, `chg.picture`, `chg.layout`, `chg.toward`, `mem.switch`, `mem.look`, `mem.number`, `mem.chosen`, `mem.table`, `mem.theme`, `mem.saved`, `do.set`, `do.go`, `do.arrange`, `do.focus`, `do.lock-page`, `to.layer`, `to.tag`, `to.page`.
- **Presets (10):** Opens as you come near, Wake when the line arrives, Prints as you scroll, Page switch, Light and dark, Tabs, Open and close, Window, Parts that explain, Hint that shows once.

### OP7 · Paper, foil and liquid

- **Size:** L. **Needs:** OP6.
- **You'll see:** Stickers that peel from the nearest corner, a puffy button on a live page.
- **Done when:** Peel, flip, liquid, ripple, puffy in the export, shape window, morph. **Gate: Story and Footer with empty code boxes.**
- **Options (11):** `chg.mask`, `chg.morph`, `chg.letter-weight`, `chg.gradient`, `add.puffy`, `add.peel`, `add.back-side`, `add.liquid`, `add.ripple`, `add.moving-colour`, `do.burst`.
- **Presets (7):** Confetti, Puffy, Drop like a sticker, Peeling corner, Flip card, Water ripple, Moving colours.

### OP8 · Hands and play

- **Size:** L. **Needs:** OP6.
- **You'll see:** Throw a card; swipe through slides.
- **Done when:** Drag, swipe, weight and bounce, own cursor, endless strip, sound, video.
- **Options (12):** `src.drag`, `src.swipe`, `src.media-time`, `feel.wrap`, `feel.trail`, `chg.stretch`, `chg.body`, `add.cursor`, `add.ticker`, `add.video`, `do.video`, `do.sound`.
- **Presets (6):** Endless strip, Slides, Throw it, Falling letters, Own cursor, Click sound.

### OP9 · Every device

- **Size:** M. **Needs:** OP7.
- **You'll see:** A slow phone gets a lighter page by itself.
- **Done when:** Three quality levels, stepping down, loading order, waiting for pictures, a way out when loading fails.
- **Options (4):** `src.loaded`, `src.frame-rate`, `only.quality`, `do.load`.
- **Presets (1):** Fills like a cup.

### OP10 · 3D that ships

- **Size:** XL. **Needs:** OP9.
- **You'll see:** A turning model on a live page, reacting to the pointer.
- **Done when:** Scene export, things in a scene as targets, camera, go to another layer in 3D, still picture for light devices.
- **Options (3):** `chg.camera`, `add.scene`, `to.object`.
- **Presets (3):** Turning product, Things in the air, Swallowed up.

### OP11 · Kaapi without code

- **Size:** L. **Needs:** OP10.
- **You'll see:** The whole page, rebuilt by hand in the editor, every code box empty.
- **Done when:** Compared frame by frame with the live page. What was hard is written down and fixed.

### OP12 · Make your own, and the graph

- **Size:** M. **Needs:** OP11.
- **You'll see:** Save your own preset. Open any sentence as a graph.
- **Done when:** My presets, preset files, the graph as a view of the same data.

### 15.1 Why this order

- **Safety before breadth.** OP0-OP2 fix loss of work and "the site differs from the editor". Every later phase stands on them.
- **The owner's example is the first thing to see**, in OP3a, with only the few options it needs.
- **Then a pause for real people.** The newcomer test runs after OP3a. If five people cannot add a shine and a bubble, more options will not help.
- **Memory before paper**, because Kaapi uses it most.
- **3D late**, because it needs time, memory and quality levels, and is the largest single piece.
- **The graph last**, because it is a view of things that must already work.

### 15.2 How many options and presets at each step

| After | Options | Presets | Kaapi behaviours |
|---|---|---|---|
| OP2 | 4 | 0 | 2 of 99 |
| OP3a | 13 | 5 | 2 of 99 |
| OP3b | 50 | 30 | 8 of 99 |
| OP4 | 70 | 36 | 21 of 99 |
| OP5 | 90 | 40 | 27 of 99 |
| OP6 | 126 | 50 | 70 of 99 |
| OP7 | 137 | 57 | 77 of 99 |
| OP8 | 149 | 63 | 77 of 99 |
| OP9 | 153 | 64 | 87 of 99 |
| OP10 | 156 | 67 | 99 of 99 |
| OP11 | 156 | 67 | 99 of 99 |
| OP12 | 156 | 67 | 99 of 99 |

Left for later: `src.sound-level`, `src.device-tilt`, `do.send`.

### 15.3 What could be left out

If the work has to be smaller: OP8 (hands and play) and OP12 (graph) can wait without harming Kaapi. OP10 can wait if the 3D hero stays a
picture or keeps its code. The core is OP0-OP7.

The numbers for Kaapi count the 99 script behaviours only, not the Style code in §11.3.

## 16. How we know it works

| Check | How | From |
|---|---|---|
| Stacking is safe | 1,000 random orders of add, change, reorder, switch off and remove; what is left always equals the same page built directly | OP1 |
| Your own values survive | base properties are the same before and after any preset comes and goes | OP1 |
| Old projects look the same | every sample project before and after the change, picture by picture | OP1 |
| Canvas = export | each preset, five moments, both players, less than 0.1% of pixels different | OP2 |
| Every pair of presets | all pairs either merge or give a message; none breaks | OP3a, then every phase |
| Search works | 40 beginner words; if the preset exists by then, it is in the first three results | OP3a, then every phase |
| A person can do it | five newcomers add a shine and a bubble in under 2 minutes, without help | OP3a |
| Touch, keyboard, less motion | each preset, automatically | OP3a, then every phase |
| Asleep at rest | 0 frames in 2 s with nothing moving | OP2 |
| Preset links | types and circles checked for every preset file, and for every choice inside it | OP3a |
| Story and Footer | rebuilt with all three code boxes empty, compared with the live page | OP7 |
| Kaapi | the whole page, every code box empty, compared as before | OP11 |

The 40 words to test search with:

> shiny, shine, glossy, sparkle, twinkle, glow, neon, bubble, bubbly, bouncy, jelly, squishy, puffy, float, hover, lift, tilt, 3d, follow
> mouse, cursor, spotlight, fade in, appear, slide in, reveal, type, count, spin, rotate on scroll, parallax, sticky, logos, pulse, blur, frosted,
> confetti, dark mode, sticker, peel, handwriting

## 17. Decisions for the owner

| # | Decision | My advice |
|---|---|---|
| 1 | The roadmap holds new effect families until five newcomers have done the newcomer test | Allow OP0-OP3a as an exception (two new materials: a band of light and floating pieces), then run the test before OP3b |
| 2 | One release at a time (Laws 21 and 22) | Put OP0-OP3a in the current release and say what leaves it |
| 3 | Projects are saved in a new form (schema v8) and a decision record is written (0027 is free) | Yes. Old projects open and are changed by themselves; new ones do not open in an older LazyLayout |
| 4 | What happens to the looks people use now | They become presets with the same names and settings; anything changed by hand stays as it is (§8.5) |
| 5 | The code box | Keep it, under Add more, for rare things. No preset may use it |
| 6 | Sharing presets between people | After OP12, as files first |

Nothing in this plan changes `ROADMAP.md` or `CLAIMS.md`. That happens only if the owner agrees.

## 18. What the advisers said, and what changed

Four reviewers looked at a one-page draft of this model, each with another question, and a fifth model gave a second opinion on the approach. Their claims were compared with the code where the plan depends on them.

| Reviewer | Question | What it changed here |
|---|---|---|
| **Codex** | break the stacking | contributions with four-part names (§4.1), a merge rule per property (§4.3), no slot numbers, broken links stay visible (§3.6), the fixed frame order (§3.5). It called the claim "nothing else changes on removal" too strong; §4.2 now states the limit |
| **agy** | what is missing, would a beginner follow | hide all technical names, two sentences instead of a graph (§2, §6.4), one preset open at a time, groups for "bubble", conflict messages with two choices, never offer what cannot be exported |
| **Agent 1** | what really works today | the four status columns in §9, and most of §12 |
| **Agent 2** | every Kaapi behaviour | the 99 rows in §11, and the parts the draft lacked: waiting and cancelling, joining conditions, steps over time, in and out timing, keeping a value, place in a list, different on and off points |
| **A second-opinion model** | the approach | plan first with a proof on one card, check inflated surfaces before promising them, statuses with evidence. On the finished draft it found that Style code had been forgotten (§11.3), that OP3 was too big, that the example broke its own connection rules, and that old projects needed rules (§8.5) |

Not taken over:

- **agy** wanted *nearness* merged into *pointer place*, and *wait* into *one by one*. They stay apart in the list because presets need them
  apart; on screen they sit next to each other.
- **agy** offered *Puffy* for "bubble" at once. The export has no code for it today, so it waits until OP7.
- **Codex** wrote that the export already uses the document's graphs. I checked: it does not. That work is in OP6.

agy said it did not open the project's files, so its advice is about the design only.

## 19. Risks

| Risk | Sign | Answer |
|---|---|---|
| It turns into Figma again | the card needs scrolling with two presets on | five controls, one open, everything else folded; the newcomer test decides |
| 159 options are too many to do well | presets that feel cheap | each phase ships only options a preset uses; the rest wait |
| Canvas and export drift apart | a preset needs a special case | one planner, shared functions, a picture test for each preset |
| Old projects change | a sample looks different | the rules in §8.5, a kept copy, and a picture test |
| Slow phones | frames over 16 ms | limits while designing, quality levels, sleep |
| Presets all look the same as other tools | pages that look alike | presets take the page's own colours, and start values differ by layer size |
| Memory makes pages hard to follow | "why did this change?" | *Where is this used* on each switch, and a list of what just happened in Preview |
| The plan grows | new options join while building | a new option needs a preset that uses it, and another one leaves (Law 22) |

## 20. Words used here

| Word | Meaning |
|---|---|
| Option | one basic part: a source, a feel, a condition, a change, a material, a memory or an action |
| Preset | a named, searchable set of options, already set and joined |
| Instance | a preset on a layer, with your settings |
| Stack | the presets on one layer, in order |
| Base | the layer's own design, without presets |
| Contribution | what one instance wants for one property |
| Knob | one of the first five controls of a preset |
| Moment | something that happens once |
| Switch | a remembered value with names |
| Planner | the part that turns a stack into one plan |

## 21. Where the facts come from

The status letters in §9 come from reading the code and following what imports what. No test was run for them. `?` means nobody has checked that cell. A "Y" means "the code does
it", not "I watched it work". These are the main places:

| Fact | File |
|---|---|
| Inputs, shapers, targets, conditions in the document | `src/core/document/signals.ts` |
| Inputs the canvas supplies | `src/core/bindings/inputBus.ts`, `src/editor/stage/useCanvasEngine.ts` |
| Group and label targets are skipped on the canvas | `src/core/engine/stage/BindingDriver.ts` |
| 11 properties, conditions refused, in the export | `src/core/export/runtime/drivers.ts` |
| Hover and click timelines refused in the export | `src/core/export/site/timedMotion.ts` |
| Reveals: reset on the canvas, once in the export | `src/core/scroll/model.ts`, `src/core/export/runtime/scrollClips.ts` |
| One look per moment, removal, layer-wide timing | `src/core/animate/animateOps.ts`, `src/core/animate/looks.ts` |
| Trigger list with choices nothing plays | `src/editor/panels/inspectors/LayerInspector.tsx` |
| Added materials and their slots | `src/core/render/fxStack.ts`, `src/editor/panels/details/sections/EffectStackSection.tsx` |
| Puffy surface on the canvas | `src/core/render/archetypes/Container.tsx`, `src/editor/panels/details/surfacePresets.ts` |
| Hover, press and keyboard looks in the export; colour modes as `data-mode` | `src/core/export/site/plan.ts`, `src/core/export/site/targets.ts` |
| Component versions switched by a click | `src/core/export/runtime/variants.ts` |
| The document's graphs, stored but not run | `src/core/document/graph.ts`, `src/core/document/schema.ts` |
| Effect instances and definitions | `src/core/document/effects.ts`, `src/core/document/effect-definition.ts` |
| Links to a deleted layer are removed | `src/core/document/migrations/index.ts` |
| Logic section keeps nothing | `src/editor/panels/details/sections/LogicSection.tsx` |
| Colour mode is the author's only | `src/core/store/useModeStore.ts` |
| Code on a layer | `src/core/export/runtime/behaviour.ts`, `DOCS/INITIAL/decisions/0026-behaviour-code.md` |
| The hold on new effects | `DOCS/INITIAL/FRONT_DOOR_PLAN.md` |
| Research behind this plan | `DOCS/FUTURE/COMPLEX_ANIMATION_RESEARCH.md` |
