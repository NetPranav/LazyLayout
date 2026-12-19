"use client";

import React, { useState, useRef, useCallback, useSyncExternalStore } from "react";
import {
  ChevronLeft,
  Search,
  Plus,
  Minus,
  Folder,
  File,
  Save,
  Download,
  Link as LinkIcon,
  Undo2,
  Redo2,
  Scissors,
  Copy,
  Clipboard,
  CopyPlus,
  Trash2,
  Box,
  Split,
  Scan,
  Maximize,
  Square,
  Focus,
  Ruler,
  Eye,
  EyeOff,
  Monitor,
  PanelLeft,
  PanelRight,
  LayoutPanelLeft,
  Image as ImageIcon,
  RotateCcw,
  FileText,
  Spline,
  Globe,
  ListTree,
  Database,
  Settings,
  Keyboard,
  Info,
  Play,
  Star,
  Palette,
  Check,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { LogoMark } from "./LogoMark";
import { openExportDialog } from "@/editor/shell/export-dialog/useExportDialogStore";
import { ModeTabs, type EditorMode } from "./ModeTabs";
import { ShipPopover, type ShipIssue } from "./ShipPopover";
import type { CollabUser } from "./AvatarStack";
import { Menu, MenuItem, SubMenu, MenuSeparator, MenuHeading, ThemeSwatch } from "./Menu";
import { useTheme, type Theme } from "./ThemeToggle";
import { isUserMotionOff, setUserMotionOff, subscribeUserMotionOff } from "../motion/reducedMotion";
import { Icon } from "./Icon";
import { Tooltip } from "./Tooltip";
import { useSaveIndicator } from "./useSaveIndicator";
import { invokeCommand } from "@/core/commands";
import { LOGO_ICON_SIZE, MENU_ICON_SIZE, ACTION_ICON_SIZE, PREVIEW_DISABLED_REASON } from "./topbar-constants";
import { useCanvasViewStore } from "@/core/store/useCanvasViewStore";
import { transport } from "@/core/time/transport";
import { useScreencastStore } from "@/editor/diagnostics/screencastStore";

const LIGHT_THEMES: readonly Theme[] = ["paper", "white", "warm", "lilac"];
const DARK_THEMES: readonly Theme[] = ["noir", "dark", "graphite", "darkroom"];

const EntryLabel: React.FC<{ checked: boolean; children: React.ReactNode }> = ({
  checked,
  children,
}) => (
  <span className="ll:flex ll:w-full ll:items-center ll:justify-between ll:gap-2">
    <span className="ll:truncate">{children}</span>
    {checked && <Icon icon={Check} size={MENU_ICON_SIZE} className="ll:text-muted ll:shrink-0" />}
  </span>
);

export interface TopBarProps {
  projectName?: string;
  saving?: boolean;
  saveStatus?: "saved" | "dirty" | "saving" | "error";
  mode?: EditorMode;
  onSelectMode?: (mode: EditorMode) => void;
  /** The pointer reached a mode tab: start loading that mode's panel before the click. */
  onModeIntent?: (mode: EditorMode) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onSearch?: () => void;
  // Panel collapse toggles:
  onTogglePanel?: (panel: "lc" | "rc", open?: boolean) => void;
  isLeftCollapsed?: boolean;
  isRightCollapsed?: boolean;
  // Ship button issues:
  issues?: readonly ShipIssue[];
  onFixIssue?: (id: string) => void;
  onPublish?: () => void;
  // Collaborators:
  users?: readonly CollabUser[];
  /** Fired with a stable id ("file.new", "view.zoomIn", ...) for application-menu items with no core command yet. */
  onMenuAction?: (id: string) => void;
  className?: string;
  showRulers?: boolean;
  isZen?: boolean;
  onPreview?: () => void;
  onExport?: () => void;
  onPreviewExport?: () => void;
  onShare?: () => void;
  viewportPreset?: "1440" | "768" | "375";
  onSelectPreset?: (preset: "1440" | "768" | "375") => void;
}

/** Preview button left of Ship. Stays focusable and hoverable when disabled so the reason tooltip shows. */
export const PreviewButton: React.FC<{ onPreview?: () => void; active?: boolean; id?: string; "data-testid"?: string; className?: string }> = ({
  onPreview,
  active = false,
  id = "previewbtn",
  "data-testid": dataTestId = "preview-button",
  className = "",
}) => (
  <Tooltip content={active ? "Exit Preview (Esc)" : onPreview ? "Preview" : PREVIEW_DISABLED_REASON} side="bottom">
    <button
      type="button"
      id={id}
      data-testid={dataTestId}
      aria-label={active ? "Exit Preview" : onPreview ? "Preview" : `Preview (${PREVIEW_DISABLED_REASON})`}
      aria-pressed={active}
      aria-disabled={!onPreview}
      onClick={onPreview}
      className={`themebtn ll-themebtn ll:w-8 ll:h-8 ll:grid ll:place-items-center ll:rounded-sm ll:outline-none ll:border-0 ll:focus-visible:ring-1 ll:focus-visible:ring-primary ${
        active
          ? "ll:bg-control-primary-bg ll:text-control-primary-fg ll:cursor-pointer"
          : onPreview
            ? "ll:bg-transparent ll:text-muted ll:hover:bg-control-active ll:hover:text-primary ll:cursor-pointer"
            : "ll:bg-transparent ll:text-muted ll:opacity-disabled ll:cursor-not-allowed"
      } ${className}`}
    >
      <Icon icon={active ? Square : Play} size={ACTION_ICON_SIZE} />
    </button>
  </Tooltip>
);

const PEOPLE_MAX = 4;

function personInitials(u: CollabUser): string {
  return (
    u.initials ||
    u.name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase()
  );
}

/** Overlapping circular avatars (image, else initials). Names in tooltips only; no counts. */
const TopBarPeople: React.FC<{ users: readonly CollabUser[] }> = ({ users }) => {
  if (!users || users.length === 0) return null;
  return (
    <div
      role="group"
      aria-label="Collaborators"
      data-testid="top-bar-people"
      className="ll-people ll:flex ll:items-center ll:pr-1 ll:max-sm:hidden"
    >
      {users.slice(0, PEOPLE_MAX).map((u, i) => (
        <Tooltip key={u.id} content={u.name} side="bottom">
          <span
            role="img"
            aria-label={u.name}
            style={{ ...(!u.src && u.color ? { backgroundColor: u.color } : null), ...(i > 0 ? { marginLeft: -3 } : null) }}
            className={`ll-av ll:relative ll:w-7 ll:h-7 ll:rounded-full ll:grid ll:place-items-center ll:overflow-hidden ll:shrink-0 ll:ring-2 ll:ring-surface-panel ll:bg-avatar-bg ll:text-avatar-fg ll:text-nano ll:font-medium ll:font-sans ll:select-none ${
              ""
            }`}
          >
            {u.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={u.src} alt="" className="ll:w-full ll:h-full ll:object-cover" />
            ) : (
              personInitials(u)
            )}
          </span>
        </Tooltip>
      ))}
    </div>
  );
};

