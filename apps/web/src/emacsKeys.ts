import { isMacPlatform } from "@t3tools/shared/keybindings";
import { getClientSettings } from "./hooks/useSettings";
import { isEditableFocused } from "./lib/editableFocus";
import { isTerminalFocused } from "./lib/terminalFocus";

type CaretMove = readonly ["forward" | "backward", "line" | "character" | "lineboundary"];
const EMACS_KEYS: Record<string, { key: string; move: CaretMove }> = {
  n: { key: "ArrowDown", move: ["forward", "line"] },
  p: { key: "ArrowUp", move: ["backward", "line"] },
  f: { key: "ArrowRight", move: ["forward", "character"] },
  b: { key: "ArrowLeft", move: ["backward", "character"] },
  a: { key: "Home", move: ["backward", "lineboundary"] },
  e: { key: "End", move: ["forward", "lineboundary"] },
};
const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

export function installEmacsKeys(
  target: Window,
  options: { platform?: string; isEnabled?: () => boolean } = {},
) {
  if (isMacPlatform(options.platform ?? navigator.platform)) return () => {};
  const isEnabled = options.isEnabled ?? (() => getClientSettings().emacsKeysEnabled);
  let prefixTarget: EventTarget | null = null;
  let replay: KeyboardEvent | null = null;

  function clearPrefix() {
    prefixTarget = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event === replay || MODIFIER_KEYS.has(event.key)) return;
    const prefixed = prefixTarget !== null && prefixTarget === event.target;
    clearPrefix();
    if (
      event.shiftKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing ||
      event.keyCode === 229
    )
      return;
    if ((!event.ctrlKey && !prefixed) || !isEnabled() || isTerminalFocused()) return;
    const field = event.composedPath()[0];
    if (!field || !isEditableFocused(field)) return;
    const key = event.key.toLowerCase();
    const binding = EMACS_KEYS[key];
    if (prefixed && event.key === "Escape") return claim(event);
    if (!binding && key !== "j") return;
    if (prefixed && event.ctrlKey && !event.repeat) return;
    claim(event);
    if (key === "j" && (!prefixed || event.repeat)) {
      prefixTarget = event.target;
      return;
    }

    // Synthetic keys reach widgets but have no browser default action.
    replay = new KeyboardEvent("keydown", {
      key: prefixed ? key : binding!.key,
      ctrlKey: prefixed,
      repeat: event.repeat,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    const unhandled = field.dispatchEvent(replay);
    replay = null;
    if (!unhandled) return;
    if (prefixed) {
      if (key === "a") target.document.execCommand("selectAll");
    } else if (binding) {
      target.getSelection()?.modify("move", ...binding.move);
    }
  }

  target.addEventListener("keydown", onKeyDown, true);
  target.addEventListener("blur", clearPrefix, true);
  return () => {
    target.removeEventListener("keydown", onKeyDown, true);
    target.removeEventListener("blur", clearPrefix, true);
  };
}

function claim(event: KeyboardEvent) {
  event.preventDefault();
  event.stopImmediatePropagation();
}
