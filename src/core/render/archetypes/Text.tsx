import React from "react";
import { layerBoxStyle, withStyleCode } from "../geometry";
import { clampText } from "../limits";
import type { ArchetypeRenderProps } from "../types";
import { textTypography } from "./textStyle";
import { a11yAttrs } from "../a11y";
import { textFxOf, textFxText } from "../../text/textFx";
import { sheenBackground, variationSettings } from "../../text/axis";
import { useTextFillStyle } from "../paintStyle";
import { mixWithBlack } from "../../paint/shade";
import { runsOf, type TextRun } from "../../text/runs";
import { parseFills, parseShadows, textShadowCss } from "../../paint/paints";
import { paintColor } from "../../paint/paintEdits";
import { withOpacity } from "../../paint/colorMath";
import { parseTextShape, shapeFloats, shapeRows } from "../../text/textShape";
import { listGutter, listMarkers, paragraphLists, paragraphsOf, parseTextPath, runsByParagraph, textPathD, type TextPath } from "../../text/textFeatures";

/** The inline style of one run. */
export function runStyle(run: TextRun, hasFill = false): React.CSSProperties | undefined {
  const style: React.CSSProperties = {};
  if (run.bold) style.fontWeight = 700;
  if (run.italic) style.fontStyle = "italic";
  if (run.underline || run.strike) style.textDecoration = [run.underline ? "underline" : "", run.strike ? "line-through" : ""].filter(Boolean).join(" ");
  if (run.color && !hasFill) style.color = run.color;
  return Object.keys(style).length > 0 ? style : undefined;
}

const SR_ONLY: React.CSSProperties = { position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 };

