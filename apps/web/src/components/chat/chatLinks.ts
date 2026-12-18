import type { OrchestrationV2ThreadLink } from "@t3tools/contracts/orchestrationV2";
import { scoreSubsequenceMatch } from "@t3tools/shared/searchRanking";
import { getMessages, msg } from "gt-react";
import { create } from "zustand";
import { toastManager } from "../ui/toast";

export interface ChatLinkHintTarget {
  readonly label: string;
  readonly element: HTMLElement;
  readonly rect: { readonly left: number; readonly top: number };
}

type ChatLinksState =
  | { readonly kind: "closed" }
  | {
      readonly kind: "hints";
      readonly threadKey: string;
      readonly targets: readonly ChatLinkHintTarget[];
    }
  | { readonly kind: "hints-requested"; readonly threadKey: string }
  | { readonly kind: "search"; readonly threadKey: string }
  | {
      readonly kind: "opening";
      readonly threadKey: string;
      readonly link: OrchestrationV2ThreadLink;
    };

const CLOSED: ChatLinksState = { kind: "closed" };

export const useChatLinksStore = create<ChatLinksState>(() => CLOSED);

export function requestChatLinkHints(threadKey: string) {
  useChatLinksStore.setState({ kind: "hints-requested", threadKey }, true);
}

export function showChatLinkHints(threadKey: string, targets: readonly ChatLinkHintTarget[]) {
  useChatLinksStore.setState({ kind: "hints", threadKey, targets }, true);
}

export function openChatLinkSearch(threadKey: string, serverListsLinks: boolean) {
  if (serverListsLinks) {
    useChatLinksStore.setState({ kind: "search", threadKey }, true);
    return;
  }
  void reportChatLinkSearchUnavailable();
}

async function reportChatLinkSearchUnavailable() {
  const m = await getMessages();
  toastManager.add({
    id: "chat-link-search-unavailable",
    title: m(msg("Link search is unavailable on this server.")),
    description: m(msg("Update the server to enable it.")),
  });
}

export function openChatLink(threadKey: string, link: OrchestrationV2ThreadLink) {
  useChatLinksStore.setState({ kind: "opening", threadKey, link }, true);
}

export function closeChatLinks(threadKey?: string) {
  const state = useChatLinksStore.getState();
  if (state.kind === "closed" || (threadKey !== undefined && state.threadKey !== threadKey)) return;
  useChatLinksStore.setState(CLOSED, true);
}

export function closeChatLinksStillIn(
  kind: Exclude<ChatLinksState["kind"], "closed">,
  threadKey: string,
) {
  const state = useChatLinksStore.getState();
  if (state.kind !== "closed" && state.kind === kind && state.threadKey === threadKey)
    useChatLinksStore.setState(CLOSED, true);
}

export function areChatLinkHintsShown(): boolean {
  return useChatLinksStore.getState().kind === "hints";
}

const HINT_ALPHABET = [..."asdfghjklqwertyuiopzxcvbnm"];

/** Single letters first; the letters left over start two-letter labels, so no label prefixes another. */
export function chatLinkHintLabels(count: number): string[] {
  const size = HINT_ALPHABET.length;
  if (count <= size) return HINT_ALPHABET.slice(0, count);
  let prefixes = 1;
  while (prefixes < size && size - prefixes + prefixes * size < count) prefixes++;
  const singles = HINT_ALPHABET.slice(0, size - prefixes);
  const pairs = HINT_ALPHABET.slice(size - prefixes).flatMap((first) =>
    HINT_ALPHABET.map((second) => first + second),
  );
  return [...singles, ...pairs].slice(0, count);
}

const SAME_LINE_PX = 4;

function inReadingOrder<T extends { readonly rect: { left: number; top: number } }>(
  items: readonly T[],
): T[] {
  return items.toSorted((a, b) =>
    Math.abs(a.rect.top - b.rect.top) > SAME_LINE_PX
      ? a.rect.top - b.rect.top
      : a.rect.left - b.rect.left,
  );
}

const BADGE_HEIGHT = 16;
const BADGE_GAP = 2;
export const hintBadgeWidth = (label: string) => 8 + label.length * 7;

