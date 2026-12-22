import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { labsEnabled } from "@/app/editor/labsEnabled";
import { DesignSystemPage } from "@/editor/design-system/DesignSystemPage";

export const metadata: Metadata = {
  title: "Design System",
  description: "LazyLayout Design System Foundations & Components",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!labsEnabled) {
    notFound();
  }

  return <DesignSystemPage />;
}
