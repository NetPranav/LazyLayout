"use client";
import React, { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Icon } from "@/editor/components/Icon";
import { behaviourProblem, CODE_PATH } from "@/core/export/runtime/behaviour";
import { trySanitizeSvg } from "@/core/assets/svgSanitize";
import type { InspectorSectionProps } from "../types";

interface CodeBoxProps extends InspectorSectionProps {
  path: string;
  label: string;
  hint: string;
  placeholder: string;
  /** Why the text can't be used, or null. The text is only read, never run. */
  problem: (text: string) => string | null;
}

/** A box of code kept on a layer as one property: applied when it loses focus or on Ctrl/Cmd+Enter, and never while it can't be read. */
const CodeBox: React.FC<CodeBoxProps> = ({ layer, selectedId, isMulti, onUpdateProp, path, label, hint, placeholder, problem, className = "" }) => {
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!layer || isMulti || !selectedId) return null;
  const stored = layer.properties[path];
  const editing = draft !== null && draft.id === selectedId;
  const text = editing ? draft.text : typeof stored === "string" ? stored : "";

  const apply = () => {
    if (!editing) return;
    const wrong = draft.text.trim() === "" ? null : problem(draft.text);
    setError(wrong);
    if (wrong) return;
    onUpdateProp?.(path, draft.text.trim() === "" ? null : draft.text);
    setDraft(null);
  };

  return (
    <div className={`ll-dbody ll:flex ll:flex-col ll:gap-1.5 ll:-mx-1 ${className}`}>
      <textarea
        aria-label={label}
        title={hint}
        spellCheck={false}
        rows={Math.min(16, Math.max(5, text.split("\n").length + 1))}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setDraft({ id: selectedId, text: e.target.value });
          setError(null);
        }}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            apply();
          }
        }}
        className={`ll-dfield ll:w-full ll:resize-y ll:bg-surface-bar ll:rounded-sm ll:border ll:px-2 ll:py-1.5 ll:font-mono ll:text-micro ll:leading-snug ll:text-primary ll:outline-none ll:placeholder:text-muted ${
          error && editing ? "ll:border-border-active" : "ll:border-transparent ll:focus:border-primary"
        }`}
      />
      {error && editing ? (
        <p role="alert" className="ll:m-0 ll:flex ll:items-start ll:gap-1.5 ll:text-micro ll:text-primary">
          <Icon icon={TriangleAlert} size={12} className="ll:mt-px ll:shrink-0" />
          <span>{error}</span>
        </p>
      ) : (
        <p className="ll:m-0 ll:text-micro ll:text-muted">{hint}</p>
      )}
    </div>
  );
};

/** Behaviour code: a script for the layer, run in the export preview and the exported page only. */
export const BehaviourCodeSection: React.FC<InspectorSectionProps> = (props) => (
  <CodeBox
    {...props}
    path={CODE_PATH}
    label="Behaviour code"
    hint="Runs in the export preview and the exported page, not on the canvas."
    placeholder={'ll.frame((dt, time) => {\n  layer.style.rotate = time * 20 + "deg";\n}, { on: layer });'}
    problem={(text) => {
      const p = behaviourProblem(text);
      return p && `Line ${p.line}: ${p.message}`;
    }}
  />
);

/** SVG code: the drawing of an SVG group, written as markup. */
export const SvgCodeSection: React.FC<InspectorSectionProps> = (props) => (
  <CodeBox
    {...props}
    path="svg.code"
    label="SVG code"
    hint="Scripts and links to other sites are left out."
    placeholder={'<svg viewBox="0 0 100 100">\n  <path d="M10 50H90" stroke="currentColor"/>\n</svg>'}
    problem={(text) => (trySanitizeSvg(text) ? null : "This has no <svg> element to draw.")}
  />
);