/** Moves a badge right, past the badges before it, until it overlaps none. */
export function placeHintBadges(
  hints: readonly { readonly label: string; readonly rect: { left: number; top: number } }[],
): { left: number; top: number }[] {
  const placed: { left: number; top: number; right: number }[] = [];
  return hints.map(({ label, rect }) => {
    const width = hintBadgeWidth(label);
    let left = rect.left;
    for (;;) {
      const blocking = placed.find(
        (other) =>
          Math.abs(other.top - rect.top) < BADGE_HEIGHT &&
          left < other.right + BADGE_GAP &&
          left + width + BADGE_GAP > other.left,
      );
      if (!blocking) break;
      left = blocking.right + BADGE_GAP;
    }
    placed.push({ left, top: rect.top, right: left + width });
    return { left, top: rect.top };
  });
}

/** Markdown that renders as the link alone, through the same renderer and click handlers. */
export function chatLinkMarkdown(link: Pick<OrchestrationV2ThreadLink, "href" | "code">): string {
  if (link.code) return codeSpan(link.href);
  const destination = link.href
    .replace(/\\(?=[!-/:-@[-`{-~])/g, "\\\\")
    .replace(/[<>]/g, "\\$&")
    .replace(/\r?\n/g, "%0A");
  return `[link](<${destination}>)`;
}

function codeSpan(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longestRun + 1);
  const needsPadding = /^`|`$|^ .* $/.test(text);
  return needsPadding ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

const CHAT_LINK_ATTRIBUTE = "data-chat-link";
const CHAT_LINK_SCOPE_ATTRIBUTE = "data-chat-link-scope";

export function findChatLinkScope(threadKey: string, ownerDocument: Document): HTMLElement | null {
  return ownerDocument.querySelector<HTMLElement>(
    `[${CHAT_LINK_SCOPE_ATTRIBUTE}="${CSS.escape(threadKey)}"]`,
  );
}

function clickableTarget(marker: Element): HTMLElement | null {
  return marker.querySelector<HTMLElement>("a[href], button");
}

function visibleRect(element: HTMLElement, viewport: DOMRect): DOMRect | null {
  for (const rect of element.getClientRects()) {
    if (rect.width === 0 || rect.height === 0) continue;
    const x = rect.left + Math.min(rect.width / 2, 6);
    const y = rect.top + rect.height / 2;
    if (x < viewport.left || x > viewport.right || y < viewport.top || y > viewport.bottom)
      continue;
    const hit = element.ownerDocument.elementFromPoint(x, y);
    if (hit && element.contains(hit)) return rect;
  }
  return null;
}

/** Links in the conversation's messages that can be seen and clicked right now, labelled in reading order. */
export function collectChatLinkHints(conversation: HTMLElement): ChatLinkHintTarget[] {
  const viewport = conversation.getBoundingClientRect();
  const visible = [
    ...conversation.querySelectorAll(`[data-timeline-row-kind="message"] [${CHAT_LINK_ATTRIBUTE}]`),
  ].flatMap((marker) => {
    if (marker.closest("pre")) return [];
    const element = clickableTarget(marker);
    const rect = element ? visibleRect(element, viewport) : null;
    return element && rect ? [{ element, rect: { left: rect.left, top: rect.top } }] : [];
  });
  const ordered = inReadingOrder(visible);
  const labels = chatLinkHintLabels(ordered.length);
  return ordered.slice(0, labels.length).map((target, index) => ({
    ...target,
    label: labels[index]!,
  }));
}

/** The hint's link is still where its badge points. */
export function isHintTargetInPlace(target: ChatLinkHintTarget): boolean {
  if (!target.element.isConnected) return false;
  return [...target.element.getClientRects()].some(
    (rect) =>
      Math.abs(rect.left - target.rect.left) < 1 && Math.abs(rect.top - target.rect.top) < 1,
  );
}

export function findChatLinkTarget(container: Element): HTMLElement | null {
  const marker = container.querySelector(`[${CHAT_LINK_ATTRIBUTE}]`);
  return marker ? clickableTarget(marker) : null;
}

/** Links whose text or address holds the query's letters in order, in their given order. */
export function matchingChatLinks(
  links: readonly OrchestrationV2ThreadLink[],
  query: string,
): OrchestrationV2ThreadLink[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...links];
  return links.filter(
    (link) =>
      scoreSubsequenceMatch(link.label.toLowerCase(), needle) !== null ||
      scoreSubsequenceMatch(link.href.toLowerCase(), needle) !== null,
  );
}