export const Text: React.FC<ArchetypeRenderProps> = ({ layer, resolved, ctx, nodeRef }) => {
  const textFill = useTextFillStyle(layer, resolved);
  const stored = resolved.get("content.text");
  const raw = typeof stored === "string" ? stored : layer.name; // an empty text is empty, not its layer name
  const interpolated = ctx.interpolate ? ctx.interpolate(raw) : raw;
  const text = clampText(interpolated);
  // Styled runs only apply while they spell the stored text exactly (and no {{variable}} changed it).
  const runs = interpolated === raw && text === raw ? runsOf(raw, resolved.get("content.runs")) : null;
  const styled = runs !== null && runs.some((r) => runStyle(r, Boolean(textFill)) !== undefined);
  const sizing = resolved.str("text.sizing", "fixed");
  const box = layerBoxStyle(layer, resolved, ctx, { shadow: "none" }); // text has text-shadow, not a box shadow
  const textShadow = textShadowCss(parseShadows(resolved.get("paint.shadows")));
  if (!ctx.inMeshTile) {
    if (sizing === "autoWidth") {
      delete box.width;
      delete box.height;
    } else if (sizing === "autoHeight") {
      delete box.height;
    }
  }
  // FigCraft port F8: text that follows a path is drawn as SVG
  const textPath = parseTextPath(resolved.get("typography.textPath"));
  if (textPath) return <TextOnPath layer={layer} resolved={resolved} ctx={ctx} nodeRef={nodeRef} path={textPath} text={text} runs={styled ? runs : null} box={box} />;
  const allRuns = runs ?? [{ text }];
  const paragraphs = paragraphSettings(resolved, text, Boolean(textFill));
  const maxLines = Math.floor(resolved.num("typography.maxLines", 0));
  const valign = resolved.get("typography.verticalAlign");
  // The designer's Wrap choice (Normal, No wrap, Pre) wins over the box's own default, once they have made one.
  const chosenSpace = layer.properties["typography.whiteSpace"];
  const space = chosenSpace === "nowrap" || chosenSpace === "pre" || chosenSpace === "normal" ? chosenSpace : null;
  const ellipsis = layer.properties["typography.textOverflow"] === "ellipsis";
  // Design track D12: scramble, typewriter, rotating words and count-up. The shown text is a function of the progress; a screen reader
  // reads the full text once (the shown text is hidden from it) and the engine rewrites only the `data-fx` span.
  const axisSettings = variationSettings((p) => resolved.get(p)) ?? undefined;
  const sheen = textFill ? null : sheenBackground((p) => resolved.get(p));
  const fx = textFxOf((p) => resolved.get(p));
  const shownText = fx ? textFxText(text, fx) : null;
  const plainContent = paragraphs ? paragraphs.render(styled ? allRuns : [{ text }], sizing === "autoWidth" ? "pre" : "pre-wrap") : styled ? runsContent(runs!, Boolean(textFill)) : text;
  const content = fx && !paragraphs ? (
    <>
      <span data-fx="" aria-hidden="true">{shownText}</span>
      <span style={SR_ONLY}>{text}</span>
    </>
  ) : plainContent;
  // Extruded depth: copies of the words behind them, each a step further back. Part of the text itself, so they move,
  // recolour and animate with it (and a word with depth is still one layer).
  const depth = ctx.inMeshTile ? 0 : resolved.num("text.depth", 0);
  const steps = Math.max(1, Math.min(24, Math.round(resolved.num("text.depthSteps", 8))));
  const depthColor = resolved.str("text.depthColor", "") || mixWithBlack(resolved.str("typography.color", "#0f172a"), 0.35);
  // Phase 117: several strokes. The words themselves turn clear (still real text, read once); hidden copies draw each
  // stroke, bottom first (outside strokes at twice their weight behind, centre and inside ones on top), and one more
  // copy draws the fill above the outside strokes.
  const strokes = depth > 0 ? [] : (parseFills(resolved.get("paint.strokes")) ?? []).filter((p) => p.visible && (p.weight ?? 0) > 0);
  if (strokes.length > 0) {
    const fillColor = resolved.str("typography.color", "#0f172a");
    const copy = (key: string, style: React.CSSProperties) => (
      <span key={key} aria-hidden="true" data-text-stroke-copy="" style={{ position: "absolute", inset: 0, padding: "inherit", pointerEvents: "none", userSelect: "none", ...style }}>
        {content}
      </span>
    );
    const strokeCopy = (p: (typeof strokes)[number], i: number) => {
      const w = p.weight ?? 0;
      const color = withOpacity(paintColor(p), p.opacity);
      return copy(`s${i}`, { color: "transparent", WebkitTextFillColor: "transparent", WebkitTextStroke: `${(p.align ?? "outside") === "outside" ? w * 2 : w}px ${color}` });
    };
    const below = strokes.map((p, i) => ({ p, i })).filter(({ p }) => (p.align ?? "outside") === "outside").reverse();
    const above = strokes.map((p, i) => ({ p, i })).filter(({ p }) => (p.align ?? "outside") !== "outside").reverse();
    return (
      <div
        ref={nodeRef}
        data-element-id={ctx.inMeshTile ? undefined : layer.id}
        data-archetype={ctx.inMeshTile ? undefined : "text"}
        {...a11yAttrs(resolved)}
        style={{
          ...withStyleCode({
          ...box,
          margin: 0,
          ...textTypography(resolved),
          ...(textShadow ? { textShadow } : {}),
          whiteSpace: paragraphs ? "normal" : space ?? (sizing === "autoWidth" ? "pre" : "pre-wrap"),
          overflowWrap: sizing === "autoWidth" || space === "nowrap" || space === "pre" ? "normal" : "anywhere",
          ...(sizing === "autoWidth" ? { width: "max-content" } : {}),
          }, resolved),
          color: "transparent",
          WebkitTextFillColor: "transparent",
        }}
      >
        {below.map(({ p, i }) => strokeCopy(p, i))}
        {copy("fill", textFill ? { ...textFill } : { color: fillColor, WebkitTextFillColor: fillColor })}
        {above.map(({ p, i }) => strokeCopy(p, i))}
        <span style={{ position: "relative" }}>{content}</span>
      </div>
    );
  }
  // Phase 125: text that fills a shape lays out between two floats shaped like the outline's edges; or in columns
  const inShape = shapeLayout(resolved, sizing);
  const columns = inShape ? 1 : Math.round(resolved.num("typography.columns", 1));
  return (
    <div
      ref={nodeRef}
      data-element-id={ctx.inMeshTile ? undefined : layer.id}
      data-archetype={ctx.inMeshTile ? undefined : "text"}
      data-text-shape={inShape ? "" : undefined}
      {...a11yAttrs(resolved)}
      style={withStyleCode({
        ...box,
        margin: 0,
        ...textTypography(resolved),
        ...(textShadow ? { textShadow } : {}),
        ...(axisSettings ? { fontVariationSettings: axisSettings } : {}),
        ...(sheen ? { backgroundImage: sheen, WebkitBackgroundClip: "text", backgroundClip: "text", WebkitTextFillColor: "transparent" } : {}),
        // (paragraph blocks keep their own white space; between them it collapses, so an export's indentation adds no lines)
        whiteSpace: paragraphs ? "normal" : space ?? (sizing === "autoWidth" ? "pre" : "pre-wrap"),
        overflowWrap: sizing === "autoWidth" || space === "nowrap" || space === "pre" ? "normal" : "anywhere",
        ...(ellipsis ? { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}),
        ...(sizing === "autoWidth" ? { width: "max-content" } : {}),
        // FigCraft port F8: lines past `maxLines` end in an ellipsis; a fixed box places its text top, middle or bottom
        ...(maxLines > 0 ? { display: "-webkit-box", WebkitLineClamp: Math.min(1000, maxLines), WebkitBoxOrient: "vertical", overflow: "hidden" } : {}),
        ...(maxLines <= 0 && (valign === "middle" || valign === "bottom") ? { alignContent: valign === "middle" ? "center" : "end" } : {}),
        ...(textFill ?? {}),
        ...(depth > 0 ? { transformStyle: "preserve-3d" as const } : {}),
        ...(inShape ? { overflowWrap: "normal" as const, paddingTop: inShape.top, overflow: "hidden" } : {}),
        ...(columns > 1 ? { columnCount: Math.min(8, columns), columnGap: Math.max(0, resolved.num("typography.columnGap", 24)), columnFill: "auto" as const } : {}),
      }, resolved)}
    >
      {inShape && (
        <>
          <span aria-hidden="true" data-text-shape-float="left" style={{ float: "left", width: inShape.left.width, height: inShape.height, shapeOutside: inShape.left.polygon }} />
          <span aria-hidden="true" data-text-shape-float="right" style={{ float: "right", width: inShape.right.width, height: inShape.height, shapeOutside: inShape.right.polygon }} />
        </>
      )}
      {depth > 0 ? (
        <>
          {Array.from({ length: steps }, (_, i) => (
            <span
              key={i}
              aria-hidden="true"
              data-depth-copy=""
              style={{ position: "absolute", inset: 0, padding: "inherit", pointerEvents: "none", color: depthColor, WebkitTextFillColor: depthColor, background: "none", transform: `translateZ(${-Math.round(((i + 1) * depth * 100) / steps) / 100}px)` }}
            >
              {text}
            </span>
          ))}
          <span style={{ position: "relative" }}>{content}</span>
        </>
      ) : (
        content
      )}
    </div>
  );
};

