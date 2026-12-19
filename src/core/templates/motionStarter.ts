import { createId } from "../ids";
import { createLayer } from "../document/factories";
import { createDefaultBlankSnapshot } from "../storage/ProjectDatabase";

export function createStudioStarter(projectId: string, recipe: "blank" | "button") {
  const project = createDefaultBlankSnapshot(projectId, recipe === "button" ? "Interactive button" : "Blank Project");
  const root = project.document.layers[project.pages[project.activePageId].rootElementId];
  Object.assign(root.properties, {
    "frame.width": 1440, "frame.height": 900, "frame.widthUnit": "px", "frame.heightUnit": "px",
  });
  if (recipe === "blank") return project;

  Object.assign(root.properties, {
    "layout.display": "flex", "layout.flexDirection": "column",
    "layout.alignItems": "center", "layout.justifyContent": "center",
    "appearance.background.color": "#f6f7f4",
  });
  const button = createLayer({
    id: createId("button"),
    name: "Get started",
    archetype: "button",
    parentId: root.id,
    properties: {
      positioning: "flow", "sizing.horizontal": "hug", "sizing.vertical": "hug",
      "content.label": "Get started", "typography.color": "#ffffff",
      "appearance.background.color": "#206859", "appearance.radius": 8,
      "layout.paddingX": 26, "layout.paddingY": 16,
      "transition.type": "spring", "transition.duration": 0.32, "transition.bounce": 0.24,
    },
  });
  project.document.layers[button.id] = button;
  root.children.push(button.id);
  for (const [name, props] of [
    ["hover", { "transform.y": -4 }],
    ["pressed", { "transform.scale": 0.95 }],
    ["focus", { "appearance.background.color": "#155447" }],
  ] as const) {
    const id = createId("state");
    project.document.states[id] = { id, layerId: button.id, name, props };
  }
  return project;
}
