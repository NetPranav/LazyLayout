/**
 * Shows a look on the layer itself, in any workspace (Front door track, FD3). The frames come from the engine's own numbers
 * (`demoOf`) and are played by the browser on top of what the canvas drew, so nothing is written to the project and the
 * layer is back exactly as it was when it ends.
 */
import { demoOf } from "@/core/animate/demo";
import type { Look, LookSettings } from "@/core/animate/looks";
import { getDocument } from "@/core/store/documentState";
import { reducedMotionNow } from "@/core/store/useMotionPreferenceStore";
import { frameScheduler } from "@/core/time/scheduler";
import { afterDraw } from "@/editor/shell/afterDraw";
import { textFxOf, textFxText } from "@/core/text/textFx";

export const stageElement = (layerId: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="stage-page"] [data-element-id="${CSS.escape(layerId)}"]`);

const camel = (name: string) => name.replace(/^-webkit-/, "webkit-").replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
/** The engine's inline styles as an animation keyframe (custom properties keep their name). */
export const toKeyframe = (style: Record<string, string>): Keyframe =>
  Object.fromEntries(Object.entries(style).filter(([k]) => k !== "offset").map(([k, v]) => [k.startsWith("--") ? k : camel(k), v]));

export interface Playable { layerId: string; look: Look; settings: LookSettings }

const running = new Set<() => void>();
export function stopPlaying(): void {
  for (const stop of [...running]) stop();
}

/** A text that types, counts or scrambles: its words are written each frame and put back at the end. */
function playWords(layerId: string, s: LookSettings): void {
  const layer = getDocument().layers[layerId];
  const el = stageElement(layerId)?.querySelector<HTMLElement>("[data-fx]");
  const fx = layer ? textFxOf((path) => layer.properties[path]) : null;
  if (!layer || !el || !fx) return;
  const words = String(layer.properties["content.text"] ?? "");
  const before = el.textContent;
  const t0 = performance.now() + s.delay * 1000;
  const stop = () => {
    off();
    running.delete(stop);
    if (el.isConnected) el.textContent = before;
  };
  const off = frameScheduler.register("overlay", () => {
    const p = (performance.now() - t0) / 1000 / s.time;
    if (p >= 1 || !el.isConnected) return stop();
    el.textContent = textFxText(words, { ...fx, progress: Math.max(0, p) });
  });
  running.add(stop);
}

/** Plays the looks once, together. Under reduced motion nothing moves, and the answer says so. */
export function playLooks(items: readonly Playable[]): "played" | "reduced" | "nothing" {
  stopPlaying();
  if (reducedMotionNow()) return "reduced";
  let played = 0;
  for (const { layerId, look, settings } of items) {
    if (look.engineOnly) {
      playWords(layerId, settings);
      played++;
      continue;
    }
    const el = stageElement(layerId);
    const demo = el && demoOf(getDocument(), layerId, look, settings);
    if (!el || !demo || demo.frames.length === 0) continue;
    const animation = el.animate(demo.frames.map(toKeyframe), { duration: demo.duration * 1000, delay: demo.delay * 1000, fill: "backwards" });
    const stop = () => {
      running.delete(stop);
      animation.cancel();
    };
    running.add(stop);
    animation.onfinish = stop;
    played++;
  }
  return played > 0 ? "played" : "nothing";
}

/** After a change is drawn: React has put the new elements on the page (a split text has new ones). */
export function playSoon(items: () => readonly Playable[]): void {
  afterDraw(() => playLooks(items()));
}
