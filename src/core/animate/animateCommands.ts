/** Animate commands (Front door track, FD1, Law 20): what the Animate card does, for the palette, the agent bridge and the AI. */
import { z } from "zod";
import { defineTypedCommand } from "../commands";
import { useSelectionStore } from "../store/useSelectionStore";
import { applyLook, removeLooks, tuneLooks } from "./animateOps";
import { FEELS, LIMITS, MOMENTS, POSED, looks } from "./looks";

const ids = z.array(z.string()).optional().describe("Layer ids; the selection when left out.");
const settings = {
  time: z.number().min(LIMITS.time.min).max(LIMITS.time.max).optional().describe("Seconds the move takes."),
  strength: z.number().min(LIMITS.strength.min).max(LIMITS.strength.max).optional().describe("Percent; 100 is as designed."),
  feel: z.enum(FEELS).optional(),
  delay: z.number().min(LIMITS.delay.min).max(LIMITS.delay.max).optional().describe("Seconds before it starts."),
  stagger: z.number().min(0).max(2).optional().describe("Seconds between one layer (or word) and the next."),
};
const LOOK_IDS = looks().filter((l) => l.name !== POSED).map((l) => l.id);
const chosen = (given?: string[]) => given ?? useSelectionStore.getState().selectedIds;

export function registerAnimateCommands(): () => void {
  const offs = [
    defineTypedCommand({
      id: "animate.apply", title: "Animate: Put a Look on Layers", category: "Animate",
      args: z.object({ ids, look: z.string().describe(`One of: ${LOOK_IDS.join(", ")}`), pieces: z.enum(["whole", "words", "letters"]).optional().describe("Text only: animate it word by word or letter by letter."), ...settings }),
      run: ({ ids: given, look, ...options }) => applyLook(chosen(given), look, options),
    }),
    defineTypedCommand({
      id: "animate.tune", title: "Animate: Change a Look's Settings", category: "Animate",
      args: z.object({ ids, moment: z.enum(MOMENTS), ...settings }),
      run: ({ ids: given, moment, ...patch }) => {
        const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
        const changed = tuneLooks(chosen(given), moment, clean);
        return changed ? { ok: true, changed } : { ok: false, message: "There is no look for that moment on this layer." };
      },
    }),
    defineTypedCommand({
      id: "animate.remove", title: "Animate: Remove Looks", category: "Animate",
      args: z.object({ ids, moment: z.enum(MOMENTS).optional() }).default({}),
      run: ({ ids: given, moment }) => ({ ok: true, removed: removeLooks(chosen(given), moment) }),
    }),
  ];
  return () => offs.forEach((off) => off());
}
