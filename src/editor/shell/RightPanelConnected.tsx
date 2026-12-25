"use client";

import React, { useState } from "react";
import { Tabs } from "@/editor/components/Tabs";
import { Select } from "@/editor/components/Select";
import {
  RightPanelFrame,
  RightPanelSection,
  useAiChat,
  type AiChatMessage,
  type AiProviderId,
  type AiProviderStatusMap,
} from "@/editor/shell/right-panel";
import type { RightPanelMode } from "@/editor/shell/right-panel";
import {
  getInspectorDesignSections,
  getInspectorInteractionSections,
  InspectorExtras,
  useSelectionInspector,
} from "@/editor/panels/details";
import { MotionInspector } from "@/editor/panels/inspectors";
import { CodeInspector } from "@/editor/panels/code-view/CodeInspector";
import { useInspectorDimension } from "@/editor/panels/details/inspectorDimension";
import { getSurfaceSections } from "@/editor/panels/details/sections/SurfaceSections";
import { useViewportStore } from "@/core/render/scene3d/viewportStore";
import { useDocument } from "@/core/store/useDocumentStore";
import { AnimateCard, openFineTune } from "@/editor/panels/animate/AnimateCard";
import { AddSection } from "@/editor/panels/details/AddSection";
import { splitByUse, useSectionUse } from "@/editor/panels/details/sectionUse";
import { useMotionModel } from "@/editor/motion-model/store";
import { LazyProperties3d as Properties3d } from "./lazyPanels";

const MOTION_TABS = [
  { id: "animate", label: "Animate" },
  { id: "fine-tune", label: "Fine-tune" },
] as const;

export interface RightPanelConnectedProps {
  mode: RightPanelMode;
  /** Show the AI chat view instead of the inspector. */
  aiOpen?: boolean;
  onAiOpen?: () => void;
  onAiClose?: () => void;
  aiMessages?: AiChatMessage[];
  onAiSendMessage?: (content: string) => void;
  aiProvider?: AiProviderId;
  onAiProviderChange?: (provider: AiProviderId) => void;
  onAiModelChange?: (provider: AiProviderId, model: string) => void;
  aiProviderStatus?: AiProviderStatusMap;
  aiUserKeys?: Partial<Record<Exclude<AiProviderId, "offline">, string>>;
  aiUseUserKey?: Partial<Record<Exclude<AiProviderId, "offline">, boolean>>;
  onAiToggleUseUserKey?: (provider: Exclude<AiProviderId, "offline">, useOwn: boolean) => void;
  aiLastKeySource?: "byok" | "server" | "offline";
  aiCustomModels?: Partial<Record<AiProviderId, string>>;
  onAiSaveCredentials?: (
    provider: Exclude<AiProviderId, "offline">,
    apiKey: string,
    customModel?: string,
  ) => void;
  aiLoading?: boolean;
  onAiStop?: () => void;
}

