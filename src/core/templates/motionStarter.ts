import { createId } from "../ids";
import { bakeLook } from "../animate/bake";
import { syncCompositions } from "../document/compositions";
import { createLayer } from "../document/factories";
import type { ArchetypeId, PropValue } from "../document/registry";
import { createDefaultBlankSnapshot } from "../storage/ProjectDatabase";

/** Finished pieces to start from (Front door track, FD8). Each one is made of ordinary layers and looks, so every part of it opens in the Animate card. */
export type StudioRecipe = "blank" | "button" | "cards" | "hero" | "scroll";
export const PIECES: ReadonlyArray<{ id: Exclude<StudioRecipe, "blank">; name: string; line: string }> = [
  { id: "button", name: "Button", line: "Grows when you point at it, gives when you press it." },
  { id: "cards", name: "Cards", line: "Three cards that arrive one by one and lift under the pointer." },
  { id: "hero", name: "Opening screen", line: "A headline, a line of text and a button that come in together." },
  { id: "scroll", name: "Scroll scene", line: "Things that rise, turn and drift as the page scrolls." },
];

const INK = "#1c1b18";
const PAPER = "#f6f7f4";
const GREEN = "#206859";

export function createStudioStarter(projectId: string, recipe: StudioRecipe) {
  const piece = PIECES.find((p) => p.id === recipe);
  const project = createDefaultBlankSnapshot(projectId, piece?.name ?? "Blank Project");
  const doc = project.document;
  const root = doc.layers[project.pages[project.activePageId].rootElementId];
  Object.assign(root.properties, {
    "frame.width": 1440, "frame.height": 900, "frame.widthUnit": "px", "frame.heightUnit": "px",
  });
  if (!piece) return project;
  // the canvas holds pages; the piece is one page, so its parts are layers and not artboards of their own
  const page = createLayer({
    id: createId("container"), archetype: "container", name: "Page", parentId: root.id,
    properties: {
      positioning: "absolute", "frame.x": 0, "frame.y": 0, "frame.width": 1440, "frame.height": recipe === "scroll" ? 2700 : 900,
      "layout.padding": 0, "appearance.background.color": PAPER, "appearance.radius": 0,
    },
  });
  doc.layers[page.id] = page;
  root.children.push(page.id);

  const add = (archetype: ArchetypeId, name: string, [x, y, width, height]: [number, number, number, number], properties: Record<string, PropValue>, parent = page) => {
    const layer = createLayer({
      id: createId(archetype), archetype, name, parentId: parent.id,
      properties: { positioning: "absolute", "frame.x": x, "frame.y": y, "frame.width": width, "frame.height": height, ...properties },
    });
    doc.layers[layer.id] = layer;
    parent.children.push(layer.id);
    return layer;
  };
  const text = (name: string, content: string, box: [number, number, number, number], size: number, color = INK, parent = page) =>
    add("text", name, box, { "content.text": content, "typography.fontSize": size, "typography.fontWeight": size > 30 ? "600" : "400", "typography.color": color, "typography.lineHeight": 1.2 }, parent);
  const box = (name: string, at: [number, number, number, number], color: string, radius = 16) =>
    add("container", name, at, { "appearance.background.color": color, "appearance.radius": radius, "layout.padding": 0 });
  const button = (label: string, at: [number, number, number, number]) => {
    const made = add("button", label, at, {
      "content.label": label, "typography.color": "#ffffff", "typography.fontSize": 18, "typography.fontWeight": "600",
      "appearance.background.color": GREEN, "appearance.radius": 8,
    });
    bakeLook(doc, made.id, "fx_look_hover_grow", { feel: "bouncy" });
    bakeLook(doc, made.id, "fx_look_press_push");
    const id = createId("state");
    doc.states[id] = { id, layerId: made.id, name: "focus", props: { "appearance.background.color": "#155447" } };
    return made;
  };

  if (recipe === "button") button("Get started", [630, 420, 180, 60]);
  if (recipe === "cards") {
    text("Title", "Pick your plan", [170, 170, 700, 60], 44);
    [["Starter", "For one project"], ["Studio", "For a small team"], ["Company", "For everybody"]].forEach(([name, line], i) => {
      const card = box(`${name} card`, [170 + i * 380, 290, 340, 320], "#ffffff");
      text(`${name} name`, name, [32, 32, 276, 40], 28, INK, card);
      text(`${name} line`, line, [32, 84, 276, 30], 17, "#5d5a52", card);
      bakeLook(doc, card.id, "fx_look_appear_up", { delay: i * 0.12 });
      bakeLook(doc, card.id, "fx_look_hover_lift", { strength: 150, feel: "bouncy" });
    });
  }
  if (recipe === "hero") {
    const title = text("Headline", "Make it move", [140, 290, 760, 100], 84);
    const line = text("Subtitle", "Pick a layer, press Animate, choose a look.", [140, 410, 640, 36], 22, "#5d5a52");
    const go = button("Get started", [140, 490, 180, 60]);
    const shape = box("Shape", [960, 250, 320, 320], GREEN, 160);
    [title, line, go].forEach((l, i) => bakeLook(doc, l.id, "fx_look_appear_up", { delay: i * 0.12 }));
    bakeLook(doc, shape.id, "fx_look_appear_pop", { delay: 0.3 });
    bakeLook(doc, shape.id, "fx_look_loop_float");
    // the float waits until the shape has arrived, as it would from the Animate card
    const float = Object.values(doc.clips).find((c) => c.layerId === shape.id && c.type === "loop");
    if (float) float.delay = 0.8;
  }
  if (recipe === "scroll") {
    text("Title", "Scroll down", [140, 380, 900, 100], 84);
    const rise = box("Rises", [140, 1050, 540, 360], GREEN);
    const drift = box("Drifts", [780, 1000, 420, 480], "#d9e4ec");
    const turn = box("Turns", [510, 1800, 420, 420], INK, 48);
    const end = text("Ending", "That is the whole trick.", [140, 2420, 900, 60], 44);
    bakeLook(doc, rise.id, "fx_look_scroll_up");
    bakeLook(doc, drift.id, "fx_look_scroll_drift");
    bakeLook(doc, turn.id, "fx_look_scroll_turn");
    bakeLook(doc, end.id, "fx_look_scroll_left");
  }
  syncCompositions(doc);
  return project;
}
