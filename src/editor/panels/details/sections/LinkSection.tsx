"use client";

import React, { useMemo, useState } from "react";
import { useStore } from "zustand";
import { ArrowRight, ExternalLink } from "lucide-react";
import { tryRunCommand } from "@/core/commands";
import { anchorOf, resolveLink, sectionsOf, type LinkKind } from "@/core/pages/pages";
import { sitePagesOf, withProjectPages } from "@/core/pages/sitePages";
import { documentStore } from "@/core/store/documentState";
import { useProjectStore } from "@/core/store/useProjectStore";
import { Button } from "@/editor/components/Button";
import { Icon } from "@/editor/components/Icon";
import { Select } from "@/editor/components/Select";
import { selectPage } from "@/editor/shell/pages-manager/pagesModel";
import { OptionRow } from "../options/OptionRow";
import type { InspectorSectionProps } from "../types";
import { PageTransitionSection } from "./PageTransitionSection";

/**
 * Where a click on the layer goes, in Preview and in the exported site: a page of the project, a section of one, or a web
 * address. For a page it also shows how that page is entered, so the link and its transition are set in one place.
 */
export const LinkSection: React.FC<InspectorSectionProps> = ({ selectedId, isMulti, className = "" }) => {
  const doc = useStore(documentStore, (s) => s.document);
  const projectPages = useProjectStore((s) => s.pages);
  const [choosing, setChoosing] = useState<{ id: string; kind: LinkKind } | null>(null);
  const [message, setMessage] = useState("");
  const site = useMemo(() => withProjectPages(doc, projectPages), [doc, projectPages]);
  const pages = useMemo(() => sitePagesOf(doc, projectPages), [doc, projectPages]);
  const sections = useMemo(() => pages.flatMap((page) => sectionsOf(site.layers, page.id).map((s) => ({ id: s.id, label: `${page.name}: ${s.name}`, anchor: anchorOf(s) }))), [pages, site]);

  const layer = selectedId && !isMulti ? doc.layers[selectedId] : undefined;
  if (!layer || !selectedId) return null;
  const link = layer.link;
  const kind = choosing?.id === selectedId ? choosing.kind : (link?.kind ?? "none");
  const dest = link ? resolveLink(site, link) : null;
  const shown = link?.kind === kind ? link : undefined;

  const set = (next: LinkKind | null, target?: string) => {
    const out = tryRunCommand("link.set", { kind: next, target, ids: [selectedId] });
    const changed = out.ok && (out.result as { changed?: number } | undefined)?.changed;
    setMessage(changed ? "" : next === "url" ? "That is not a web address. It starts with https://, mailto: or tel:." : layer.locked ? "This layer is locked." : "That link could not be set.");
    if (changed) setChoosing(null);
  };

  return (
    <div className={`ll-dbody ll:flex ll:flex-col ll:gap-1.5 ll:-mx-1 ${className}`} data-section="link">
      <OptionRow label="On click">
        <Select
          aria-label="What a click does"
          size="sm"
          width="100%"
          value={kind}
          options={[
            { value: "none", label: "Nothing" },
            { value: "page", label: "Go to a page" },
            { value: "anchor", label: "Go to a section" },
            { value: "url", label: "Open a web address" },
          ]}
          onChange={(v) => {
            setMessage("");
            if (v === "none") {
              setChoosing(null);
              if (link) set(null);
            } else setChoosing({ id: selectedId, kind: v as LinkKind });
          }}
        />
      </OptionRow>
      {kind === "page" && pages.length > 0 && (
        <OptionRow label="Page">
          <Select aria-label="Page to go to" size="sm" width="100%" value={shown?.target ?? ""} placeholder="Choose a page" options={pages.map((p) => ({ value: p.id, label: `${p.name} (${p.route})` }))} onChange={(id) => set("page", id)} />
        </OptionRow>
      )}
      {kind === "page" && pages.length === 0 && <p className="ll:m-0 ll:text-micro ll:text-muted">This project has one page. Add another in the Pages panel to link to it.</p>}
      {kind === "anchor" && sections.length > 0 && (
        <OptionRow label="Section">
          <Select aria-label="Section to go to" size="sm" width="100%" value={shown?.target ?? ""} placeholder="Choose a section" options={sections.map((s) => ({ value: s.id, label: s.label }))} onChange={(id) => set("anchor", id)} />
        </OptionRow>
      )}
      {kind === "anchor" && sections.length === 0 && <p className="ll:m-0 ll:text-micro ll:text-muted">No page has a section yet.</p>}
      {kind === "url" && (
        <OptionRow label="Address">
          <input
            type="url"
            aria-label="Web address"
            key={`${selectedId}-${shown?.target ?? ""}`}
            defaultValue={shown?.target ?? ""}
            placeholder="https://example.com"
            className="ll:w-full ll:rounded ll:border ll:border-default ll:bg-transparent ll:px-1.5 ll:py-1 ll:text-micro"
            onBlur={(e) => e.target.value.trim() !== (shown?.target ?? "") && e.target.value.trim() !== "" && set("url", e.target.value.trim())}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </OptionRow>
      )}
      {link && !dest && <p role="alert" className="ll:m-0 ll:text-micro ll:text-primary">This link leads to something that is no longer in the project.</p>}
      {message && <p role="alert" className="ll:m-0 ll:text-micro ll:text-primary">{message}</p>}
      {shown?.kind === "page" && dest?.kind === "page" && (
        <>
          <div className="ll:mx-1">
            <PageTransitionSection selectedId={dest.pageId} isMulti={false} />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const page = Object.values(projectPages).find((p) => p.rootElementId === dest.pageId);
              if (page) selectPage(page.id);
            }}
          >
            <Icon icon={ArrowRight} size={12} /> Open this page
          </Button>
        </>
      )}
      {shown?.kind === "url" && dest?.kind === "url" && (
        <Button size="sm" variant="secondary" onClick={() => window.open(dest.url, "_blank", "noopener,noreferrer")}>
          <Icon icon={ExternalLink} size={12} /> Open the address
        </Button>
      )}
    </div>
  );
};
