import type { KeybindingCommand } from "@t3tools/contracts/keybindings";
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
const PREFIX_COMMANDS = new Map<string, KeybindingCommand>([
  ["g", "chat.linkHints"],
  ["s", "chat.linkSearch"],
]);
const PREFIX_COMMAND_EVENT = "t3code:emacs-prefix-command";

export function installEmacsKeys(
  target: Window,
  options: { platform?: string; isEnabled?: () => boolean; android?: boolean } = {},
) {
  if (isMacPlatform(options.platform ?? navigator.platform)) return () => {};
  const isEnabled = options.isEnabled ?? (() => getClientSettings().emacsKeysEnabled);
  const android = options.android ?? /Android/i.test(navigator.userAgent);
  let prefixTarget: EventTarget | null = null;
  let replay: KeyboardEvent | null = null;

  function clearPrefix() {
    prefixTarget = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event === replay || MODIFIER_KEYS.has(event.key)) return;
    const prefixed = prefixTarget !== null && prefixTarget === event.target;
    clearPrefix();
    if (event.shiftKey || event.altKey || event.metaKey) return;
    // Android predictive typing marks hardware shortcuts as composing too.
    if (event.keyCode === 229 || (event.isComposing && !android)) return;
    if ((!event.ctrlKey && !prefixed) || !isEnabled() || isTerminalFocused()) return;
    const field = event.composedPath()[0];
    if (!field || !isEditableFocused(field) || field instanceof HTMLSelectElement) return;
    if (
      field instanceof HTMLInputElement &&
      !/^(text|search|email|url|password|tel|number)$/.test(field.type)
    )
      return;
    const key = event.key.toLowerCase();
    const binding = EMACS_KEYS[key];
    if (prefixed) {
      if (event.key === "Escape") return claim(event);
      const command = PREFIX_COMMANDS.get(key);
      if (command && !event.ctrlKey) {
        claim(event);
        field.dispatchEvent(new PrefixCommandEvent(command, event));
        return;
      }
      if (!binding && key !== "j") return;
      if (key === "j" && event.repeat) {
        prefixTarget = event.target;
        return claim(event);
      }
      if (event.ctrlKey) return;
      claim(event);
      if (dispatchKey(field, event, key, true) && key === "a") {
        target.document.execCommand("selectAll");
      }
      return;
    }
    if (key === "j") {
      prefixTarget = event.target;
      return claim(event);
    }
    if (!binding) return;
    claim(event);
    if (dispatchKey(field, event, binding.key, false)) {
      target.getSelection()?.modify("move", ...binding.move);
    }
  }

  function dispatchKey(field: EventTarget, event: KeyboardEvent, key: string, ctrlKey: boolean) {
    replay = new KeyboardEvent("keydown", {
      key,
      ctrlKey,
      repeat: event.repeat,
      bubbles: true,
      cancelable: true,
      composed: true,
    });
    const unhandled = field.dispatchEvent(replay);
    replay = null;
    return unhandled;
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

class PrefixCommandEvent extends Event {
  readonly command: KeybindingCommand;
  readonly keyEvent: KeyboardEvent;

  constructor(command: KeybindingCommand, keyEvent: KeyboardEvent) {
    super(PREFIX_COMMAND_EVENT, { bubbles: true, composed: true });
    this.command = command;
    this.keyEvent = keyEvent;
  }
}

export function subscribePrefixCommand(
  target: Window,
  listener: (command: KeybindingCommand, keyEvent: KeyboardEvent) => void,
) {
  const handler = (event: Event) => {
    if (event instanceof PrefixCommandEvent) listener(event.command, event.keyEvent);
  };
  target.addEventListener(PREFIX_COMMAND_EVENT, handler);
  return () => target.removeEventListener(PREFIX_COMMAND_EVENT, handler);
}
