import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { type EnvironmentId, RunId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import {
  selectActiveRightPanelSurface,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../rightPanelStore";
import { useCloseOnHistoryBack } from "./useCloseOnHistoryBack";
import { planPanelHistoryWrite, useRightPanelHistory } from "./useRightPanelHistory";

const ref = scopeThreadRef("environment-one" as EnvironmentId, ThreadId.make("thread-one"));
const THREAD_PATH = "/environment-one/thread-one";

function Harness({
  sheet = false,
  projectId = "project-one",
}: {
  sheet?: boolean;
  projectId?: string | null;
}) {
  useRightPanelHistory({ threadRef: ref, projectId, sheet, enabled: true });
  return null;
}

function SheetHarness() {
  useRightPanelHistory({ threadRef: ref, projectId: "project-one", sheet: true, enabled: true });
  const isOpen = useRightPanelStore(
    (state) => selectThreadRightPanelState(state.byThreadKey, ref).isOpen,
  );
  useCloseOnHistoryBack(isOpen, () => useRightPanelStore.getState().close(ref));
  return null;
}

function DialogHarness({ dialogOpen }: { dialogOpen: boolean }) {
  useRightPanelHistory({ threadRef: ref, projectId: "project-one", sheet: false, enabled: true });
  useCloseOnHistoryBack(dialogOpen, () => {});
  return null;
}

const panelState = () =>
  selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, ref);
const activeId = () =>
  selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, ref)?.id;

function resetStore() {
  useRightPanelStore.setState({
    byThreadKey: {},
    userActionRevisionByThreadKey: {},
    closeRevisionByThreadKey: {},
  });
}

