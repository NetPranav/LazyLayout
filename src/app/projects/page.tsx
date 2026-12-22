import type { Metadata } from "next";
import { ProjectHub } from "@/editor/panels/launcher/ProjectHub";

export const metadata: Metadata = {
  title: "Projects",
  robots: { index: false, follow: false },
};

export default function ProjectsPage() {
  return <ProjectHub />;
}
