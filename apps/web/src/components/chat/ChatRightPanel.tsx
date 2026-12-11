import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { previewRuntimeTabId } from "../../browser/previewRuntimeTabId";
import { usePreviewPanelInlineSize } from "../../hooks/usePreviewPanelInlineSize";
import { useThreadPreviewState } from "../../previewStateStore";
import { RightPanelModal } from "../RightPanelModal";
import { RightPanelSheet } from "../RightPanelSheet";
import { RightPanelTabs, type RightPanelTabsProps } from "../RightPanelTabs";

export type ChatRightPanelLayout = "inline" | "sheet" | "modal";

type ChatRightPanelProps = Omit<
  RightPanelTabsProps,
  | "mode"
  | "inlineSize"
  | "maximized"
  | "previewSessions"
  | "desktopByTabId"
  | "previewRuntimeTabId"
  | "widthStorageKey"
> & {
  readonly threadRef: ScopedThreadRef;
  readonly layout: ChatRightPanelLayout;
  readonly maximized: boolean;
  readonly workspaceLayoutElement: HTMLElement | null;
  readonly widthStorageKey: string | undefined;
  readonly sheetAnimationDurationMs: number;
  readonly onCloseSheet: () => void;
};

const SURFACES_KEEPING_ESCAPE = new Set(["terminal", "preview", "device", "side-chat"]);
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/**
 * The right panel, inline beside the chat column, as a sheet on narrow
 * layouts, or as a modal over the chat. Resize drag width and browser preview
 * session state live here rather than in ChatView so frequent updates stay
 * localized to the panel.
 */
export function ChatRightPanel(props: ChatRightPanelProps) {
  const {
    threadRef,
    layout,
    workspaceLayoutElement,
    widthStorageKey,
    sheetAnimationDurationMs,
    onCloseSheet,
    maximized,
    layoutControls,
    ...tabs
  } = props;
  const inlineSize = usePreviewPanelInlineSize({
    container: workspaceLayoutElement,
    widthStorageKey,
  });
  const previewState = useThreadPreviewState(threadRef);
  const resolvePreviewRuntimeTabId = (tabId: string) =>
    previewRuntimeTabId(threadRef, previewState.serverEpoch, tabId);
  if (layout === "inline") {
    return (
      <RightPanelTabs
        {...tabs}
        mode="inline"
        maximized={maximized}
        inlineSize={inlineSize}
        previewSessions={previewState.sessions}
        desktopByTabId={previewState.desktopByTabId}
        previewRuntimeTabId={resolvePreviewRuntimeTabId}
      />
    );
  }
  const overlayTabs = (
    <RightPanelTabs
      {...tabs}
      mode="sheet"
      inlineSize={inlineSize}
      layoutControls={layoutControls}
      previewSessions={previewState.sessions}
      desktopByTabId={previewState.desktopByTabId}
      previewRuntimeTabId={resolvePreviewRuntimeTabId}
    />
  );
  if (layout === "modal") {
    // Esc in a field, or in a tab that runs its own session, belongs to that tab, not to the modal.
    const keepsEscape = () => {
      const focused = document.activeElement;
      if (focused?.closest("[data-right-panel-tabbar]")) return false;
      if (focused?.matches(EDITABLE_SELECTOR)) return true;
      const active = tabs.surfaces.find((surface) => surface.id === tabs.activeSurfaceId);
      return active !== undefined && SURFACES_KEEPING_ESCAPE.has(active.kind);
    };
    return (
      <RightPanelModal
        animationDurationMs={sheetAnimationDurationMs}
        open={tabs.open === true}
        onClose={onCloseSheet}
        keepsEscape={keepsEscape}
      >
        {overlayTabs}
      </RightPanelModal>
    );
  }
  return (
    <RightPanelSheet
      animationDurationMs={sheetAnimationDurationMs}
      open={tabs.open === true}
      onClose={onCloseSheet}
    >
      {overlayTabs}
    </RightPanelSheet>
  );
}
