/**
 * "Say it" (Front door track, FD9): words into the same card a person would fill in by hand ("pop in, bouncy, word by word").
 * Plain matching, on this machine: no model, no key, nothing sent. A model reaches the same card through `animate.apply`.
 */
import type { ApplyOptions, Pieces } from "./animateOps";
import { looksFor, type Feel, type Look, type LookContext, type Moment } from "./looks";

export interface Described {
  look: Look;
  options: ApplyOptions;
}

const MOMENT_WORDS: Array<[Moment, RegExp]> = [
  ["pointer", /\b(pointer|cursor|mouse)\b/],
  ["scroll", /\b(scroll\w*|parallax|sticky)\b/],
  ["press", /\b(press\w*|click\w*|tap\w*)\b/],
  ["hover", /\b(hover\w*|mouse ?over|roll ?over)\b/],
  ["loop", /\b(loop\w*|always|forever|keeps?|constantly|repeat\w*|over and over|idle|float\w*|breath\w*|spin\w*|sway\w*|blink\w*)\b/],
  ["appear", /\b(appear\w*|enter\w*|arrive\w*|load\w*|open\w*|in|show\w*)\b/],
];
const FEEL_WORDS: Array<[Feel, RegExp]> = [
  ["bouncy", /\b(bounc\w*|spring\w*|playful|elastic|jelly|fun)\b/],
  ["snappy", /\b(snapp\w*|crisp|sharp|punchy)\b/],
  ["smooth", /\b(smooth\w*|gentl\w*|soft\w*|calm\w*|elegant)\b/],
];

/** Null when no look answers the words, so the card can say so instead of guessing. */
export function describe(text: string, layers: ReadonlyArray<Pick<LookContext, "archetype" | "own">>): Described | null {
  const said = ` ${text.toLowerCase().replace(/[^a-z0-9. ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  if (!said.trim() || layers.length === 0) return null;
  const named = MOMENT_WORDS.filter(([, re]) => re.test(said)).map(([m]) => m);
  const moments: Moment[] = [...named, ...(["appear", "hover", "loop", "scroll", "press", "pointer"] as const).filter((m) => !named.includes(m))];

  let best: { look: Look; score: number } | null = null;
  moments.forEach((moment, order) => {
    for (const look of looksFor(moment, layers)) {
      let score = said.includes(` ${look.name.toLowerCase()} `) ? 12 : 0;
      for (const w of look.words) if (new RegExp(`\\b${w}(s|es|ing|ed)?\\b`).test(said)) score = Math.max(score, 8 + w.length / 10);
      if (score === 0) continue;
      score += named.includes(moment) ? 10 - order : -order;
      if (!best || score > best.score) best = { look, score };
    }
  });
  if (!best && named.length === 0) return null;
  const look = (best as { look: Look } | null)?.look ?? looksFor(named[0], layers)[0];
  if (!look) return null;

  const options: ApplyOptions = {};
  const feel = FEEL_WORDS.find(([, re]) => re.test(said))?.[0];
  if (feel) options.feel = feel;
  const seconds = /(\d+(?:\.\d+)?) ?(?:s|sec|secs|second|seconds)\b/.exec(said);
  if (seconds) options.time = Number(seconds[1]);
  else if (/\b(slow\w*|long)\b/.test(said)) options.time = look.time * 1.8;
  else if (/\b(fast\w*|quick\w*)\b/.test(said)) options.time = look.time * 0.6;
  if (/\b(subtle|slight\w*|a little|small|tiny)\b/.test(said)) options.strength = 50;
  else if (/\b(strong\w*|big|dramatic|a lot|huge)\b/.test(said)) options.strength = 170;
  const pieces: Pieces | null = /\bletters?\b|\bcharacters?\b/.test(said) ? "letters" : /\bwords?\b/.test(said) && !look.engineOnly ? "words" : null;
  if (pieces && look.moment === "appear" && !look.engineOnly && layers.every((l) => l.archetype === "text")) options.pieces = pieces;
  return { look, options };
}
