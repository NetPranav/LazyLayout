"use client";

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AlertCircle, Check, Copy, Sparkles, Play } from "lucide-react";
import type { InteractionGraph } from "@/core/document/graph";
import type { MotionDocument } from "@/core/document/schema";
import {
  parseNlsToInteractionGraph,
  serializeInteractionGraphToNls,
  validateInteractionGraphNls,
} from "@/core/nodescript/graphSchemaAdapter";
import { upsertGraph } from "@/core/nodescript/graphCommands";
import type { LanguageDiagnostic } from "@/core/nodescript/language-server-types";
import { Button } from "@/editor/components/Button";
import { Icon } from "@/editor/components/Icon";

export interface NodeScriptEditorProps {
  graph: InteractionGraph;
  doc: MotionDocument;
  onApplyGraph?: (next: InteractionGraph) => void;
}

export const NodeScriptEditor: React.FC<NodeScriptEditorProps> = ({
  graph,
  doc,
  onApplyGraph,
}) => {
  const canonicalSource = useMemo(() => serializeInteractionGraphToNls(graph), [graph]);
  const [draftSource, setDraftSource] = useState<string>(canonicalSource);
  const [isDirty, setIsDirty] = useState(false);
  const [copied, setCopied] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const lastGraphIdRef = useRef<string>(graph.id);
  const lastCanonicalRef = useRef<string>(canonicalSource);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const graphSwitched = lastGraphIdRef.current !== graph.id;
    const canonicalChanged = lastCanonicalRef.current !== canonicalSource;
    if (graphSwitched || (canonicalChanged && !isDirty)) {
      setDraftSource(canonicalSource);
      setIsDirty(false);
      setApplyError(null);
    }
    lastGraphIdRef.current = graph.id;
    lastCanonicalRef.current = canonicalSource;
  }, [graph.id, canonicalSource, isDirty]);

  const diagnostics: readonly LanguageDiagnostic[] = useMemo(
    () => validateInteractionGraphNls(draftSource, doc),
    [draftSource, doc],
  );

  const errorDiagnostics = useMemo(
    () => diagnostics.filter((d) => d.severity === "error"),
    [diagnostics],
  );
  const hasErrors = errorDiagnostics.length > 0;

  const parseDraft = useCallback(
    (source: string): InteractionGraph => {
      const hasOwnerHeader = /^#owner:/m.test(source);
      return parseNlsToInteractionGraph(source, {
        graphId: graph.id,
        ...(hasOwnerHeader ? {} : { ownerLayerId: graph.ownerLayerId }),
      });
    },
    [graph.id, graph.ownerLayerId],
  );

  const handleApply = useCallback(() => {
    if (hasErrors) return;
    try {
      const parsed = parseDraft(draftSource);
      setApplyError(null);
      if (onApplyGraph) {
        onApplyGraph(parsed);
      } else {
        upsertGraph(parsed, "Apply .nls to interaction graph");
      }
      const nextCanonical = serializeInteractionGraphToNls(parsed);
      setDraftSource(nextCanonical);
      setIsDirty(false);
      lastCanonicalRef.current = nextCanonical;
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    }
  }, [draftSource, hasErrors, onApplyGraph, parseDraft]);

  const handleFormat = useCallback(() => {
    if (hasErrors) return;
    try {
      const parsed = parseDraft(draftSource);
      const formatted = serializeInteractionGraphToNls(parsed);
      setDraftSource(formatted);
      setIsDirty(formatted !== canonicalSource);
      setApplyError(null);
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : String(err));
    }
  }, [canonicalSource, draftSource, hasErrors, parseDraft]);

  const handleCopy = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(draftSource).then(
        () => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        },
        () => undefined,
      );
    }
  }, [draftSource]);

  const handleJumpToDiagnostic = (diag: LanguageDiagnostic) => {
    const el = textareaRef.current;
    if (!el) return;
    const lines = draftSource.split("\n");
    const targetLine = Math.max(1, Math.min(diag.range.start.line, lines.length));
    let offset = 0;
    for (let i = 0; i < targetLine - 1; i++) {
      offset += lines[i].length + 1;
    }
    const colOffset = Math.max(0, Math.min(diag.range.start.column - 1, lines[targetLine - 1]?.length ?? 0));
    const pos = offset + colOffset;
    el.focus();
    el.setSelectionRange(pos, pos);
  };

  const lineCount = useMemo(() => Math.max(1, draftSource.split("\n").length), [draftSource]);

  return (
    <div className="ll:flex ll:flex-col ll:flex-1 ll:min-h-0 ll:min-w-0 ll:bg-surface-panel">
      {/* .nls Action Toolbar */}
      <div className="ll:shrink-0 ll:flex ll:items-center ll:justify-between ll:gap-2 ll:px-3 ll:py-1.5 ll:bg-surface-panel ll:border-b ll:border-border">
        <div className="ll:flex ll:items-center ll:gap-2">
          <span className="ll:font-mono ll:text-micro ll:font-semibold ll:text-primary">
            NodeScript (.nls v2.0)
          </span>
          {isDirty && (
            <span className="ll:px-1.5 ll:py-0.5 ll:rounded-xs ll:bg-label-3-tint ll:text-primary ll:font-sans ll:text-nano">
              Unsaved edits
            </span>
          )}
          {!hasErrors ? (
            <span
              data-testid="nls-status-valid"
              className="ll:inline-flex ll:items-center ll:gap-1 ll:px-1.5 ll:py-0.5 ll:rounded-xs ll:bg-label-2-tint ll:text-primary ll:font-sans ll:text-nano"
            >
              <Icon icon={Check} size={11} />
              Valid
            </span>
          ) : (
            <span
              data-testid="nls-status-errors"
              className="ll:inline-flex ll:items-center ll:gap-1 ll:px-1.5 ll:py-0.5 ll:rounded-xs ll:bg-label-5-tint ll:text-primary ll:font-sans ll:text-nano"
            >
              <Icon icon={AlertCircle} size={11} />
              {errorDiagnostics.length} error{errorDiagnostics.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <div className="ll:flex ll:items-center ll:gap-1.5">
          <Button
            size="sm"
            variant="default"
            onClick={handleFormat}
            disabled={hasErrors}
            leftIcon={<Icon icon={Sparkles} size={13} />}
            data-testid="nls-format-btn"
          >
            Format
          </Button>
          <Button
            size="sm"
            variant="default"
            onClick={handleCopy}
            leftIcon={<Icon icon={copied ? Check : Copy} size={13} />}
            data-testid="nls-copy-btn"
          >
            {copied ? "Copied" : "Copy .nls"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={handleApply}
            disabled={hasErrors}
            leftIcon={<Icon icon={Play} size={13} />}
            title="Apply .nls to graph (Ctrl/Cmd+Enter)"
            data-testid="nls-apply-btn"
          >
            Apply (.nls -&gt; Graph)
          </Button>
        </div>
      </div>

      {/* Code Editor Body */}
      <div className="ll:flex ll:flex-1 ll:min-h-0 ll:overflow-hidden ll:bg-surface-canvas">
        <div
          aria-hidden="true"
          className="ll:w-10 ll:shrink-0 ll:py-3 ll:pr-2 ll:text-right ll:font-mono ll:text-small ll:text-muted ll:bg-surface-bar ll:border-r ll:border-border ll:select-none ll:overflow-hidden"
        >
          {Array.from({ length: lineCount }).map((_, idx) => (
            <div key={idx} className="ll:leading-relaxed">
              {idx + 1}
            </div>
          ))}
        </div>

        <textarea
          ref={textareaRef}
          aria-label="NodeScript source editor"
          data-testid="nls-source-textarea"
          spellCheck={false}
          value={draftSource}
          onChange={(e) => {
            const val = e.target.value;
            setDraftSource(val);
            setIsDirty(val !== canonicalSource);
            setApplyError(null);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              handleApply();
            }
          }}
          className="ll:flex-1 ll:w-full ll:h-full ll:resize-none ll:p-3 ll:bg-surface-canvas ll:text-primary ll:font-mono ll:text-small ll:leading-relaxed ll:border-0 ll:outline-none ll:focus-visible:outline-2 ll:focus-visible:outline-primary ll:focus-visible:outline-offset-inset"
        />
      </div>

      {/* Diagnostics Strip */}
      {(diagnostics.length > 0 || applyError) && (
        <div
          role="region"
          aria-label="NodeScript diagnostics"
          data-testid="nls-diagnostics-panel"
          className="ll:shrink-0 ll:max-h-36 ll:overflow-y-auto ll:border-t ll:border-border ll:bg-surface-panel ll:p-2 ll:flex ll:flex-col ll:gap-1"
        >
          {applyError && (
            <div className="ll:flex ll:items-center ll:gap-2 ll:px-2 ll:py-1 ll:rounded-sm ll:bg-label-5-tint ll:text-primary ll:font-mono ll:text-micro">
              <Icon icon={AlertCircle} size={13} className="ll:shrink-0" />
              <span>{applyError}</span>
            </div>
          )}
          {diagnostics.map((d, idx) => (
            <button
              key={`${d.code}-${idx}`}
              type="button"
              onClick={() => handleJumpToDiagnostic(d)}
              className="ll:flex ll:items-start ll:gap-2 ll:w-full ll:text-left ll:px-2 ll:py-1 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border ll:hover:bg-surface-hover ll:cursor-pointer ll:focus-visible:outline-2 ll:focus-visible:outline-primary"
            >
              <Icon icon={AlertCircle} size={13} className="ll:shrink-0 ll:text-label-5 ll:mt-0.5" />
              <div className="ll:flex ll:flex-col ll:min-w-0">
                <div className="ll:flex ll:items-center ll:gap-2 ll:font-mono ll:text-micro ll:text-primary">
                  <span>
                    {d.range.start.line}:{d.range.start.column}
                  </span>
                  <span className="ll:text-muted">[{d.code}]</span>
                  <span className="ll:font-sans">{d.message}</span>
                </div>
                {d.suggestion && (
                  <span className="ll:font-sans ll:text-nano ll:text-muted">{d.suggestion}</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
