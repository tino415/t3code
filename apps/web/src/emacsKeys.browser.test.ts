import { expect, it } from "vite-plus/test";
import { installEmacsKeys, subscribePrefixCommand } from "./emacsKeys";

function setup({ platform = "Linux", enabled = true, terminal = false, android = false } = {}) {
  const field = document.createElement("textarea");
  field.value = "line one\nline two\nline three";
  field.style.fontFamily = "monospace";
  if (terminal) field.dataset.terminalOwner = "drawer";
  document.body.append(field);
  field.focus();
  field.setSelectionRange(13, 13);
  const options = { platform, isEnabled: () => enabled, android };
  const uninstall = installEmacsKeys(window, options);
  const received: KeyboardEvent[] = [];
  const record = (event: KeyboardEvent) => received.push(event);
  window.addEventListener("keydown", record);
  return {
    field,
    received,
    press(key: string, ctrlKey = true) {
      const event = new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true, cancelable: true });
      field.dispatchEvent(event);
      return event;
    },
    [Symbol.dispose]() {
      window.removeEventListener("keydown", record);
      uninstall();
      field.remove();
    },
  };
}

it("moves by character, line and line boundary with no physical key code", () => {
  using fixture = setup();
  for (const [key, position] of [
    ["f", 14],
    ["b", 13],
    ["n", 22],
    ["p", 13],
    ["a", 9],
    ["e", 17],
  ] as const) {
    expect(fixture.press(key).defaultPrevented).toBe(true);
    expect(fixture.field.selectionStart).toBe(position);
    expect(fixture.field.selectionEnd).toBe(position);
  }
});

it("handles Android hardware shortcuts during predictive typing but leaves IME input alone", () => {
  using fixture = setup({ platform: "Linux armv81", android: true });
  for (const keyCode of [229, 70]) {
    const event = new KeyboardEvent("keydown", {
      key: "f",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      isComposing: true,
      keyCode,
    });
    fixture.field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(keyCode === 70);
  }
  expect(fixture.field.selectionStart).toBe(14);
});

it("lets a widget consume the arrow before moving the caret", () => {
  using fixture = setup();
  const keys: string[] = [];
  fixture.field.addEventListener("keydown", (event) => {
    keys.push(event.key);
    event.preventDefault();
    event.stopPropagation();
  });
  fixture.press("n");
  expect(keys).toEqual(["ArrowDown"]);
  expect(fixture.field.selectionStart).toBe(13);
  expect(fixture.received).toEqual([]);
});

it("replays the displaced shortcut once and passes through a held Ctrl", () => {
  using fixture = setup();
  fixture.press("j");
  fixture.press("n", false);
  expect(fixture.received).toHaveLength(1);
  expect(fixture.received[0]).toMatchObject({ key: "n", ctrlKey: true });
  expect(fixture.field.value).toBe("line one\nline two\nline three");
  fixture.press("j");
  const toggle = fixture.press("j");
  expect(fixture.received).toHaveLength(2);
  expect(fixture.received[1]).toBe(toggle);
});

it("starts the link commands after the prefix without typing the key", () => {
  using fixture = setup();
  const commands: string[] = [];
  using _subscription = {
    [Symbol.dispose]: subscribePrefixCommand(window, (c) => commands.push(c)),
  };
  for (const key of ["g", "s"]) {
    fixture.press("j");
    expect(fixture.press(key, false).defaultPrevented).toBe(true);
  }
  expect(commands).toEqual(["chat.linkHints", "chat.linkSearch"]);
  expect(fixture.received).toEqual([]);
  expect(fixture.field.value).toBe("line one\nline two\nline three");
  const plain = fixture.press("g", false);
  expect(plain.defaultPrevented).toBe(false);
  expect(commands).toHaveLength(2);
});

it("cancels the prefix on Escape and leaves unrelated keys alone", () => {
  using fixture = setup();
  fixture.press("j");
  fixture.press("Escape", false);
  expect(fixture.received).toEqual([]);
  fixture.press("n");
  expect(fixture.field.selectionStart).toBe(22);
  fixture.press("j");
  const plain = fixture.press("x", false);
  expect(fixture.received.at(-1)).toBe(plain);
  fixture.press("p");
  expect(fixture.field.selectionStart).toBe(13);
});

it.each([{ enabled: false }, { platform: "MacIntel" }, { terminal: true }])(
  "keeps the original Ctrl+N for %o",
  (options) => {
    using fixture = setup(options);
    const commands: string[] = [];
    using _subscription = {
      [Symbol.dispose]: subscribePrefixCommand(window, (c) => commands.push(c)),
    };
    const original = fixture.press("n");
    expect(fixture.received[0]).toBe(original);
    expect(original.defaultPrevented).toBe(false);
    expect(fixture.field.selectionStart).toBe(13);
    fixture.press("j");
    expect(fixture.press("g", false).defaultPrevented).toBe(false);
    expect(commands).toEqual([]);
  },
);
