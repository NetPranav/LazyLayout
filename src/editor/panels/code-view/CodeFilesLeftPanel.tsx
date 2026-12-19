"use client";

import { useMemo } from "react";
import { LeftPanelConnected } from "@/editor/panels/layers";
import { useCodeFilesStore } from "./codeFilesStore";
import { compiledFilesToTree, useCompiledFiles } from "./useCompiledFiles";

export function CodeFilesLeftPanel() {
  const { files } = useCompiledFiles();
  const tree = useMemo(() => compiledFilesToTree(files), [files]);
  const active = useCodeFilesStore((state) => state.activeFileId);
  const openFile = useCodeFilesStore((state) => state.openFile);
  return (
    <LeftPanelConnected
      mode="code"
      files={tree}
      selectedIds={active ? [active] : []}
      onSelect={(id) => {
        if (files.some((file) => file.id === id)) openFile(id);
      }}
    />
  );
}
