import { describe, expect, it, vi } from "vite-plus/test";

import { createHardwareKeyboardStore, createSoftwareKeyboardStore } from "./softwareKeyboard";

function fixture(
  options: {
    native?: boolean;
    overlay?: boolean;
    desktop?: boolean;
    innerHeightFollowsViewport?: boolean;
  } = {},
) {
  const viewport = Object.assign(new EventTarget(), { width: 390, height: 844, scale: 1 });
  const keyboard = Object.assign(new EventTarget(), {
    boundingRect: { height: 0 },
    overlaysContent: options.overlay ?? false,
  });
  const win = {
    innerHeight: 844,
    visualViewport: viewport,
    navigator: options.native ? { virtualKeyboard: keyboard } : {},
  };
  const store = createSoftwareKeyboardStore(win as unknown as Window, options.desktop ?? false);
  const resize = (height: number, width = viewport.width, scale = viewport.scale) => {
    Object.assign(viewport, { height, width, scale });
    if (options.innerHeightFollowsViewport) win.innerHeight = height * scale;
    viewport.dispatchEvent(new Event("resize"));
  };
  const geometry = (height: number) => {
    keyboard.boundingRect.height = height;
    keyboard.dispatchEvent(new Event("geometrychange"));
  };
  return { store, viewport, keyboard, win, resize, geometry };
}

describe("software keyboard detection", () => {
  it("follows native keyboard geometry even when the viewport does not resize", () => {
    const { store, geometry } = fixture({ native: true, overlay: true });
    const observed: boolean[] = [];
    const unsubscribe = store.subscribe(() => observed.push(store.getSnapshot()));
    expect(store.getSnapshot()).toBe(false);

    geometry(300);
    expect(store.getSnapshot()).toBe(true);
    geometry(0);
    expect(store.getSnapshot()).toBe(false);
    expect(observed).toEqual([true, false]);

    unsubscribe();
    geometry(300);
    expect(observed).toEqual([true, false]);
  });

  it.each([{ native: false }, { native: true }, { innerHeightFollowsViewport: true }])(
    "falls back to viewport changes: %o",
    (options) => {
      const { store, resize, keyboard } = fixture(options);
      const unsubscribe = store.subscribe(() => {});

      resize(500);
      expect(store.getSnapshot()).toBe(true);
      resize(550);
      expect(store.getSnapshot()).toBe(true);
      resize(844);
      expect(store.getSnapshot()).toBe(false);
      expect(keyboard.overlaysContent).toBe(false);
      unsubscribe();
    },
  );

  // regression: #21763 composer Enter sent instead of inserting a newline on software keyboards
  it.each([false, true])(
    "detects a docked keyboard when subscribing after it has opened, innerHeight follows viewport: %s",
    (innerHeightFollowsViewport) => {
      const { store, resize } = fixture({ innerHeightFollowsViewport });
      resize(500);
      const unsubscribe = store.subscribe(() => {});
      expect(store.getSnapshot()).toBe(true);
      resize(844);
      expect(store.getSnapshot()).toBe(false);
      unsubscribe();
    },
  );

  it.each([false, true])(
    "ignores small height changes such as the browser toolbar, innerHeight follows viewport: %s",
    (innerHeightFollowsViewport) => {
      const { store, resize } = fixture({ innerHeightFollowsViewport });
      const unsubscribe = store.subscribe(() => {});
      resize(750);
      expect(store.getSnapshot()).toBe(false);
      resize(700);
      expect(store.getSnapshot()).toBe(false);
      resize(400);
      expect(store.getSnapshot()).toBe(true);
      unsubscribe();
    },
  );

  it.each([false, true])(
    "does not mistake rotation for an open keyboard, innerHeight follows viewport: %s",
    (innerHeightFollowsViewport) => {
      const { store, resize, win } = fixture({ innerHeightFollowsViewport });
      const unsubscribe = store.subscribe(() => {});
      win.innerHeight = 390;
      resize(390, 844);
      expect(store.getSnapshot()).toBe(false);
      resize(200);
      expect(store.getSnapshot()).toBe(true);
      win.innerHeight = 844;
      resize(500, 390);
      expect(store.getSnapshot()).toBe(true);
      resize(844);
      expect(store.getSnapshot()).toBe(false);
      unsubscribe();
    },
  );

  it("bypasses both native geometry and viewport detection on desktop", () => {
    const { store, geometry, resize } = fixture({ native: true, overlay: true, desktop: true });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    geometry(300);
    resize(500);
    expect(store.getSnapshot()).toBe(false);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

describe("hardware keyboard detection", () => {
  const keydown = (code: string) => Object.assign(new Event("keydown"), { code });

  it("sees a hardware keyboard from the first letter or digit with a physical code, for good", () => {
    const win = new EventTarget();
    const store = createHardwareKeyboardStore(win as unknown as Window);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    win.dispatchEvent(keydown(""));
    win.dispatchEvent(keydown("PageDown"));
    expect(store.getSnapshot()).toBe(false);

    win.dispatchEvent(keydown("KeyA"));
    expect(store.getSnapshot()).toBe(true);
    expect(listener).toHaveBeenCalledOnce();

    win.dispatchEvent(keydown(""));
    expect(store.getSnapshot()).toBe(true);
    unsubscribe();
  });
});
