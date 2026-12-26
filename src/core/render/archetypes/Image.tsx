import React from "react";
import { layerBoxStyle, px, withStyleCode } from "../geometry";
import { clampNumber, safeImageSrc } from "../limits";
import type { ArchetypeRenderProps } from "../types";
import { useAssetUrl } from "../../assets/useAssetUrl";
import { sequenceGrid, sequencePosition, sequenceSize } from "../sequence";
import { AdjustFilter } from "../shapePaint";
import { imageEditOf } from "../../paint/imageLook";

const FITS = new Set(["cover", "contain", "fill", "none", "scale-down"]);

/** An `image`. A source that isn't a safe image URL is not loaded; the alt text shows instead. */
export const Image: React.FC<ArchetypeRenderProps> = ({ layer, resolved, ctx, nodeRef }) => {
  const wanted = safeImageSrc(resolved.str("media.src", ""));
  const src = useAssetUrl(wanted); // an imported file loads from the asset store
  const alt = resolved.str("media.alt", layer.name);
  const fit = resolved.str("media.objectFit", "cover");
  const amount = (path: string, rest: number, max: number) => clampNumber(resolved.num(`media.filter.${path}`, rest), 0, max, rest);
  // A filter that changes nothing still costs the browser a picture of its own on every repaint, so an export leaves it out.
  // The canvas keeps the whole list: an animation moves between two lists of the same functions.
  const plainFilters = ([["grayscale", 0, 1, ""], ["blur", 0, 100, "px"], ["brightness", 1, 5, ""], ["contrast", 1, 5, ""], ["saturate", 1, 5, ""]] as const)
    .map(([name, rest, max, unit]) => ({ name, rest, unit, value: amount(name, rest, max) }))
    .filter((x) => ctx.mode !== "export" || x.value !== x.rest)
    .map((x) => `${x.name}(${x.value}${x.unit})`)
    .join(" ");
  // Phase 122: the adjustments and look, as an SVG filter after the plain ones; "show original" draws the picture as it is
  const edit = imageEditOf(resolved.get("media.adjust"), resolved.get("media.look"));
  const filterId = `${layer.id.replace(/[^A-Za-z0-9_-]/g, "_")}__image`;
  const filters = edit.bypass ? "none" : [plainFilters, edit.filtered ? `url(#${filterId})` : ""].filter(Boolean).join(" ") || undefined;
  const filterDefs = edit.filtered ? (
    <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute", width: 0, height: 0 }}>
      <defs>
        <AdjustFilter id={filterId} adjust={edit.adjust} look={edit.look} />
      </defs>
    </svg>
  ) : null;
  const overlayOpacity = clampNumber(resolved.num("media.overlay.opacity", 0), 0, 1, 0);
  const box = layerBoxStyle(layer, resolved, ctx);
  // Design track D13: a sheet of frames is drawn as a background shifted to the frame, so the engine, a driver and the export all move it the same way
  const grid = sequenceGrid((p) => resolved.get(p));
  if (grid && src) {
    return (
      <div
        ref={nodeRef}
        role="img"
        aria-label={alt}
        data-element-id={ctx.inMeshTile ? undefined : layer.id}
        data-archetype={ctx.inMeshTile ? undefined : "image"}
        data-seq={`${grid.cols},${grid.rows},${grid.frames}`}
        style={{
          ...box,
          overflow: "hidden",
          borderRadius: px(resolved.num("appearance.radius", 0)),
          display: "inline-block",
          backgroundImage: `url("${src}")`,
          backgroundRepeat: "no-repeat",
          backgroundSize: sequenceSize(grid),
          backgroundPosition: sequencePosition(grid, resolved.num("sequence.frame", 0)),
          filter: filters,
        }}
      >
        {filterDefs}
      </div>
    );
  }
  return (
    <div
      ref={nodeRef}
      data-element-id={ctx.inMeshTile ? undefined : layer.id}
      data-archetype={ctx.inMeshTile ? undefined : "image"}
      style={withStyleCode({ ...box, overflow: "hidden", borderRadius: px(resolved.num("appearance.radius", 0)), display: "inline-block", lineHeight: 0 }, resolved)}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          style={{
            width: "100%",
            height: "100%",
            objectFit: (FITS.has(fit) ? fit : "cover") as React.CSSProperties["objectFit"],
            objectPosition: resolved.str("media.objectPosition", "center"),
            filter: filters,
            display: "block",
          }}
        />
      ) : (
        <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", minHeight: 24, background: "#f1f5f9", color: "#64748b", fontSize: 12, lineHeight: 1.4 }}>
          {alt}
        </span>
      )}
      {filterDefs}
      {overlayOpacity > 0 && (
        <span style={{ position: "absolute", inset: 0, backgroundColor: resolved.str("media.overlay.color", "#000000"), opacity: overlayOpacity }} />
      )}
    </div>
  );
};
