import { useSyncExternalStore } from "react";

import { isElectron } from "../env";
import { createHardwareKeyboardStore, createSoftwareKeyboardStore } from "../lib/softwareKeyboard";
import { useMediaQuery } from "./useMediaQuery";

const browserWindow = typeof window === "undefined" ? undefined : window;
// A fine primary pointer comes with a hardware keyboard, and a window resize there is no keyboard.
const hasHardwareKeyboard = browserWindow?.matchMedia("(pointer: fine)").matches === true;

export const hasNoSoftwareKeyboard = isElectron || hasHardwareKeyboard;

const store = createSoftwareKeyboardStore(browserWindow, hasNoSoftwareKeyboard);
const hardwareKeyboard = createHardwareKeyboardStore(isElectron ? undefined : browserWindow);

function getServerSnapshot() {
  return false;
}

export function useSoftwareKeyboardOpen() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
}

/**
 * Whether this client types on a software keyboard: a touch-first browser, never the desktop app,
 * until a key with a physical code shows a hardware keyboard. A desktop browser's primary pointer
 * stays fine on a touchscreen laptop, and Android's stays coarse in desktop-site mode.
 */
export function useHasSoftwareKeyboard() {
  const isTouchFirst = useMediaQuery({ pointer: "coarse" });
  const hasSeenHardwareKeyboard = useSyncExternalStore(
    hardwareKeyboard.subscribe,
    hardwareKeyboard.getSnapshot,
    getServerSnapshot,
  );
  return isTouchFirst && !isElectron && !hasSeenHardwareKeyboard;
}
