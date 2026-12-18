import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { OwnerWindowContext } from "../../lib/ownerWindow";
import { toastManager } from "../ui/toast";
import { ChatLinkHints } from "./ChatLinkHints";
import { requestChatLinkHints, useChatLinksStore } from "./chatLinks";

const THREAD_KEY = "environment:thread";

function Conversation(props: { links: number; onOpen: (index: number) => void }) {
  return (
    <>
      <input aria-label="Draft" />
      <div data-chat-link-scope={THREAD_KEY} style={{ height: 300, overflow: "hidden" }}>
        <p data-timeline-row-kind="message">
          {Array.from({ length: props.links }, (_, index) => (
            <span key={index} data-chat-link="" className="contents">
              <a
                href={`#link-${index}`}
                onClick={(event) => {
                  event.preventDefault();
                  props.onOpen(index);
                }}
              >
                link {index}
              </a>{" "}
            </span>
          ))}
        </p>
        <p data-timeline-row-kind="message" style={{ marginTop: 600 }}>
          <span data-chat-link="" className="contents">
            <a href="#below">below the fold</a>
          </span>
        </p>
      </div>
      <ChatLinkHints threadKey={THREAD_KEY} />
    </>
  );
}

function setup() {
  useChatLinksStore.setState({ kind: "closed" }, true);
}

async function showHints(links: number) {
  const onOpen = vi.fn<(index: number) => void>();
  await using stack = new AsyncDisposableStack();
  const screen = stack.use(await render(<Conversation links={links} onOpen={onOpen} />));
  const draft = screen.getByRole("textbox", { name: "Draft" });
  await userEvent.click(draft);
  requestChatLinkHints(THREAD_KEY);
  await expect.element(page.getByTestId("chat-link-hints")).toBeVisible();
  stack.move();
  return { screen, draft, onOpen };
}

describe("ChatLinkHints", () => {
  it("opens the link whose letters are typed, and never types them into the draft", async () => {
    setup();
    const { screen, draft, onOpen } = await showHints(30);
    await using _screen = screen;
    expect(useChatLinksStore.getState()).toMatchObject({ kind: "hints" });
    const state = useChatLinksStore.getState();
    const labels = state.kind === "hints" ? state.targets.map((target) => target.label) : [];
    expect(labels).toHaveLength(30);
    expect(labels.slice(24)).toEqual(["n", "ma", "ms", "md", "mf", "mg"]);

    await userEvent.keyboard("ms");

    expect(onOpen.mock.calls).toEqual([[26]]);
    expect(useChatLinksStore.getState()).toEqual({ kind: "closed" });
    await expect.element(draft).toHaveValue("");
  });

  it("cancels on Escape without touching the draft or opening anything", async () => {
    setup();
    const { screen, draft, onOpen } = await showHints(3);
    await using _screen = screen;
    await userEvent.keyboard("{Escape}");
    expect(useChatLinksStore.getState()).toEqual({ kind: "closed" });
    expect(onOpen).not.toHaveBeenCalled();
    await expect.element(draft).toHaveValue("");
    await expect.element(page.getByTestId("chat-link-hints")).not.toBeInTheDocument();
  });

  it("opens nothing once its link has moved", async () => {
    setup();
    const { screen, onOpen } = await showHints(3);
    await using _screen = screen;
    screen.container.querySelector<HTMLElement>("[data-chat-link-scope]")!.style.paddingTop =
      "40px";
    await userEvent.keyboard("a");
    expect(onOpen).not.toHaveBeenCalled();
    expect(useChatLinksStore.getState()).toEqual({ kind: "closed" });
  });

  it("cancels when the chat scrolls, but not when something beside it does", async () => {
    setup();
    const { screen, draft } = await showHints(3);
    await using _screen = screen;
    draft.element().dispatchEvent(new Event("scroll"));
    expect(useChatLinksStore.getState()).toMatchObject({ kind: "hints" });
    screen.container.querySelector("[data-chat-link-scope]")!.dispatchEvent(new Event("scroll"));
    expect(useChatLinksStore.getState()).toEqual({ kind: "closed" });
  });

  it("says so instead of showing hints when no link is in view", async () => {
    setup();
    await using _screen = await render(<Conversation links={0} onOpen={() => {}} />);
    using toast = vi.spyOn(toastManager, "add");
    requestChatLinkHints(THREAD_KEY);
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "No visible links" })),
    );
    await expect.element(page.getByTestId("chat-link-hints")).not.toBeInTheDocument();
    expect(useChatLinksStore.getState()).toEqual({ kind: "closed" });
  });

  it("finds the chat in the window that shows it", async () => {
    setup();
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:0;top:0;width:400px;height:300px";
    const loaded = Promise.withResolvers<void>();
    frame.addEventListener("load", () => loaded.resolve(), { once: true });
    document.body.append(frame);
    using _frame = { [Symbol.dispose]: () => frame.remove() };
    await loaded.promise;
    const popout = frame.contentWindow!;
    await using _screen = await render(
      <OwnerWindowContext value={popout}>
        {createPortal(<Conversation links={3} onOpen={() => {}} />, popout.document.body)}
      </OwnerWindowContext>,
    );
    const kinds: string[] = [];
    using _watch = {
      [Symbol.dispose]: useChatLinksStore.subscribe((state) => kinds.push(state.kind)),
    };
    requestChatLinkHints(THREAD_KEY);
    await vi.waitFor(() => expect(kinds).toContain("hints"));
  });
});
