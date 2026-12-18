"use client";

import React from "react";
import { instanceRootOf } from "@/core/components/instances";
import { useSelectionInspector } from "./hooks/useSelectionInspector";
import { PositionSection } from "./sections/PositionSection";
import { LayoutSection } from "./sections/LayoutSection";
import { AppearanceSection } from "./sections/AppearanceSection";
import { TypographySection } from "./sections/TypographySection";
import { ImageSection } from "./sections/ImageSection";
import { InputSection, InputMore } from "./sections/InputSection";
import { ToggleSection } from "./sections/ToggleSection";
import { DividerSection } from "./sections/DividerSection";
import { BackgroundSection } from "./sections/BackgroundSection";
import { IconSection } from "./sections/IconSection";
import { ShapeSection } from "./sections/ShapeSection";
import { VectorSection, VectorHeaderAction, VectorOptions } from "./sections/VectorSection";
import { BooleanGroupSection } from "./sections/BooleanGroupSection";
import { ModifiersSection, ModifiersOptions } from "./sections/ModifiersSection";
import { isBooleanGroup, MODIFIABLE } from "@/core/editing/layerOutline";
import { CounterSection } from "./sections/CounterSection";
import { Object3DSection } from "./sections/Object3DSection";
import { FillSection } from "./sections/FillSection";
import { StrokeSection } from "./sections/StrokeSection";
import { EffectsSection } from "./sections/EffectsSection";
import { AnimationSection } from "./sections/AnimationSection";
import { DataSection } from "./sections/DataSection";
import { LogicSection } from "./sections/LogicSection";
import { AccessibilitySection } from "./sections/AccessibilitySection";
import { StyleCodeSection } from "./sections/StyleCodeSection";
import { DrivenBySection } from "./sections/DrivenBySection";
import { InteractionPresets } from "@/editor/components/InteractionPresets";
import { LayerStatesSection } from "./sections/LayerStatesSection";
import { SequenceSection } from "./sections/SequenceSection";
import { TextMotionSection } from "./sections/TextMotionSection";
import { VariablesSection } from "./sections/VariablesSection";
import { ComponentsSection } from "./sections/ComponentsSection";
import { ParentLinksSection } from "./sections/ParentLinksSection";
import { RepeatSection } from "./sections/RepeatSection";
import { CloneSection } from "./sections/CloneSection";
import { EffectorSection } from "./sections/EffectorSection";
import { SpeedSection } from "./sections/SpeedSection";
import { ScrollSection } from "./sections/ScrollSection";
import { CompositingSection } from "./sections/CompositingSection";
import { EffectStackSection } from "./sections/EffectStackSection";
import { MorphDrawSection } from "./sections/MorphDrawSection";
import { FollowPathSection } from "./sections/FollowPathSection";
import { TransitionSection } from "./sections/TransitionSection";
import { LinkSection } from "./sections/LinkSection";
import { PageTransitionSection } from "./sections/PageTransitionSection";
import { MotionSafetySection } from "./sections/MotionSafetySection";
import { MotionLibrarySection } from "./sections/MotionLibrarySection";
import { MotionAtSection } from "./sections/MotionAtSection";
import {
  PageSectionBody,
  PageBackgroundBody,
  ConnectedPageSection,
  ConnectedPageBackground,
  ConnectedPageScroll,
  ThemeTokensBody,
} from "./sections/PageSection";
import {
  PositionOptions,
  LayoutOptions,
  AppearanceOptions,
  TypographyOptions,
  ThemeTokensOptions,
  ImageOptions,
  StatesOptions,
  DividerOptions,
  BackgroundOptions,
  IconOptions,
  ShapeOptions,
  CounterOptions,
  Object3DOptions,
} from "./options";
import type { DetailsInspectorProps } from "./types";
import type { DesignSectionConfig } from "@/editor/shell/right-panel/types";
import { RightPanelSection } from "@/editor/shell/right-panel/RightPanelSection";
import { ColorToolsSection } from "./sections/ColorToolsSection";
import { SpaceSection } from "./sections/SpaceSection";
import { spaceOf } from "@/core/editing/spaceOps";
import { TextPathSection } from "./sections/TextPathSection";
import { TypeDetailsSection } from "./sections/TypeDetailsSection";
import { isLettersGroup } from "@/core/editing/splitText";
import { getDocument } from "@/core/store/documentState";

