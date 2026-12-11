import { usePreviewPanelInlineSize } from "../../hooks/usePreviewPanelInlineSize";
import { RightPanelModal } from "../RightPanelModal";
import { RightPanelSheet } from "../RightPanelSheet";
import { RightPanelTabs, type RightPanelTabsProps } from "../RightPanelTabs";

export type ChatRightPanelLayout = "inline" | "sheet" | "modal";

type ChatRightPanelProps = Omit<RightPanelTabsProps, "mode" | "inlineSize" | "maximized"> & {
  readonly layout: ChatRightPanelLayout;
  readonly maximized: boolean;
  readonly workspaceLayoutElement: HTMLElement | null;
  readonly widthStorageKey: string;
  readonly sheetAnimationDurationMs: number;
  readonly onCloseSheet: () => void;
};

const SURFACES_KEEPING_ESCAPE = new Set(["terminal", "preview", "device", "side-chat"]);
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/**
 * The right panel, inline beside the chat column, as a sheet on narrow
 * layouts, or as a modal over the chat. Its width follows a resize drag every
 * frame, so the width state lives here rather than in ChatView.
 */
export function ChatRightPanel(props: ChatRightPanelProps) {
  const {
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
  if (layout === "inline") {
    return <RightPanelTabs {...tabs} mode="inline" maximized={maximized} inlineSize={inlineSize} />;
  }
  const overlayTabs = (
    <RightPanelTabs
      {...tabs}
      mode="sheet"
      inlineSize={inlineSize}
      layoutControls={layoutControls}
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
