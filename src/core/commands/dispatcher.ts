"use client";

/**
 * The command bus's single keyboard entry point (ROADMAP Sub-Phase 43.1).
 * Installed once from `EditorShell.tsx`, replacing the ~7 independent
 * `window.addEventListener("keydown", ...)` listeners this phase found
 * scattered across the editor (EditorShell's own hardcoded if/else chain,
 * WhiteboardCanvas, MotionSequencer, BlueprintCanvas, StudioHeader,
 * ProjectHub, AssetDetailsInspector) — see the Phase 43 progress log.
 *
 * On every keydown, this normalizes the event and runs the first registered
 * command whose `keybinding` matches and whose `when` clause currently
 * passes. Because "exactly one focused region" holds (Sub-Phase 43.3), two
 * commands bound to the same key (Space in the canvas vs. Space in the
 * timeline) never both pass `when` at once, so first-match is unambiguous
 * in practice — this does not itself enforce uniqueness.
 */

import { getAllCommands } from "./registry";
import { getContextKeys, setTextEditing } from "./contextKeys";
import { isTextEditingTarget, normalizeShortcut } from "./normalize";

export type KeyEventListener = (e: KeyboardEvent) => void;
const keyListeners = new Set<KeyEventListener>();

/** Subscribes to raw `keydown` events routed through the single command-bus dispatcher (e.g. Preview `GraphDriver`). */
export function subscribeKeyEvents(listener: KeyEventListener): () => void {
  keyListeners.add(listener);
  return () => {
    keyListeners.delete(listener);
  };
}

function handleKeyDown(e: KeyboardEvent): void {
  const editing = isTextEditingTarget(e.target);
  setTextEditing(editing);
  if (!editing && !e.defaultPrevented) {
    for (const listener of keyListeners) listener(e);
  }
  const normalized = normalizeShortcut(e);
  if (!normalized) return;

  // The key's own target is the truth about text editing. A text field removed while it had focus (a rename box
  // that closes on Enter) fires no `focusout` in some engines (WebKit), which left shortcuts dead for good.
  // A key a focused panel already handled (it called preventDefault) is not run again as a shortcut: the same key doing
  // two things at once is how Space toggled playback twice (no change) and an arrow stepped two frames.
  if (e.defaultPrevented) return;
  const ctx = getContextKeys();
  for (const command of getAllCommands()) {
    if (!command.keybinding) continue;
    const bindings = Array.isArray(command.keybinding) ? command.keybinding : [command.keybinding];
    // a binding written as "g" or "Shift+a" must match the key the same way "G" or "Shift+A" does
    if (!bindings.some((b) => b === normalized || normalizeShortcut(b) === normalized)) continue;
    if (command.when && !command.when(ctx)) continue;
    e.preventDefault();
    void command.run();
    return;
  }
}

function handleFocusIn(e: FocusEvent): void {
  setTextEditing(isTextEditingTarget(e.target));
}

function handleFocusOut(e: FocusEvent): void {
  // A focusout to `null` (e.g. clicking the browser chrome) should also
  // clear textEditing; a focusout followed immediately by a focusin onto
  // another text field is corrected by that focusin, since it fires after.
  if (!isTextEditingTarget(e.relatedTarget)) setTextEditing(false);
}

/** Installs the command bus's keyboard dispatcher and text-editing tracking. Returns a cleanup function. */
export function installCommandDispatcher(target: Window = window): () => void {
  target.addEventListener("keydown", handleKeyDown);
  target.document.addEventListener("focusin", handleFocusIn);
  target.document.addEventListener("focusout", handleFocusOut);
  return () => {
    target.removeEventListener("keydown", handleKeyDown);
    target.document.removeEventListener("focusin", handleFocusIn);
    target.document.removeEventListener("focusout", handleFocusOut);
  };
}
