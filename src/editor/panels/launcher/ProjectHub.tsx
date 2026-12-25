"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAssetStore } from "@/core/assets/AssetStore";
import { restoreAssets } from "@/core/assets/embed";
import { MAX_LAZY_FILE_CHARS, parseLazyFile } from "@/core/storage/lazyFile";
import { createDefaultBlankSnapshot, generateProjectId, ProjectDatabase, type ProjectRegistrySummary } from "@/core/storage/ProjectDatabase";
import { importHtmlForMotion, MAX_HTML_IMPORT_CHARS } from "@/core/import/htmlMotion";
import { PIECES, createStudioStarter, type StudioRecipe } from "@/core/templates/motionStarter";
import { Button } from "@/editor/components/Button";

function editorPath(projectId: string): string {
  return `/editor?projectId=${encodeURIComponent(projectId)}`;
}

export function ProjectHub() {
  const router = useRouter();
  const filePicker = useRef<HTMLInputElement>(null);
  const [projects, setProjects] = useState<ProjectRegistrySummary[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [html, setHtml] = useState("");

  useEffect(() => {
    let current = true;
    void ProjectDatabase.listProjects().then((result) => {
      if (current) setProjects(result);
    }).catch(() => {
      if (current) setError("Recent projects could not be read.");
    });
    return () => { current = false; };
  }, []);

  async function start(file?: File, source?: string, recipe: StudioRecipe = "blank") {
    setBusy(true);
    setError("");
    try {
      const id = generateProjectId();
      if (file) {
        if (file.size > MAX_LAZY_FILE_CHARS) throw new Error("This project file is too large to open.");
        const parsed = parseLazyFile(await file.text());
        await restoreAssets(parsed.assets.embedded, getAssetStore());
        await ProjectDatabase.registerProject({
          id,
          name: parsed.project.name,
          settings: parsed.project.settings,
          snapshot: { ...parsed.snapshot, projectId: id },
        });
      } else if (source !== undefined) {
        const imported = await importHtmlForMotion(source);
        const snapshot = createDefaultBlankSnapshot(id, "Imported HTML");
        snapshot.document = imported.document;
        await ProjectDatabase.registerProject({
          id, name: snapshot.projectName, snapshot, settings: { htmlMotionTargets: imported.targets },
        });
      } else {
        const snapshot = createStudioStarter(id, recipe);
        await ProjectDatabase.registerProject({ id, name: snapshot.projectName, snapshot });
      }
      router.push(editorPath(id));
    } catch (cause) {
      setBusy(false);
      setError(cause instanceof Error ? cause.message : "The project could not be opened.");
    }
  }

  return (
    <main className="ll:mx-auto ll:grid ll:max-w-3xl ll:gap-8 ll:px-6 ll:py-12 ll:font-sans ll:text-primary">
      <header className="ll:grid ll:gap-3">
        <Link href="/" className="ll:w-fit ll:text-body ll:text-secondary ll:hover:text-primary">Lazy Layout</Link>
        <h1 className="ll:text-display ll:font-semibold">Projects</h1>
        <div className="ll:flex ll:flex-wrap ll:items-center ll:gap-3">
          <Button disabled={busy} onClick={() => void start()}>Blank project</Button>
          <Button disabled={busy} onClick={() => filePicker.current?.click()}>Open project file</Button>
          <Link href="/editor" className="ll:px-2 ll:text-body ll:text-secondary ll:underline ll:underline-offset-4 ll:hover:text-primary">Look around the sample page</Link>
          <input
            ref={filePicker}
            type="file"
            accept=".lazy.json,.json,application/json"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void start(file);
            }}
          />
        </div>
        {error && <p role="alert" className="ll:text-body ll:text-primary">{error}</p>}
      </header>
      <section aria-labelledby="pieces" className="ll:grid ll:gap-3">
        <h2 id="pieces" className="ll:text-title ll:font-semibold">Start from a finished piece</h2>
        <p className="ll:text-body ll:text-secondary">It already moves. Open it, select a part, and change its look in Animate.</p>
        <div className="ll:grid ll:grid-cols-2 ll:gap-3">
          {PIECES.map((piece) => (
            <button key={piece.id} type="button" disabled={busy} aria-label={piece.name} onClick={() => void start(undefined, undefined, piece.id)}
              className="ll:grid ll:gap-1 ll:rounded-md ll:border ll:border-border ll:bg-surface-panel ll:p-4 ll:text-left ll:cursor-pointer ll:hover:bg-surface-hover ll:focus-visible:outline-2 ll:focus-visible:outline-primary">
              <span className="ll:text-body ll:font-semibold ll:text-primary">{piece.name}</span>
              <span className="ll:text-body ll:text-secondary">{piece.line}</span>
            </button>
          ))}
        </div>
      </section>
      <section aria-labelledby="import-html" className="ll:grid ll:gap-3">
        <h2 id="import-html" className="ll:text-title ll:font-semibold">Bring your HTML</h2>
        <label htmlFor="project-html" className="ll:text-body ll:text-secondary">Paste static HTML with inline CSS. Give static elements unique IDs to edit their motion. The editor imports an editable snapshot. Existing animations, transforms and filters stay in your source.</label>
        <textarea
          id="project-html"
          rows={6}
          maxLength={MAX_HTML_IMPORT_CHARS}
          value={html}
          onChange={(event) => setHtml(event.currentTarget.value)}
          className="ll:w-full ll:rounded-md ll:border ll:border-border ll:bg-surface-panel ll:p-3 ll:font-mono ll:text-body ll:text-primary"
        />
        <div>
          <Button disabled={busy || !html.trim()} onClick={() => void start(undefined, html)}>Open in Motion Studio</Button>
        </div>
      </section>
      <section aria-labelledby="recent-projects" className="ll:grid ll:gap-3">
        <h2 id="recent-projects" className="ll:text-title ll:font-semibold">Recent projects</h2>
        <p className="ll:text-body ll:text-secondary">Projects are saved in this browser. Export a project file to open one on another device.</p>
        {projects?.length ? (
          <ul className="ll:grid ll:divide-y ll:divide-border ll:border-y ll:border-border">
            {projects.map((project) => (
              <li key={project.id}>
                <Link href={editorPath(project.id)} className="ll:block ll:px-3 ll:py-3 ll:text-body ll:hover:bg-surface-hover">
                  {project.name || "Untitled project"}
                </Link>
              </li>
            ))}
          </ul>
        ) : projects ? <p className="ll:text-body ll:text-secondary">No projects yet.</p> : !error && <p role="status" className="ll:text-body ll:text-secondary">Loading projects…</p>}
      </section>
    </main>
  );
}

export default ProjectHub;