/** Right panel frame: the real inspector fields in Design, the motion inspector (composition, layer or keyframe by selection) in Motion, the file inspector in Code. */
export const RightPanelConnected: React.FC<RightPanelConnectedProps> = ({
  mode,
  aiOpen = false,
  onAiOpen,
  onAiClose,
  aiMessages: controlledAiMessages,
  onAiSendMessage: controlledOnAiSendMessage,
  aiProvider: controlledAiProvider,
  onAiProviderChange: controlledOnAiProviderChange,
  onAiModelChange: controlledOnAiModelChange,
  aiProviderStatus: controlledAiProviderStatus,
  aiUserKeys: controlledAiUserKeys,
  aiUseUserKey: controlledAiUseUserKey,
  onAiToggleUseUserKey: controlledOnAiToggleUseUserKey,
  aiLastKeySource: controlledAiLastKeySource,
  aiCustomModels: controlledAiCustomModels,
  onAiSaveCredentials: controlledOnAiSaveCredentials,
  aiLoading: controlledAiLoading,
  onAiStop: controlledOnAiStop,
}) => {
  const internalAiChat = useAiChat({ mode });
  const aiSharedProps = {
    aiOpen,
    onAiOpen,
    onAiClose,
    aiMessages: controlledAiMessages ?? internalAiChat.messages,
    onAiSendMessage:
      controlledOnAiSendMessage ?? ((content: string) => void internalAiChat.sendMessage(content)),
    aiProvider: controlledAiProvider ?? internalAiChat.provider,
    onAiProviderChange: controlledOnAiProviderChange ?? internalAiChat.setProvider,
    onAiModelChange: controlledOnAiModelChange ?? internalAiChat.setModel,
    aiProviderStatus: controlledAiProviderStatus ?? internalAiChat.providerStatus,
    aiUserKeys: controlledAiUserKeys ?? internalAiChat.userKeys,
    aiUseUserKey: controlledAiUseUserKey ?? internalAiChat.useUserKey,
    onAiToggleUseUserKey: controlledOnAiToggleUseUserKey ?? internalAiChat.setUseUserKey,
    aiLastKeySource: controlledAiLastKeySource ?? internalAiChat.lastMeta?.keySource,
    aiCustomModels: controlledAiCustomModels ?? internalAiChat.customModels,
    onAiSaveCredentials: controlledOnAiSaveCredentials ?? internalAiChat.saveCredentials,
    aiLoading: controlledAiLoading ?? internalAiChat.isLoading,
    onAiStop: controlledOnAiStop ?? internalAiChat.stop,
  };

  const inspector = useSelectionInspector();
  const [motionTab, setMotionTab] = useState<"animate" | "fine-tune">("animate");
  // picking a keyframe or a clip on the timeline is asking for its settings
  const picked = useMotionModel((s) => Object.keys(s.selectedKeys).sort().join());
  const [seenKeys, setSeenKeys] = useState(picked);
  if (picked !== seenKeys) {
    setSeenKeys(picked);
    if (picked) setMotionTab("fine-tune");
  }
  const use = useSectionUse();
  const fineTune = () => { setMotionTab("fine-tune"); openFineTune(); };
  const animateCard = <AnimateCard key={inspector.selectedIds.join()} onFineTune={fineTune} />;
  const dimension = useInspectorDimension((s) => s.dimension);
  const active3dId = useViewportStore((s) => s.selection.active);
  const set3dSelection = useViewportStore((s) => s.setSelection);
  const editingSceneId = useViewportStore((s) => s.editingSceneId);
  const doc = useDocument((d) => d);
  const effective3dId =
    active3dId ??
    (editingSceneId
      ? doc.scenes?.[editingSceneId]?.objects?.[0] ?? Object.keys(doc.objects ?? {})[0] ?? null
      : null);
  const selected3dObj = effective3dId ? doc.objects?.[effective3dId] : undefined;

  // 3D selection (or active 3D scene editing mode) in viewport store mounts Properties3d editor
  const has3dSelection = Boolean(effective3dId && (dimension === "3d" || Boolean(editingSceneId) || !inspector.hasSelection));
  const surfaceSections = () => getSurfaceSections({
    selectedId: inspector.selectedId,
    selectedIds: inspector.selectedIds,
    layer: inspector.primaryLayer,
    isMulti: inspector.isMulti,
    getValue: inspector.getValue,
    onUpdateProp: inspector.onUpdateProp,
    onUpdateProps: inspector.onUpdateProps,
  });

  if (mode === "motion") {
    const selectedSceneRef = inspector.primaryLayer?.archetype === "scene3d" ? inspector.primaryLayer.properties.scene : undefined;
    const sceneId = typeof selectedSceneRef === "string" ? selectedSceneRef : !inspector.hasSelection ? editingSceneId : null;
    const scene = sceneId ? doc.scenes?.[sceneId] : undefined;
    const objectId = active3dId && scene?.objects.includes(active3dId) ? active3dId : scene?.objects[0];
    const surfacePress = surfaceSections().find(({ id }) => id === "surface-press");
    const interactionSections = getInspectorInteractionSections(inspector);
    if (surfacePress) interactionSections.push({ ...surfacePress, title: "Press a 3D surface" });

    const interactions = splitByUse(interactionSections, inspector.selectedIds, use);

    return (
      <RightPanelFrame
        mode={mode}
        workspaceTabs={<Tabs tabs={MOTION_TABS} activeTab={motionTab} onChange={setMotionTab} variant="boxed" size="sm" className="ll:shrink-0 ll:mx-2 ll:my-1" />}
        {...aiSharedProps}
      >
        <div role="tabpanel" aria-label={motionTab === "fine-tune" ? "Fine-tune" : "Animate"}>
          {motionTab === "fine-tune" ? (
            <>
              <MotionInspector />
              <InspectorExtras kind="animation" />
            </>
          ) : (
            <>
              <RightPanelSection id="animate" title="Animate">{animateCard}</RightPanelSection>
              {scene && objectId && (
                <RightPanelSection id="motion-3d" title="3D objects">
                  {scene.objects.length > 1 && (
                    <Select
                      aria-label="3D object"
                      size="sm"
                      value={objectId}
                      options={scene.objects.map((id) => ({ value: id, label: doc.objects?.[id]?.name ?? id }))}
                      onChange={(id) => set3dSelection({ active: id, selected: [id] })}
                    />
                  )}
                  <Properties3d activeId={objectId} />
                </RightPanelSection>
              )}
              {interactions.shown.map(({ id, title, onAdd, moreContent, headerAction, children }) => (
                <RightPanelSection key={id} id={id} title={title} onAdd={onAdd} moreContent={moreContent} headerAction={headerAction}>
                  {children}
                </RightPanelSection>
              ))}
              {inspector.hasSelection && <AddSection layerId={inspector.selectedId} waiting={interactions.waiting} />}
            </>
          )}
        </div>
      </RightPanelFrame>
    );
  }
  if (mode === "code") {
    return (
      <RightPanelFrame mode={mode} {...aiSharedProps}>
        <CodeInspector />
        <InspectorExtras kind="data-logic" />
      </RightPanelFrame>
    );
  }

  // ONE additive branch: When 3D object is selected, render Blender-style Properties3d
  if (has3dSelection && mode === "design") {
    return (
      <RightPanelFrame
        mode={mode}
        selectionName={selected3dObj?.name ?? "3D Object"}
        dimension={dimension}
        {...aiSharedProps}
      >
        <Properties3d activeId={effective3dId} />
      </RightPanelFrame>
    );
  }

  // the 2D / 3D switch: the same selection, its Figma-style or its Blender-style settings
  if (dimension === "3d" && inspector.hasSelection) {
    return <RightPanelFrame mode={mode} designSections={surfaceSections().filter(({ id }) => id !== "surface-press")} {...aiSharedProps} />;
  }
  const { shown, waiting } = splitByUse(getInspectorDesignSections(inspector), inspector.selectedIds, use);
  const designSections = inspector.hasSelection ? [{ id: "animate", title: "Animate", children: animateCard }, ...shown] : shown;
  return (
    <RightPanelFrame
      mode={mode}
      designSections={designSections}
      designFooter={inspector.hasSelection ? <AddSection layerId={inspector.selectedId} waiting={waiting} /> : undefined}
      {...aiSharedProps}
    />
  );
};
