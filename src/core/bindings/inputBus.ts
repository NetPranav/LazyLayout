/**
 * The input bus (Design track D4, engine spec §4): sampled once per frame by whoever owns the page, then read as a
 * `Frame` by the evaluator. This module is pure; the editor (or an export) supplies an `InputSource` that measures the
 * real page, and a test supplies a fake one, so the same chains give the same values everywhere.
 *
 * Signals served today: the pointer (position in px and in uv / ndc of the page, motion, speed, button), scroll
 * (position, progress, velocity, direction), `view(layer)` (how far a layer has scrolled through the screen, and how much of it
 * shows), `pointer.inside(layer)`, `hover(layer)` and `press(layer)` (edge-smoothed over 80 ms, as the spec says),
 * `proximity(layer)` (distance to the layer's edge, 0 inside, or to its centre), time and frame dt. Signals not served yet
 * (`device`, `audio`, `focus`) read as 0 and are listed by `unservedSignals`, so the editor can say so instead of silently
 * showing nothing.
 */
import type { Signal, SignalExpr } from "../document/signals";
import type { Frame, Value, Vec2 } from "./evaluate";

/** Coordinate-space rectangle measured for a frame, parent, or target layer. */
export interface MeasuredRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg?: number;
}

/** What the host measures for one frame. */
export interface InputSource {
  /** Pointer position in page px, or null when it has never been over the page. */
  pointer(): { x: number; y: number; down: boolean; coarse: boolean; pressure: number; type: "mouse" | "pen" | "touch" } | null;
  /** How many times the pointer has been pressed so far. A quick click can begin and end between two frames, so `down` alone misses it. */
  presses?(): number;
  /** The page's size in px, for uv and ndc. */
  pageSize(): { width: number; height: number };
  /** Scroll of the frame: position, the largest position (content height minus viewport) and the viewport's height, in px. */
  scroll(): { y: number; max: number; viewport?: number };
  /** Where a layer sits in the scrolled content: its top (from the top of the content, not the screen) and height, in px; null when it is not drawn. */
  layerBox?(layerId: string): { top: number; height: number } | null;
  /** Where a layer is on the page, in the same px as the pointer; null when it is not drawn. */
  layerRect?(layerId: string): MeasuredRect | null;
  /** Optional owning layer id for space-aware signals (`pointerIn` in `local` / `parent`). */
  ownerLayerId?: string;
  /** Optional enclosing parent rect for `pointerIn(..., parent)`. */
  parentRect?(layerId: string): MeasuredRect | null;
  /** Optional enclosing root frame rect for `pointerIn(..., frame)`. */
  frameRect?(layerId?: string): MeasuredRect | null;
  /** Currently held key codes (`event.code`). */
  keysDown?(): ReadonlySet<string>;
  /** Most recent key pressed (`event.code`), or null. */
  lastPressedKey?(): string | null;
  /** Currently focused layer id, or null. */
  focusedLayerId?(): string | null;
  /** Whether keyboard focus ring is currently visible. */
  focusVisible?(): boolean;
  /** Permission-gated device tilt orientation frame. */
  device?(): { tiltX: number; tiltY: number; orientation: number } | null;
  /** Permission-gated audio reactive frame (or layer audio element bands). */
  audio?(layerId: string): { level: number; beat: boolean; bands?: readonly number[] } | null;
}

/** Per-frame values that depend on the last frame (motion, speed, scroll velocity); owned by the bus, not the source. */
export interface BusState {
  last: { x: number; y: number; scrollY: number } | null;
  /** Smoothed pointer speed, px/s. */
  speed: number;
  dx: number;
  dy: number;
  angle: number;
  scrollVelocity: number;
  scrollDirection: number;
  /** Frames run, so a signal read twice in one frame is smoothed once. */
  frame: number;
  /** The smoothed `hover`, `press`, and `focus` of each layer, with the frame it was last advanced on. */
  smooth: Record<string, { frame: number; value: number }>;
  /** Duration in seconds each key code has been continuously held down. */
  keyHeldSec?: Record<string, { frame: number; seconds: number }>;
  /** Stable numeric hash of `lastPressedKey`. */
  lastKeyHash?: number;
}
export const newBusState = (): BusState => ({ last: null, speed: 0, dx: 0, dy: 0, angle: 0, scrollVelocity: 0, scrollDirection: 0, frame: 0, smooth: {}, keyHeldSec: {}, lastKeyHash: 0 });

/** Seconds a `hover` or `press` takes to settle (the spec's 80 ms edge smoothing). */
export const EDGE_TAU = 0.08;

/** Whether a point is inside a rectangle (edges count as inside). */
export const insideRect = (r: { x: number; y: number; width: number; height: number }, x: number, y: number): boolean => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;

/** Distance from a point to a rectangle's edge (0 when inside), or to its centre. */
export function distanceToRect(r: { x: number; y: number; width: number; height: number }, x: number, y: number, measure: "edge" | "center" = "edge"): number {
  if (measure === "center") return Math.hypot(x - (r.x + r.width / 2), y - (r.y + r.height / 2));
  const dx = Math.max(r.x - x, 0, x - (r.x + r.width));
  const dy = Math.max(r.y - y, 0, y - (r.y + r.height));
  return Math.hypot(dx, dy);
}

