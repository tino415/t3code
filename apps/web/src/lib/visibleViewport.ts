import { KEYBOARD_THRESHOLD } from "./softwareKeyboard";

type ViewportMeasure = {
  readonly pageHeight: number;
  readonly visibleHeight: number;
  readonly visibleTop: number;
  readonly scale: number;
};

type AppBox = { readonly height: number; readonly top: number };

export function syncAppBoxToVisibleViewport(win: Window, root: HTMLElement) {
  const viewport = win.visualViewport;
  if (!viewport) return;
  let written: AppBox | undefined;

  const apply = () => {
    const box = appBoxForKeyboardOverlay({
      pageHeight: win.innerHeight,
      visibleHeight: viewport.height,
      visibleTop: viewport.offsetTop,
      scale: viewport.scale,
    });
    if (sameBox(box, written)) return;
    written = box;
    if (box) {
      // #root pads its top by the safe-area inset, which the box has to leave room for.
      root.style.setProperty("--app-height", `calc(${box.height}px - env(safe-area-inset-top))`);
      root.style.setProperty("--app-top", `${box.top}px`);
    } else {
      root.style.removeProperty("--app-height");
      root.style.removeProperty("--app-top");
    }
  };

  viewport.addEventListener("resize", apply);
  viewport.addEventListener("scroll", apply);
  apply();
}

export function appBoxForKeyboardOverlay(measure: ViewportMeasure): AppBox | undefined {
  const unzoomedVisibleHeight = measure.visibleHeight * measure.scale;
  if (measure.pageHeight - unzoomedVisibleHeight <= KEYBOARD_THRESHOLD) return undefined;
  const pinchZoomed = Math.abs(measure.scale - 1) > 0.01;
  // A zoomed page is panned by the user, so the app holds still to be panned across.
  return { height: unzoomedVisibleHeight, top: pinchZoomed ? 0 : measure.visibleTop };
}

function sameBox(a: AppBox | undefined, b: AppBox | undefined) {
  return a?.height === b?.height && a?.top === b?.top;
}
