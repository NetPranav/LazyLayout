"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button, Icon, IconButton, SegmentedControl, Slider } from "@/editor/components";
import { useDocument, documentCommands } from "@/core/store/useDocumentStore";
import { getDocument } from "@/core/store/documentState";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { invokeCommand } from "@/core/commands";
import { unsplitText } from "@/core/editing/splitText";
import { transaction } from "@/core/editing/editOps";
import { applyLook, changedByHand, contextOf, handMadeClips, isPieces, looksOn, removeLooks, staggerOf, targetsOf, tuneLooks, type AppliedLook, type ApplyOptions, type Pieces } from "@/core/animate/animateOps";
import { describe } from "@/core/animate/describe";
import { FEELS, FEEL_LABEL, LIMITS, MOMENTS, MOMENT_HINT, MOMENT_LABEL, POSED, controlsOf, looksFor, settingsOf, type Feel, type Look, type LookSettings, type Moment } from "@/core/animate/looks";
import { playLooks, playSoon, stopPlaying, type Playable } from "./playLook";
import { cancelPose, finishPose, setPose, startPose, usePoseSession, type PosedMoment } from "./poseSession";

/**
 * The Animate card (Front door track, FD1): the one place an animation is put on a layer. When, which look, how much; every
 * choice plays at once on the layer itself. What it makes is ordinary clips, states and drivers, so Fine-tune opens the same
 * animation on the timeline.
 */
const seconds = (v: number) => `${v.toFixed(2).replace(/0$/, "")} s`;
const percent = (v: number) => `${Math.round(v)}%`;
const CHOSEN = "ll:!bg-control-active";
const PIECES: Array<{ value: Pieces; label: string }> = [{ value: "whole", label: "All at once" }, { value: "words", label: "Words" }, { value: "letters", label: "Letters" }];

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="ll:flex ll:items-center ll:gap-2 ll:min-h-7">
    <span className="ll:w-20 ll:shrink-0 ll:text-micro ll:text-secondary">{label}</span>
    <div className="ll:flex-1 ll:min-w-0">{children}</div>
  </div>
);

/** A slider that writes once, when it is let go, and then plays. */
const Setting: React.FC<{ label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onSet: (v: number) => void }> = ({ label, value, min, max, step, format, onSet }) => {
  const [draft, setDraft] = useState<number | null>(null);
  const now = draft ?? value;
  return (
    <Row label={label}>
      <div className="ll:flex ll:items-center ll:gap-2">
        <div className="ll:flex-1 ll:min-w-0">
          <Slider ariaLabel={label} min={min} max={max} step={step} value={now} formatValue={format} onChange={setDraft} onCommit={(v) => { setDraft(null); if (v !== value) onSet(v); }} />
        </div>
        <span className="ll:w-12 ll:shrink-0 ll:text-right ll:text-micro ll:tabular-nums ll:text-primary">{format(now)}</span>
      </div>
    </Row>
  );
};

const POSE_SLIDERS: Array<{ path: string; label: string; min: number; max: number; step: number; rest: number; format: (v: number) => string }> = [
  { path: "transform.x", label: "Across", min: -400, max: 400, step: 1, rest: 0, format: (v) => `${Math.round(v)}` },
  { path: "transform.y", label: "Down", min: -400, max: 400, step: 1, rest: 0, format: (v) => `${Math.round(v)}` },
  { path: "transform.scale", label: "Size", min: 0, max: 3, step: 0.01, rest: 1, format: (v) => `${Math.round(v * 100)}%` },
  { path: "transform.rotate", label: "Turn", min: -180, max: 180, step: 1, rest: 0, format: (v) => `${Math.round(v)}°` },
  { path: "appearance.opacity", label: "Visible", min: 0, max: 1, step: 0.01, rest: 1, format: (v) => `${Math.round(v * 100)}%` },
  { path: "filter.blur", label: "Blur", min: 0, max: 40, step: 0.5, rest: 0, format: (v) => `${v}` },
];
const POSE_ASK: Record<PosedMoment, string> = {
  appear: "Put the layer where it starts: drag it on the page or use the sliders. It will end where your design has it.",
  scroll: "Put the layer where it starts: drag it on the page or use the sliders. It will end where your design has it.",
  hover: "Show how the layer looks while the pointer is over it.",
  press: "Show how the layer looks while it is pressed.",
  loop: "Show the other end of the movement. It will go there and back, over and over.",
};

