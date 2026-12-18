import { shortcutKeyFromEvent } from "@t3tools/shared/keybindings";
import { useGT } from "gt-react";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { toastManager } from "../ui/toast";
import {
  type ChatLinkHintTarget,
  closeChatLinks,
  closeChatLinksStillIn,
  collectChatLinkHints,
  findChatLinkScope,
  isHintTargetInPlace,
  placeHintBadges,
  showChatLinkHints,
  useChatLinksStore,
} from "./chatLinks";

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"]);

export function ChatLinkHints({ threadKey }: { threadKey: string }) {
  const state = useChatLinksStore((current) =>
    (current.kind === "hints" || current.kind === "hints-requested") &&
    current.threadKey === threadKey
      ? current
      : null,
  );
  if (state?.kind === "hints-requested") return <RequestedHints threadKey={threadKey} />;
  return state?.kind === "hints" ? (
    <ShownHints threadKey={threadKey} targets={state.targets} />
  ) : null;
}

function showVisibleHints(threadKey: string, ownerDocument: Document, noLinksTitle: string) {
  const scope = findChatLinkScope(threadKey, ownerDocument);
  const targets = scope ? collectChatLinkHints(scope) : [];
  if (targets.length > 0) return showChatLinkHints(threadKey, targets);
  closeChatLinks(threadKey);
  toastManager.add({ id: "chat-link-hints-none", type: "info", title: noLinksTitle });
}

function RequestedHints({ threadKey }: { threadKey: string }) {
  const ownerDocument = useOwnerWindow().document;
  const gt = useGT();
  const noLinksTitle = gt`No visible links`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the laid-out page, once a closing command palette no longer covers it
  useEffect(() => {
    if (!isCommandPaletteOpen()) return showVisibleHints(threadKey, ownerDocument, noLinksTitle);
    const observer = new MutationObserver(() => {
      if (isCommandPaletteOpen()) return;
      observer.disconnect();
      showVisibleHints(threadKey, ownerDocument, noLinksTitle);
    });
    observer.observe(ownerDocument.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      closeChatLinksStillIn("hints-requested", threadKey);
    };
  }, [threadKey, ownerDocument, noLinksTitle]);
  return null;
}

function movesChat(scroller: EventTarget | null, chat: HTMLElement | null): boolean {
  if (!chat || scroller === null || !("nodeType" in scroller)) return true;
  const node = scroller as Node;
  return node.contains(chat) || chat.contains(node);
}

function ShownHints({
  threadKey,
  targets,
}: {
  threadKey: string;
  targets: readonly ChatLinkHintTarget[];
}) {
  const ownerWindow = useOwnerWindow();
  const gt = useGT();
  const [typed, setTyped] = useState("");
  const close = () => closeChatLinks(threadKey);
  const open = (target: ChatLinkHintTarget) => {
    close();
    if (!isHintTargetInPlace(target)) {
      toastManager.add({ type: "info", title: gt`The links moved. Show the hints again.` });
      return;
    }
    target.element.click();
  };
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229 || MODIFIER_KEYS.has(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.key === "Escape") return close();
    if (event.key === "Backspace") return setTyped((current) => current.slice(0, -1));
    const letter = shortcutKeyFromEvent(event);
    if (event.ctrlKey || event.metaKey || event.altKey || !/^[a-z]$/.test(letter)) return close();
    const next = typed + letter;
    const exact = targets.find((target) => target.label === next);
    if (exact) return open(exact);
    if (targets.some((target) => target.label.startsWith(next))) setTyped(next);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the keyboard while hints show, and drops them once the chat scrolls, or the page resizes or loses focus
  useEffect(() => {
    const onMove = () => closeChatLinks(threadKey);
    const onScroll = (event: Event) => {
      if (movesChat(event.target, findChatLinkScope(threadKey, ownerWindow.document))) onMove();
    };
    ownerWindow.addEventListener("keydown", onKeyDown, true);
    ownerWindow.addEventListener("scroll", onScroll, true);
    ownerWindow.addEventListener("resize", onMove);
    ownerWindow.addEventListener("blur", onMove);
    ownerWindow.addEventListener("pointerdown", onMove, true);
    return () => {
      ownerWindow.removeEventListener("keydown", onKeyDown, true);
      ownerWindow.removeEventListener("scroll", onScroll, true);
      ownerWindow.removeEventListener("resize", onMove);
      ownerWindow.removeEventListener("blur", onMove);
      ownerWindow.removeEventListener("pointerdown", onMove, true);
      closeChatLinks(threadKey);
    };
  }, [threadKey, ownerWindow]);
  const badges = placeHintBadges(targets);
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-50" data-testid="chat-link-hints">
      {targets.map((target, index) => {
        const matches = target.label.startsWith(typed);
        return (
          <span
            key={target.label}
            className={
              matches
                ? "absolute rounded-sm bg-primary px-1 font-mono font-semibold text-2xs text-primary-foreground uppercase leading-4 shadow-sm"
                : "hidden"
            }
            style={{ left: badges[index]!.left, top: badges[index]!.top }}
          >
            <span className="opacity-50">{typed}</span>
            {target.label.slice(typed.length)}
          </span>
        );
      })}
    </div>,
    ownerWindow.document.body,
  );
}
