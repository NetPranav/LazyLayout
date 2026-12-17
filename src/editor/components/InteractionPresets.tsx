"use client";

import { useState } from "react";
import { bindingsOf, setDriversNamed } from "@/core/bindings/bindingCommands";
import { DEFAULT_FOLLOW, FOLLOW_NAME, followDrafts } from "@/core/bindings/follow";
import { hydrateClip } from "@/core/document/factories";
import type { Layer } from "@/core/document/schema";
import { useDocument, documentCommands } from "@/core/store/useDocumentStore";
import { tryRunCommand } from "@/core/commands";
import { getDocument } from "@/core/store/documentState";
import { Button } from "./Button";
import { measureStageLayer } from "./measureStageLayer";

const STATES = [
  { key: "hover", label: "Hover lift", property: "transform.y", offset: -4 },
  { key: "pressed", label: "Press scale", property: "transform.scale", offset: -0.05 },
  { key: "focus", label: "Focus lift", property: "transform.y", offset: -2 },
] as const;

export function InteractionPresets({ layer }: { layer: Layer }) {
  const [message, setMessage] = useState("");
  const states = useDocument((doc) => doc.states);
  const clips = useDocument((doc) => doc.clips);
  const bindings = useDocument((doc) => doc.bindings);
  const hasClip = (name: string) => Object.values(clips).some((clip) => clip.layerId === layer.id && clip.enabled && clip.name === name);
  const scrollClips = Object.values(clips).filter((clip) => clip.layerId === layer.id && clip.enabled);
  const hasFollow = Object.values(bindings ?? {}).some((binding) =>
    binding.ownerLayerId === layer.id && binding.enabled && binding.name === FOLLOW_NAME);
  const unavailable = Boolean(layer.locked) || layer.visible === false;

  function apply(label: string, run: () => boolean | void) {
    try {
      if (unavailable || !getDocument().layers[layer.id]) return;
      const applied = run();
      setMessage(applied === false ? `${label} could not be added to this layer.` : `${label} added. Open Preview to try it.`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "The interaction could not be added.");
    }
  }

  function scroll(pin: boolean): boolean {
    const value = layer.properties["appearance.opacity"];
    const opacity = typeof value === "number" ? value : 1;
    const result = tryRunCommand("motion.addScrollClip", {
      layerId: layer.id, property: "appearance.opacity", from: pin ? opacity : 0, to: opacity,
      mode: pin ? "scrub" : "reveal", pin,
      ...(pin ? { start: "top top", end: "bottom top" } : { start: "top 80%" }),
    });
    return result.ok && Boolean((result.result as { clipId?: string } | undefined)?.clipId);
  }

  return (
    <div className="ll:grid ll:gap-2">
      <div className="ll:flex ll:flex-wrap ll:gap-2">
        <Button size="sm" disabled={unavailable || hasClip("Fade in")} onClick={() => apply("Fade in", () => {
          const own = layer.properties["appearance.opacity"];
          documentCommands.addClip(layer.id, hydrateClip({
            name: "Fade in", trigger: "mount", type: "entrance", duration: 0.45, easing: "power2.out",
            tracks: [{ property: "appearance.opacity", keyframes: [{ time: 0, value: 0 }, { time: 0.45, value: typeof own === "number" ? own : 1, ease: "power2.out" }] }],
          }), "Add fade in");
        })}>Fade in</Button>
        {STATES.map(({ key, label, property, offset }) => {
          const exists = Object.values(states).some((state) => state.layerId === layer.id && state.name === key);
          return (
            <Button key={key} size="sm" disabled={unavailable || exists || (key === "focus" && layer.archetype !== "button")} onClick={() => apply(label, () => {
              const value = layer.properties[property];
              const base = typeof value === "number" ? value : property === "transform.scale" ? 1 : 0;
              documentCommands.addState(layer.id, key, { [property]: base + offset }, `Add ${label.toLowerCase()}`);
            })}>{label}</Button>
          );
        })}
        <Button size="sm" disabled={unavailable || scrollClips.some((clip) => clip.trigger === "inView")} onClick={() => apply("Scroll reveal", () => scroll(false))}>Scroll reveal</Button>
        <Button size="sm" disabled={unavailable || scrollClips.some((clip) => clip.scrollTrigger?.pin)} onClick={() => apply("Pin on scroll", () => scroll(true))}>Pin on scroll</Button>
        <Button size="sm" disabled={unavailable || hasFollow} onClick={() => apply(FOLLOW_NAME, () => {
          const measured = measureStageLayer(layer.id, layer, bindingsOf(layer.id));
          if (!measured) return false;
          setDriversNamed(layer.id, FOLLOW_NAME, followDrafts(layer.id, measured.box, DEFAULT_FOLLOW, measured.pose), FOLLOW_NAME);
          return true;
        })}>{FOLLOW_NAME}</Button>
      </div>
      {message && <p className="ll:m-0 ll:text-small ll:text-secondary" role="status">{message}</p>}
    </div>
  );
}