describe("right panel history", () => {
  it("steps Back through tab switches, then closes the panel", async () => {
    resetStore();
    await using screen = await render(<Harness />, { router: THREAD_PATH });
    const history = screen.router!.history;
    const store = useRightPanelStore.getState();

    store.openFile(ref, "a.ts");
    store.openFile(ref, "b.ts");
    store.activateSurface(ref, "file:a.ts");
    await vi.waitFor(() => expect(history.location.search).toContain("panel=file"));

    history.back();
    await vi.waitFor(() => expect(activeId()).toBe("file:b.ts"));
    history.back();
    await vi.waitFor(() => expect(activeId()).toBe("file:a.ts"));
    history.back();
    await vi.waitFor(() => expect(panelState().isOpen).toBe(false));
  });

  it("keeps a pull request link the thread cannot open yet", async () => {
    resetStore();
    await using screen = await render(<Harness projectId={null} />, {
      router: `${THREAD_PATH}?panel=pr%3Ao%2Fr%2F12`,
    });
    await vi.waitFor(() => expect(screen.router!.history.location.search).toContain("panel="));
    await vi.waitFor(() => expect(panelState().isOpen).toBe(false));
  });

  it("does not reopen a tab that was closed", async () => {
    resetStore();
    await using screen = await render(<Harness />, { router: THREAD_PATH });
    const history = screen.router!.history;
    const store = useRightPanelStore.getState();

    store.openFile(ref, "a.ts");
    store.openFile(ref, "b.ts");
    store.closeSurface(ref, "file:b.ts");
    history.back();
    await vi.waitFor(() => expect(history.location.search).toContain("b.ts"));
    await vi.waitFor(() =>
      expect(panelState().surfaces.map((surface) => surface.id)).toEqual(["file:a.ts"]),
    );
  });

  it("opens the panel named by a link on load", async () => {
    resetStore();
    await using screen = await render(<Harness />, {
      router: `${THREAD_PATH}?panel=file%3Aa.ts&line=4`,
    });
    expect(screen.router).toBeDefined();
    await vi.waitFor(() => expect(activeId()).toBe("file:a.ts"));
    await vi.waitFor(() => expect(panelState().isOpen).toBe(true));
  });
  it("keeps a phone sheet closed after its close button", async () => {
    resetStore();
    await using screen = await render(<SheetHarness />, { router: THREAD_PATH });
    const history = screen.router!.history;

    useRightPanelStore.getState().openFile(ref, "a.ts");
    await vi.waitFor(() => expect(history.location.state.__TSR_index).toBe(1));
    useRightPanelStore.getState().close(ref);
    await vi.waitFor(() => expect(history.location.state.__TSR_index).toBe(0));
    await vi.waitFor(() => expect(panelState().isOpen).toBe(false));
  });

  it("keeps a tab opened from a dialog after the dialog closes", async () => {
    resetStore();
    await using screen = await render(<DialogHarness dialogOpen={false} />, {
      router: THREAD_PATH,
    });
    const history = screen.router!.history;

    useRightPanelStore.getState().openFile(ref, "a.ts");
    await screen.rerender(<DialogHarness dialogOpen />);
    useRightPanelStore.getState().openFile(ref, "b.ts");
    await screen.rerender(<DialogHarness dialogOpen={false} />);
    await vi.waitFor(() => expect(history.location.state.__TSR_index).toBe(2));
    await vi.waitFor(() => expect(activeId()).toBe("file:b.ts"));
    await vi.waitFor(() => expect(history.location.search).toContain("b.ts"));
  });

  it("opens a pull request link once the project hydrates, after an agent opened the diff", async () => {
    resetStore();
    await using screen = await render(<Harness projectId={null} />, {
      router: `${THREAD_PATH}?panel=pr%3Ao%2Fr%2F12`,
    });
    const store = useRightPanelStore.getState();
    store.openProactive(
      ref,
      { kind: "diff", turnId: RunId.make("turn-1") },
      store.getUserActionRevision(ref),
    );
    await vi.waitFor(() => expect(activeId()).toBe("diff"));

    await screen.rerender(<Harness projectId="project-one" />);
    await vi.waitFor(() =>
      expect(
        selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, ref)?.kind,
      ).toBe("pull-request"),
    );
  });

  it("keeps the panel open on Back to an entry the thread was reopened at", async () => {
    resetStore();
    await using screen = await render(<Harness />, { router: THREAD_PATH });
    const router = screen.router!;

    useRightPanelStore.getState().openFile(ref, "a.ts");
    await router.navigate({ href: THREAD_PATH });
    useRightPanelStore.getState().openFile(ref, "b.ts");
    router.history.back();
    await vi.waitFor(() => expect(activeId()).toBe("file:a.ts"));
    await vi.waitFor(() => expect(panelState().isOpen).toBe(true));
  });

  it("writes a pull request's detail tab into the URL", async () => {
    resetStore();
    await using screen = await render(<Harness />, { router: THREAD_PATH });
    const history = screen.router!.history;
    const store = useRightPanelStore.getState();

    store.openPullRequest(ref, { projectId: "project-one", repository: "o/r", number: 12 });
    store.setPullRequestDetailTab(ref, activeId()!, "code");
    await vi.waitFor(() => expect(history.location.search).toContain("tab=code"));
  });
});

describe("planPanelHistoryWrite", () => {
  const closed = { activeSurfaceId: null, isOpen: false };
  const open = { activeSurfaceId: "diff", isOpen: true };

  it.each([
    ["a user tab switch", open, { ...open, activeSurfaceId: "files" }, true, false, "push"],
    ["a user open", closed, open, true, false, "push"],
    ["an agent open", closed, open, false, false, "replace"],
    ["a sheet open", closed, open, true, true, "replace"],
    ["a sheet tab switch", open, { ...open, activeSurfaceId: "files" }, true, true, "push"],
    ["no change", open, open, true, false, "none"],
  ] as const)("%s is a %s", (_name, before, after, userAction, sheet, expected) => {
    expect(planPanelHistoryWrite({ before, after, userAction, sheet })).toBe(expected);
  });
});
