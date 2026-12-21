import type { PendingModifier } from "@t3tools/client-runtime/mobile-terminal-input";
import { useGT } from "gt-react";
import type { PointerEvent } from "react";
import { Button } from "~/components/ui/button";
import { Toggle } from "~/components/ui/toggle";

export interface TerminalKeyPress {
  readonly key: string;
  readonly code: string;
}

interface BarKey extends TerminalKeyPress {
  readonly cap: string;
  readonly name: string;
}

const MODIFIERS: ReadonlyArray<{ readonly cap: string; readonly modifier: PendingModifier }> = [
  { cap: "ctrl", modifier: "ctrl" },
  { cap: "alt", modifier: "meta" },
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
  const gt = useGT();
  const leadingKeys: ReadonlyArray<BarKey> = [
    { cap: "esc", name: gt`Escape`, key: "Escape", code: "Escape" },
    { cap: "tab", name: gt`Tab`, key: "Tab", code: "Tab" },
  ];
  const arrowKeys: ReadonlyArray<BarKey> = [
    { cap: "←", name: gt`Left arrow`, key: "ArrowLeft", code: "ArrowLeft" },
    { cap: "↑", name: gt`Up arrow`, key: "ArrowUp", code: "ArrowUp" },
    { cap: "↓", name: gt`Down arrow`, key: "ArrowDown", code: "ArrowDown" },
    { cap: "→", name: gt`Right arrow`, key: "ArrowRight", code: "ArrowRight" },
  ];
  const keyButton = (barKey: BarKey) => (
    <Button
      key={barKey.code}
      variant="outline"
      size="sm"
      aria-label={barKey.name}
      onPointerDown={keepTerminalFocus}
      onClick={() => props.onPressKey(barKey)}
    >
      {barKey.cap}
    </Button>
  );
  return (
    <div className="grid shrink-0 grid-cols-8 gap-1 border-t border-border bg-background p-1">
      {leadingKeys.map(keyButton)}
      {MODIFIERS.map(({ cap, modifier }) => (
        <Toggle
          key={modifier}
          variant="outline"
          size="sm"
          pressed={props.armedModifier === modifier}
          onPressedChange={() => props.onToggleModifier(modifier)}
          onPointerDown={keepTerminalFocus}
        >
          {cap}
        </Toggle>
      ))}
      {arrowKeys.map(keyButton)}
    </div>
  );
}
