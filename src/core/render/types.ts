import type { ReactNode } from "react";
import type { Layer } from "../document/schema";
import type { PropValue } from "../document/registry";

/** A layer's props with the archetype's defaults filled in, read through typed accessors. */
export interface ResolvedProps {
  get: (path: string) => PropValue | undefined;
  str: (path: string, fallback: string) => string;
  num: (path: string, fallback: number) => number;
  bool: (path: string, fallback: boolean) => boolean;
}

/** What the surrounding layout asks of a child (a parent's flex direction decides what "fill" means). */
export interface RenderContext {
  /** Replaces `{{name}}` references in text; the identity when omitted. */
  interpolate?: (text: string) => string;
  /** The parent's main axis; `fill` on that axis grows, on the other it stretches. */
  parentDirection?: "row" | "column" | "grid";
  /**
   * The stage is one frame's own frame element (Phase 21): its position on the canvas is the element's,
   * so the top-level layer is drawn at the element's origin instead of at its own `frame.x` / `frame.y`.
   */
  frameAtOrigin?: boolean;
  /**
   * Every layer, when the tree is drawn from a map rather than the live store (the exporter, the gallery, tests): a
   * boolean group reads its operands from here (FigCraft port F5). On the stage the group subscribes to the store.
   */
  layers?: Readonly<Record<string, import("../document/schema").Layer>>;
  /** This layer's z-index, set by a parent whose first child paints on top (`layout.reverseZ`, FigCraft port F6). */
  stackZ?: number;
  /** Rendering mode: design, preview, or export (Phase 73: helpers excluded in preview/export). */
  mode?: "design" | "preview" | "export";
  /** When drawn as a tile of a warp mesh, child content sits at tile origin without outer layer transform. */
  inMeshTile?: boolean;
  /** The layers each mirror frame shows (its source frame resolved at the mirror's breakpoint), by mirror id. Editor only. */
  mirrorViews?: Readonly<Record<string, Record<string, import("../document/schema").Layer>>>;
  /** Frames shown as the device's screen (Preview on the canvas): each one's screen height, by frame id. Editor only. */
  screenFrames?: Readonly<Record<string, number>>;
  /** The container layer ID of the mirror frame enclosing this layer. */
  mirrorId?: string;
  /** Surfaces react to presses (S6): the editor's canvas in preview mode. In Design the layer keeps the pointer (§10). */
  surfacesLive?: boolean;
  /** Phase 129: the camera of the 3D space this layer stands in, when it blurs by distance (depth of field). */
  parentCamera?: { focus: number; aperture: number };
  /** Phase 3.3: ephemeral Preview visibility overrides (`Show` / `Hide` actions in `InteractionGraph`). */
  visibilityOverrides?: Readonly<Record<string, boolean>>;
}

/** Every render definition has this shape: draw `layer` from its resolved props (Phase 17, Law 11). */
export interface ArchetypeRenderProps {
  layer: Layer;
  resolved: ResolvedProps;
  ctx: RenderContext;
  children?: ReactNode;
  /** Receives the element the layer is drawn into (and null when it goes), for the `LayerNodeRegistry` (Phase 19). */
  nodeRef?: (element: Element | null) => void;
}
