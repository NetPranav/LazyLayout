"use client";

import React, { useMemo, useRef, useEffect, useCallback } from "react";
import { ChevronRight } from "lucide-react";
import { Icon } from "@/editor/components/Icon";
import type { EmittedLine } from "./codeDiff";

export interface SyntaxHighlighterProps {
  code?: string;
  lines?: EmittedLine[];
  language?: "tsx" | "typescript" | "javascript" | "css" | "prisma" | "markdown" | "json" | "html" | "vue" | "svelte";
  highlightedLine?: number | null;
  highlightedRanges?: Array<[number, number]>;
  /** Changes when the highlighted range must be scrolled to again although it starts on the same line. */
  revealKey?: string;
  changedLines?: Record<number, [number, number]> | null;
  searchQuery?: string;
  onLineClick?: (lineIndex: number, lineText: string, ref?: string | null) => void;
  onLineHover?: (ref: string | null) => void;
  wrap?: boolean;
  className?: string;
  showLineNumbers?: boolean;
  folds?: Record<number, boolean>;
  onToggleFold?: (lineIndex: number) => void;
  onStickyScopeChange?: (scope: { label: string; line: number } | null) => void;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

const KWR =
  /^(?:import|from|export|default|const|let|function|return|type|interface|new|if|else|async|await|as|true|false|null|undefined|withDefaults|defineProps|onMounted|onBeforeUnmount|watchEffect|computed|ref|mount|\$props|\$state|\$derived|\$effect|useEffect|useRef|scoped|setup)$/;
const TOKR =
  /(\/\/.*$|\/\*.*?\*\/|<!--.*?-->)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?)([A-Za-z][\w.:-]*)|([A-Za-z_:@][\w:.@-]*)(?==["{])|([A-Za-z_$][\w$]*)|(-?\d+(?:\.\d+)?)|(=>|[{}()[\];,<>=:/.?!&|+*-]+)/g;
const CSSR =
  /(\/\*.*?\*\/)|("[^"]*"|'[^']*')|(@[\w-]+)|([\w-]+)(?=\s*:\s)|(#[0-9A-Fa-f]{3,8}\b)|(-?\d*\.?\d+(?:px|rem|em|%|s|ms|deg|vh|vw)?)|([{}();:,])/g;
const JSNR =
  /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|(true|false|null)|([{}[\],:])/g;

interface Token {
  t: string;
  c: "c" | "s" | "k" | "a" | "n" | "t" | "p" | "f" | "y" | "";
}

function tokLine(s: string, lang: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  let m: RegExpExecArray | null;

  function raw(t: string) {
    if (t) out.push({ t, c: "" });
  }

  if (lang === "css") {
    if (/^\s*[^;{}@]+\{\s*$/.test(s) && !/:\s/.test(s)) {
      const match = /^(\s*)(.*?)(\s*\{\s*)$/.exec(s);
      if (match) {
        return [
          { t: match[1], c: "" },
          { t: match[2], c: "t" },
          { t: match[3], c: "p" },
        ];
      }
    }
    const re = new RegExp(CSSR.source, "g");
    while ((m = re.exec(s))) {
      raw(s.slice(last, m.index));
      const kind = m[1] ? "c" : m[2] ? "s" : m[3] ? "k" : m[4] ? "a" : m[5] || m[6] ? "n" : "p";
      out.push({ t: m[0], c: kind });
      last = re.lastIndex;
    }
  } else if (lang === "json") {
    const re = new RegExp(JSNR.source, "g");
    while ((m = re.exec(s))) {
      raw(s.slice(last, m.index));
      if (m[1]) {
        out.push({ t: m[1], c: m[2] ? "a" : "s" });
        if (m[2]) out.push({ t: m[2], c: "p" });
      } else {
        out.push({ t: m[0], c: m[3] ? "n" : m[4] ? "k" : "p" });
      }
      last = re.lastIndex;
    }
  } else {
    const re = new RegExp(TOKR.source, "g");
    while ((m = re.exec(s))) {
      raw(s.slice(last, m.index));
      if (m[1]) {
        out.push({ t: m[1], c: "c" });
      } else if (m[2]) {
        out.push({ t: m[2], c: "s" });
      } else if (m[3]) {
        out.push({ t: m[3], c: "p" });
        out.push({ t: m[4], c: "t" });
      } else if (m[5]) {
        out.push({ t: m[5], c: "a" });
      } else if (m[6]) {
        out.push({
          t: m[6],
          c: KWR.test(m[6])
            ? "k"
            : s.charAt(re.lastIndex) === "("
            ? "f"
            : /^[A-Z]/.test(m[6])
            ? "y"
            : "",
        });
      } else if (m[7]) {
        out.push({ t: m[7], c: "n" });
      } else {
        out.push({ t: m[8], c: "p" });
      }
      last = re.lastIndex;
    }
  }
  raw(s.slice(last));
  return out;
}

function indOf(t: string): number {
  const m = /^( *)\S/.exec(t);
  return m ? m[1].length : -1;
}

export function foldMap(lines: EmittedLine[]): Record<number, number> {
  const I = lines.map((l) => indOf(l.t));
  const m: Record<number, number> = {};
  const n = I.length;
  for (let i = 0; i < n; i++) {
    if (I[i] < 0) continue;
    let j = i + 1;
    while (j < n && I[j] < 0) j++;
    if (j >= n || I[j] <= I[i]) continue;
    while (j < n && (I[j] < 0 || I[j] > I[i])) j++;
    if (j - 1 > i + 1) m[i] = j - 1;
  }
  return m;
}

export function scopeList(
  lines: EmittedLine[],
  lang: string
): Array<{ n: number; e: number; l: string }> {
  const fm = foldMap(lines);
  const lim = lang === "json" ? 2 : 0;
  const o: Array<{ n: number; e: number; l: string }> = [];

  Object.keys(fm).forEach((kStr) => {
    const k = +kStr;
    const t = lines[k].t;
    if (indOf(t) !== lim) return;
    let m = /function\s+(\w+)/.exec(t);
    if (m) {
      o.push({ n: k, e: fm[k], l: `function ${m[1]}` });
      return;
    }
    m = /^\s*"([\w@/.-]+)"\s*:/.exec(t);
    if (m) {
      o.push({ n: k, e: fm[k], l: m[1] });
      return;
    }
    m = /^<(\w+)/.exec(t);
    if (m) {
      o.push({ n: k, e: fm[k], l: `<${m[1]}>` });
      return;
    }
    o.push({ n: k, e: fm[k], l: t.trim().replace(/\s*[{(]\s*$/, "") });
  });
  return o;
}

const TOKEN_CLASS: Record<string, string> = {
  k: "xk ll:text-syn-kw ll:font-medium", // Keyword: --ll-syn-kw
  s: "xs ll:text-syn-str",              // String: --ll-syn-str
  n: "xn ll:text-syn-num",              // Number: --ll-syn-num
  f: "xf ll:text-syn-fn",               // Function: --ll-syn-fn
  t: "xt ll:text-syn-tag",              // Tag: --ll-syn-tag
  a: "xa ll:text-syn-attr",             // Attribute: --ll-syn-attr
  y: "xy ll:text-syn-type",             // Type: --ll-syn-type
  p: "xp ll:text-syn-punc",             // Punctuation: --ll-syn-punc
  c: "xc ll:text-syn-com ll:italic",    // Comment: --ll-syn-com
  "": "ll:text-primary",
};

export const SyntaxHighlighter: React.FC<SyntaxHighlighterProps> = ({
  code,
  lines: propLines,
  language = "tsx",
  highlightedLine,
  highlightedRanges = [],
  revealKey,
  changedLines,
  searchQuery,
  onLineClick,
  onLineHover,
  wrap = false,
  className = "",
  showLineNumbers = true,
  folds = {},
  onToggleFold,
  onStickyScopeChange,
  scrollRef: externalScrollRef,
}) => {
  const internalScrollRef = useRef<HTMLDivElement>(null);
  const scrollRef = externalScrollRef || internalScrollRef;

  const lines = useMemo<EmittedLine[]>(() => {
    if (propLines) return propLines;
    if (code != null) {
      return code.split("\n").map((t) => ({ t }));
    }
    return [];
  }, [propLines, code]);

  const fMap = useMemo(() => foldMap(lines), [lines]);
  const sList = useMemo(() => scopeList(lines, language), [lines, language]);

  // Hidden lines due to folding
  const hiddenLines = useMemo(() => {
    const hid: Record<number, boolean> = {};
    Object.keys(folds).forEach((kStr) => {
      const k = +kStr;
      if (folds[k] && fMap[k] != null) {
        for (let i = k + 1; i <= fMap[k]; i++) {
          hid[i] = true;
        }
      }
    });
    return hid;
  }, [folds, fMap]);

  // Track sticky scope on scroll
  const handleScroll = useCallback((e: Event) => {
    const el = e.currentTarget as HTMLElement | null;
    if (!el || !onStickyScopeChange) return;
    const top = el.scrollTop;
    const rowEls = el.querySelectorAll<HTMLElement>(".ll-cl");
    let hit: { label: string; line: number } | null = null;

    for (const s of sList) {
      const a = rowEls[s.n];
      const b = rowEls[s.e];
      if (a && b && a.offsetTop < top - 2 && b.offsetTop + b.offsetHeight > top + 20) {
        hit = { label: s.l, line: s.n };
        break;
      }
    }
    onStickyScopeChange(hit);
  }, [sList, onStickyScopeChange]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [handleScroll, scrollRef]);

  // Scroll the selected range into view when the selection changes
  const selStart = highlightedRanges.length ? highlightedRanges[0][0] : null;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || selStart == null) return;
    const row = el.querySelector<HTMLElement>(`.ll-cl[data-n="${selStart}"]`);
    if (!row) return;
    const top = row.offsetTop;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - row.offsetHeight * 3) {
      el.scrollTo({ top: Math.max(0, top - row.offsetHeight * 2), behavior: "smooth" });
    }
  }, [selStart, revealKey, scrollRef]);

  // Render tokens for a line, supporting flash diff highlight and search match highlights
  const renderLineTokens = (text: string, lineIdx: number, lang: string) => {
    const tokens = tokLine(text, lang);
    const mark = changedLines?.[lineIdx];
    const q = searchQuery?.trim().toLowerCase();

    const highlightSearch = (content: string, keyPrefix: string, tokenCls: string) => {
      if (!q || !content.toLowerCase().includes(q)) {
        return (
          <span key={keyPrefix} className={tokenCls}>
            {content}
          </span>
        );
      }
      const parts: React.ReactNode[] = [];
      let lastIdx = 0;
      const lower = content.toLowerCase();
      let matchIdx = lower.indexOf(q);
      let pieceId = 0;

      while (matchIdx !== -1) {
        if (matchIdx > lastIdx) {
          parts.push(
            <span key={`${keyPrefix}-p-${pieceId++}`} className={tokenCls}>
              {content.slice(lastIdx, matchIdx)}
            </span>
          );
        }
        parts.push(
          <span
            key={`${keyPrefix}-m-${pieceId++}`}
            className="hit ll:bg-control-active ll:text-primary ll:font-medium ll:rounded-xs"
          >
            {content.slice(matchIdx, matchIdx + q.length)}
          </span>
        );
        lastIdx = matchIdx + q.length;
        matchIdx = lower.indexOf(q, lastIdx);
      }
      if (lastIdx < content.length) {
        parts.push(
          <span key={`${keyPrefix}-p-${pieceId++}`} className={tokenCls}>
            {content.slice(lastIdx)}
          </span>
        );
      }
      return parts;
    };

    if (!mark) {
      return tokens.map((tk, i) => {
        const tokenCls = TOKEN_CLASS[tk.c] || "ll:text-primary";
        return highlightSearch(tk.t, `tk-${i}`, tokenCls);
      });
    }

    // Split tokens around marked diff range
    let pos = 0;
    const parts: React.ReactNode[] = [];
    tokens.forEach((tk, idx) => {
      const a = pos;
      const b = pos + tk.t.length;
      pos = b;
      const tokenCls = TOKEN_CLASS[tk.c] || "ll:text-primary";

      if (b <= mark[0] || a >= mark[1]) {
        parts.push(highlightSearch(tk.t, `tk-${idx}`, tokenCls));
      } else {
        const i0 = Math.max(a, mark[0]) - a;
        const i1 = Math.min(b, mark[1]) - a;
        const before = tk.t.slice(0, i0);
        const mid = tk.t.slice(i0, i1);
        const after = tk.t.slice(i1);

        parts.push(
          <React.Fragment key={idx}>
            {before && highlightSearch(before, `tk-${idx}-b`, tokenCls)}
            {mid && (
              <span className={`chg ll-chg ll:rounded-xs ll:bg-select-bg ll:text-select-fg ${tokenCls}`}>
                {mid}
              </span>
            )}
            {after && highlightSearch(after, `tk-${idx}-a`, tokenCls)}
          </React.Fragment>
        );
      }
    });

    return parts;
  };

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="textbox"
      aria-readonly="true"
      aria-multiline="true"
      aria-label="Code viewer"
      className={`ll-cscroll ll:group/cs ll:relative ll:h-full ll:w-full ll:overflow-auto ll:pt-2 ll:pb-3 ll:px-0 ll:font-mono ll:text-small ll:leading-5 ll:[tab-size:2] ll:cursor-text ll:text-primary ll:outline-none ${
        wrap ? "ll:whitespace-pre-wrap ll:break-words" : "ll:whitespace-pre"
      } ${className}`}
      onMouseLeave={() => onLineHover?.(null)}
    >
      {lines.map((line, idx) => {
        if (hiddenLines[idx]) return null;

        const isCurrent = highlightedLine === idx;
        const isSelected = highlightedRanges.some(([s, e]) => idx >= s && idx <= e);
        const canFold = fMap[idx] != null;
        const isFolded = canFold && !!folds[idx];

        return (
          <div
            key={idx}
            data-n={idx}
            data-ref={line.ref || undefined}
            onClick={() => onLineClick?.(idx, line.t, line.ref)}
            onMouseEnter={() => line.ref && onLineHover?.(line.ref)}
            className={`ll-cl cl ll:relative ll:flex ll:min-h-5 ll:min-w-max ${
              wrap ? "ll:min-w-0" : ""
            } ${
              isSelected
                ? "ll-sel sel ll:bg-[color-mix(in_srgb,var(--ll-text-primary)_10%,transparent)] ll:shadow-[inset_2px_0_0_var(--ll-text-primary)]"
                : isCurrent
                ? "ll-cur cur ll:bg-[color-mix(in_srgb,var(--ll-text-primary)_5%,transparent)]"
                : ""
            }`}
          >
            {/* Gutter with fold chevron (width 24px) */}
            <span className="ll-cg cg ll:w-6 ll:h-5 ll:shrink-0 ll:grid ll:place-items-center ll:items-center ll:justify-center ll:select-none">
              {canFold ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={isFolded ? `Unfold line ${idx + 1}` : `Fold line ${idx + 1}`}
                  aria-expanded={!isFolded}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFold?.(idx);
                  }}
                  className={`ll-cf cf ll:w-5 ll:h-5 ll:grid ll:place-items-center ll:rounded-sm ll:border-0 ll:bg-transparent ll:text-muted ll:hover:text-primary ll:hover:bg-surface-hover ll:cursor-pointer ll:px-1.5 ll:py-px ${isFolded ? "ll:opacity-100" : "ll:opacity-0 ll:group-hover/cs:opacity-100"}`}
                >
                  <Icon
                    icon={ChevronRight}
                    size={12}
                    className={!isFolded ? "ll:rotate-90" : ""}
                  />
                </button>
              ) : null}
            </span>

            {/* Line number (36px width, right-aligned, padding-right 16px) */}
            {showLineNumbers && (
              <span
                aria-hidden="true"
                className={`ll-cn cn ll:w-9 ll:shrink-0 ll:text-right ll:pr-4 ll:select-none ${
                  isCurrent || isSelected
                    ? "ll:text-primary"
                    : "ll:text-muted"
                }`}
              >
                {idx + 1}
              </span>
            )}

            {/* Code text */}
            <span className="ll-ct ct ll:flex-1 ll:pr-6 ll:font-mono ll:text-small ll:leading-5">
              {renderLineTokens(line.t, idx, language)}
            </span>

            {/* Fold ellipsis button */}
            {canFold && isFolded && (
              <button
                type="button"
                tabIndex={-1}
                aria-label="Unfold"
                title="Unfold"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFold?.(idx);
                }}
                className="ll-cfd cfd ll:self-center ll:h-4 ll:ml-1 ll:px-1.5 ll:border ll:border-border ll:rounded-sm ll:font-mono ll:text-micro ll:font-medium ll:leading-3.5 ll:tracking-normal ll:text-muted ll:hover:text-primary ll:hover:border-muted! ll:bg-transparent ll:cursor-pointer"
              >
                …
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default SyntaxHighlighter;
