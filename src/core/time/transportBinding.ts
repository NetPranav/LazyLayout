"use client";

import { documentStore } from "../store/documentState";
import { clipEnd } from "../document/compositions";
import { getTransport, transport } from "./transport";

/** When the composition on the timeline has nothing left to play. 0 when it has nothing at all; Infinity when that cannot be said. */
export function motionEnd(): number {
  const doc = documentStore.getState().document;
  const comp = doc.compositions[getTransport().compositionId] ?? doc.compositions.comp_main;
  if (!comp || Object.keys(doc.behaviours).length > 0 || Object.keys(doc.scenes ?? {}).length > 0 || (comp.nested ?? []).length > 0) return Infinity;
  let end = 0;
  for (const { clipId, offset } of comp.clips) {
    const clip = doc.clips[clipId];
    if (!clip?.enabled) continue;
    const last = Math.max(0, ...clip.tracks.map((t) => t.keyframes[t.keyframes.length - 1]?.time ?? 0));
    end = Math.max(end, offset + ((clip.repeat ?? 0) === 0 ? (clip.delay ?? 0) + Math.min(last, clip.duration) : clipEnd(clip)));
  }
  return end;
}

/** Pushes a composition's fps, duration and work area into the transport whenever the document changes them. */
function syncFromDocument(): void {
  const { compositions } = documentStore.getState().document;
  const comp = compositions[getTransport().compositionId] ?? compositions.comp_main;
  if (!comp) return;
  const s = getTransport();
  if (comp.id === s.compositionId && comp.fps === s.fps && comp.duration === s.duration && comp.workArea.start === s.workArea.start && comp.workArea.end === s.workArea.end) return;
  transport.setComposition({ id: comp.id, fps: comp.fps, duration: comp.duration, workArea: comp.workArea });
}

/** Keeps the transport's timebase equal to the document's active composition. Returns the unsubscribe. */
export function bindTransportToDocument(): () => void {
  transport.setMotionEnd(motionEnd);
  syncFromDocument();
  return documentStore.subscribe(syncFromDocument);
}
