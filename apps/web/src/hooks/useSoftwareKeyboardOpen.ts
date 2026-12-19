import { useSyncExternalStore } from "react";

import { isElectron } from "../env";
import { createSoftwareKeyboardStore } from "../lib/softwareKeyboard";

const browserWindow = typeof window === "undefined" ? undefined : window;
// A fine primary pointer comes with a hardware keyboard, and a window resize there is no keyboard.
const hasHardwareKeyboard = browserWindow?.matchMedia("(pointer: fine)").matches === true;

export const hasNoSoftwareKeyboard = isElectron || hasHardwareKeyboard;

const store = createSoftwareKeyboardStore(browserWindow, hasNoSoftwareKeyboard);

function getServerSnapshot() {
  return false;
}

export function useSoftwareKeyboardOpen() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
}
