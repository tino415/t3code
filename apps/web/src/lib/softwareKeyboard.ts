type VirtualKeyboard = EventTarget & {
  readonly boundingRect: Pick<DOMRectReadOnly, "height">;
  readonly overlaysContent: boolean;
};

type KeyboardWindow = Pick<Window, "innerHeight" | "visualViewport"> & {
  readonly navigator: Navigator & { readonly virtualKeyboard?: VirtualKeyboard };
};

type ViewportSize = { readonly width: number; readonly height: number };

export const KEYBOARD_THRESHOLD = 150;

function scaledSize(viewport: VisualViewport): ViewportSize {
  return { width: viewport.width * viewport.scale, height: viewport.height * viewport.scale };
}

export function createSoftwareKeyboardStore(win: KeyboardWindow | undefined, isDesktop: boolean) {
  const listeners = new Set<() => void>();
  let viewportOpen = false;
  const viewport = isDesktop ? undefined : win?.visualViewport;
  const keyboard = isDesktop ? undefined : win?.navigator.virtualKeyboard;
  // innerHeight shrinks with the keyboard under interactive-widget=resizes-content,
  // so only the tallest height seen at this width tells a keyboard apart.
  let tallest: ViewportSize | undefined =
    viewport && win ? { width: scaledSize(viewport).width, height: win.innerHeight } : undefined;

  const getSnapshot = () => {
    // Chromium can expose the API while withholding geometry outside overlay mode.
    // Keep the browser's automatic viewport resizing instead of enabling overlays.
    if (keyboard && (keyboard.overlaysContent || keyboard.boundingRect.height > 0)) {
      return keyboard.boundingRect.height > 0;
    }
    return viewportOpen;
  };

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const measureViewport = (openAfterRotation: boolean) => {
    if (!viewport || !tallest) return;
    const current = scaledSize(viewport);
    const widthChangeInCssPixels = Math.abs(current.width - tallest.width) / viewport.scale;
    const rotated = widthChangeInCssPixels > 1;
    if (rotated) {
      tallest = current;
      viewportOpen = openAfterRotation;
      return;
    }
    tallest = { ...tallest, height: Math.max(tallest.height, current.height) };
    viewportOpen = tallest.height - current.height > KEYBOARD_THRESHOLD;
  };

  const onViewportResize = () => {
    measureViewport(viewportOpen);
    notify();
  };

  const subscribe = (listener: () => void) => {
    if (isDesktop || !win) return () => {};
    if (listeners.size === 0) {
      // A composer can mount after the keyboard has already opened.
      measureViewport(false);
      viewport?.addEventListener("resize", onViewportResize);
      keyboard?.addEventListener("geometrychange", notify);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        viewport?.removeEventListener("resize", onViewportResize);
        keyboard?.removeEventListener("geometrychange", notify);
      }
    };
  };

  return { getSnapshot, subscribe };
}

// A software keyboard's keys have no physical key behind them, so their `code` is empty. Only
// letters and digits count: page turners and remotes send arrow and page keys with a code.
const TYPING_KEY_CODE = /^(Key|Digit)/;

export function createHardwareKeyboardStore(
  win: Pick<Window, "addEventListener" | "removeEventListener"> | undefined,
) {
  const listeners = new Set<() => void>();
  let seen = false;

  const onKeydown = (event: KeyboardEvent) => {
    if (!TYPING_KEY_CODE.test(event.code)) return;
    seen = true;
    win?.removeEventListener("keydown", onKeydown, true);
    for (const listener of listeners) listener();
  };

  const subscribe = (listener: () => void) => {
    if (!seen && listeners.size === 0) win?.addEventListener("keydown", onKeydown, true);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) win?.removeEventListener("keydown", onKeydown, true);
    };
  };

  return { getSnapshot: () => seen, subscribe };
}
