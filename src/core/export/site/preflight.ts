import { parseColor } from "../../kernel/color";
import { getDefaultProps } from "../../document/registry";
import type { Layer } from "../../document/schema";
import { contrastRatio } from "../../rules/interactiveAccessibility";

export interface SitePreflightIssue {
  id: string;
  layerId: string;
  title: string;
}

/** Checks that can be established from the design without building and loading the exported site. */
export function sitePreflight(layers: Record<string, Layer>): SitePreflightIssue[] {
  const issues: SitePreflightIssue[] = [];
  /** Hidden from assistive technology, itself or by a group it sits in. */
  const hidden = (layer: Layer): boolean => {
    for (let at: Layer | undefined = layer, depth = 0; at && depth < 200; at = at.parentId ? layers[at.parentId] : undefined, depth++) {
      if (at.visible === false || at.properties["a11y.hidden"] === true) return true;
    }
    return false;
  };
  for (const layer of Object.values(layers)) {
    if (hidden(layer)) continue;
    const own = layer.properties;
    if (layer.archetype === "image" && typeof own["media.src"] === "string" && own["media.src"]
      && !(typeof own["media.alt"] === "string" && own["media.alt"].trim())) {
      issues.push({ id: `alt:${layer.id}`, layerId: layer.id, title: `Add image description for ${layer.name}` });
    }
    if (layer.archetype !== "button" || own["interaction.disabled"] === true || own["paint.fills"]) continue;
    const props = { ...getDefaultProps(layer.archetype), ...own };
    const foreground = typeof props["typography.color"] === "string" ? parseColor(props["typography.color"]) : null;
    const background = typeof props["appearance.background.color"] === "string" ? parseColor(props["appearance.background.color"]) : null;
    if (foreground?.a !== 1 || background?.a !== 1) continue;
    const rgb = ({ r, g, b }: typeof foreground) => ({ r: r * 255, g: g * 255, b: b * 255, a: 255 });
    const ratio = contrastRatio(rgb(foreground), rgb(background));
    const size = Number(props["typography.fontSize"]);
    const weight = Number(props["typography.fontWeight"]);
    const large = size >= 24 || (size >= 18.67 && weight >= 700);
    if (ratio < (large ? 3 : 4.5)) {
      issues.push({ id: `contrast:${layer.id}`, layerId: layer.id, title: `${layer.name} text contrast is ${ratio.toFixed(1)}:1` });
    }
  }
  return issues;
}
