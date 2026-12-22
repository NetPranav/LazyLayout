import { notFound } from "next/navigation";
import { labsEnabled } from "@/app/editor/labsEnabled";

/**
 * The old editor is kept for the browser tests and for development only (removed for good in R2.5). On the public site
 * it answers 404, like the lab pages: visitors use the new editor at /editor.
 */
export default function LegacyEditorLayout({ children }: { children: React.ReactNode }) {
  if (!labsEnabled) notFound();
  return children;
}