const PoseCard: React.FC<{ moment: PosedMoment; onDone: (message: string | null) => void }> = ({ moment, onDone }) => {
  const { rest, pose } = usePoseSession();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="ll:flex ll:flex-col ll:gap-2" data-testid="animate-pose">
      <p className="ll:m-0 ll:text-small ll:text-primary">{POSE_ASK[moment]}</p>
      {POSE_SLIDERS.map((s) => {
        const own = rest[s.path];
        const value = pose[s.path] ?? own ?? s.rest;
        return (
          <Row key={s.path} label={s.label}>
            <div className="ll:flex ll:items-center ll:gap-2">
              <div className="ll:flex-1 ll:min-w-0">
                <Slider ariaLabel={s.label} min={s.min} max={s.max} step={s.step} value={typeof value === "number" ? value : s.rest} formatValue={s.format} onChange={(v) => setPose(s.path, v)} />
              </div>
              <span className="ll:w-12 ll:shrink-0 ll:text-right ll:text-micro ll:tabular-nums ll:text-primary">{s.format(typeof value === "number" ? value : s.rest)}</span>
            </div>
          </Row>
        );
      })}
      {problem && <p role="status" className="ll:m-0 ll:text-small ll:text-secondary">{problem}</p>}
      <div className="ll:flex ll:gap-2">
        <Button size="sm" variant="primary" onClick={() => { const out = finishPose(); if (out) setProblem(out); else onDone(null); }}>Done, play it</Button>
        <Button size="sm" variant="ghost" onClick={() => cancelPose()}>Cancel</Button>
      </div>
    </div>
  );
};

/** The looks that are on these layers for a moment, in the order they play. */
const foundOn = (ids: readonly string[], moment: Moment): AppliedLook[] => {
  const doc = getDocument();
  return ids.flatMap((id) => looksOn(doc, id)).filter((a) => a.look.moment === moment).sort((a, b) => a.settings.delay - b.settings.delay);
};
const playable = (found: readonly AppliedLook[]): Playable[] => found.map(({ layerId, look, settings }) => ({ layerId, look, settings }));

