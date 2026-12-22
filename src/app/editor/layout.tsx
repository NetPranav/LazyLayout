/**
 * ============================================================================
 * EDITOR STUDIO ROUTE LAYOUT
 * ============================================================================
 * UI Element: Main Studio Workspace Layout Wrapper
 * Screen / Scope: Editor Route (`/editor`)
 * Role: Provides route-level metadata and layout isolation for the full engine studio.
 * Styling Source: `@/editor/styles/dock.css`
 * ============================================================================
 */

import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Studio",
  description: "The LazyLayout studio: design on a canvas, animate on a timeline, export the code.",
  // the app is not a page to land on from a search (robots.txt keeps crawlers out too)
  robots: { index: false, follow: false },
};

export default function EditorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div style={{ width: "100vw", height: "100vh", overflow: "hidden" }}>{children}</div>;
}