/** Styled runs as spans (plain ones as text). */
function runsContent(runs: readonly TextRun[], hasFill = false): React.ReactNode {
  return runs.map((run, i) => {
    const style = runStyle(run, hasFill);
    return style ? (
      <span key={i} style={style}>
        {run.text}
      </span>
    ) : (
      <React.Fragment key={i}>{run.text}</React.Fragment>
    );
  });
}

/**
 * Paragraph spacing, first-line indent and lists (FigCraft port F8): each paragraph its own block, list items moved
 * in by a gutter per level with their marker in it (a hanging list puts the outer gutter outside the box). Null when
 * the text uses none of them: then it draws as one block, as before.
 */
function paragraphSettings(resolved: ArchetypeRenderProps["resolved"], text: string, hasFill = false) {
  const spacing = Math.max(0, resolved.num("typography.paragraphSpacing", 0));
  const indent = Math.max(0, resolved.num("typography.paragraphIndent", 0));
  const paras = paragraphsOf(text);
  const lists = paragraphLists(resolved.get("typography.listParagraphs"), paras.length, resolved.get("typography.list"));
  const anyList = lists.some((l) => l.list !== "none");
  if (spacing === 0 && indent === 0 && !anyList) return null;
  const markers = listMarkers(lists);
  const gutter = listGutter(lists, markers, resolved.num("typography.fontSize", 16));
  const listSpacing = Math.max(0, resolved.num("typography.listSpacing", 0));
  const hanging = resolved.bool("typography.hangingList", false);
  return {
    render: (runs: readonly TextRun[], whiteSpace: "pre" | "pre-wrap") =>
      runsByParagraph(runs).map((para, i) => {
        const l = lists[i] ?? { list: "none", indent: 0 };
        const item = l.list !== "none";
        const gap = i === 0 ? 0 : item && lists[i - 1]?.list !== "none" ? listSpacing : spacing;
        const left = item ? (l.indent + (hanging ? 0 : 1)) * gutter : 0;
        return (
          <div key={i} data-paragraph={i} style={{ position: "relative", whiteSpace, marginTop: gap || undefined, paddingLeft: left || undefined, textIndent: !item && indent ? indent : undefined }}>
            {item && (
              <span aria-hidden="true" data-list-marker="" style={{ position: "absolute", left: left - gutter, width: gutter, textIndent: 0, fontVariantNumeric: "tabular-nums" }}>
                {markers[i]}
              </span>
            )}
            {para.length > 0 ? runsContent(para, hasFill) : "\u200b"}
          </div>
        );
      }),
  };
}

