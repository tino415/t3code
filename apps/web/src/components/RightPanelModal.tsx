import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { type ReactNode } from "react";

import { Dialog, DialogBackdrop, DialogPortal } from "./ui/dialog";

export function RightPanelModal(props: {
  animationDurationMs: number;
  children: ReactNode;
  open: boolean;
  onClose: () => void;
  keepsEscape: () => boolean;
}) {
  const transitionStyle = { transitionDuration: `${props.animationDurationMs}ms` };
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open, details) => {
        if (open || (details.reason === "escape-key" && props.keepsEscape())) return;
        props.onClose();
      }}
    >
      <DialogPortal keepMounted>
        <DialogBackdrop style={transitionStyle} />
        <DialogPrimitive.Viewport
          className="fixed inset-0 z-50 flex items-center justify-center p-6 pt-14"
          data-slot="dialog-viewport"
        >
          <DialogPrimitive.Popup
            data-right-panel-modal=""
            style={transitionStyle}
            className="flex h-full max-h-224 w-full max-w-6xl min-h-0 flex-col overflow-hidden rounded-xl border bg-background shadow-lg/10 outline-none transition-[scale,opacity] ease-out data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0"
          >
            {props.children}
          </DialogPrimitive.Popup>
        </DialogPrimitive.Viewport>
      </DialogPortal>
    </Dialog>
  );
}