export const TopBar: React.FC<TopBarProps> = ({
  projectName = "Visual Web App",
  saving = false,
  saveStatus,
  mode: propMode,
  onSelectMode,
  onModeIntent,
  onUndo,
  onRedo,
  onSearch,
  onTogglePanel,
  isLeftCollapsed = false,
  isRightCollapsed = false,
  issues,
  onFixIssue,
  onPublish,
  users: _users = [],
  onMenuAction,
  className = "",
  showRulers = false,
  isZen = false,
  onPreview,
  onExport,
  onPreviewExport,
  onShare,
  viewportPreset: propViewportPreset,
  onSelectPreset,
}) => {
  const canvasViewMode = useCanvasViewStore((s) => s.mode);
  // Save status: the same indicator drives the favicon (see useSaveIndicator)
  const { state: resolvedState, isSaving } = useSaveIndicator({ saveStatus, saving });

  // Mode tabs state
  const [internalMode, setInternalMode] = useState<EditorMode>("design");
  const activeMode = propMode !== undefined ? propMode : internalMode;

  const handleModeChange = useCallback(
    (newMode: EditorMode) => {
      if (onSelectMode) {
        onSelectMode(newMode);
      } else {
        setInternalMode(newMode);
      }
    },
    [onSelectMode]
  );

  // Logo application menu state
  const logoBtnRef = useRef<HTMLButtonElement>(null);
  const [logoMenuOpen, setLogoMenuOpen] = useState(false);
  const showKeystrokes = useScreencastStore((s) => s.enabled);

  // Theme integration
  const [theme, selectTheme] = useTheme();
  const animationsOff = useSyncExternalStore(subscribeUserMotionOff, isUserMotionOff, () => false);

  const handleOpenSearch = useCallback(() => {
    if (onSearch) {
      onSearch();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("antigravity:open_command_palette"));
    }
  }, [onSearch]);

  const handleOpenExport = useCallback(() => {
    setLogoMenuOpen(false);
    openExportDialog(document.getElementById("menubtn"));
  }, []);

  const handlePreview = onPreview ?? (() => {
    const nextPreview = canvasViewMode !== "preview";
    useCanvasViewStore.getState().setMode(nextPreview ? "preview" : "design");
    if (nextPreview) {
      transport.seek(0);
      transport.play();
    } else {
      transport.pause();
    }
  });

  const handleCopyLink = useCallback(() => {
    onMenuAction?.("file.copyLink");
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => undefined);
    }
  }, [onMenuAction]);

  const handleFullscreen = useCallback(() => {
    onMenuAction?.("view.fullscreen");
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }, [onMenuAction]);

  const entry = (
    id: string,
    label: string,
    icon: LucideIcon,
    shortcut?: string,
    run?: () => void,
    checked?: boolean,
    disabled?: boolean,
    tooltipReason?: string
  ) => {
    const item = (
      <MenuItem
        key={id}
        icon={<Icon icon={icon} size={MENU_ICON_SIZE} />}
        shortcut={shortcut}
        disabled={disabled}
        onClick={run ?? (() => onMenuAction?.(id))}
      >
        {checked === undefined ? label : <EntryLabel checked={checked}>{label}</EntryLabel>}
      </MenuItem>
    );

    if (disabled && tooltipReason) {
      return (
        <div key={id} className="ll:block ll:w-full">
          <Tooltip content={tooltipReason} side="right">
            <div className="ll:w-full">{item}</div>
          </Tooltip>
        </div>
      );
    }
    return item;
  };

  const themeEntry = (id: Theme) => (
    <MenuItem
      key={id}
      icon={<ThemeSwatch theme={id} />}
      checked={theme === id}
      onClick={() => selectTheme(id)}
    >
      {id.charAt(0).toUpperCase() + id.slice(1)}
    </MenuItem>
  );

  const handleUndo = useCallback(() => {
    if (onUndo) {
      onUndo();
    } else {
      invokeCommand("edit.undo");
    }
  }, [onUndo]);

  const handleRedo = useCallback(() => {
    if (onRedo) {
      onRedo();
    } else {
      invokeCommand("edit.redo");
    }
  }, [onRedo]);

  return (
    <header
      role="banner"
      data-testid="top-bar"
      className={`top ll:text-body ll:grid ll:grid-cols-topbar-fit ll:items-center ll:max-w-screen ll:max-sm:grid-cols-topbar-narrow ll:h-topbar ll:bg-surface-panel ll:border-b ll:border-border ll:px-0 ll:relative ll:z-20 ll:select-none ll:font-sans ${className}`}
    >
      {/* =====================================================================
          1. LEFT COLUMN: Logo, 1px divider, Project Name
          ===================================================================== */}
      <div className="tl ll-tl ll:flex ll:items-center ll:gap-2 ll:min-w-0 ll:justify-self-start ll:pl-2.5">
        <button
          ref={logoBtnRef}
          type="button"
          id="menubtn"
          data-testid="save-status"
          data-state={resolvedState}
          data-status={resolvedState}
          data-saving={isSaving ? "true" : undefined}
          aria-label="Application menu"
          title="Application menu"
          aria-haspopup="menu"
          aria-expanded={logoMenuOpen}
          onClick={() => setLogoMenuOpen((prev) => !prev)}
          className={`logo ll-logo ll:w-logo ll:h-logo ll:grid ll:place-items-center ll:text-primary ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer ll:outline-none ll:focus-visible:ring-2 ll:focus-visible:ring-primary ${
            isSaving ? "ll-saving-on" : ""
          }`}
        >
          <LogoMark saving={isSaving} size={LOGO_ICON_SIZE} />
          <span className="sr ll:sr-only" id="saving" role="status">
            {isSaving ? "Saving" : "Saved"}
          </span>
        </button>

        {/* 1px hairline divider (height 20px, margin 0 4px, visible in Noir) */}
        <i
          aria-hidden="true"
          className="tdiv ll-tdiv ll:block ll:max-sm:hidden ll:w-px ll:h-divider ll:mx-1 ll:bg-border ll:self-center ll:shrink-0"
        />

        {/* Project Name (14px, 500 font-weight, truncate) */}
        <div className="pinfo ll-pinfo ll:flex ll:max-sm:hidden ll:items-center ll:gap-4 ll:min-w-0 ll:text-secondary">
          <span
            className="pname ll-pname ll:text-title ll:font-medium ll:text-primary ll:truncate ll:whitespace-nowrap"
            title={projectName}
          >
            {projectName}
          </span>
        </div>

        {/* Logo Application Menu (prototype MENUS.app) */}
        <Menu
          open={logoMenuOpen}
          onClose={() => setLogoMenuOpen(false)}
          anchorRef={logoBtnRef}
          variant="context"
          aria-label="Application menu"
        >
          {entry("app.back", "Back to projects", ChevronLeft)}
          {entry("app.search", "Search", Search, "Ctrl+K", handleOpenSearch)}

          <MenuSeparator />

          <SubMenu
            id="sub-file"
            label="File"
            icon={<Icon icon={File} size={MENU_ICON_SIZE} />}
          >
            {entry("file.new", "New project", Plus, "Ctrl+N")}
            {entry("file.open", "Open…", Folder, "Ctrl+O")}
            {entry("file.save", "Save", Save, "Ctrl+S", () => invokeCommand("file.save"))}
            {entry("file.exportCode", "Export…", Download, undefined, handleOpenExport)}
            {entry("file.connectAgent", "Connect an agent", Download)}
            {entry("file.copyLink", "Copy project link", LinkIcon, undefined, handleCopyLink)}
            <MenuSeparator />
            {entry("file.import", "Import project file…", Folder)}
            {entry("file.placeReference", "Place reference image…", ImageIcon, undefined, () => invokeCommand("file.placeReference"))}
            {entry("file.exportFile", "Export project file", Download)}
            {entry("file.exportHtmlMotion", "Download source motion CSS", Download)}
          </SubMenu>

          <SubMenu
            id="sub-edit"
            label="Edit"
            icon={<Icon icon={Copy} size={MENU_ICON_SIZE} />}
          >
            {entry("edit.undo", "Undo", Undo2, "Ctrl+Z", handleUndo)}
            {entry("edit.redo", "Redo", Redo2, "Ctrl+Shift+Z", handleRedo)}
            {entry("edit.cut", "Cut", Scissors, "Ctrl+X")}
            {entry("edit.copy", "Copy", Copy, "Ctrl+C")}
            {entry("edit.paste", "Paste", Clipboard, "Ctrl+V")}
            {entry("edit.pasteInPlace", "Paste in Place", Clipboard, "Ctrl+Shift+V")}
            {entry("edit.selectAll", "Select all", Scan, "Ctrl+A")}
            <MenuSeparator />
            {entry("edit.duplicate", "Duplicate", CopyPlus, "Ctrl+D")}
            {entry("edit.delete", "Delete", Trash2, "Del")}
            {entry("edit.group", "Group", Box, "Ctrl+G")}
            {entry("edit.ungroup", "Ungroup", Split, "Ctrl+Shift+G")}
            <MenuSeparator />
            {entry("align.left", "Align left", AlignStartVertical)}
            {entry("align.center", "Align center", AlignCenterVertical)}
            {entry("align.right", "Align right", AlignEndVertical)}
            {entry("align.top", "Align top", AlignStartHorizontal)}
            {entry("align.middle", "Align middle", AlignCenterHorizontal)}
            {entry("align.bottom", "Align bottom", AlignEndHorizontal)}
            {entry("align.distributeH", "Distribute horizontally", AlignHorizontalDistributeCenter)}
            {entry("align.distributeV", "Distribute vertically", AlignVerticalDistributeCenter)}
          </SubMenu>

          <SubMenu
            id="sub-insert"
            label="Insert"
            icon={<Icon icon={Plus} size={MENU_ICON_SIZE} />}
          >
            {entry("3d.frame.enable", "Enable 3D Space", Box, undefined, () => {
              setLogoMenuOpen(false);
              invokeCommand("3d.frame.enable", {});
            })}
            {entry("3d.scene.insert", "3D scene", Box, undefined, () => {
              setLogoMenuOpen(false);
              invokeCommand("3d.scene.insert", {});
            })}
          </SubMenu>

          <SubMenu
            id="sub-view"
            label="View"
            icon={<Icon icon={Eye} size={MENU_ICON_SIZE} />}
          >
            {entry("view.zoomIn", "Zoom in", Plus, "Ctrl++")}
            {entry("view.zoomOut", "Zoom out", Minus, "Ctrl+-")}
            {entry("view.fit", "Fit to screen", Maximize, "Shift+1")}
            {entry("view.rulers", "Rulers", Ruler, "Shift+R", () => onMenuAction?.("view.rulers"), showRulers)}
            {entry("view.options", "View options…", Palette, undefined, () => {
              setLogoMenuOpen(false);
              onMenuAction?.("view.options");
            })}
            {entry("view.hideInterface", "Hide interface", EyeOff, "Tab", () => onMenuAction?.("view.hideInterface"), isZen)}
            {entry("view.showKeystrokes", "Show keystrokes", Keyboard, undefined, () => invokeCommand("view.showKeystrokes"), showKeystrokes)}
            <MenuSeparator />
            {entry("view.zoom100", "Zoom to 100%", Square, "Ctrl+0")}
            {entry("view.zoomSelection", "Zoom to selection", Focus, "Shift+2")}
            {entry("view.fullscreen", "Fullscreen", Monitor, "F11", handleFullscreen)}
          </SubMenu>

          <SubMenu
            id="sub-window"
            label="Window"
            icon={<Icon icon={LayoutPanelLeft} size={MENU_ICON_SIZE} />}
          >
            {entry("window.leftPanel", "Left panel", PanelLeft, undefined, () => onTogglePanel?.("lc"), !isLeftCollapsed)}
            {entry("window.assets", "Assets", ImageIcon)}
            {entry("window.rightPanel", "Right panel", PanelRight, undefined, () => onTogglePanel?.("rc"), !isRightCollapsed)}
            <SubMenu
              id="sub-layouts"
              label="Layouts"
              icon={<Icon icon={LayoutPanelLeft} size={MENU_ICON_SIZE} />}
            >
              {entry(
                "layouts.design",
                "Design",
                LayoutPanelLeft,
                undefined,
                () => {
                  setLogoMenuOpen(false);
                  handleModeChange("design");
                },
                activeMode === "design"
              )}
              {entry(
                "layouts.animate",
                "Animate",
                LayoutPanelLeft,
                undefined,
                () => {
                  setLogoMenuOpen(false);
                  handleModeChange("motion");
                },
                activeMode === "motion"
              )}
              {entry(
                "layouts.code",
                "Code",
                LayoutPanelLeft,
                undefined,
                () => {
                  setLogoMenuOpen(false);
                  handleModeChange("code");
                },
                activeMode === "code"
              )}
              {entry(
                "layouts.debug",
                "Debug",
                LayoutPanelLeft,
                undefined,
                () => onMenuAction?.("layouts.debug"),
                false,
                true,
                "Debug layout available in developer labs"
              )}
            </SubMenu>
            {entry("window.resetLayout", "Reset layout", RotateCcw)}
            <MenuSeparator />
            {entry("window.outputLog", "Output Log", FileText, undefined, undefined, undefined, true, "Output log viewer coming in Phase 48")}
            {entry("window.executionTrace", "Execution Trace", Spline, undefined, undefined, undefined, true, "Execution trace visualizer coming in Phase 48")}
            {entry("window.undoHistory", "Undo History", Undo2, undefined, undefined, undefined, true, "Undo history panel coming in Phase 48")}
            {entry("window.versionHistory", "Version History", Save, undefined, undefined, undefined, true, "Version history timeline coming in Phase 48")}
            {entry("window.globalSearch", "Global Search", Search, "Ctrl+K", handleOpenSearch)}
            {entry("window.referenceViewer", "Reference Viewer", LinkIcon, undefined, undefined, undefined, true, "Reference viewer coming in Phase 52")}
            {entry("window.plugins", "Plugins", Settings, undefined, undefined, undefined, true, "Plugin manager coming in Phase 55")}
            {entry("window.deployment", "Deployment", Globe, undefined, undefined, undefined, true, "Deployment manager coming in Phase 60")}
            {entry("window.logic", "Logic", ListTree, undefined, undefined, undefined, true, "Logic blueprint coming in Phase 42")}
            {entry("window.data", "Data", Database, undefined, undefined, undefined, true, "Data binding editor coming in Phase 44")}
          </SubMenu>

          <MenuSeparator />

          <SubMenu
            id="sub-theme"
            label="Theme"
            icon={<Icon icon={Palette} size={MENU_ICON_SIZE} />}
          >
            <MenuHeading>Light</MenuHeading>
            {LIGHT_THEMES.map((id) => themeEntry(id))}
            <MenuHeading>Dark</MenuHeading>
            {DARK_THEMES.map((id) => themeEntry(id))}
          </SubMenu>

          <MenuItem
            role="menuitemcheckbox"
            icon={<Icon icon={Zap} size={MENU_ICON_SIZE} />}
            checked={animationsOff}
            onClick={() => setUserMotionOff(!animationsOff)}
          >
            Disable animations
          </MenuItem>

          {entry("app.settings", "Settings", Settings, "Ctrl+,", undefined, undefined, true, "Settings panel coming in Phase 45")}

          <SubMenu
            id="sub-help"
            label="Help"
            icon={<Icon icon={Info} size={MENU_ICON_SIZE} />}
          >
            {entry("help.shortcuts", "Keyboard shortcuts", Keyboard, "F1")}
            {entry("help.demo", "Showcase demo", Play, undefined, undefined, undefined, true, "Showcase demo available in gallery")}
            {entry("help.docs", "Documentation", FileText)}
            {entry("help.about", "About", Star, undefined, undefined, undefined, true, "Lazy Layout v0.1.0")}
          </SubMenu>
        </Menu>
      </div>

      {/* =====================================================================
          2. CENTER COLUMN: Mode Tabs (Design, Motion, Code)
          ===================================================================== */}
      <div className="ll:flex ll:items-center ll:justify-center ll:gap-2">
        <ModeTabs mode={activeMode} onChange={handleModeChange} onTabIntent={onModeIntent} />
      </div>

      {/* =====================================================================
          3. RIGHT COLUMN: Avatars, Preview (Play), Ship Button & Popover
          ===================================================================== */}
      <div className="tr ll-tr ll:flex ll:items-center ll:gap-2 ll:min-w-0 ll:justify-self-end ll:h-full ll:pr-4 ll:max-sm:pr-2">
        {/* Collaborators: circular avatars, no counts */}
        <TopBarPeople users={_users} />

        {/* Preview button (32x32, 4px radius) in the old theme-toggle slot, right before Ship */}
        <PreviewButton
          active={canvasViewMode === "preview"}
          onPreview={handlePreview}
          className="ll:max-sm:hidden"
        />

        {/* Ship Button & Popover */}
        <ShipPopover
          issues={issues}
          onFixIssue={onFixIssue}
          onPublish={onPublish}
          onExport={onExport}
          onPreviewExport={onPreviewExport}
          onPreview={handlePreview}
          className="ll:max-sm:hidden"
          onShare={onShare ?? (() => onMenuAction?.("file.copyLink"))}
        />

        {/* Avatar Stack (hidden per user decision) */}
      </div>
    </header>
  );
};
