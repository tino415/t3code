import type { PendingModifier } from "@t3tools/client-runtime/terminal-input";
import type { PointerEvent } from "react";
import { Button } from "~/components/ui/button";
import { Toggle } from "~/components/ui/toggle";

export interface TerminalKeyPress {
  readonly key: string;
  readonly code: string;
}

interface BarKey extends TerminalKeyPress {
  readonly label: string;
  readonly name: string;
}

const LEADING_KEYS: ReadonlyArray<BarKey> = [
  { label: "esc", name: "Escape", key: "Escape", code: "Escape" },
  { label: "tab", name: "Tab", key: "Tab", code: "Tab" },
];

const ARROW_KEYS: ReadonlyArray<BarKey> = [
  { label: "←", name: "Left arrow", key: "ArrowLeft", code: "ArrowLeft" },
  { label: "↑", name: "Up arrow", key: "ArrowUp", code: "ArrowUp" },
  { label: "↓", name: "Down arrow", key: "ArrowDown", code: "ArrowDown" },
  { label: "→", name: "Right arrow", key: "ArrowRight", code: "ArrowRight" },
];

const MODIFIERS: ReadonlyArray<{ readonly label: string; readonly modifier: PendingModifier }> = [
  { label: "ctrl", modifier: "ctrl" },
  { label: "alt", modifier: "meta" },
];

// Cancelling pointerdown keeps focus, and with it the phone keyboard, in the terminal.
function keepTerminalFocus(event: PointerEvent) {
  event.preventDefault();
}

export function TerminalKeyBar(props: {
  armedModifier: PendingModifier | null;
  onToggleModifier: (modifier: PendingModifier) => void;
  onPressKey: (press: TerminalKeyPress) => void;
}) {
  const keyButton = (barKey: BarKey) => (
    <Button
      key={barKey.code}
      variant="outline"
      size="sm"
      aria-label={barKey.name}
      onPointerDown={keepTerminalFocus}
      onClick={() => props.onPressKey(barKey)}
    >
      {barKey.label}
    </Button>
  );
  return (
    <div className="grid shrink-0 grid-cols-8 gap-1 border-t border-border bg-background p-1">
      {LEADING_KEYS.map(keyButton)}
      {MODIFIERS.map(({ label, modifier }) => (
        <Toggle
          key={modifier}
          variant="outline"
          size="sm"
          pressed={props.armedModifier === modifier}
          onPressedChange={() => props.onToggleModifier(modifier)}
          onPointerDown={keepTerminalFocus}
        >
          {label}
        </Toggle>
      ))}
      {ARROW_KEYS.map(keyButton)}
    </div>
  );
}
