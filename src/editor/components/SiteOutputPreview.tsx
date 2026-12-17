"use client";

import { useEffect, useRef, useState } from "react";
import { previewCurrentSite } from "@/core/export/site/browserPreview";
import { Button } from "./Button";

type PreviewResult = Awaited<ReturnType<typeof previewCurrentSite>>;

interface SiteOutputPreviewProps {
  route: string;
  onClose: () => void;
}

const WIDTHS = [
  { label: "Desktop", width: 1440 },
  { label: "Tablet", width: 768 },
  { label: "Phone", width: 375 },
] as const;

export function SiteOutputPreview({ route, onClose }: SiteOutputPreviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [error, setError] = useState("");
  const [width, setWidth] = useState(1440);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    let current = true;
    void previewCurrentSite(route).then((data) => {
      if (current) setResult(data);
    }).catch((cause) => {
      if (current) setError(cause instanceof Error ? cause.message : "Export preview could not be built.");
    });
    return () => { current = false; };
  }, [route]);

  return (
    <dialog ref={dialog} aria-label="Export preview" onCancel={onClose} className="ll:fixed ll:inset-0 ll:m-auto ll:h-9/10 ll:w-9/10 ll:max-w-none ll:overflow-hidden ll:rounded-md ll:border ll:border-border ll:bg-surface-raised ll:p-0 ll:text-primary ll:shadow-soft ll:backdrop:bg-overlay">
      <div className="ll:flex ll:h-full ll:flex-col">
        <header className="ll:flex ll:flex-wrap ll:items-center ll:justify-between ll:gap-2 ll:border-b ll:border-border ll:p-3">
          <div>
            <h2 className="ll:text-title ll:font-semibold">Export preview</h2>
            <p className="ll:text-small ll:text-secondary">HTML output {result?.route ?? route}. External resources and navigation are available in the downloaded site.</p>
          </div>
          <div className="ll:flex ll:flex-wrap ll:gap-2">
            {WIDTHS.map((device) => (
              <Button key={device.label} aria-pressed={width === device.width} onClick={() => setWidth(device.width)}>{device.label}</Button>
            ))}
            <Button onClick={onClose}>Close</Button>
          </div>
        </header>
        {error && <p role="alert" className="ll:p-3 ll:text-body">{error}</p>}
        {!error && !result && <p role="status" className="ll:p-3 ll:text-body">Building preview…</p>}
        {result && (
          <>
            {result.warnings.length > 0 && (
              <details className="ll:border-b ll:border-border ll:p-3 ll:text-body">
                <summary>{result.warnings.length} export warnings</summary>
                <ul className="ll:max-h-32 ll:overflow-auto ll:pl-4 ll:text-secondary">
                  {result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
                </ul>
              </details>
            )}
            <div className="ll:min-h-0 ll:flex-1 ll:overflow-auto ll:bg-surface-canvas">
              <iframe title="Generated HTML" sandbox="allow-scripts" srcDoc={result.html} width={width} className="ll:mx-auto ll:block ll:h-full ll:shrink-0 ll:border-0 ll:bg-surface-raised" />
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
