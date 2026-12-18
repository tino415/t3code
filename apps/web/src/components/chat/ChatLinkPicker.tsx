import { useGT } from "gt-react";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2ThreadLink } from "@t3tools/contracts/orchestrationV2";
import { parseThreadLinkHref } from "@t3tools/shared/threadLinks";
import { FileTextIcon, LinkIcon, MessagesSquareIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readThreadShell } from "~/state/entities";
import { orchestrationEnvironment } from "~/state/orchestration";
import { useEnvironmentQuery } from "~/state/query";
import { primaryServerKeybindingsAtom } from "~/state/server";
import ChatMarkdown from "../ChatMarkdown";
import { ITEM_ICON_CLASS, type CommandPaletteActionItem } from "../CommandPalette.logic";
import { CommandPaletteContent } from "../CommandPaletteContent";
import { CommandPaletteResults } from "../CommandPaletteResults";
import { CommandDialog, CommandDialogPopup } from "../ui/command";
import { toastManager } from "../ui/toast";
import {
  closeChatLinks,
  closeChatLinksStillIn,
  chatLinkMarkdown,
  findChatLinkTarget,
  matchingChatLinks,
  openChatLink,
  useChatLinksStore,
} from "./chatLinks";

const OPEN_GIVE_UP_MS = 2_000;

export function ChatLinkSearch(props: {
  threadKey: string;
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const open = useChatLinksStore(
    (state) => state.kind === "search" && state.threadKey === props.threadKey,
  );
  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeChatLinks(props.threadKey);
      }}
    >
      {open ? <ShownSearch {...props} /> : null}
    </CommandDialog>
  );
}

function ShownSearch(props: {
  threadKey: string;
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const [atom] = useState(() =>
    orchestrationEnvironment.threadLinks({
      environmentId: props.environmentId,
      input: { threadId: props.threadId },
    }),
  );
  const gt = useGT();
  const result = useEnvironmentQuery(atom);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const [query, setQuery] = useState("");
  const [highlightedItemValue, setHighlightedItemValue] = useState<string | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a search left open on another thread must not reopen when that thread returns
  useEffect(() => () => closeChatLinksStillIn("search", props.threadKey), [props.threadKey]);
  const links = result.data?.links ?? [];
  const items = matchingChatLinks(links, query).map((link): CommandPaletteActionItem => ({
    kind: "action",
    value: `chat-link:${link.href}`,
    searchTerms: [link.label, link.href],
    title: chatLinkTitle(link, props.environmentId),
    description: link.href,
    icon: chatLinkIcon(link),
    run: async () => openChatLink(props.threadKey, link),
  }));
  const complete = result.data?.complete === true;
  const status = result.error
    ? gt`Some older messages could not be read, so this list may be partial.`
    : complete
      ? null
      : gt`Reading older messages…`;

  return (
    <CommandDialogPopup
      aria-label={gt`Open a link from this chat`}
      className="overflow-hidden"
      onBackdropPointerDown={() => closeChatLinks(props.threadKey)}
    >
      <CommandPaletteContent
        aria-label={gt`Open a link from this chat`}
        autoHighlight="always"
        escapeLabel={gt`Close`}
        footerActionLabel={gt`Open link`}
        footerTrailing={
          status ? <span className="text-muted-foreground text-xs">{status}</span> : null
        }
        inputProps={{ placeholder: gt`Search links in this chat…` }}
        mode="none"
        onItemHighlighted={(value) => {
          setHighlightedItemValue(typeof value === "string" ? value : null);
        }}
        onValueChange={(value) => {
          setHighlightedItemValue(null);
          setQuery(value);
        }}
        panelSize="tall-list"
        testId="chat-link-search"
        value={query}
      >
        <CommandPaletteResults
          groups={items.length > 0 ? [{ value: "chat-links", label: gt`Links`, items }] : []}
          highlightedItemValue={highlightedItemValue}
          isActionsOnly={false}
          keybindings={keybindings}
          onExecuteItem={(item) => {
            if (item.kind === "action") void item.run();
          }}
          emptyStateMessage={emptyMessage(gt, query, result.error, complete)}
        />
      </CommandPaletteContent>
    </CommandDialogPopup>
  );
}

function chatLinkTitle(link: OrchestrationV2ThreadLink, environmentId: EnvironmentId): string {
  if (link.label) return link.label;
  const thread = parseThreadLinkHref(link.href);
  if (!thread) return link.href;
  const ref = scopeThreadRef(thread.environmentId ?? environmentId, thread.threadId);
  return readThreadShell(ref)?.title ?? link.href;
}

function chatLinkIcon(link: OrchestrationV2ThreadLink) {
  if (parseThreadLinkHref(link.href)) return <MessagesSquareIcon className={ITEM_ICON_CLASS} />;
  if (link.code || !/^(?:https?:)?\/\//i.test(link.href))
    return <FileTextIcon className={ITEM_ICON_CLASS} />;
  return <LinkIcon className={ITEM_ICON_CLASS} />;
}

function emptyMessage(
  gt: ReturnType<typeof useGT>,
  query: string,
  error: string | null,
  complete: boolean,
): string {
  if (error) return gt`Could not read the links in this chat.`;
  if (!complete) return gt`Reading links…`;
  return query.trim() ? gt`No links match.` : gt`This chat has no links.`;
}

/** Opens a link picked from search through the chat's own renderer, so it behaves like a click. */
export function ChatLinkOpener(props: {
  threadKey: string;
  cwd: string | undefined;
  threadRef: ScopedThreadRef | undefined;
}) {
  const { threadKey } = props;
  const link = useChatLinksStore((state) =>
    state.kind === "opening" && state.threadKey === threadKey ? state.link : null,
  );
  const gt = useGT();
  const cannotOpenTitle = gt`This link cannot be opened`;
  const containerRef = useRef<HTMLDivElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the rendered link in the DOM, and drops the pick when the thread changes before it opens
  useEffect(() => {
    const container = containerRef.current;
    if (!link || !container) return;
    const click = (target: HTMLElement) => {
      closeChatLinks(threadKey);
      target.click();
    };
    const target = findChatLinkTarget(container);
    if (target) return click(target);
    const observer = new MutationObserver(() => {
      const rendered = findChatLinkTarget(container);
      if (!rendered) return;
      observer.disconnect();
      window.clearTimeout(giveUp);
      click(rendered);
    });
    const giveUp = window.setTimeout(() => {
      observer.disconnect();
      closeChatLinks(threadKey);
      toastManager.add({ type: "error", title: cannotOpenTitle });
    }, OPEN_GIVE_UP_MS);
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.clearTimeout(giveUp);
      closeChatLinksStillIn("opening", threadKey);
    };
  }, [link, threadKey, cannotOpenTitle]);
  if (!link) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed bottom-0 left-1/2 opacity-0"
      ref={containerRef}
    >
      <ChatMarkdown text={chatLinkMarkdown(link)} cwd={props.cwd} threadRef={props.threadRef} />
    </div>
  );
}