/** Give it the selection as its `key`: another selection starts from what is on it. */
export const AnimateCard: React.FC<{ onFineTune?: () => void }> = ({ onFineTune }) => {
  const doc = useDocument((d) => d);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const [picked, setPicked] = useState<Moment | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const session = usePoseSession();
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const ids = useMemo(() => targetsOf(doc, selectedIds), [doc, selectedIds]);
  const layers = useMemo(() => ids.map((id) => contextOf(doc, id)), [doc, ids]);
  const inUse = useMemo(() => new Set(ids.flatMap((id) => looksOn(doc, id)).map((a) => a.look.moment)), [doc, ids]);
  const moment = picked ?? MOMENTS.find((m) => inUse.has(m)) ?? "appear";

  useEffect(() => () => { clearTimeout(hoverTimer.current); stopPlaying(); }, []);

  if (ids.every((id) => doc.layers[id].parentId === null)) {
    return <p className="ll:m-0 ll:text-small ll:text-secondary">Select something on the page, then choose when it moves.</p>;
  }
  if (session.layerId && ids.includes(session.layerId)) {
    const { layerId } = session;
    return <PoseCard moment={session.moment} onDone={() => { setPicked(session.moment); playSoon(() => playable(foundOn([layerId], session.moment))); }} />;
  }
  if (ids.every((id) => doc.layers[id].locked)) {
    return (
      <div className="ll:flex ll:items-center ll:justify-between ll:gap-2">
        <p className="ll:m-0 ll:text-small ll:text-secondary">This layer is locked.</p>
        <Button size="sm" onClick={() => documentCommands.mutate("Unlock", (draft) => { for (const id of ids) draft.layers[id].locked = false; })}>Unlock</Button>
      </div>
    );
  }

  const found = foundOn(ids, moment);
  const first = found[0];
  const controls = first ? controlsOf(first.look) : null;
  const byHand = ids.flatMap((id) => handMadeClips(doc, id));
  const pieceGroups = selectedIds.filter((id) => isPieces(doc.layers[id]));
  const texts = selectedIds.length === ids.length && ids.every((id) => doc.layers[id].archetype === "text");
  const pieces: Pieces = pieceGroups.length === 0 ? "whole" : (String(doc.layers[pieceGroups[0]].properties["group.role"]) as Pieces);

  const report = (outcome: ReturnType<typeof playLooks>) => setMessage(outcome === "reduced" ? "Added. Your computer asks for less motion, so it is not played here." : null);
  const playNow = () => report(playLooks(playable(foundOn(targetsOf(getDocument(), useSelectionStore.getState().selectedIds), moment))));
  const apply = (look: Look, options: ApplyOptions = {}) => {
    clearTimeout(hoverTimer.current);
    stopPlaying();
    const kept: ApplyOptions = first && moment === look.moment && found.length > 1 ? { stagger: staggerOf(found) } : {};
    let out: ReturnType<typeof applyLook>;
    try {
      out = applyLook(selectedIds, look.id, { ...kept, ...options });
    } catch (cause) {
      return setMessage(cause instanceof Error ? cause.message : "That could not be added.");
    }
    if (!out.ok) return setMessage(out.message);
    setMessage(out.replaced.length > 0 ? "This took over from the entrance made on the timeline. Undo brings it back." : null);
    if (out.layerIds.join() !== selectedIds.join()) useSelectionStore.getState().selectMultiple(out.layerIds, "element");
    setPicked(look.moment);
    const { ids: made } = out;
    playSoon(() => playable(foundOn(made, look.moment)));
  };
  const tune = (patch: Partial<LookSettings> & { stagger?: number }) => {
    tuneLooks(ids, moment, patch);
    playSoon(() => playable(foundOn(ids, moment)));
  };
  /** Rest the pointer on a look to see it on the layer; nothing is added. */
  const peek = (look: Look) => {
    clearTimeout(hoverTimer.current);
    if (look.engineOnly || first?.look.id === look.id) return;
    hoverTimer.current = setTimeout(() => playLooks(ids.map((layerId, i) => ({ layerId, look, settings: { ...settingsOf(look), delay: moment === "appear" ? i * 0.12 : 0 } }))), 180);
  };
  const unpeek = () => { clearTimeout(hoverTimer.current); stopPlaying(); };
  const changePieces = (next: Pieces) => {
    if (!first || next === pieces) return;
    const { look, settings } = first;
    if (pieceGroups.length > 0) {
      // back to one text and apart again another way: one undo step
      const out = transaction(`Animate: ${look.name}`, () => applyLook(pieceGroups.flatMap((id) => unsplitText(id) ?? []), look.id, { ...settings, delay: 0, pieces: next }));
      if (!out.ok) return setMessage(out.message);
      useSelectionStore.getState().selectMultiple(out.layerIds, "element");
      playSoon(() => playable(foundOn(out.ids, look.moment)));
      return;
    }
    apply(look, { ...settings, pieces: next });
  };
  const say = () => {
    const got = describe(said, layers);
    if (!got) return setMessage("No look matches those words. Try “pop in, bouncy” or “lift on hover”.");
    apply(got.look, got.options);
    setSaid("");
  };

  return (
    <div className="ll:flex ll:flex-col ll:gap-3" data-testid="animate-card">
      <div role="group" aria-label="When it moves" className="ll:grid ll:grid-cols-3 ll:gap-1">
        {MOMENTS.map((m) => (
          <Button key={m} size="sm" variant={m === moment ? "primary" : "default"} aria-pressed={m === moment} title={MOMENT_HINT[m]} onClick={() => { setPicked(m); setMessage(null); }}>
            {MOMENT_LABEL[m]}
            {inUse.has(m) && <span className="ll:inline-block ll:ml-1 ll:h-1.5 ll:w-1.5 ll:rounded-full ll:bg-current" aria-label="in use" />}
          </Button>
        ))}
      </div>
      <p className="ll:m-0 ll:text-micro ll:text-secondary">{MOMENT_HINT[moment]}{ids.length > 1 ? ` · ${ids.length} layers` : ""}</p>

      <div role="group" aria-label="How it moves" className="ll:grid ll:grid-cols-3 ll:gap-1">
        {looksFor(moment, layers).map((look) => (
          <Button key={look.id} size="sm" variant={first?.look.id === look.id ? "strong" : "secondary"} aria-pressed={first?.look.id === look.id} data-look={look.id} className={first?.look.id === look.id ? CHOSEN : ""}
            onClick={() => apply(look)} onPointerEnter={() => peek(look)} onPointerOut={unpeek}>
            {look.name}
          </Button>
        ))}
        {moment !== "pointer" && ids.length === 1 && (
          <Button size="sm" variant={first?.look.name === POSED ? "strong" : "secondary"} aria-pressed={first?.look.name === POSED} className={first?.look.name === POSED ? CHOSEN : ""} title="Pose the layer yourself; the movement is made for you" onClick={() => startPose(ids[0], moment)}>Show me…</Button>
        )}
      </div>

      {first && controls && (
        <div className="ll:flex ll:flex-col ll:gap-1" data-testid="animate-settings">
          {texts || pieceGroups.length > 0 ? moment === "appear" && !first.look.engineOnly && (
            <Row label="Text"><SegmentedControl size="sm" fullWidth ariaLabel="Animate the text" options={PIECES} value={pieces} onChange={changePieces} /></Row>
          ) : null}
          {controls.time && <Setting label={moment === "loop" ? "One round" : "Time"} value={first.settings.time} min={LIMITS.time.min} max={moment === "hover" || moment === "press" ? 1.5 : moment === "loop" ? LIMITS.time.max : 3} step={0.05} format={seconds} onSet={(time) => tune({ time })} />}
          {controls.strength && <Setting label="Strength" value={first.settings.strength} min={LIMITS.strength.min} max={LIMITS.strength.max} step={5} format={percent} onSet={(strength) => tune({ strength })} />}
          {controls.feel && (
            <Row label="Feel">
              <SegmentedControl<Feel> size="sm" fullWidth ariaLabel="Feel" options={FEELS.map((value) => ({ value, label: FEEL_LABEL[value] }))} value={first.settings.feel} onChange={(feel) => tune({ feel })} />
            </Row>
          )}
          {controls.delay && <Setting label="Wait first" value={first.settings.delay} min={0} max={3} step={0.05} format={seconds} onSet={(delay) => tune({ delay })} />}
          {controls.delay && found.length > 1 && <Setting label="One by one" value={staggerOf(found)} min={0} max={0.6} step={0.01} format={seconds} onSet={(stagger) => tune({ stagger })} />}
          <div className="ll:flex ll:items-center ll:gap-1 ll:pt-1">
            <Button size="sm" leftIcon={<Icon icon={Play} size={12} />} onClick={playNow}>Play again</Button>
            {onFineTune && <Button size="sm" variant="ghost" leftIcon={<Icon icon={SlidersHorizontal} size={12} />} onClick={onFineTune}>Fine-tune</Button>}
            <span className="ll:flex-1" />
            <IconButton size="sm" variant="ghost" aria-label={`Remove ${first.look.name}`} tooltip="Remove this animation" icon={<Icon icon={Trash2} size={14} />} onClick={() => { stopPlaying(); removeLooks(ids, moment); }} />
          </div>
        </div>
      )}

      {found.some((a) => changedByHand(doc, a)) && <p className="ll:m-0 ll:text-micro ll:text-secondary">Changed on the timeline. Moving a setting here starts again from the look.</p>}
      {byHand.length > 0 && (
        <div className="ll:flex ll:items-center ll:justify-between ll:gap-2">
          <p className="ll:m-0 ll:min-w-0 ll:truncate ll:text-micro ll:text-secondary">Also on the timeline: {[...new Set(byHand.map((c) => c.name))].join(", ")}</p>
          {onFineTune && <Button size="sm" variant="ghost" onClick={onFineTune}>Open</Button>}
        </div>
      )}

      <form className="ll:flex ll:gap-1" onSubmit={(e) => { e.preventDefault(); say(); }}>
        <input value={said} onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Say how it should move" placeholder={texts ? "Or say it: pop in, word by word" : "Or say it: lift on hover, bouncy"}
          className="ll:flex-1 ll:min-w-0 ll:h-7 ll:px-2 ll:rounded-sm ll:border ll:border-border ll:bg-surface-bar ll:text-micro ll:text-primary ll:outline-none ll:placeholder:text-muted ll:focus-visible:ring-2 ll:focus-visible:ring-primary" />
        <Button size="sm" type="submit" disabled={!said.trim()}>Add</Button>
      </form>
      {message && <p role="status" className="ll:m-0 ll:text-small ll:text-secondary">{message}</p>}
    </div>
  );
};

/** Opens the timeline with the layer still selected. */
export const openFineTune = () => void invokeCommand("workspace.preset.animate");