/**
 * Returns the array of DesignSectionConfig populated with real inspector field children.
 * Useful when RightPanelFrame needs the prototype-compliant section configurations with their bodies.
 */
/** Stable add-handler holders: the section header "+" reaches the mounted repeatable section through these. */
type AddRef = { current?: () => void };
const fillAddRef: AddRef = {};
const strokeAddRef: AddRef = {};
const effectsAddRef: AddRef = {};
const animAddRef: AddRef = {};
const dataAddRef: AddRef = {};
const logicAddRef: AddRef = {};
const a11yAddRef: AddRef = {};

function getInspectorSections(
  inspector: ReturnType<typeof useSelectionInspector>,
  onOpenBlueprint?: () => void
): DesignSectionConfig[] {
  // Empty state: when no element is selected, show the Page inspector sections (prototype parity)
  if (!inspector.hasSelection) {
    return [
      {
        id: "page",
        title: "Page",
        children: <ConnectedPageSection pageName={inspector.selectionName || "Landing page"} />,
      },
      {
        id: "background",
        title: "Background",
        children: <ConnectedPageBackground />,
      },
      {
        id: "page-scroll",
        title: "Scrolling",
        children: <ConnectedPageScroll />,
      },
      {
        id: "variables",
        title: "Variables & styles",
        children: <VariablesSection />,
      },
      {
        id: "theme-tokens",
        title: "Theme & Tokens",
        children: <ThemeTokensBody />,
        moreContent: <ThemeTokensOptions />,
      },
    ];
  }

  const sectionProps = {
    selectedId: inspector.selectedId,
    selectedIds: inspector.selectedIds,
    layer: inspector.primaryLayer,
    isMulti: inspector.isMulti,
    getValue: inspector.getValue,
    onUpdateProp: inspector.onUpdateProp,
    onUpdateProps: inspector.onUpdateProps,
  };

  const isFrame = inspector.isFrame;
  const archetype = inspector.primaryLayer?.archetype;

  const isInput = archetype === "input";
  const isToggle = archetype === "toggle";
  const isDivider = archetype === "divider" || (archetype as string) === "line";
  const isBackground = archetype === "background";
  const isIcon = archetype === "icon";
  const isShape = ["shape", "star", "polygon", "circle", "arrow"].includes(archetype || "");
  const isPath = archetype === "svgPath";
  const isBoolean = isBooleanGroup(inspector.primaryLayer ?? undefined);
  const isModifiable = !inspector.isMulti && MODIFIABLE.has(archetype ?? "");
  const isCounter = (archetype as string) === "counter";
  const isObject3D = archetype === "object3D" || (archetype as string) === "object3d";

  const isLetters = inspector.primaryLayer
    ? isLettersGroup(inspector.primaryLayer, getDocument().layers)
    : false;

  const hasTypography =
    !inspector.primaryLayer ||
    ["text", "button", "input", "counter", "svgText"].includes(archetype || "") ||
    inspector.isMulti ||
    isLetters;

  const allowsFill =
    !inspector.primaryLayer ||
    !["input", "toggle", "divider", "line", "icon", "object3d", "object3D", "counter"].includes(
      archetype || ""
    );

  return [
    {
      id: "position",
      title: "Position",
      children: (
        <PositionSection
          {...sectionProps}
          onAlign={inspector.onAlign}
          onDistribute={inspector.onDistribute}
          onTidy={inspector.onTidy}
        />
      ),
      moreContent: <PositionOptions {...sectionProps} />,
    },
    {
      id: "layout",
      title: "Layout",
      children: <LayoutSection {...sectionProps} isFrame={isFrame} />,
      moreContent: <LayoutOptions {...sectionProps} isFrame={isFrame} />,
    },
    ...(!inspector.isMulti && inspector.primaryLayer ? [{
      id: "interaction-presets",
      title: "Add interaction",
      children: <InteractionPresets key={inspector.primaryLayer.id} layer={inspector.primaryLayer} />,
    }] : []),
    {
      id: "appearance",
      title: "Appearance",
      children: <AppearanceSection {...sectionProps} />,
      moreContent: <AppearanceOptions {...sectionProps} />,
    },
    ...(isInput
      ? [
          {
            id: "input",
            title: "Input",
            children: <InputSection {...sectionProps} />,
            moreContent: <InputMore {...sectionProps} />,
          },
        ]
      : []),
    ...(isToggle
      ? [
          {
            id: "toggle",
            title: "Toggle",
            children: <ToggleSection {...sectionProps} />,
          },
        ]
      : []),
    ...(isDivider
      ? [
          {
            id: "divider",
            title: "Divider",
            children: <DividerSection {...sectionProps} />,
            moreContent: <DividerOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isBackground
      ? [
          {
            id: "background",
            title: "Background",
            children: <BackgroundSection {...sectionProps} />,
            moreContent: <BackgroundOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isIcon
      ? [
          {
            id: "icon",
            title: "Icon",
            children: <IconSection {...sectionProps} />,
            moreContent: <IconOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isShape
      ? [
          {
            id: "shape",
            title: "Shape",
            children: <ShapeSection {...sectionProps} />,
            moreContent: <ShapeOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isPath
      ? [
          {
            id: "vector",
            title: "Vector",
            headerAction: <VectorHeaderAction {...sectionProps} />,
            children: <VectorSection {...sectionProps} />,
            moreContent: <VectorOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isPath || archetype === "icon"
      ? [
          {
            id: "morph-draw",
            title: "Morph & draw",
            children: <MorphDrawSection {...sectionProps} />,
          },
        ]
      : []),
    ...(isBoolean
      ? [
          {
            id: "boolean-group",
            title: "Boolean group",
            children: <BooleanGroupSection {...sectionProps} />,
          },
        ]
      : []),
    ...(isModifiable
      ? [
          {
            id: "modifiers",
            title: "Modifiers",
            children: <ModifiersSection {...sectionProps} />,
            moreContent: <ModifiersOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isCounter
      ? [
          {
            id: "counter",
            title: "Counter",
            children: <CounterSection {...sectionProps} />,
            moreContent: <CounterOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(isObject3D
      ? [
          {
            id: "object3d",
            title: "3D",
            children: <Object3DSection {...sectionProps} />,
            moreContent: <Object3DOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(hasTypography
      ? [
          {
            id: "typography",
            title: "Typography",
            children: <TypographySection {...sectionProps} />,
            moreContent: <TypographyOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(archetype === "text"
      ? [
          {
            id: "type-details",
            title: "Type details",
            children: <TypeDetailsSection {...sectionProps} />,
          },
        ]
      : []),
    ...(archetype === "text"
      ? [
          {
            id: "text-path",
            title: "Text on path",
            children: <TextPathSection {...sectionProps} />,
          },
        ]
      : []),
    ...(archetype === "button"
      ? [
          {
            id: "states",
            title: "States",
            children: <StatesOptions {...sectionProps} fields="interaction" />,
          },
          {
            id: "button",
            title: "Button",
            children: <StatesOptions {...sectionProps} fields="design" />,
          },
        ]
      : []),
    ...(archetype === "image"
      ? [
          {
            id: "image",
            title: "Image",
            children: <ImageSection {...sectionProps} />,
            moreContent: <ImageOptions {...sectionProps} />,
          },
        ]
      : []),
    ...(allowsFill
      ? [
          {
            id: "fill",
            title: "Fill",
            onAdd: () => fillAddRef.current?.(),
            children: <FillSection {...sectionProps} onAddFillRef={fillAddRef} />,
          },
        ]
      : []),
    ...(!isObject3D
      ? [
          {
            id: "stroke",
            title: "Stroke",
            onAdd: () => strokeAddRef.current?.(),
            children: <StrokeSection {...sectionProps} onAddStrokeRef={strokeAddRef} />,
          },
        ]
      : []),
    ...(archetype === "container" || archetype === "form" || (inspector.primaryLayer && spaceOf(inspector.primaryLayer.id))
      ? [
          {
            id: "space",
            title: "3D space",
            children: <SpaceSection {...sectionProps} />,
          },
        ]
      : []),
    ...(archetype === "text" || archetype === "image" || allowsFill
      ? [
          {
            id: "colour-tools",
            title: "Colour",
            children: <ColorToolsSection {...sectionProps} />,
          },
        ]
      : []),
    {
      id: "effects",
      title: "Effects",
      onAdd: () => effectsAddRef.current?.(),
      children: <EffectsSection {...sectionProps} onAddEffectRef={effectsAddRef} />,
    },
    {
      id: "effect-stack",
      title: "Effect stack",
      children: <EffectStackSection {...sectionProps} />,
    },
    {
      id: "compositing",
      title: "Compositing",
      children: <CompositingSection {...sectionProps} />,
    },
    {
      id: "follow-path",
      title: "Follow a path",
      children: <FollowPathSection {...sectionProps} />,
    },
    {
      id: "clone",
      title: "Clone",
      children: <CloneSection {...sectionProps} />,
    },
    {
      id: "scroll",
      title: "Scroll",
      children: <ScrollSection {...sectionProps} />,
    },
    {
      id: "speed",
      title: "Speed",
      children: <SpeedSection {...sectionProps} />,
    },
    {
      id: "effector",
      title: "Effector",
      children: <EffectorSection {...sectionProps} />,
    },
    ...(archetype === "text"
      ? [
          {
            id: "text-motion",
            title: "Text motion",
            children: <TextMotionSection {...sectionProps} />,
          },
        ]
      : []),
    ...(archetype === "image"
      ? [
          {
            id: "sequence",
            title: "Image sequence",
            children: <SequenceSection {...sectionProps} />,
          },
        ]
      : []),
    {
      id: "repeat",
      title: "Repeat",
      children: <RepeatSection {...sectionProps} />,
    },
    {
      id: "parent-links",
      title: "Parent & links",
      children: <ParentLinksSection {...sectionProps} />,
    },
    {
      id: "driven-by",
      title: "Driven by",
      children: <DrivenBySection {...sectionProps} />,
    },
    {
      id: "variables",
      title: "Variables & styles",
      children: <VariablesSection {...sectionProps} />,
    },
    {
      id: "components",
      title: "Component",
      children: <ComponentsSection {...sectionProps} />,
    },
    {
      id: "layer-states",
      title: "States",
      children: <LayerStatesSection {...sectionProps} />,
    },
    {
      id: "transition",
      title: "Transition",
      children: <TransitionSection {...sectionProps} />,
    },
    // a page itself goes nowhere when it is clicked: a link is set on what is in it
    ...(inspector.primaryLayer?.parentId ? [{ id: "link", title: "Link", children: <LinkSection {...sectionProps} /> }] : []),
    {
      id: "page-transition",
      title: "Page transition",
      children: <PageTransitionSection {...sectionProps} />,
    },
    {
      id: "page-scroll",
      title: "Scrolling",
      children: <ConnectedPageScroll />,
    },
    {
      id: "style-code",
      title: "Style code",
      children: <StyleCodeSection {...sectionProps} />,
    },
    {
      id: "accessibility",
      title: "Accessibility",
      onAdd: () => a11yAddRef.current?.(),
      children: (
        <AccessibilitySection {...sectionProps} onAddA11yRef={a11yAddRef} />
      ),
    },
  ];
}

/**
 * The sections that are not about how a layer looks: Animation belongs with Motion, Data and Logic with Code. They are
 * the same sections (same fields, same document), shown in those modes instead of in Design.
 */
const MOTION_SECTION_TITLES = new Map([
  ["link", "Link to a page"],
  ["interaction-presets", "Add interaction"],
  ["layer-states", "Hover, press & focus"],
  ["states", "Button states"],
  ["transition", "State & layout transitions"],
  ["variant-trigger", "Switch component variants"],
  ["page-transition", "Page transitions"],
  ["page-scroll", "Page scrolling"],
  ["scroll", "Animate on scroll"],
  ["driven-by", "Connect to pointer, scroll or time"],
  ["follow-path", "Follow a path"],
  ["speed", "React to movement speed"],
  ["effector", "Vary copies"],
  ["parent-links", "Follow another layer"],
  ["morph-draw", "Morph & draw"],
  ["text-motion", "Text motion"],
  ["sequence", "Image sequence"],
  ["object3d", "3D object settings"],
]);

export function getInspectorDesignSections(inspector: ReturnType<typeof useSelectionInspector>, onOpenBlueprint?: () => void) {
  return getInspectorSections(inspector, onOpenBlueprint).filter(({ id }) => id === "link" || !MOTION_SECTION_TITLES.has(id));
}

export function getInspectorInteractionSections(inspector: ReturnType<typeof useSelectionInspector>) {
  const sections = inspector.isMulti ? getInspectorSections(inspector).filter(({ id }) => id === "page-scroll") : getInspectorSections(inspector);
  if (inspector.selectedId && !inspector.isMulti) {
    const doc = getDocument();
    const rootId = instanceRootOf(doc.layers, inspector.selectedId);
    const componentId = rootId ? doc.layers[rootId]?.instance?.component : undefined;
    const component = componentId ? doc.designComponents?.[componentId] : undefined;
    if (component?.variantProps?.length && (component.variants?.length ?? 0) > 1) {
      sections.push({ id: "variant-trigger", title: "Switch component variants", children: <ComponentsSection selectedId={inspector.selectedId} variantTriggersOnly /> });
    }
  }
  return [...MOTION_SECTION_TITLES].flatMap(([id, title]) => {
    const section = sections.find((item) => item.id === id);
    return section ? [{ ...section, title }] : [];
  });
}

export function getInspectorExtraSections(
  inspector: ReturnType<typeof useSelectionInspector>,
  kind: "animation" | "data-logic",
  onOpenBlueprint?: () => void
): DesignSectionConfig[] {
  if (!inspector.hasSelection) return [];
  const sectionProps = {
    selectedId: inspector.selectedId,
    selectedIds: inspector.selectedIds,
    layer: inspector.primaryLayer,
    isMulti: inspector.isMulti,
    getValue: inspector.getValue,
    onUpdateProp: inspector.onUpdateProp,
    onUpdateProps: inspector.onUpdateProps,
  };
  if (kind === "animation") {
    return [
      {
        id: "animation",
        title: "Animation",
        onAdd: () => animAddRef.current?.(),
        children: <AnimationSection {...sectionProps} onAddAnimationRef={animAddRef} />,
      },
      // Phase 88: how the animation plays at the breakpoint being viewed
      { id: "motion-at", title: "Motion at this size", children: <MotionAtSection {...sectionProps} /> },
      { id: "motion-safety", title: "Motion safety", children: <MotionSafetySection {...sectionProps} /> },
      { id: "motion-library", title: "Motion library", children: <MotionLibrarySection {...sectionProps} /> },

    ];
  }
  return [
    {
      id: "data",
      title: "Data",
      onAdd: () => dataAddRef.current?.(),
      children: <DataSection {...sectionProps} onAddDataRef={dataAddRef} />,
    },
    {
      id: "logic",
      title: "Logic",
      onAdd: () => logicAddRef.current?.(),
      children: <LogicSection {...sectionProps} onOpenBlueprint={onOpenBlueprint} onAddLogicRef={logicAddRef} />,
    },
  ];
}

/** Those sections as a block under a Motion or Code inspector. */
export const InspectorExtras: React.FC<{ kind: "animation" | "data-logic" }> = ({ kind }) => {
  const inspector = useSelectionInspector();
  const sections = getInspectorExtraSections(inspector, kind);
  if (sections.length === 0) return null;
  return (
    <div className="ll:flex ll:flex-col ll:w-full ll:border-t ll:border-border" data-testid={`inspector-extras-${kind}`}>
      {sections.map((sec) => (
        <RightPanelSection key={sec.id} id={sec.id} title={sec.title} onAdd={sec.onAdd}>
          {sec.children}
        </RightPanelSection>
      ))}
    </div>
  );
};

/**
 * DetailsInspector
 * Complete inspector field bodies wired to the live selection and document store.
 */
export const DetailsInspector: React.FC<DetailsInspectorProps> = ({
  selectedElementId,
  onOpenBlueprint,
  onDeselect: _onDeselect,
  className = "",
}) => {
  const inspector = useSelectionInspector({ selectedElementId });
  const sections = getInspectorDesignSections(inspector, onOpenBlueprint);

  return (
    <div className={`ll:flex ll:flex-col ll:w-full ${className}`}>
      {sections.map((sec) => (
        <RightPanelSection
          key={sec.id}
          id={sec.id}
          title={sec.title}
          onAdd={sec.onAdd}
          moreContent={sec.moreContent}
          headerAction={sec.headerAction}
        >
          {sec.children}
        </RightPanelSection>
      ))}
    </div>
  );
};