/** Phase 125: the floats that keep a fixed-size text inside its shape, or null. */
function shapeLayout(resolved: ArchetypeRenderProps["resolved"], sizing: string) {
  const shape = parseTextShape(resolved.get("text.shape"));
  if (!shape || sizing !== "fixed") return null;
  const w = Math.max(1, resolved.num("frame.width", 100));
  const h = Math.max(1, resolved.num("frame.height", 100));
  const typo = textTypography(resolved);
  const size = resolved.num("typography.fontSize", 16);
  const lh = typo.lineHeight;
  const lineHeight = typeof lh === "number" ? lh * size : typeof lh === "string" && lh.endsWith("px") ? parseFloat(lh) : 1.5 * size;
  // the first line is the first at least six ems wide: a narrower one holds hardly a word
  const floats = shapeFloats(shapeRows(shape, w, h), w, h, lineHeight, 6 * size);
  return { ...floats, height: Math.max(0.01, h - floats.top) };
}

/**
 * Phase 124: an animated start. The motion engine writes styles, not SVG attributes, so it writes the start as the CSS
 * variable `--ll-text-path-start` on the text's `<svg>`; this moves the `<textPath>`'s `startOffset` to follow it,
 * and back to the drawn `offset` when the variable goes. Drawn inside the `<svg>`: it finds its own parent.
 */
function AnimatedStart({ offset }: { offset: string }) {
  const ref = React.useRef<SVGGElement>(null);
  React.useEffect(() => {
    const svg = ref.current?.ownerSVGElement;
    const tp = svg?.querySelector("textPath");
    if (!svg || !tp || typeof MutationObserver === "undefined") return;
    const sync = () => {
      const v = parseFloat(svg.style.getPropertyValue("--ll-text-path-start"));
      tp.setAttribute("startOffset", Number.isFinite(v) ? `${v}%` : offset);
    };
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(svg, { attributes: true, attributeFilter: ["style"] });
    return () => watch.disconnect();
  }, [offset]);
  return <g ref={ref} aria-hidden="true" />;
}

/**
 * Text on a path (FigCraft port F8): the baseline follows the path, the text starting at `start` along it and aligned
 * there by the horizontal alignment (left starts, centre centres, right ends at it); flipped, it runs along the other
 * side. The browser places the glyphs (SVG `<textPath>`); glyphs past an open path's end are hidden.
 */
function TextOnPath({ layer, resolved, nodeRef, path, text, runs, box }: ArchetypeRenderProps & { path: TextPath; text: string; runs: TextRun[] | null; box: React.CSSProperties }) {
  const width = Math.max(1, resolved.num("frame.width", 100));
  const height = Math.max(1, resolved.num("frame.height", 100));
  const id = `tp-${layer.id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
  const align = resolved.str("typography.textAlign", "left");
  const anchor = align === "center" ? "middle" : align === "right" ? "end" : "start";
  const typo = textTypography(resolved);
  // Phase 124: the start as its own number (in %) when set, else the one stored with the path
  const own = resolved.get("typography.textPathStart");
  const start = layer.properties["typography.textPathStart"] !== undefined && typeof own === "number" && Number.isFinite(own) ? own / 100 : path.start;
  const offset = `${Math.round(start * 10000) / 100}%`;
  return (
    <svg ref={nodeRef as React.Ref<SVGSVGElement>} data-element-id={layer.id} data-archetype="text" data-text-path="" data-text-path-start={offset} width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ ...box, width, height, display: "block", overflow: "visible", color: typo.color }}>
      <defs>
        <path id={id} d={textPathD(path)} />
      </defs>
      <AnimatedStart offset={offset} />
      <text
        fill="currentColor"
        style={{ fontSize: typo.fontSize, fontFamily: typo.fontFamily, fontWeight: typo.fontWeight, fontStyle: typo.fontStyle, letterSpacing: typo.letterSpacing, fontFeatureSettings: typo.fontFeatureSettings, fontVariationSettings: typo.fontVariationSettings, fontVariantCaps: typo.fontVariantCaps, textTransform: typo.textTransform, textDecorationLine: typo.textDecorationLine }}
      >
        <textPath href={`#${id}`} startOffset={offset} textAnchor={anchor}>
          {runs
            ? runs.map((r, i) => (
                <tspan key={i} fontWeight={r.bold ? 700 : undefined} fontStyle={r.italic ? "italic" : undefined} fill={r.color} textDecoration={r.underline || r.strike ? [r.underline ? "underline" : "", r.strike ? "line-through" : ""].join(" ").trim() : undefined}>
                  {r.text.replace(/\n/g, " ")}
                </tspan>
              ))
            : text.replace(/\n/g, " ")}
        </textPath>
      </text>
    </svg>
  );
}