const SERVED = new Set([
  "pointer",
  "pointerIn",
  "pointerInside",
  "layerState",
  "proximity",
  "scroll",
  "view",
  "time",
  "frameDt",
  "seed",
  "constant",
  "keyDown",
  "keyHeld",
  "keyAxis",
  "keyLastPressed",
  "focusVisible",
  "device",
  "audio",
]);

/**
 * How far a box has scrolled through the screen: 0 when its top reaches the bottom of the screen, 1 when its bottom leaves the
 * top of it (like a CSS view timeline), and the share of the box that shows. Pure, so the export can use the same maths.
 */
export function viewOf(box: { top: number; height: number }, scrollY: number, viewport: number): { progress: number; visible: number } {
  if (!(viewport > 0)) return { progress: 0, visible: 0 };
  const progress = Math.min(1, Math.max(0, (scrollY + viewport - box.top) / (viewport + box.height)));
  const overlap = Math.max(0, Math.min(box.top + box.height, scrollY + viewport) - Math.max(box.top, scrollY));
  return { progress, visible: box.height > 0 ? overlap / box.height : 0 };
}

/** Advance the bus by one frame and return that frame's inputs. Call once per frame, in time order. */
export function busFrame(source: InputSource, state: BusState, time: number, dt: number, seed = 0): Frame {
  const p = source.pointer();
  const size = source.pageSize();
  const sc = source.scroll();
  const x = p?.x ?? 0;
  const y = p?.y ?? 0;
  state.frame++;
  if (state.last && dt > 0) {
    state.dx = x - state.last.x;
    state.dy = y - state.last.y;
    const inst = Math.hypot(state.dx, state.dy) / dt;
    state.speed += (inst - state.speed) * (1 - Math.exp(-dt / 0.05)); // smoothed over about 3 frames, as in the spec
    if (state.dx !== 0 || state.dy !== 0) state.angle = (Math.atan2(state.dy, state.dx) * 180) / Math.PI;
    const dScroll = sc.y - state.last.scrollY;
    state.scrollVelocity += (dScroll / dt - state.scrollVelocity) * (1 - Math.exp(-dt / 0.05));
    if (dScroll !== 0) state.scrollDirection = Math.sign(dScroll);
  }
  state.last = { x, y, scrollY: sc.y };
  const progress = sc.max > 0 ? Math.min(1, Math.max(0, sc.y / sc.max)) : 0;

  const hashKey = (code: string | null): number => {
    if (!code) return 0;
    let h = 2166136261;
    for (let i = 0; i < code.length; i++) {
      h ^= code.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 65536;
  };
  const keysDown = source.keysDown?.();
  if (keysDown) {
    state.keyHeldSec = state.keyHeldSec ?? {};
    for (const [k, rec] of Object.entries(state.keyHeldSec)) {
      if (!keysDown.has(k)) rec.seconds = 0;
    }
    for (const k of keysDown) {
      const rec = state.keyHeldSec[k] ?? { frame: -1, seconds: 0 };
      if (rec.frame !== state.frame && dt > 0) {
        rec.seconds += Math.min(dt, 1 / 15);
        rec.frame = state.frame;
      }
      state.keyHeldSec[k] = rec;
    }
  }
  const lastKey = source.lastPressedKey?.() ?? null;
  if (lastKey) state.lastKeyHash = hashKey(lastKey);

  const read = (s: Signal): Value => {
    switch (s.kind) {
      case "pointer":
        switch (s.channel) {
          case "x": return x;
          case "y": return y;
          case "dx": return state.dx;
          case "dy": return state.dy;
          case "speed": return state.speed;
          case "angle": return state.angle;
          case "velocity": return [state.dx / Math.max(dt, 1e-6), state.dy / Math.max(dt, 1e-6)] as Vec2;
          case "down": return p?.down ?? false;
          case "pressure": return p ? (p.down && p.pressure === 0 ? 0.5 : p.pressure) : 0;
          case "type": return p ? (p.type === "mouse" ? 0 : p.type === "pen" ? 1 : 2) : 0;
          case "coarse": return p?.coarse ?? false;
        }
        return 0;
      case "pointerIn": {
        const owner = source.ownerLayerId;
        const pageBox: MeasuredRect = { x: 0, y: 0, width: size.width, height: size.height };
        let rect: MeasuredRect = pageBox;
        if (s.space === "local" && owner) {
          rect = source.layerRect?.(owner) ?? source.frameRect?.(owner) ?? pageBox;
        } else if (s.space === "parent" && owner) {
          rect = source.parentRect?.(owner) ?? source.frameRect?.(owner) ?? pageBox;
        } else if (s.space === "frame") {
          rect = source.frameRect?.(owner) ?? pageBox;
        }
        let px = x;
        let py = y;
        if (rect.rotationDeg) {
          const cx = rect.x + rect.width / 2;
          const cy = rect.y + rect.height / 2;
          const rad = (-rect.rotationDeg * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const dx = px - cx;
          const dy = py - cy;
          px = cx + dx * cos - dy * sin;
          py = cy + dx * sin + dy * cos;
        }
        const lx = px - rect.x;
        const ly = py - rect.y;
        const lu = rect.width > 0 ? lx / rect.width : 0;
        const lv = rect.height > 0 ? ly / rect.height : 0;
        return s.channel === "uv" ? [lu, lv] : s.channel === "ndc" ? [lu * 2 - 1, lv * 2 - 1] : [lx, ly];
      }
      case "pointerInside": {
        const r = source.layerRect?.(s.layer);
        return !!(p && r && insideRect(r, x, y));
      }
      case "layerState": {
        if (s.channel === "focus") {
          const focused = source.focusedLayerId?.();
          return focused ? focused === s.layer : 0;
        }
        const r = source.layerRect?.(s.layer);
        const on = !!(p && r && insideRect(r, x, y) && (s.channel === "hover" || p.down));
        const key = `${s.channel}|${s.layer}`;
        const cur = state.smooth[key] ?? { frame: -1, value: on ? 1 : 0 };
        if (cur.frame !== state.frame) {
          cur.value += ((on ? 1 : 0) - cur.value) * (1 - Math.exp(-Math.min(dt, 1 / 15) / EDGE_TAU));
          cur.frame = state.frame;
        }
        state.smooth[key] = cur;
        return cur.value;
      }
      case "focusVisible": {
        const focused = source.focusedLayerId?.();
        const visible = source.focusVisible?.() ?? false;
        return !!(visible && focused && focused === s.layer);
      }
      case "keyDown": {
        const down = source.keysDown?.();
        return !!(down && down.has(s.code));
      }
      case "keyHeld": {
        const down = source.keysDown?.();
        if (!down || !down.has(s.code)) return 0;
        return state.keyHeldSec?.[s.code]?.seconds ?? 0;
      }
      case "keyAxis": {
        const down = source.keysDown?.();
        const has = (code: string) => !!(down && down.has(code));
        const axX = s.preset === "wasd" ? (has("KeyD") ? 1 : 0) - (has("KeyA") ? 1 : 0) : (has("ArrowRight") ? 1 : 0) - (has("ArrowLeft") ? 1 : 0);
        const axY = s.preset === "wasd" ? (has("KeyS") ? 1 : 0) - (has("KeyW") ? 1 : 0) : (has("ArrowDown") ? 1 : 0) - (has("ArrowUp") ? 1 : 0);
        if (s.axis === "x") return axX;
        if (s.axis === "y") return axY;
        return [axX, axY] as Vec2;
      }
      case "keyLastPressed":
        return state.lastKeyHash ?? 0;
      case "proximity": {
        const r = source.layerRect?.(s.layer);
        if (s.from) {
          // from another layer: centre to centre, so a layer that grows or shrinks does not change it
          const o = source.layerRect?.(s.from);
          return r && o ? Math.hypot(o.x + o.width / 2 - (r.x + r.width / 2), o.y + o.height / 2 - (r.y + r.height / 2)) : 0;
        }
        return p && r ? distanceToRect(r, x, y, s.measure ?? "edge") : 0;
      }
      case "view": {
        const box = source.layerBox?.(s.layer);
        if (!box) return 0;
        const v = viewOf(box, sc.y, sc.viewport ?? 0);
        return s.channel === "progress" ? v.progress : v.visible;
      }
      case "scroll":
        return s.channel === "y" ? sc.y : s.channel === "progress" ? progress : s.channel === "velocity" ? state.scrollVelocity : state.scrollDirection;
      case "device": {
        const d = source.device?.();
        if (!d) return 0;
        return s.channel === "tiltX" ? d.tiltX : s.channel === "tiltY" ? d.tiltY : d.orientation;
      }
      case "audio": {
        const a = source.audio?.(s.layer);
        if (!a) return s.channel === "beat" ? false : 0;
        if (s.channel === "beat") return a.beat;
        if (s.channel === "band") return a.bands?.[s.band ?? 0] ?? 0;
        return a.level;
      }
      default:
        return 0;
    }
  };
  return { time, dt, seed, read };
}

/** Every signal an expression reads, including those inside operators that take a second expression. */
export function signalsOf(expr: SignalExpr): Signal[] {
  const out: Signal[] = [expr.signal];
  for (const op of expr.operators) {
    if (op.op === "sampleHold") out.push(...signalsOf(op.trigger));
    else if (op.op === "mix") out.push(...signalsOf(op.with));
    else if (op.op === "distance" || op.op === "angleTo") out.push(...signalsOf(op.to));
    else if (op.op === "select") out.push(...signalsOf(op.whenTrue), ...signalsOf(op.whenFalse));
  }
  return out;
}

/** The signals an expression reads that the bus does not serve (they would read 0). */
export function unservedSignals(expr: SignalExpr): Signal[] {
  return signalsOf(expr).filter((s) => !SERVED.has(s.kind) || (s.kind === "layerState" && s.channel === "focus"));
}
