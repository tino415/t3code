import { shortcutKeyFromEvent } from "@t3tools/shared/keybindings";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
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

function showVisibleHints(threadKey: string) {
  const scope = findChatLinkScope(threadKey);
  const targets = scope ? collectChatLinkHints(scope) : [];
  if (targets.length > 0) return showChatLinkHints(threadKey, targets);
  closeChatLinks(threadKey);
  toastManager.add({ id: "chat-link-hints-none", type: "info", title: "No visible links" });
}

function RequestedHints({ threadKey }: { threadKey: string }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reads the laid-out page, once a closing command palette no longer covers it
  useEffect(() => {
    if (!isCommandPaletteOpen()) return showVisibleHints(threadKey);
    const observer = new MutationObserver(() => {
      if (isCommandPaletteOpen()) return;
      observer.disconnect();
      showVisibleHints(threadKey);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      closeChatLinksStillIn("hints-requested", threadKey);
    };
  }, [threadKey]);
  return null;
}

function movesChat(scroller: EventTarget | null, chat: HTMLElement | null): boolean {
  if (!chat || !(scroller instanceof Node)) return true;
  return scroller.contains(chat) || chat.contains(scroller);
}

function ShownHints({
  threadKey,
  targets,
}: {
  threadKey: string;
  targets: readonly ChatLinkHintTarget[];
}) {
  const [typed, setTyped] = useState("");
  const close = () => closeChatLinks(threadKey);
  const open = (target: ChatLinkHintTarget) => {
    close();
    if (!isHintTargetInPlace(target)) {
      toastManager.add({ type: "info", title: "The links moved. Show the hints again." });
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
      if (movesChat(event.target, findChatLinkScope(threadKey))) onMove();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onMove);
    window.addEventListener("blur", onMove);
    window.addEventListener("pointerdown", onMove, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("blur", onMove);
      window.removeEventListener("pointerdown", onMove, true);
      closeChatLinks(threadKey);
    };
  }, [threadKey]);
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
    document.body,
  );
}
